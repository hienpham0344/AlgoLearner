package com.algolearner.platform.admin;

import com.algolearner.platform.auth.AccountRole;
import com.algolearner.platform.common.dto.PageResponse;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableHandlerMethodArgumentResolver;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AccountAdministrationControllerTest {
    private static final Instant CREATED = Instant.parse("2026-11-12T00:00:00Z");

    private final AccountAdministrationService service = mock(AccountAdministrationService.class);
    private final ObjectMapper mapper = new ObjectMapper()
            .registerModule(new JavaTimeModule())
            .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, true);
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new AccountAdministrationController(service))
            .setCustomArgumentResolvers(new PageableHandlerMethodArgumentResolver())
            .setMessageConverters(new MappingJackson2HttpMessageConverter(mapper))
            .build();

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

    private UsernamePasswordAuthenticationToken adminAuth(UUID adminId) {
        return new UsernamePasswordAuthenticationToken(
                adminId.toString(), "", List.of(new SimpleGrantedAuthority("ROLE_ADMIN")));
    }
}
