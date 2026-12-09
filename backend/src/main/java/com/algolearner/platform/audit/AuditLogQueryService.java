package com.algolearner.platform.audit;

import com.algolearner.platform.audit.AuditLogDtos.AuditActorRole;
import com.algolearner.platform.audit.AuditLogDtos.AuditCategory;
import com.algolearner.platform.audit.AuditLogDtos.AuditLogFilter;
import com.algolearner.platform.audit.AuditLogDtos.AuditLogView;
import com.algolearner.platform.audit.AuditLogDtos.AuditOutcome;
import com.algolearner.platform.common.dto.PageResponse;
import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import com.algolearner.platform.common.exception.ResourceNotFoundException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Read-only query service unioning tbl_audit_log and tbl_account_audit_log for SRS 4.16. */
@Service
@Profile("!mock")
@Transactional(readOnly = true)
public class AuditLogQueryService {
    private static final int DEFAULT_PAGE_SIZE = 20;
    private static final int MAX_PAGE_SIZE = 100;
    private static final String AUDIT_PREFIX = "audit-";
    private static final String ACCOUNT_PREFIX = "account-";

    private static final String CATEGORY_CASE_SQL = """
            CASE
                WHEN UPPER(target_type) IN ('REPORT', 'REPORT_TEMPLATE')
                     OR UPPER(action) LIKE '%EXPORT%'
                     OR (UPPER(action) LIKE '%REPORT%' AND UPPER(target_type) <> 'PROBLEM_REPORT') THEN 'REPORT'
                WHEN UPPER(target_type) IN ('AUTH', 'SESSION', 'OTP')
                     OR UPPER(action) LIKE 'LOGIN%'
                     OR UPPER(action) LIKE 'SIGN_IN%'
                     OR UPPER(action) LIKE 'LOGOUT%'
                     OR UPPER(action) LIKE 'SIGN_OUT%'
                     OR UPPER(action) LIKE 'REGISTER%'
                     OR UPPER(action) LIKE 'OTP%'
                     OR UPPER(action) LIKE 'PASSWORD%'
                     OR UPPER(action) LIKE 'REFRESH%'
                     OR UPPER(action) LIKE 'SESSION%'
                     OR UPPER(action) LIKE 'AUTH%' THEN 'AUTH'
                WHEN UPPER(target_type) IN ('GRADEBOOK', 'ASSIGNMENT_ATTEMPT', 'ASSIGNMENT_QUESTION')
                     OR UPPER(action) LIKE '%GRADE%'
                     OR UPPER(action) LIKE '%EVALUATION%'
                     OR UPPER(action) LIKE '%SCORE%'
                     OR UPPER(action) LIKE '%REJUDGE%'
                     OR UPPER(action) LIKE '%WEIGHT%' THEN 'GRADING'
                WHEN UPPER(target_type) IN ('PUBLIC_COURSE', 'PUBLIC_PROBLEM', 'PROBLEM_REPORT', 'COURSE', 'PROBLEM')
                     OR UPPER(action) LIKE 'PUBLIC_COURSE%'
                     OR UPPER(action) LIKE 'PUBLIC_PROBLEM%'
                     OR UPPER(action) LIKE 'PROBLEM_REPORT%' THEN 'PUBLICATION'
                WHEN UPPER(target_type) IN ('FILE_POLICY', 'SYSTEM_CONFIG', 'CODE_LANGUAGE', 'SETTINGS')
                     OR UPPER(action) LIKE '%POLICY%'
                     OR UPPER(action) LIKE '%CONFIG%' THEN 'CONFIG'
                WHEN UPPER(target_type) IN ('CLASSROOM', 'CLASS_PRACTICE', 'LESSON', 'ANNOUNCEMENT',
                                            'ASSIGNMENT', 'ASSIGNMENT_PARTICIPATION', 'QUIZ')
                     OR classroom_id IS NOT NULL THEN 'CLASSROOM'
                WHEN UPPER(target_type) IN ('ACCOUNT', 'USER', 'PROFILE') THEN 'ACCOUNT'
                ELSE 'CONFIG'
            END
            """;

