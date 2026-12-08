package com.algolearner.platform.audit.diagnostic;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ApiExceptionHandler;
import com.algolearner.platform.common.exception.ErrorCode;
import com.algolearner.platform.common.security.AccountAccess;
import com.algolearner.platform.common.security.AccountRepository;
import com.algolearner.platform.common.security.SecurityConfig;
import com.algolearner.platform.storage.AdminUploadPolicyController;
import com.algolearner.platform.storage.FilePolicyService;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

@SpringJUnitWebConfig(AdminSystemLogControllerTest.Config.class)
class AdminSystemLogControllerTest {
    private static final String URL = "/api/v1/admin/system-logs";
    private static final Instant NOW = Instant.parse("2026-12-07T01:02:03Z");
    private static final UUID ADMIN = UUID.randomUUID();
    private static final UUID STUDENT = UUID.randomUUID();

    @Test
    void logsRequireVerifiedAdminAndCaptureOnlySafeRequestMetadata(WebApplicationContext context) throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        var logs = context.getBean(SystemDiagnosticLogService.class);
        var admin = user(ADMIN.toString()).roles("ADMIN");
        var student = user(STUDENT.toString()).roles("STUDENT");

        String uploadPolicy = "/api/v1/admin/settings/upload-policy";
        mvc.perform(get(uploadPolicy)).andExpect(status().isUnauthorized());
        mvc.perform(get(uploadPolicy).with(student)).andExpect(status().isForbidden());
        mvc.perform(put(uploadPolicy).with(student).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());
        verifyNoInteractions(context.getBean(FilePolicyService.class));

        var unauthorized = mvc.perform(get(URL)).andExpect(status().isUnauthorized())
                .andExpect(header().exists(SystemDiagnosticFilter.HEADER)).andReturn();
        assertThat(UUID.fromString(unauthorized.getResponse().getHeader(SystemDiagnosticFilter.HEADER))).isNotNull();
        mvc.perform(get(URL).with(student)).andExpect(status().isForbidden());
        mvc.perform(get(URL).with(user(STUDENT.toString()).roles("ADMIN"))).andExpect(status().isForbidden());

        mvc.perform(get("/api/v1/courses/sample").param("access_token", "never-in-log").with(admin)
                        .header(SystemDiagnosticFilter.HEADER, "sample-request"))
                .andExpect(status().isOk()).andExpect(header().string(SystemDiagnosticFilter.HEADER, "sample-request"));
        mvc.perform(get(URL).with(admin).param("level", "INFO").param("service", "CLASSROOM_LMS")
                        .param("q", "SAMPLE-REQUEST").param("from", NOW.toString()).param("to", NOW.toString())
                        .param("size", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.pagination.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].timestamp").value(NOW.toString()))
                .andExpect(jsonPath("$.data.items[0].event").value("HTTP_API_REQUEST"))
                .andExpect(jsonPath("$.data.items[0].path").value("/api/v1/courses/sample"))
                .andExpect(jsonPath("$.data.items[0].httpMethod").value("GET"))
                .andExpect(jsonPath("$.data.items[0].statusCode").value(200))
                .andExpect(jsonPath("$.data.items[0].durationMs").isNumber())
                .andExpect(jsonPath("$.data.items[0].actorUsername").value("ops_admin"));
        mvc.perform(get(URL).with(admin).param("q", "SAMPLE-REQUEST").param("page", "1").param("size", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.pagination.totalElements").value(1))
                .andExpect(jsonPath("$.data.items").isEmpty());
        assertThat(logs.search(SystemLogItem.Level.INFO, null, URL, null, null, 0, 20)
                .getData().getItems()).isEmpty();
        assertThat(logs.search(null, null, "never-in-log", null, null, 0, 20).getData().getItems()).isEmpty();

        mvc.perform(get("/api/v1/auth/sample").with(admin).header(SystemDiagnosticFilter.HEADER, "failure-test"))
                .andExpect(status().isInternalServerError());
        var failures = logs.search(SystemLogItem.Level.ERROR, SystemLogItem.Service.AUTH_SERVICE,
                "failure-test", null, null, 0, 20).getData().getItems();
        assertThat(failures).extracting(SystemLogItem::event).containsExactlyInAnyOrder("API_EXCEPTION", "HTTP_API_REQUEST");
        assertThat(failures).allMatch(item -> !item.message().contains("private-payload"));
    }

    @Configuration
    @EnableWebMvc
    @EnableWebSecurity
    @Import({SecurityConfig.class, AdminSystemLogController.class, AdminUploadPolicyController.class, ApiExceptionHandler.class})
    static class Config {
        @Bean ObjectMapper objectMapper() {
            return new ObjectMapper().findAndRegisterModules().disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);
        }
        @Bean FilePolicyService policies() { return mock(FilePolicyService.class); }
        @Bean JwtDecoder jwtDecoder() { return mock(JwtDecoder.class); }
        @Bean SystemDiagnosticLogService diagnostics(ObjectMapper mapper) {
            return new SystemDiagnosticLogService((NamedParameterJdbcTemplate) null, mapper,
                    Clock.fixed(NOW, ZoneOffset.UTC));
        }
        @Bean AccountAccess accountAccess() {
            var access = mock(AccountAccess.class);
            when(access.activeRole(ADMIN)).thenReturn("ADMIN");
            when(access.activeRole(STUDENT)).thenReturn("STUDENT");
            return access;
        }
        @Bean AccountRepository accountRepository() {
            var accounts = mock(AccountRepository.class);
            when(accounts.account(ADMIN)).thenReturn(Optional.of(
                    new AccountRepository.Account(ADMIN, "ops_admin", "ADMIN", "ACTIVE", NOW)));
            return accounts;
        }
        @Bean Probe probe() { return new Probe(); }
    }

    @RestController
    static class Probe {
        @GetMapping("/api/v1/courses/sample") String course() { return "ok"; }
        @GetMapping("/api/v1/auth/sample") void failure() {
            throw new ApiException(ErrorCode.INTERNAL_SERVER_ERROR, "private-payload");
        }
    }
}
