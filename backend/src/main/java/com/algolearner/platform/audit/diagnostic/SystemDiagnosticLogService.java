package com.algolearner.platform.audit.diagnostic;

import com.algolearner.platform.audit.diagnostic.SystemLogItem.Level;
import com.algolearner.platform.common.dto.PageResponse;
import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.dao.DataAccessException;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
public class SystemDiagnosticLogService {
    private static final int BUFFER_SIZE = 2000;
    private static final int DATABASE_LIMIT = 10000;
    static final int DEFAULT_RETENTION_DAYS = 90;
    private static final Comparator<SystemLogItem> NEWEST = Comparator.comparing(SystemLogItem::timestamp)
            .reversed().thenComparing(row -> row.id().toString(), Comparator.reverseOrder());
    private static final String MERGED = """
            WITH pending AS (
                SELECT id, "timestamp" AS occurred_at, level, service, event, message,
                       "correlationId" AS correlation_id, "httpMethod" AS http_method,
                       path, "statusCode" AS status_code, "durationMs" AS duration_ms,
                       "actorUsername" AS actor_username
                FROM jsonb_to_recordset(CAST(:pending AS jsonb)) AS p(
                    id uuid, "timestamp" timestamptz, level text, service text, event text, message text,
                    "correlationId" text, "httpMethod" text, path text, "statusCode" integer,
                    "durationMs" bigint, "actorUsername" text)
            ), events AS (
                SELECT * FROM pending
                UNION ALL
                SELECT d.id, d.occurred_at, d.level, d.service, d.event, d.message, d.correlation_id,
                       d.http_method, d.path, d.status_code, d.duration_ms, d.actor_username
                FROM tbl_system_diagnostic_log d
                WHERE NOT EXISTS (SELECT 1 FROM pending p WHERE p.id=d.id)
            ), filtered AS (
                SELECT * FROM events WHERE 1=1
            """;

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final Clock clock;
    private final Duration retentionDuration;
    private final ArrayDeque<BufferedLog> recent = new ArrayDeque<>(BUFFER_SIZE);

    @Autowired
    public SystemDiagnosticLogService(
            ObjectProvider<NamedParameterJdbcTemplate> jdbc,
            ObjectMapper mapper,
            Clock clock,
            @Value("${app.audit.diagnostic-retention-days:90}") int retentionDays) {
        this(jdbc.getIfAvailable(), mapper, clock, retentionDays);
    }

    public SystemDiagnosticLogService(ObjectProvider<NamedParameterJdbcTemplate> jdbc, ObjectMapper mapper, Clock clock) {
        this(jdbc.getIfAvailable(), mapper, clock, DEFAULT_RETENTION_DAYS);
    }

    SystemDiagnosticLogService(NamedParameterJdbcTemplate jdbc, ObjectMapper mapper, Clock clock) {
        this(jdbc, mapper, clock, DEFAULT_RETENTION_DAYS);
    }

    SystemDiagnosticLogService(NamedParameterJdbcTemplate jdbc, ObjectMapper mapper, Clock clock, int retentionDays) {
        if (retentionDays < 1) {
            throw new IllegalArgumentException("Diagnostic log retention days must be positive");
        }
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.clock = clock;
        this.retentionDuration = Duration.ofDays(retentionDays);
    }

    @EventListener(ApplicationReadyEvent.class)
    public void bootReady() {
        record(Level.INFO, SystemLogItem.Service.API_GATEWAY, "SYSTEM_BOOT_READY", "Application is ready");
    }

    /** Event names and messages passed here are application constants or contain only safe metadata. */
    public void record(Level level, SystemLogItem.Service service, String event, String message) {
        record(level, service, event, message, UUID.randomUUID().toString());
    }

    public void record(Level level, SystemLogItem.Service service, String event, String message, String correlationId) {
        append(new SystemLogItem(UUID.randomUUID(), clock.instant(), level, service, event, message, correlationId,
                null, null, null, null, null));
    }