    private static final String UNIFIED_AUDIT_CTE = """
            WITH raw_events AS (
                SELECT
                    'audit-' || al.id::text AS id,
                    0 AS source_rank,
                    al.id AS raw_id,
                    al.outcome,
                    al.actor_id,
                    acc.username AS actor_username,
                    al.actor_role,
                    al.target_type,
                    al.target_id::text AS target_id,
                    al.classroom_id,
                    al.action,
                    al.before_state,
                    al.after_state,
                    al.reason,
                    al.correlation_id,
                    al.client_ip,
                    al.user_agent,
                    al.metadata::text AS metadata_json,
                    al.created_at
                FROM tbl_audit_log al
                LEFT JOIN tbl_account acc ON acc.id = al.actor_id
                WHERE NOT EXISTS (
                    SELECT 1 FROM tbl_account_audit_log legacy
                    WHERE al.correlation_id = 'account-audit:' || legacy.id::text
                )
                UNION ALL
                SELECT
                    'account-' || aal.id::text AS id,
                    1 AS source_rank,
                    aal.id AS raw_id,
                    'SUCCESS' AS outcome,
                    aal.actor_id,
                    acc.username AS actor_username,
                    COALESCE(acc.role, 'SYSTEM') AS actor_role,
                    'ACCOUNT' AS target_type,
                    aal.target_id::text AS target_id,
                    NULL::uuid AS classroom_id,
                    aal.action,
                    NULL::text AS before_state,
                    NULL::text AS after_state,
                    aal.reason,
                    NULL::text AS correlation_id,
                    NULL::text AS client_ip,
                    NULL::text AS user_agent,
                    NULL::text AS metadata_json,
                    aal.created_at
                FROM tbl_account_audit_log aal
                LEFT JOIN tbl_account acc ON acc.id = aal.actor_id
            ),
            audit_events AS (
                SELECT
                    id,
                    source_rank,
                    raw_id,
                    CASE WHEN UPPER(outcome) = 'FAILED'
                           OR (UPPER(outcome) = 'SUCCESS' AND right(UPPER(action), 7) = '_FAILED')
                         THEN 'FAILURE' ELSE outcome END AS outcome,
                    actor_id,
                    actor_username,
                    actor_role,
                    target_type,
                    target_id,
                    classroom_id,
                    action,
                    """ + CATEGORY_CASE_SQL + """
                    AS category,
                    before_state,
                    after_state,
                    reason,
                    correlation_id,
                    client_ip,
                    user_agent,
                    metadata_json,
                    created_at
                FROM raw_events
            )
            """;

    private static final String SELECT_AUDIT_BY_ID_SQL = """
            SELECT
                'audit-' || al.id::text AS id,
                al.outcome,
                al.actor_id,
                acc.username AS actor_username,
                al.actor_role,
                al.target_type,
                al.target_id::text AS target_id,
                al.classroom_id,
                al.action,
                al.before_state,
                al.after_state,
                al.reason,
                al.correlation_id,
                al.client_ip,
                al.user_agent,
                al.metadata::text AS metadata_json,
                al.created_at
            FROM tbl_audit_log al
            LEFT JOIN tbl_account acc ON acc.id = al.actor_id
            WHERE al.id = :rawId
            """;

    private static final String SELECT_ACCOUNT_AUDIT_BY_ID_SQL = """
            SELECT
                'account-' || aal.id::text AS id,
                'SUCCESS' AS outcome,
                aal.actor_id,
                acc.username AS actor_username,
                COALESCE(acc.role, 'SYSTEM') AS actor_role,
                'ACCOUNT' AS target_type,
                aal.target_id::text AS target_id,
                NULL::uuid AS classroom_id,
                aal.action,
                NULL::text AS before_state,
                NULL::text AS after_state,
                aal.reason,
                NULL::text AS correlation_id,
                NULL::text AS client_ip,
                NULL::text AS user_agent,
                NULL::text AS metadata_json,
                aal.created_at
            FROM tbl_account_audit_log aal
            LEFT JOIN tbl_account acc ON acc.id = aal.actor_id
            WHERE aal.id = :rawId
            """;

