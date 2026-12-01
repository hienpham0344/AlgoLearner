package com.algolearner.platform.admin;

import com.algolearner.platform.audit.AuditService;
import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import com.algolearner.platform.common.exception.ResourceNotFoundException;
import com.algolearner.platform.common.security.AccountAccess;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AccountViolationUnitTest {
    private static final Instant NOW = Instant.parse("2026-12-01T12:00:00Z");
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final AccountAccess access = mock(AccountAccess.class);
    private final AuditService audit = mock(AuditService.class);
    private final Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
    private final AccountViolationService service = new AccountViolationService(jdbc, access, audit, clock);

    @Test
    void listReturnsViolationsOrderedDescendingWithRequestIdAndRevokeReason() throws Exception {
        UUID adminId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID v1 = UUID.randomUUID();
        UUID r1 = UUID.randomUUID();
        when(access.activeRole(adminId)).thenReturn("ADMIN");
        when(jdbc.queryForObject(contains("SELECT EXISTS"), eq(Boolean.class), eq(studentId))).thenReturn(true);
        when(jdbc.query(anyString(), any(RowMapper.class), eq(studentId))).thenAnswer(inv -> {
            @SuppressWarnings("unchecked")
            RowMapper<AccountViolationService.View> mapper = inv.getArgument(1);
            ResultSet rs = mock(ResultSet.class);
            when(rs.getObject("id", UUID.class)).thenReturn(v1);
            when(rs.getObject("target_account_id", UUID.class)).thenReturn(studentId);
            when(rs.getObject("request_id", UUID.class)).thenReturn(r1);
            when(rs.getString("reason")).thenReturn("Plagiarism confirmed");
            when(rs.getTimestamp("confirmed_at")).thenReturn(Timestamp.from(NOW.minusSeconds(120)));
            when(rs.getTimestamp("revoked_at")).thenReturn(Timestamp.from(NOW));
            when(rs.getString("revoke_reason")).thenReturn("Appealed and cleared");
            return List.of(mapper.mapRow(rs, 0));
        });

        var result = service.list(adminId, studentId);

        assertThat(result).hasSize(1);
        assertThat(result.getFirst().violationId()).isEqualTo(v1);
        assertThat(result.getFirst().accountId()).isEqualTo(studentId);
        assertThat(result.getFirst().requestId()).isEqualTo(r1);
        assertThat(result.getFirst().reason()).isEqualTo("Plagiarism confirmed");
        assertThat(result.getFirst().revokeReason()).isEqualTo("Appealed and cleared");

        var sqlCaptor = ArgumentCaptor.forClass(String.class);
        verify(jdbc).query(sqlCaptor.capture(), any(RowMapper.class), eq(studentId));
        assertThat(sqlCaptor.getValue()).contains("ORDER BY confirmed_at DESC");
        verify(jdbc, never()).queryForList(contains("FOR NO KEY UPDATE"), eq(UUID.class), any());
    }

    @Test
    void listThrowsNotFoundWhenTargetAccountMissing() {
        UUID adminId = UUID.randomUUID();
        UUID missingId = UUID.randomUUID();
        when(access.activeRole(adminId)).thenReturn("ADMIN");
        when(jdbc.queryForObject(contains("SELECT EXISTS"), eq(Boolean.class), eq(missingId))).thenReturn(false);

        assertThatThrownBy(() -> service.list(adminId, missingId))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void confirmBlocksTargetingAdminAccount() {
        UUID adminId = UUID.randomUUID();
        UUID targetAdminId = UUID.randomUUID();
        UUID requestId = UUID.randomUUID();
        when(jdbc.queryForList(contains("FOR NO KEY UPDATE"), eq(UUID.class), eq(adminId))).thenReturn(List.of(adminId));
        when(access.activeRole(adminId)).thenReturn("ADMIN");
        when(jdbc.query(contains("confirmed_by=? AND request_id=?"), any(RowMapper.class), eq(adminId), eq(requestId)))
                .thenReturn(List.of());
        when(jdbc.queryForList("SELECT role FROM tbl_account WHERE id=?", String.class, targetAdminId))
                .thenReturn(List.of("ADMIN"));

        assertThatThrownBy(() -> service.confirm(adminId, targetAdminId, requestId, "Cannot target admin"))
                .isInstanceOf(ApiException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.INVALID_REQUEST.name());

        verify(jdbc, never()).update(contains("INSERT INTO tbl_account_violation"), any(Object[].class));
        verifyNoInteractions(audit);
    }

    @Test
    void confirmAndRevokePopulateRequestIdAndRevokeReason() {
        UUID adminId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID requestId = UUID.randomUUID();
        when(jdbc.queryForList(contains("FOR NO KEY UPDATE"), eq(UUID.class), eq(adminId))).thenReturn(List.of(adminId));
        when(access.activeRole(adminId)).thenReturn("ADMIN");
        when(jdbc.query(contains("confirmed_by=? AND request_id=?"), any(RowMapper.class), eq(adminId), eq(requestId)))
                .thenReturn(List.of());
        when(jdbc.queryForList("SELECT role FROM tbl_account WHERE id=?", String.class, studentId))
                .thenReturn(List.of("STUDENT"));

        var confirmed = service.confirm(adminId, studentId, requestId, "  Verified cheating  ");
        assertThat(confirmed.requestId()).isEqualTo(requestId);
        assertThat(confirmed.reason()).isEqualTo("Verified cheating");
        assertThat(confirmed.revokedAt()).isNull();
        assertThat(confirmed.revokeReason()).isNull();

        when(jdbc.query(contains("FOR UPDATE"), any(RowMapper.class), eq(confirmed.violationId()), eq(studentId)))
                .thenReturn(List.of(confirmed));
        var revoked = service.revoke(adminId, studentId, confirmed.violationId(), "  False positive  ");
        assertThat(revoked.requestId()).isEqualTo(requestId);
        assertThat(revoked.revokedAt()).isEqualTo(NOW);
        assertThat(revoked.revokeReason()).isEqualTo("False positive");
    }

    @Test
    void controllerGetEndpointIsAdminProtectedAndSerializesEnrichedView() throws Exception {
        var method = AccountViolationController.class.getMethod("list", Authentication.class, UUID.class);
        var annotation = method.getAnnotation(PreAuthorize.class);
        assertThat(annotation).isNotNull();
        assertThat(annotation.value()).isEqualTo("hasRole('ADMIN')");

        AccountViolationService mockService = mock(AccountViolationService.class);
        UUID adminId = UUID.randomUUID();
        UUID accountId = UUID.randomUUID();
        UUID violationId = UUID.randomUUID();
        UUID requestId = UUID.randomUUID();
        when(mockService.list(adminId, accountId)).thenReturn(List.of(
                new AccountViolationService.View(
                        violationId, accountId, requestId, "Violation reason",
                        NOW.minusSeconds(60), NOW, "Revoked after review")));

        var mapper = new ObjectMapper()
                .registerModule(new JavaTimeModule())
                .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);
        var mvc = MockMvcBuilders.standaloneSetup(new AccountViolationController(mockService))
                .setMessageConverters(new MappingJackson2HttpMessageConverter(mapper))
                .build();
        var auth = new UsernamePasswordAuthenticationToken(
                adminId.toString(), "", List.of(new SimpleGrantedAuthority("ROLE_ADMIN")));

        mvc.perform(get("/api/v1/admin/accounts/{accountId}/violations", accountId).principal(auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].violationId").value(violationId.toString()))
                .andExpect(jsonPath("$.data[0].accountId").value(accountId.toString()))
                .andExpect(jsonPath("$.data[0].requestId").value(requestId.toString()))
                .andExpect(jsonPath("$.data[0].reason").value("Violation reason"))
                .andExpect(jsonPath("$.data[0].revokeReason").value("Revoked after review"));
    }
}
