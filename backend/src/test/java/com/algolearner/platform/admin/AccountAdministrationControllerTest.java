package com.algolearner.platform.admin;

import com.algolearner.platform.admin.AccountAdminDtos.CreateAccountRequest;
import com.algolearner.platform.audit.AccountAuditRepository;
import com.algolearner.platform.auth.AccountEntity;
import com.algolearner.platform.auth.AccountRepository;
import com.algolearner.platform.auth.AccountRole;
import com.algolearner.platform.auth.AccountStatus;
import com.algolearner.platform.auth.AuthSessionService;
import com.algolearner.platform.common.dto.PageResponse;
import com.algolearner.platform.common.exception.ApiExceptionHandler;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableHandlerMethodArgumentResolver;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.authorization.method.AuthorizationManagerBeforeMethodInterceptor;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AccountAdministrationControllerTest {
    private static final Instant CREATED = Instant.parse("2026-11-12T00:00:00Z");
    private static final String VALID_PASSWORD = "Example123!";

    private final AccountAdministrationService service = mock(AccountAdministrationService.class);
    private final AccountRepository accounts = mock(AccountRepository.class);
    private final ObjectMapper mapper = new ObjectMapper()
            .registerModule(new JavaTimeModule())
            .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, true);
    private final MockMvc mvc = mvcFor(new AccountAdministrationController(service));

    @Test
    void createsStudentAndReturnsOnlyAccountView() throws Exception {
        var admin = activeAdminAuth();
        when(accounts.saveAndFlush(any(AccountEntity.class))).thenAnswer(invocation -> invocation.getArgument(0));

        createMvc().perform(post("/api/v1/admin/accounts").principal(admin).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"  Alice Nguyen  ","username":"  Alice01  ","email":"  ALICE@EXAMPLE.EDU  ",
                                 "role":"STUDENT","password":"%s"}
                                """.formatted(VALID_PASSWORD)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Account created successfully"))
                .andExpect(jsonPath("$.data.id").isNotEmpty())
                .andExpect(jsonPath("$.data.status").value("ACTIVE"))
                .andExpect(jsonPath("$.data.role").value("STUDENT"))
                .andExpect(jsonPath("$.data.fullName").value("Alice Nguyen"))
                .andExpect(jsonPath("$.data.username").value("Alice01"))
                .andExpect(jsonPath("$.data.email").value("alice@example.edu"))
                .andExpect(jsonPath("$.data.password").doesNotExist())
                .andExpect(jsonPath("$.data.passwordHash").doesNotExist())
                .andExpect(content().string(not(containsString(VALID_PASSWORD))));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = "  ")
    void createsTeacherWithoutFullName(String fullName) throws Exception {
        var admin = activeAdminAuth();
        when(accounts.saveAndFlush(any(AccountEntity.class))).thenAnswer(invocation -> invocation.getArgument(0));

        createMvc().perform(createRequest(admin, new CreateAccountRequest(
                        fullName, "teacher01", "teacher@example.edu", AccountRole.TEACHER, VALID_PASSWORD)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("ACTIVE"))
                .andExpect(jsonPath("$.data.role").value("TEACHER"))
                .andExpect(jsonPath("$.data.fullName").value(nullValue()));
    }

    @Test
    void forbidsCreatingAdminAccount() throws Exception {
        createMvc().perform(createRequest(activeAdminAuth(), new CreateAccountRequest(
                        null, "otheradmin", "admin@example.edu", AccountRole.ADMIN, VALID_PASSWORD)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.errorCode").value("FORBIDDEN_OPERATION"));
    }

    @ParameterizedTest
    @CsvSource({"STUDENT01, other@example.edu", "Other01, STUDENT@EXAMPLE.EDU", "STUDENT@EXAMPLE.EDU, other@example.edu"})
    void returnsConflictForIdentityCollision(String existingUsername, String existingEmail) throws Exception {
        var admin = activeAdminAuth();
        when(accounts.existsConflictingIdentity(anyString(), anyString())).thenAnswer(invocation -> {
            String email = invocation.getArgument(0);
            String username = invocation.getArgument(1);
            return Stream.of(existingUsername, existingEmail)
                    .anyMatch(identity -> identity.equalsIgnoreCase(email) || identity.equalsIgnoreCase(username));
        });

        createMvc().perform(createRequest(admin, new CreateAccountRequest(
                        null, "Student01", "STUDENT@EXAMPLE.EDU", AccountRole.STUDENT, VALID_PASSWORD)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errorCode").value("ACCOUNT_ALREADY_EXISTS"));
    }

    @ParameterizedTest
    @MethodSource("invalidCredentials")
    void returnsFieldValidationErrorWithoutEchoingPassword(String username, String password, String field)
            throws Exception {
        var admin = activeAdminAuth();

        var response = createMvc().perform(createRequest(admin, new CreateAccountRequest(
                        null, username, "new@example.edu", AccountRole.STUDENT, password)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.errors[0].field").value(field))
                .andExpect(jsonPath("$.errors[0].rejectedValue").doesNotExist());
        if (!password.isBlank()) {
            response.andExpect(content().string(not(containsString(password))));
        }
        verify(accounts, never()).saveAndFlush(any());
    }

    private static Stream<Arguments> invalidCredentials() {
        return Stream.of(
                Arguments.of("a@b", VALID_PASSWORD, "username"),
                Arguments.of("ab", VALID_PASSWORD, "username"),
                Arguments.of("student01", "   ", "password"),
                Arguments.of("student01", "Short1", "password"),
                Arguments.of("student01", "OnlyLetters", "password"),
                Arguments.of("student01", "0123456789", "password"),
                Arguments.of("student01", "A1" + "é".repeat(36), "password"));
    }

    @Test
    void forbidsAuthenticatedStudentAtMethodSecurity() throws Exception {
        var student = new UsernamePasswordAuthenticationToken(UUID.randomUUID().toString(), "",
                List.of(new SimpleGrantedAuthority("ROLE_STUDENT")));
        var proxy = new ProxyFactory(new AccountAdministrationController(service));
        proxy.addAdvisor(AuthorizationManagerBeforeMethodInterceptor.preAuthorize());
        SecurityContextHolder.getContext().setAuthentication(student);
        try {
            mvcFor(proxy.getProxy()).perform(createRequest(student, new CreateAccountRequest(
                            null, "student01", "new@example.edu", AccountRole.STUDENT, VALID_PASSWORD)))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.errorCode").value("FORBIDDEN_OPERATION"));
        } finally {
            SecurityContextHolder.clearContext();
        }
        verifyNoInteractions(service);
    }

    @Test
    void listForwardsFilterParamsAndSerializesEnrichedViewWithIsFirstAndIsLast() throws Exception {
        UUID adminId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        var view = new AccountAdminDtos.AccountView(
                studentId, "alice01", "Alice Nguyen", "alice@example.edu", AccountRole.STUDENT,
                "TEMPORARILY_LOCKED", null, null, CREATED.plusSeconds(900), 2L, CREATED);
        when(service.list(eq(adminId), eq("alice"), eq(AccountRole.STUDENT), eq("TEMPORARILY_LOCKED"), any(Pageable.class)))
                .thenReturn(PageResponse.fromPage(new PageImpl<>(List.of(view), PageRequest.of(0, 20), 1)));

        mvc.perform(get("/api/v1/admin/accounts")
                        .principal(adminAuth(adminId))
                        .param("q", "alice")
                        .param("role", "STUDENT")
                        .param("status", "TEMPORARILY_LOCKED"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].username").value("alice01"))
                .andExpect(jsonPath("$.data.items[0].fullName").value("Alice Nguyen"))
                .andExpect(jsonPath("$.data.items[0].activeViolationCount").value(2))
                .andExpect(jsonPath("$.data.pagination.isFirst").value(true))
                .andExpect(jsonPath("$.data.pagination.isLast").value(true))
                .andExpect(jsonPath("$.data.pagination.first").doesNotExist())
                .andExpect(jsonPath("$.data.pagination.last").doesNotExist());
    }

    @Test
    void unsuspendAndReactivateAcceptEmptyBodyOrOptionalReasonAndRejectUnknownProperties() throws Exception {
        UUID adminId = UUID.randomUUID();
        UUID targetId = UUID.randomUUID();
        var active = new AccountAdminDtos.AccountView(
                targetId, "bob01", "Bob Tran", "bob@example.edu", AccountRole.STUDENT,
                "ACTIVE", null, null, null, 0L, CREATED);
        when(service.unsuspend(adminId, targetId, null)).thenReturn(active);
        when(service.unsuspend(adminId, targetId, "Appeal approved")).thenReturn(active);
        when(service.reactivate(adminId, targetId, null)).thenReturn(active);
        when(service.reactivate(adminId, targetId, "Identity re-verified")).thenReturn(active);

        mvc.perform(post("/api/v1/admin/accounts/{id}/unsuspend", targetId).principal(adminAuth(adminId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("ACTIVE"));
        verify(service).unsuspend(adminId, targetId, null);

        mvc.perform(post("/api/v1/admin/accounts/{id}/unsuspend", targetId)
                        .principal(adminAuth(adminId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"Appeal approved\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.fullName").value("Bob Tran"));
        verify(service).unsuspend(adminId, targetId, "Appeal approved");

        mvc.perform(post("/api/v1/admin/accounts/{id}/unsuspend", targetId)
                        .principal(adminAuth(adminId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"Ok\",\"unexpected\":true}"))
                .andExpect(status().isBadRequest());

        mvc.perform(post("/api/v1/admin/accounts/{id}/reactivate", targetId).principal(adminAuth(adminId)))
                .andExpect(status().isOk());
        verify(service).reactivate(adminId, targetId, null);

        mvc.perform(post("/api/v1/admin/accounts/{id}/reactivate", targetId)
                        .principal(adminAuth(adminId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"Identity re-verified\"}"))
                .andExpect(status().isOk());
        verify(service).reactivate(adminId, targetId, "Identity re-verified");
    }

    private MockMvc createMvc() {
        var administration = new AccountAdministrationService(accounts, mock(AuthSessionService.class),
                mock(AccountAuditRepository.class), mock(PasswordEncoder.class), Clock.fixed(CREATED, ZoneOffset.UTC));
        return mvcFor(new AccountAdministrationController(administration));
    }

    private MockMvc mvcFor(Object controller) {
        return MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new ApiExceptionHandler())
                .setCustomArgumentResolvers(new PageableHandlerMethodArgumentResolver())
                .setMessageConverters(new MappingJackson2HttpMessageConverter(mapper))
                .build();
    }

    private MockHttpServletRequestBuilder createRequest(Authentication auth, CreateAccountRequest request) throws Exception {
        return post("/api/v1/admin/accounts").principal(auth)
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(request));
    }

    private Authentication activeAdminAuth() {
        var account = new AccountEntity();
        account.setId(UUID.randomUUID());
        account.setRole(AccountRole.ADMIN);
        account.setStatus(AccountStatus.ACTIVE);
        when(accounts.findById(account.getId())).thenReturn(Optional.of(account));
        return adminAuth(account.getId());
    }

    private UsernamePasswordAuthenticationToken adminAuth(UUID adminId) {
        return new UsernamePasswordAuthenticationToken(
                adminId.toString(), "", List.of(new SimpleGrantedAuthority("ROLE_ADMIN")));
    }
}
