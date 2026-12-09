package com.algolearner.platform.audit.diagnostic;

import static com.algolearner.platform.audit.diagnostic.SystemLogItem.Level.*;
import static com.algolearner.platform.audit.diagnostic.SystemLogItem.Service.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.algolearner.platform.common.exception.ApiException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.ResultSet;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

class SystemDiagnosticLogServiceTest {
    private static final Instant NOW = Instant.parse("2026-12-07T00:00:00Z");
    private static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);
    private final ObjectMapper json = new ObjectMapper().findAndRegisterModules();

    @Test
    void retainsLatestTwoThousandEventsAndCapsPageSize() {
        var service = new SystemDiagnosticLogService((NamedParameterJdbcTemplate) null, json, CLOCK);
        service.bootReady();
        IntStream.range(0, 2000).forEach(i -> service.record(INFO, SCHEDULER, "TEST_EVENT", "count=" + i));
        var page = service.search(INFO, SCHEDULER, "test_EVENT", NOW, NOW, 0, 500).getData();
        assertThat(page.getItems()).hasSize(100);
        assertThat(page.getPagination().getTotalElements()).isEqualTo(2000);
        assertThat(service.search(null, null, "SYSTEM_BOOT_READY", null, null, 0, 20).getData().getItems()).isEmpty();
        assertThat(service.search(INFO, SCHEDULER, null, NOW.plusSeconds(1), null, 0, 20).getData().getItems()).isEmpty();
        assertThatThrownBy(() -> service.search(null, null, null, NOW, NOW.minusSeconds(1), 0, 20))
                .isInstanceOf(ApiException.class);
    }

    @Test
    @SuppressWarnings("unchecked")
    void fallsBackWhenDatabaseFailsAndRetriesPendingBatchWithoutDuplicates() {
        var jdbc = mock(NamedParameterJdbcTemplate.class);
        var service = new SystemDiagnosticLogService(jdbc, json, CLOCK);
        service.record(WARN, JUDGE_SANDBOX, "RETRY", "Work interrupted", "sample-retry");
        var unavailable = new DataAccessResourceFailureException("database unavailable");
        when(jdbc.batchUpdate(anyString(), any(MapSqlParameterSource[].class)))
                .thenThrow(unavailable).thenReturn(new int[]{1});
        when(jdbc.query(anyString(), any(MapSqlParameterSource.class), any(ResultSetExtractor.class)))
                .thenThrow(unavailable).thenAnswer(call -> {
                    var params = call.getArgument(1, MapSqlParameterSource.class);
                    assertThat(params.getValue("pending")).isEqualTo("[]");
                    ResultSet row = mock(ResultSet.class);
                    when(row.next()).thenReturn(true, false);
                    when(row.getLong("total")).thenReturn(1L);
                    return ((ResultSetExtractor<Long>) call.getArgument(2)).extractData(row);
                });
        service.persistPending();
        assertThat(service.search(WARN, JUDGE_SANDBOX, "sample-retry", NOW, NOW, 0, 20).getData().getItems())
                .extracting(SystemLogItem::event).containsExactly("RETRY");
        service.persistPending();
        service.persistPending();
        verify(jdbc, times(2)).batchUpdate(anyString(), any(MapSqlParameterSource[].class));
        var emptyPage = service.search(WARN, JUDGE_SANDBOX, null, NOW, NOW, 1, 20).getData();
        assertThat(emptyPage.getItems()).isEmpty();
        assertThat(emptyPage.getPagination().getTotalElements()).isEqualTo(1);
    }
}