    void recordRequest(Level level, SystemLogItem.Service service, String event, String message,
                       String correlationId, String method, String path, int status, Long duration, String username) {
        append(new SystemLogItem(UUID.randomUUID(), clock.instant(), level, service, event, message,
                correlationId, method, path, status, duration, username));
    }

    private void append(SystemLogItem item) {
        synchronized (recent) {
            if (recent.size() == BUFFER_SIZE) recent.removeFirst();
            recent.addLast(new BufferedLog(item));
        }
    }

    private Instant retentionCutoff() {
        return clock.instant().minus(retentionDuration);
    }

    private void evictExpiredFromBuffer(Instant cutoff) {
        synchronized (recent) {
            recent.removeIf(log -> log.item.timestamp().isBefore(cutoff));
        }
    }

    @Scheduled(fixedDelay = 5000)
    public void persistPending() {
        Instant cutoff = retentionCutoff();
        evictExpiredFromBuffer(cutoff);
        if (jdbc == null) return;
        List<BufferedLog> pending;
        synchronized (recent) {
            pending = recent.stream().filter(log -> !log.persisted).toList();
        }
        if (pending.isEmpty()) return;
        try {
            var batch = pending.stream().map(log -> parameters(log.item)).toArray(MapSqlParameterSource[]::new);
            jdbc.batchUpdate("""
                    INSERT INTO tbl_system_diagnostic_log(id, occurred_at, level, service, event, message,
                        correlation_id, http_method, path, status_code, duration_ms, actor_username)
                    VALUES(:id, :occurredAt, :level, :service, :event, :message,
                        :correlationId, :method, :path, :status, :duration, :username)
                    ON CONFLICT (id) DO NOTHING
                    """, batch);
            synchronized (recent) {
                pending.forEach(log -> log.persisted = true);
            }
        } catch (DataAccessException unavailable) {
            // Pending entries remain readable in memory and can be retried by the next scheduled flush.
        }
    }

    @Scheduled(fixedDelay = 60000, initialDelay = 60000)
    public void trimPersisted() {
        Instant cutoff = retentionCutoff();
        evictExpiredFromBuffer(cutoff);
        if (jdbc == null) return;
        try {
            jdbc.update("""
                    DELETE FROM tbl_system_diagnostic_log
                    WHERE occurred_at < :cutoff
                       OR id IN (
                           SELECT id FROM tbl_system_diagnostic_log
                           WHERE occurred_at >= :cutoff
                           ORDER BY occurred_at DESC, id DESC OFFSET :keep
                       )
                    """, new MapSqlParameterSource("cutoff", Timestamp.from(cutoff))
                    .addValue("keep", DATABASE_LIMIT));
        } catch (DataAccessException unavailable) {
            // Retention resumes when storage is reachable.
        }
    }

    public PageResponse<SystemLogItem> search(Level level, SystemLogItem.Service service, String q,
                                               Instant from, Instant to, int page, int size) {
        if (page < 0 || size < 1 || from != null && to != null && from.isAfter(to))
            throw new ApiException(ErrorCode.INVALID_REQUEST, "Invalid log pagination or time range");
        var pageable = PageRequest.of(page, Math.min(size, 100));
        String query = q == null ? "" : q.strip().toLowerCase(Locale.ROOT);
        Instant cutoff = retentionCutoff();
        evictExpiredFromBuffer(cutoff);

        if (jdbc != null) {
            try {
                return fromDatabase(level, service, query, from, to, cutoff, pageable);
            } catch (DataAccessException | JsonProcessingException unavailable) {
                // The recent buffer is also available without production storage.
            }
        }

        List<SystemLogItem> snapshot;
        synchronized (recent) {
            snapshot = recent.stream().map(log -> log.item).toList();
        }
        var filtered = snapshot.stream().filter(item -> !item.timestamp().isBefore(cutoff)
                && (level == null || level == item.level())
                && (service == null || service == item.service())
                && (from == null || !item.timestamp().isBefore(from))
                && (to == null || !item.timestamp().isAfter(to))
                && (query.isEmpty() || contains(item.event(), query) || contains(item.message(), query)
                        || contains(item.correlationId(), query) || contains(item.path(), query)
                        || contains(item.actorUsername(), query))).sorted(NEWEST).toList();
        int start = (int) Math.min(pageable.getOffset(), filtered.size());
        return PageResponse.fromPage(new PageImpl<>(
                filtered.subList(start, Math.min(start + pageable.getPageSize(), filtered.size())),
                pageable, filtered.size()));
    }

