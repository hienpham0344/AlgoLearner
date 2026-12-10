package com.algolearner.platform.auth;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.algolearner.platform.audit.AuditService;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;

class AdminMfaFailureAuditTest {
    @Test
    void failedFactorChangeWritesExplicitFailure() {
        var now = Instant.parse("2026-12-07T00:00:00Z");
        var clock = Clock.fixed(now, ZoneOffset.UTC);
        var repository = mock(AdminMfaRepository.class);
        var accounts = mock(AccountRepository.class);
        var jdbc = mock(JdbcTemplate.class);
        var id = UUID.randomUUID();
        var admin = new AccountEntity();
        admin.setId(id);
        admin.setStatus(AccountStatus.ACTIVE);
        admin.setRole(AccountRole.ADMIN);
        var factor = new AdminMfaRepository.Factor(id, null, 0, 1, 0, null);
        when(accounts.findForUpdateById(id)).thenReturn(Optional.of(admin));
        when(repository.factor(id)).thenReturn(factor);
        var service = new AdminMfaService(mock(AuthService.class), accounts, repository, mock(AdminMfaPolicy.class),
                mock(AuthSessionService.class), mock(PasswordEncoder.class), new AuditService(jdbc, clock), clock);

        assertThatThrownBy(() -> service.change(id, new AdminMfaDtos.ChangeFactor("submitted", "123456"), null))
                .isInstanceOf(AdminMfaException.class);
        verify(repository).factorFailure(factor, now);
        verify(jdbc).update(contains("INSERT INTO tbl_audit_log"), eq(id), eq("ADMIN"), eq("ACCOUNT"),
                eq(id.toString()), eq("ADMIN_MFA_FAILED"), eq("FAILURE"), isNull(), eq("VERIFICATION_FAILED"),
                isNull(), isNull(), isNull(), isNull(), any(), any());
    }
}
