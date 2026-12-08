package com.algolearner.platform.common.security;

import com.algolearner.platform.audit.SecurityEventLogger;
import com.algolearner.platform.audit.diagnostic.SystemDiagnosticFilter;
import com.algolearner.platform.audit.diagnostic.SystemDiagnosticLogService;
import com.algolearner.platform.auth.AccountRole;
import com.algolearner.platform.auth.AdminMfaPolicy;
import com.algolearner.platform.auth.InternalSessionAccess;
import com.algolearner.platform.common.dto.ApiErrorResponse;
import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.*;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationProvider;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.oauth2.server.resource.web.BearerTokenResolver;
import org.springframework.security.oauth2.server.resource.web.DefaultBearerTokenResolver;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.SecurityContextHolderFilter;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;

@Configuration
@EnableMethodSecurity
public class SecurityConfig {

    @Bean
    SecurityFilterChain security(HttpSecurity http, AccountAccess accounts,
            ObjectProvider<InternalSessionAccess> internalSessions, ObjectMapper mapper,
            JwtDecoder decoder, ObjectProvider<AdminMfaPolicy> mfaPolicies,
            ObjectProvider<SystemDiagnosticLogService> diagnostics, ObjectProvider<AccountRepository> accountRepository)
            throws Exception {
        var normalAuthentication = authentication(decoder, accounts, internalSessions, mfaPolicies, false);
        var readOnlyAuthentication = authentication(decoder, accounts, internalSessions, mfaPolicies, true);
        var paths = PathPatternRequestMatcher.withDefaults();
        var systemReports = new OrRequestMatcher(
                paths.matcher("/api/v1/admin/reports/{reportType}"),
                paths.matcher("/api/v1/admin/reports/{reportType}/export"));
        http.csrf(csrf -> csrf.disable())
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/v1/status", "/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/v1/auth/register", "/api/v1/auth/login",
                        "/api/v1/auth/verify-otp", "/api/v1/auth/resend-otp", "/api/v1/auth/forgot-password",
                        "/api/v1/auth/reset-password", "/api/v1/auth/refresh-token", "/api/v1/auth/logout",
                        "/api/v1/auth/admin/mfa/challenge", "/api/v1/auth/admin/mfa/enrollment",
                        "/api/v1/auth/admin/mfa/verify", "/api/v1/auth/admin/mfa/recovery").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/v1/users/me/**").authenticated()
                .requestMatchers(HttpMethod.GET, "/api/v1/users/*/profile", "/api/v1/users/*/profile/avatar").permitAll()
                .requestMatchers("/api/v1/courses/contributions", "/api/v1/courses/contributions/**",
                        "/api/v1/courses/*/contribution", "/api/v1/courses/*/contribution/**",
                        "/api/v1/courses/enrollments/**").authenticated()
                .anyRequest().authenticated())
            .oauth2ResourceServer(oauth -> oauth
                .bearerTokenResolver(bearerTokenResolver())
                .authenticationManagerResolver(request -> systemReports.matches(request)
                        ? readOnlyAuthentication : normalAuthentication)
                .authenticationEntryPoint((request, response, ex) -> {
                    SecurityEventLogger.denied(request, 401, "UNAUTHORIZED_ACCESS");
                    response.setStatus(ErrorCode.UNAUTHORIZED_ACCESS.getHttpStatus().value());
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    mapper.writeValue(response.getOutputStream(), ApiErrorResponse.builder()
                            .errorCode(ErrorCode.UNAUTHORIZED_ACCESS.getCode())
                            .message(ErrorCode.UNAUTHORIZED_ACCESS.getMessage())
                            .path(request.getRequestURI()).build());
                }))
            .exceptionHandling(errors -> errors
                .authenticationEntryPoint((request, response, ex) -> {
                    SecurityEventLogger.denied(request, 401, "UNAUTHORIZED_ACCESS");
                    response.setStatus(ErrorCode.UNAUTHORIZED_ACCESS.getHttpStatus().value());
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    mapper.writeValue(response.getOutputStream(), ApiErrorResponse.builder()
                            .errorCode(ErrorCode.UNAUTHORIZED_ACCESS.getCode())
                            .message(ErrorCode.UNAUTHORIZED_ACCESS.getMessage())
                            .path(request.getRequestURI()).build());
                })
                .accessDeniedHandler((request, response, ex) -> {
                    SecurityEventLogger.denied(request, 403, "FORBIDDEN_OPERATION");
                    response.setStatus(ErrorCode.FORBIDDEN_OPERATION.getHttpStatus().value());
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    mapper.writeValue(response.getOutputStream(), ApiErrorResponse.builder()
                            .errorCode(ErrorCode.FORBIDDEN_OPERATION.getCode())
                            .message(ErrorCode.FORBIDDEN_OPERATION.getMessage())
                            .path(request.getRequestURI()).build());
                }));
        diagnostics.ifAvailable(logs -> http.addFilterAfter(
                new SystemDiagnosticFilter(logs, accountRepository), SecurityContextHolderFilter.class));
        return http.build();
    }

    private static ProviderManager authentication(JwtDecoder decoder, AccountAccess accounts,
                                                   ObjectProvider<InternalSessionAccess> internalSessions,
                                                   ObjectProvider<AdminMfaPolicy> mfaPolicies,
                                                   boolean readOnly) {
        var provider = new JwtAuthenticationProvider(decoder);
        provider.setJwtAuthenticationConverter(token -> {
            try {
                UUID accountId = UUID.fromString(token.getSubject());
                var sessionAccess = internalSessions.getIfAvailable();
                String role;
                if (sessionAccess != null) {
                    String sid = token.getClaimAsString("sid");
                    if (sid == null) {
                        throw new ApiException(ErrorCode.UNAUTHORIZED_ACCESS);
                    }
                    var sessionId = UUID.fromString(sid);
                    var activeRole = readOnly ? sessionAccess.resolveActiveRoleReadOnly(accountId, sessionId)
                            : sessionAccess.resolveActiveRole(accountId, sessionId);
                    role = activeRole
                            .orElseThrow(() -> new ApiException(ErrorCode.UNAUTHORIZED_ACCESS));
                } else {
                    role = accounts.activeRole(accountId);
                    var mfa = mfaPolicies.getIfAvailable();
                    List<String> methods = token.getClaimAsStringList("amr");
                    if (mfa != null && mfa.requires(AccountRole.valueOf(role))
                            && (methods == null || (!methods.contains("totp") && !methods.contains("mfa")))) {
                        throw new ApiException(ErrorCode.UNAUTHORIZED_ACCESS);
                    }
                }
                return new JwtAuthenticationToken(token, List.of(new SimpleGrantedAuthority("ROLE_" + role)), token.getSubject());
            } catch (ApiException | IllegalArgumentException ex) {
                throw new OAuth2AuthenticationException(new OAuth2Error("invalid_token"), "Account access denied");
            }
        });
        return new ProviderManager(provider);
    }

    private static BearerTokenResolver bearerTokenResolver() {
        var delegate = new DefaultBearerTokenResolver();
        var paths = PathPatternRequestMatcher.withDefaults();
        RequestMatcher publicUnauthenticatedEndpoints = new OrRequestMatcher(
                paths.matcher(HttpMethod.GET, "/api/v1/status"),
                paths.matcher(HttpMethod.POST, "/api/v1/auth/register"),
                paths.matcher(HttpMethod.POST, "/api/v1/auth/login"),
                paths.matcher(HttpMethod.POST, "/api/v1/auth/verify-otp"),
                paths.matcher(HttpMethod.POST, "/api/v1/auth/resend-otp"),
                paths.matcher(HttpMethod.POST, "/api/v1/auth/forgot-password"),
                paths.matcher(HttpMethod.POST, "/api/v1/auth/reset-password"),
                paths.matcher(HttpMethod.POST, "/api/v1/auth/refresh-token"),
                paths.matcher(HttpMethod.POST, "/api/v1/auth/admin/mfa/challenge"),
                paths.matcher(HttpMethod.POST, "/api/v1/auth/admin/mfa/enrollment"),
                paths.matcher(HttpMethod.POST, "/api/v1/auth/admin/mfa/verify"),
                paths.matcher(HttpMethod.POST, "/api/v1/auth/admin/mfa/recovery"));
        return request -> publicUnauthenticatedEndpoints.matches(request) ? null : delegate.resolve(request);
    }

}