    private final NamedParameterJdbcTemplate jdbc;
    private final AuditMetadataSanitizer sanitizer;

    public AuditLogQueryService(NamedParameterJdbcTemplate jdbc, ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.sanitizer = new AuditMetadataSanitizer(objectMapper);
    }

    public PageResponse<AuditLogView> search(AuditLogFilter filter, Pageable pageable) {
        AuditLogFilter effectiveFilter = filter == null
                ? new AuditLogFilter(null, null, null, null, null, null, null, null)
                : filter;
        Pageable normalizedPage = normalizePageable(pageable);

        if (effectiveFilter.from() != null
                && effectiveFilter.to() != null
                && effectiveFilter.from().isAfter(effectiveFilter.to())) {
            throw new ApiException(ErrorCode.INVALID_REQUEST, "'from' timestamp must not be after 'to' timestamp");
        }

        AuditCategory category = AuditCategory.parseOptional(effectiveFilter.category());
        AuditOutcome outcome = AuditOutcome.parseOptional(effectiveFilter.outcome());
        AuditActorRole actorRole = AuditActorRole.parseOptional(effectiveFilter.actorRole());

        var params = new MapSqlParameterSource();
        var conditions = new ArrayList<String>();

        if (effectiveFilter.q() != null && !effectiveFilter.q().isBlank()) {
            params.addValue("qPattern", "%" + escapeLike(effectiveFilter.q().trim().toLowerCase(Locale.ROOT)) + "%");
            conditions.add("""
                    (
                        LOWER(COALESCE(correlation_id, '')) LIKE :qPattern ESCAPE '\\'
                        OR LOWER(COALESCE(target_id, '')) LIKE :qPattern ESCAPE '\\'
                        OR LOWER(COALESCE(action, '')) LIKE :qPattern ESCAPE '\\'
                        OR LOWER(COALESCE(reason, '')) LIKE :qPattern ESCAPE '\\'
                        OR LOWER(COALESCE(actor_username, '')) LIKE :qPattern ESCAPE '\\'
                    )
                    """);
        }
        if (category != null) {
            params.addValue("category", category.name());
            conditions.add("category = :category");
        }
        if (effectiveFilter.action() != null && !effectiveFilter.action().isBlank()) {
            params.addValue("action", effectiveFilter.action().trim().toUpperCase(Locale.ROOT));
            conditions.add("UPPER(action) = :action");
        }
        if (outcome != null) {
            params.addValue("outcome", outcome.name());
            conditions.add("UPPER(outcome) = :outcome");
        }
        if (actorRole != null) {
            params.addValue("actorRole", actorRole.name());
            conditions.add("UPPER(actor_role) = :actorRole");
        }
        if (effectiveFilter.classroomId() != null) {
            params.addValue("classroomId", effectiveFilter.classroomId());
            conditions.add("classroom_id = :classroomId");
        }
        if (effectiveFilter.from() != null) {
            params.addValue("fromTime", Timestamp.from(effectiveFilter.from()));
            conditions.add("created_at >= :fromTime");
        }
        if (effectiveFilter.to() != null) {
            params.addValue("toTime", Timestamp.from(effectiveFilter.to()));
            conditions.add("created_at <= :toTime");
        }

        String whereClause = conditions.isEmpty() ? "" : " WHERE " + String.join(" AND ", conditions);

        Long totalCount = jdbc.queryForObject(
                UNIFIED_AUDIT_CTE + " SELECT COUNT(*) FROM audit_events" + whereClause,
                params,
                Long.class);
        long total = totalCount == null ? 0L : totalCount;

        if (total == 0L || normalizedPage.getOffset() >= total) {
            return PageResponse.fromPage(new PageImpl<>(List.of(), normalizedPage, total));
        }

        params.addValue("limit", normalizedPage.getPageSize());
        params.addValue("offset", normalizedPage.getOffset());

        String selectSql = UNIFIED_AUDIT_CTE
                + """
                 SELECT id, outcome, actor_id, actor_username, actor_role, target_type, target_id,
                        classroom_id, action, category, before_state, after_state, reason,
                        correlation_id, client_ip, user_agent, metadata_json, created_at
                 FROM audit_events
                """
                + whereClause
                + " ORDER BY created_at DESC, source_rank ASC, raw_id DESC LIMIT :limit OFFSET :offset";

        List<AuditLogView> items = jdbc.query(selectSql, params, (rs, rowNum) -> mapRow(rs, true));
        return PageResponse.fromPage(new PageImpl<>(items, normalizedPage, total));
    }