    private PageResponse<SystemLogItem> fromDatabase(Level level, SystemLogItem.Service service, String q,
                                                     Instant from, Instant to, Instant cutoff, PageRequest page)
            throws JsonProcessingException {
        List<SystemLogItem> pending;
        synchronized (recent) {
            pending = recent.stream().filter(log -> !log.persisted).map(log -> log.item).toList();
        }
        var params = new MapSqlParameterSource("pending", mapper.writeValueAsString(pending))
                .addValue("retentionCutoff", Timestamp.from(cutoff))
                .addValue("limit", page.getPageSize()).addValue("offset", page.getOffset());
        var sql = new StringBuilder(MERGED);
        sql.append(" AND occurred_at>=:retentionCutoff");
        if (level != null) {
            sql.append(" AND level=:level");
            params.addValue("level", level.name());
        }
        if (service != null) {
            sql.append(" AND service=:service");
            params.addValue("service", service.name());
        }
        if (from != null) {
            sql.append(" AND occurred_at>=:fromTime");
            params.addValue("fromTime", Timestamp.from(from));
        }
        if (to != null) {
            sql.append(" AND occurred_at<=:toTime");
            params.addValue("toTime", Timestamp.from(to));
        }
        if (!q.isEmpty()) {
            sql.append("""
                     AND (strpos(lower(event),:q)>0 OR strpos(lower(message),:q)>0
                        OR strpos(lower(correlation_id),:q)>0 OR strpos(lower(path),:q)>0
                        OR strpos(lower(actor_username),:q)>0)
                    """);
            params.addValue("q", q);
        }
        sql.append("""
                )
                SELECT data.*, totals.total
                FROM (SELECT count(*) AS total FROM filtered) totals
                LEFT JOIN LATERAL (
                    SELECT * FROM filtered ORDER BY occurred_at DESC, id DESC LIMIT :limit OFFSET :offset
                ) data ON true
                ORDER BY data.occurred_at DESC, data.id DESC
                """);
        List<SystemLogItem> items = new ArrayList<>();
        long total = jdbc.query(sql.toString(), params, (ResultSet rs) -> {
            long count = 0;
            while (rs.next()) {
                count = rs.getLong("total");
                if (rs.getObject("id") != null) items.add(map(rs));
            }
            return count;
        });
        return PageResponse.fromPage(new PageImpl<>(items, page, total));
    }

    private static boolean contains(String value, String query) {
        return value != null && value.toLowerCase(Locale.ROOT).contains(query);
    }

    private static MapSqlParameterSource parameters(SystemLogItem item) {
        return new MapSqlParameterSource("id", item.id())
                .addValue("occurredAt", Timestamp.from(item.timestamp())).addValue("level", item.level().name())
                .addValue("service", item.service().name()).addValue("event", item.event()).addValue("message", item.message())
                .addValue("correlationId", item.correlationId()).addValue("method", item.httpMethod())
                .addValue("path", item.path()).addValue("status", item.statusCode()).addValue("duration", item.durationMs())
                .addValue("username", item.actorUsername());
    }

    private static SystemLogItem map(ResultSet row) throws SQLException {
        return new SystemLogItem(row.getObject("id", UUID.class), row.getTimestamp("occurred_at").toInstant(),
                Level.valueOf(row.getString("level")), SystemLogItem.Service.valueOf(row.getString("service")),
                row.getString("event"), row.getString("message"), row.getString("correlation_id"),
                row.getString("http_method"), row.getString("path"), row.getObject("status_code", Integer.class),
                row.getObject("duration_ms", Long.class), row.getString("actor_username"));
    }

    private static final class BufferedLog {
        private final SystemLogItem item;
        private boolean persisted;

        private BufferedLog(SystemLogItem item) {
            this.item = item;
        }
    }
}
