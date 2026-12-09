package com.algolearner.platform.notification;

import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Re-evaluates, at open time, whether the recipient may still reach a Notification's target (FR-NOT-007 deep link
 * rules). A Notification never grants access by itself: the target endpoints keep enforcing their own RBAC, this only
 * prevents the client from being routed to an object that no longer exists or is no longer accessible.
 */
@Component
@Profile("!mock")
public class NotificationTargetAccess {
    public enum Outcome { ACCESSIBLE, TARGET_NOT_FOUND, ACCESS_DENIED }

    private static final String CLASS_ACCESS = """
            EXISTS (SELECT 1 FROM tbl_classroom c WHERE c.id = %s AND (c.owner_id = :me OR EXISTS (
                SELECT 1 FROM tbl_classroom_membership m
                WHERE m.classroom_id = c.id AND m.student_id = :me AND m.status = 'ACTIVE')))
            """;

    private final NamedParameterJdbcTemplate jdbc;

    public NotificationTargetAccess(NamedParameterJdbcTemplate jdbc) { this.jdbc = jdbc; }

    public Outcome check(UUID accountId, NotificationTargetType type, UUID targetId) {
        if (type == NotificationTargetType.SYSTEM) return Outcome.ACCESSIBLE;
        if (targetId == null) return Outcome.TARGET_NOT_FOUND;
        String sql = switch (type) {
            case CLASS_INVITATION -> "SELECT (i.student_id = :me) FROM tbl_classroom_invitation i WHERE i.id = :id";
            case CLASSROOM -> "SELECT " + CLASS_ACCESS.formatted("c0.id") + " FROM tbl_classroom c0 WHERE c0.id = :id";
            case ANNOUNCEMENT -> "SELECT " + CLASS_ACCESS.formatted("a.classroom_id") + " FROM tbl_announcement a WHERE a.id = :id";
            case ASSIGNMENT -> "SELECT " + CLASS_ACCESS.formatted("s.classroom_id")
                    + " FROM tbl_assignment s WHERE s.id = :id AND s.status IN ('PUBLISHED','CLOSED')";
            case QUIZ -> "SELECT " + CLASS_ACCESS.formatted("q.classroom_id")
                    + " FROM tbl_quiz q WHERE q.id = :id AND q.status <> 'DRAFT'";
            case PUBLIC_COURSE -> """
                    SELECT (p.author_id = :me OR EXISTS (SELECT 1 FROM tbl_public_course_revision r
                        WHERE r.course_id = p.id AND r.author_id = :me))
                    FROM tbl_public_course p WHERE p.id = :id
                    """;
            case PUBLIC_PROBLEM -> "SELECT (p.author_id = :me OR p.status = 'PUBLISHED') FROM tbl_public_problem p WHERE p.id = :id";
            case SYSTEM -> throw new IllegalStateException();
        };
        var rows = jdbc.queryForList(sql, Map.of("me", accountId, "id", targetId), Boolean.class);
        if (rows.isEmpty()) return Outcome.TARGET_NOT_FOUND;
        return Boolean.TRUE.equals(rows.getFirst()) ? Outcome.ACCESSIBLE : Outcome.ACCESS_DENIED;
    }
}