    public AuditLogView getById(String id) {
        ParsedAuditId parsed = parseAuditId(id);
        String sql = parsed.accountAudit() ? SELECT_ACCOUNT_AUDIT_BY_ID_SQL : SELECT_AUDIT_BY_ID_SQL;
        List<AuditLogView> rows = jdbc.query(
                sql,
                new MapSqlParameterSource("rawId", parsed.rawId()),
                (rs, rowNum) -> mapRow(rs, false));
        if (rows.isEmpty()) {
            throw new ResourceNotFoundException("Audit log", id);
        }
        return rows.get(0);
    }

    static ParsedAuditId parseAuditId(String rawId) {
        if (rawId == null || rawId.isBlank()) {
            throw new ResourceNotFoundException("Audit log", rawId);
        }
        String trimmed = rawId.trim();
        boolean accountAudit;
        String suffix;
        if (trimmed.startsWith(AUDIT_PREFIX)) {
            accountAudit = false;
            suffix = trimmed.substring(AUDIT_PREFIX.length());
        } else if (trimmed.startsWith(ACCOUNT_PREFIX)) {
            accountAudit = true;
            suffix = trimmed.substring(ACCOUNT_PREFIX.length());
        } else {
            throw new ResourceNotFoundException("Audit log", rawId);
        }
        if (suffix.isEmpty() || !suffix.chars().allMatch(Character::isDigit)) {
            throw new ResourceNotFoundException("Audit log", rawId);
        }
        try {
            long numericId = Long.parseLong(suffix);
            if (numericId <= 0L) {
                throw new ResourceNotFoundException("Audit log", rawId);
            }
            return new ParsedAuditId(accountAudit, numericId);
        } catch (NumberFormatException ex) {
            throw new ResourceNotFoundException("Audit log", rawId);
        }
    }

    private AuditLogView mapRow(ResultSet rs, boolean hasCategoryColumn) throws SQLException {
        UUID actorId = rs.getObject("actor_id", UUID.class);
        UUID classroomId = rs.getObject("classroom_id", UUID.class);
        String targetType = rs.getString("target_type");
        String action = rs.getString("action");
        String category = hasCategoryColumn
                ? rs.getString("category")
                : AuditCategory.derive(targetType, action, classroomId).name();
        return new AuditLogView(
                rs.getString("id"),
                AuditOutcome.normalize(rs.getString("outcome"), action),
                actorId,
                rs.getString("actor_username"),
                rs.getString("actor_role"),
                targetType,
                rs.getString("target_id"),
                classroomId,
                action,
                category,
                sanitizer.sanitizeStateText(rs.getString("before_state")),
                sanitizer.sanitizeStateText(rs.getString("after_state")),
                rs.getString("reason"),
                rs.getString("correlation_id"),
                rs.getString("client_ip"),
                rs.getString("user_agent"),
                sanitizer.parseAndSanitizeMetadata(rs.getString("metadata_json")),
                toInstant(rs.getTimestamp("created_at"))
        );
    }

    private static Pageable normalizePageable(Pageable pageable) {
        if (pageable == null || pageable.isUnpaged()) {
            return PageRequest.of(0, DEFAULT_PAGE_SIZE);
        }
        int page = Math.max(pageable.getPageNumber(), 0);
        int size = pageable.getPageSize() <= 0
                ? DEFAULT_PAGE_SIZE
                : Math.min(pageable.getPageSize(), MAX_PAGE_SIZE);
        return PageRequest.of(page, size);
    }

    private static String escapeLike(String value) {
        return value
                .replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_");
    }

    private static Instant toInstant(Timestamp value) {
        return value == null ? null : value.toInstant();
    }

    record ParsedAuditId(boolean accountAudit, long rawId) {
    }
}
