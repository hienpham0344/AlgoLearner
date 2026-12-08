package com.algolearner.platform.audit;

import com.algolearner.platform.common.dto.PageResponse;
import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!mock")
@Transactional(readOnly = true)
public class AuditLogService {
    public record Entry(long id, UUID actorId, String actorRole, String action, String targetType,
                        String targetId, String outcome, Instant timestamp) { }
    private final JdbcTemplate jdbc;

    public AuditLogService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public PageResponse<Entry> list(UUID actor, int page, int size) {
        if (page < 0 || size < 1 || size > 100) throw new ApiException(ErrorCode.VALIDATION_FAILED);
        Boolean permitted = jdbc.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM tbl_account WHERE id=? AND role='ADMIN' AND status='ACTIVE')",
                Boolean.class, actor);
        if (!Boolean.TRUE.equals(permitted)) throw new ApiException(ErrorCode.FORBIDDEN_OPERATION);
        long total = jdbc.queryForObject("SELECT count(*) FROM tbl_audit_log", Long.class);
        List<Entry> items = jdbc.query("""
                SELECT id,actor_id,actor_role,action,target_type,target_id,outcome,created_at
                FROM tbl_audit_log ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?
                """, (rs, index) -> new Entry(rs.getLong("id"), (UUID) rs.getObject("actor_id"),
                rs.getString("actor_role"), rs.getString("action"), rs.getString("target_type"),
                rs.getString("target_id"), AuditLogDtos.AuditOutcome.normalize(rs.getString("outcome"), rs.getString("action")),
                rs.getObject("created_at", java.time.OffsetDateTime.class).toInstant()), size, (long) page * size);
        return PageResponse.fromPage(new PageImpl<>(items, PageRequest.of(page, size), total));
    }
}
