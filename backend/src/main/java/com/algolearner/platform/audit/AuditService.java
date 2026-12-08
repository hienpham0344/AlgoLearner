package com.algolearner.platform.audit;

import java.time.Clock;
import java.sql.Timestamp;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Writes state summaries atomically with the caller; callers must exclude secrets and source payloads. */
@Service
@Profile("!mock")
public class AuditService {
    private static final java.util.Set<String> VALID_OUTCOMES = java.util.Set.of("SUCCESS", "REJECTED", "FAILURE");
    public record RequestContext(String clientIp, String userAgent) {
        public static final RequestContext EMPTY = new RequestContext(null, null);
    }
    private final JdbcTemplate jdbc;
    private final Clock clock;

    public AuditService(JdbcTemplate jdbc, Clock clock) { this.jdbc = jdbc; this.clock = clock; }

    @Transactional(propagation = Propagation.MANDATORY)
    public void record(UUID actorId, String actorRole, String targetType, String targetId, String action,
                       String beforeState, String afterState, String reason, String correlationId) {
        record(actorId, actorRole, targetType, targetId, action, "SUCCESS", beforeState, afterState,
                reason, correlationId, RequestContext.EMPTY);
    }

    /** Use a separate transaction for a rejected/failed action if the business transaction rolls back. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void record(UUID actorId, String actorRole, String targetType, String targetId, String action,
                       String outcome, String beforeState, String afterState, String reason,
                       String correlationId, RequestContext request) {
        String normalizedOutcome = "FAILED".equals(outcome) ? "FAILURE" : outcome;
        if (normalizedOutcome == null || !VALID_OUTCOMES.contains(normalizedOutcome))
            throw new IllegalArgumentException("Invalid audit outcome");
        RequestContext context = request == null ? RequestContext.EMPTY : request;
        var now = Timestamp.from(clock.instant());
        jdbc.update("""
                INSERT INTO tbl_audit_log(actor_id, actor_role, target_type, target_id, action, outcome,
                    before_state, after_state, reason, correlation_id, client_ip, user_agent, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, actorId, actorRole, targetType, targetId, action, normalizedOutcome, beforeState, afterState,
                reason, correlationId, bounded(context.clientIp(), 45), bounded(context.userAgent(), 500), now, now);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void record(UUID actorId, String actorRole, String targetType, String targetId, String action,
                       String beforeState, String afterState, String reason, String correlationId,
                       RequestContext request) {
        var now = Timestamp.from(clock.instant());
        jdbc.update("""
                INSERT INTO tbl_audit_log(actor_id, actor_role, target_type, target_id, action,
                    before_state, after_state, reason, correlation_id, client_ip, user_agent, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, actorId, actorRole, targetType, targetId, action, beforeState, afterState,
                reason, correlationId, bounded(request.clientIp(), 45), bounded(request.userAgent(), 500), now, now);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void recordGradebook(UUID classroomId, UUID gradebookId, UUID actorId, String action,
                                String beforeState, String afterState, String reason, String metadata,
                                RequestContext request) {
        var now = Timestamp.from(clock.instant());
        jdbc.update("""
                INSERT INTO tbl_audit_log(actor_id,actor_role,target_type,target_id,action,before_state,after_state,
                    reason,classroom_id,metadata,client_ip,user_agent,created_at,updated_at)
                VALUES (?,?,'GRADEBOOK',?,?,?,?,?,?,?::jsonb,?,?,?,?)
                """, actorId, actorId == null ? "SYSTEM" : "TEACHER", gradebookId.toString(), action, beforeState,
                afterState, reason, classroomId, metadata, bounded(request.clientIp(), 45), bounded(request.userAgent(), 500),
                now, now);
    }

    private static String bounded(String value, int maxLength) {
        return value == null || value.length() <= maxLength ? value : value.substring(0, maxLength);
    }
}
