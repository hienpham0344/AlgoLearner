package com.algolearner.platform.audit;

import com.algolearner.platform.common.exception.ApiException;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

class AuditLogServiceTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final AuditLogService service = new AuditLogService(jdbc);

    @Test void rejectsNonAdminBeforeReadingAuditRows() {
        UUID actor = UUID.randomUUID();
        when(jdbc.queryForObject(anyString(), eq(Boolean.class), eq(actor))).thenReturn(false);
        assertThatThrownBy(() -> service.list(actor, 0, 20)).isInstanceOf(ApiException.class);
        verify(jdbc, never()).queryForObject(contains("tbl_audit_log"), eq(Long.class));
    }

    @Test void rejectsUnboundedPagesBeforeDatabaseAccess() {
        assertThatThrownBy(() -> service.list(UUID.randomUUID(), 0, 101)).isInstanceOf(ApiException.class);
        verifyNoInteractions(jdbc);
    }
}
