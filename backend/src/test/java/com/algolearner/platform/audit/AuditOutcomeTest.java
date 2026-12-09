package com.algolearner.platform.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import java.time.Clock;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

class AuditOutcomeTest {
    @Test
    void legacyFailedAliasPersistsCanonicalFailureAndReadsBothLegacyForms() {
        var jdbc = mock(JdbcTemplate.class);
        var audit = new AuditService(jdbc, Clock.systemUTC());
        var id = UUID.randomUUID();
        audit.record(id, "ADMIN", "ACCOUNT", "target", "ACTION_FAILED", "FAILED",
                null, null, null, null, AuditService.RequestContext.EMPTY);
        verify(jdbc).update(contains("INSERT INTO tbl_audit_log"), eq(id), eq("ADMIN"), eq("ACCOUNT"),
                eq("target"), eq("ACTION_FAILED"), eq("FAILURE"), isNull(), isNull(), isNull(), isNull(),
                isNull(), isNull(), any(), any());
        assertThat(AuditLogDtos.AuditOutcome.parseOptional(" failed ")).isEqualTo(AuditLogDtos.AuditOutcome.FAILURE);
        assertThat(AuditLogDtos.AuditOutcome.normalize("FAILED", "LOGIN")).isEqualTo("FAILURE");
        assertThat(AuditLogDtos.AuditOutcome.normalize("SUCCESS", "LOGIN_FAILED")).isEqualTo("FAILURE");
        assertThat(AuditLogDtos.AuditOutcome.normalize("SUCCESS", "LOGINXFAILED")).isEqualTo("SUCCESS");
        assertThat(AuditLogDtos.AuditOutcome.normalize("REJECTED", "LOGIN_FAILED")).isEqualTo("REJECTED");
    }
}
