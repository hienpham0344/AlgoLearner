package com.algolearner.platform.report;

import com.algolearner.platform.practice.ClassPracticeResultSql;
import java.sql.Types;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
@Profile("!mock")
@RequiredArgsConstructor
@Transactional(readOnly = true)
class TeacherAnalyticsRepository {
    private static final String ITEMS = """
            WITH items AS (
                SELECT 'LESSON' AS kind, id FROM tbl_lesson
                WHERE classroom_id = :classroomId AND status = 'PUBLISHED'
                UNION ALL
                SELECT 'ASSIGNMENT', id FROM tbl_assignment
                WHERE classroom_id = :classroomId AND status IN ('PUBLISHED', 'CLOSED')
                UNION ALL
                SELECT 'QUIZ', id FROM tbl_quiz
                WHERE classroom_id = :classroomId AND status IN ('PUBLISHED', 'CLOSED')
                UNION ALL
                SELECT 'PRACTICE', id FROM tbl_classroom_practice
                WHERE classroom_id = :classroomId AND status = 'PUBLISHED'
                UNION ALL
                SELECT 'CLASS_PRACTICE', id FROM tbl_class_practice
                WHERE classroom_id = :classroomId AND status = 'PUBLISHED'
            )
            """;

    private final NamedParameterJdbcTemplate jdbc;

    long countItems(UUID classroomId) {
        return jdbc.queryForObject(ITEMS + "SELECT COUNT(*) FROM items",
                Map.of("classroomId", classroomId), Long.class);
    }

    Map<UUID, Activity> activity(UUID classroomId, AnalyticsFilter filter) {
        var parameters = new MapSqlParameterSource("classroomId", classroomId);
        addBoundary(parameters, "fromInclusive", filter.fromInclusive());
        addBoundary(parameters, "toExclusive", filter.toExclusive());
        return jdbc.query(ITEMS + """
                , events AS (
                    SELECT i.kind, i.id, c.student_id, TRUE AS completed,
                           NULL::timestamptz AS submitted_at, FALSE AS late
                    FROM items i JOIN tbl_lesson_completion c ON i.kind = 'LESSON' AND c.lesson_id = i.id
                    WHERE c.is_completed
                    UNION ALL
                    SELECT i.kind, i.id, a.student_id, TRUE, a.submitted_at, a.is_late
                    FROM items i JOIN tbl_assignment_attempt a ON i.kind = 'ASSIGNMENT' AND a.assignment_id = i.id
                    WHERE a.status IN ('SUBMITTED', 'GRADED') AND a.submitted_at IS NOT NULL
                    UNION ALL
                    SELECT i.kind, i.id, a.student_id, TRUE, a.submitted_at, a.late
                    FROM items i JOIN tbl_quiz_attempt a ON i.kind = 'QUIZ' AND a.quiz_id = i.id
                    WHERE a.status = 'SUBMITTED'
                    UNION ALL
                    SELECT i.kind, i.id, c.student_id, TRUE, NULL, FALSE
                    FROM items i JOIN tbl_quiz_completion c ON i.kind = 'QUIZ' AND c.quiz_id = i.id
                    WHERE c.completed
                    UNION ALL
                    SELECT i.kind, i.id, c.student_id, TRUE, NULL, FALSE
                    FROM items i JOIN tbl_practice_completion c ON i.kind = 'PRACTICE' AND c.practice_id = i.id
                    UNION ALL
                    SELECT i.kind, i.id, s.student_id, FALSE, s.submitted_at, FALSE
                    FROM items i JOIN tbl_practice_submission s ON i.kind = 'PRACTICE' AND s.practice_id = i.id
                    UNION ALL
                    SELECT i.kind, i.id, s.owner_id, COALESCE(latest.status = 'ACCEPTED', FALSE), s.created_at, FALSE
                    FROM items i JOIN tbl_submission s ON i.kind = 'CLASS_PRACTICE'
                         AND s.scope = 'CLASS_PRACTICE' AND s.resource_id = i.id
                """ + ClassPracticeResultSql.LATEST_TERMINAL_SUBMIT + """
                ), cohort_events AS (
                    SELECT e.*,
                           e.submitted_at IS NOT NULL
                               AND (CAST(:fromInclusive AS timestamptz) IS NULL OR e.submitted_at >= :fromInclusive)
                               AND (CAST(:toExclusive AS timestamptz) IS NULL OR e.submitted_at < :toExclusive) AS in_window
                    FROM events e
                    JOIN tbl_classroom_membership m ON m.classroom_id = :classroomId
                         AND m.student_id = e.student_id AND m.status = 'ACTIVE'
                )
                SELECT student_id,
                       COUNT(DISTINCT (kind, id)) FILTER (WHERE completed) AS completed_count,
                       COUNT(*) FILTER (WHERE in_window) AS submission_count,
                       COUNT(*) FILTER (WHERE in_window AND late) AS late_count
                FROM cohort_events
                GROUP BY student_id
                """, parameters, rs -> {
            Map<UUID, Activity> counts = new HashMap<>();
            while (rs.next()) {
                counts.put(rs.getObject("student_id", UUID.class), new Activity(
                        rs.getLong("completed_count"), rs.getLong("submission_count"), rs.getLong("late_count")));
            }
            return counts;
        });
    }

    private static void addBoundary(MapSqlParameterSource parameters, String name, Instant instant) {
        parameters.addValue(name, instant == null ? null : instant.atOffset(ZoneOffset.UTC), Types.TIMESTAMP_WITH_TIMEZONE);
    }

    record Activity(long completed, long submissions, long late) {
        static final Activity EMPTY = new Activity(0, 0, 0);
    }
}
