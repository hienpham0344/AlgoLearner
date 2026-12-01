package com.algolearner.platform.report;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/** Read-only JDBC queries aggregating canonical classroom records for SRS 4.15 Admin Class Analytics. */
@Repository
@Profile("!mock")
@Transactional(readOnly = true)
class AdminReportRepository {
    private final NamedParameterJdbcTemplate jdbc;

    AdminReportRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    Optional<ClassroomSummary> findClassroom(UUID classroomId) {
        List<ClassroomSummary> rows = jdbc.query("""
                SELECT c.id, c.name, c.class_code,
                       COALESCE(NULLIF(TRIM(owner.full_name), ''), owner.username) AS teacher_name
                FROM tbl_classroom c
                JOIN tbl_account owner ON owner.id = c.owner_id
                WHERE c.id = :classroomId
                """,
                new MapSqlParameterSource("classroomId", classroomId),
                (rs, rowNum) -> new ClassroomSummary(
                        rs.getObject("id", UUID.class),
                        rs.getString("name"),
                        rs.getString("class_code"),
                        rs.getString("teacher_name")
                ));
        return rows.stream().findFirst();
    }

    List<StudentSummary> findActiveStudents(UUID classroomId) {
        return jdbc.query("""
                SELECT a.id AS student_id, a.username,
                       COALESCE(NULLIF(TRIM(a.full_name), ''), a.username) AS full_name
                FROM tbl_classroom_membership m
                JOIN tbl_account a ON a.id = m.student_id
                WHERE m.classroom_id = :classroomId AND m.status = 'ACTIVE'
                ORDER BY a.username ASC, a.id ASC
                """,
                new MapSqlParameterSource("classroomId", classroomId),
                (rs, rowNum) -> new StudentSummary(
                        rs.getObject("student_id", UUID.class),
                        rs.getString("username"),
                        rs.getString("full_name")
                ));
    }

    List<LessonItem> findPublishedLessons(UUID classroomId) {
        return jdbc.query("""
                SELECT l.id, l.title
                FROM tbl_lesson l
                WHERE l.classroom_id = :classroomId AND l.status = 'PUBLISHED'
                ORDER BY l.display_order ASC, l.created_at ASC, l.id ASC
                """,
                new MapSqlParameterSource("classroomId", classroomId),
                (rs, rowNum) -> new LessonItem(
                        rs.getObject("id", UUID.class),
                        rs.getString("title")
                ));
    }

    List<ItemCompletion> findLessonCompletions(UUID classroomId) {
        return jdbc.query("""
                SELECT lc.lesson_id AS item_id, lc.student_id
                FROM tbl_lesson_completion lc
                JOIN tbl_lesson l ON l.id = lc.lesson_id
                JOIN tbl_classroom_membership m ON m.classroom_id = l.classroom_id
                     AND m.student_id = lc.student_id AND m.status = 'ACTIVE'
                WHERE l.classroom_id = :classroomId AND l.status = 'PUBLISHED' AND lc.is_completed = TRUE
                """,
                new MapSqlParameterSource("classroomId", classroomId),
                (rs, rowNum) -> new ItemCompletion(
                        rs.getObject("item_id", UUID.class),
                        rs.getObject("student_id", UUID.class)
                ));
    }

    List<AssignmentItem> findActiveAssignments(UUID classroomId) {
        return jdbc.query("""
                SELECT a.id, a.title, (a.type = 'GRADED') AS graded, a.scoring_policy, a.deadline,
                       COALESCE((SELECT SUM(q.points) FROM tbl_assignment_question q WHERE q.assignment_id = a.id), 0) AS question_points
                FROM tbl_assignment a
                WHERE a.classroom_id = :classroomId AND a.status IN ('PUBLISHED', 'CLOSED')
                ORDER BY a.deadline ASC NULLS LAST, a.created_at ASC, a.id ASC
                """,
                new MapSqlParameterSource("classroomId", classroomId),
                (rs, rowNum) -> new AssignmentItem(
                        rs.getObject("id", UUID.class),
                        rs.getString("title"),
                        rs.getBoolean("graded"),
                        rs.getString("scoring_policy"),
                        toInstant(rs.getTimestamp("deadline")),
                        rs.getBigDecimal("question_points")
                ));
    }

    List<AssignmentAttemptRecord> findAssignmentAttempts(UUID classroomId) {
        return jdbc.query("""
                SELECT a.id AS assignment_id, t.student_id, t.attempt_number, t.is_late,
                       CASE
                           WHEN e.id IS NOT NULL THEN e.final_score
                           WHEN t.current_evaluation_id IS NULL AND t.status = 'GRADED' THEN t.final_score
                       END AS earned,
                       CASE
                           WHEN t.snapshot_provenance = 'TRUSTED'
                                AND jsonb_typeof(t.revision_snapshot->'questions') = 'array'
                           THEN (SELECT COALESCE(SUM((q->>'points')::numeric), 0)
                                 FROM jsonb_array_elements(t.revision_snapshot->'questions') q)
                       END AS snapshot_possible
                FROM tbl_assignment a
                JOIN tbl_assignment_attempt t ON t.assignment_id = a.id
                JOIN tbl_classroom_membership m ON m.classroom_id = a.classroom_id
                     AND m.student_id = t.student_id AND m.status = 'ACTIVE'
                LEFT JOIN LATERAL (
                    SELECT ev.id, ev.final_score
                    FROM tbl_assignment_evaluation ev
                    WHERE ev.attempt_id = t.id AND ev.complete AND ev.final_score IS NOT NULL
                    ORDER BY ev.generation DESC
                    LIMIT 1
                ) e ON TRUE
                WHERE a.classroom_id = :classroomId
                  AND a.status IN ('PUBLISHED', 'CLOSED')
                  AND t.submitted_at IS NOT NULL
                  AND t.status IN ('SUBMITTED', 'GRADED')
                ORDER BY a.id ASC, t.student_id ASC, t.attempt_number DESC
                """,
                new MapSqlParameterSource("classroomId", classroomId),
                (rs, rowNum) -> new AssignmentAttemptRecord(
                        rs.getObject("assignment_id", UUID.class),
                        rs.getObject("student_id", UUID.class),
                        rs.getInt("attempt_number"),
                        rs.getBoolean("is_late"),
                        rs.getBigDecimal("earned"),
                        rs.getBigDecimal("snapshot_possible")
                ));
    }

    List<QuizItem> findActiveQuizzes(UUID classroomId) {
        return jdbc.query("""
                SELECT q.id, q.title, q.graded, q.closes_at
                FROM tbl_quiz q
                WHERE q.classroom_id = :classroomId AND q.status IN ('PUBLISHED', 'CLOSED')
                ORDER BY q.closes_at ASC NULLS LAST, q.created_at ASC, q.id ASC
                """,
                new MapSqlParameterSource("classroomId", classroomId),
                (rs, rowNum) -> new QuizItem(
                        rs.getObject("id", UUID.class),
                        rs.getString("title"),
                        rs.getBoolean("graded"),
                        toInstant(rs.getTimestamp("closes_at"))
                ));
    }

    List<QuizActivityRecord> findQuizActivities(UUID classroomId) {
        return jdbc.query("""
                SELECT q.id AS quiz_id, m.student_id,
                       COALESCE(qc.completed, FALSE) AS explicit_completed,
                       COALESCE(att.submitted_count, 0) AS submitted_count,
                       COALESCE(att.late_count, 0) AS late_count,
                       COALESCE(ovr.final_score, att.best_score) AS best_score_100
                FROM tbl_quiz q
                JOIN tbl_classroom_membership m ON m.classroom_id = q.classroom_id AND m.status = 'ACTIVE'
                LEFT JOIN tbl_quiz_completion qc ON qc.quiz_id = q.id AND qc.student_id = m.student_id
                LEFT JOIN LATERAL (
                    SELECT COUNT(*) AS submitted_count,
                           COUNT(*) FILTER (WHERE a.late) AS late_count,
                           MAX(a.score) AS best_score
                    FROM tbl_quiz_attempt a
                    WHERE a.quiz_id = q.id AND a.student_id = m.student_id AND a.status = 'SUBMITTED'
                ) att ON TRUE
                LEFT JOIN LATERAL (
                    SELECT g.final_score
                    FROM tbl_quiz_grade_override g
                    JOIN tbl_quiz_attempt a ON a.id = g.attempt_id
                         AND a.quiz_id = q.id AND a.student_id = m.student_id AND a.status = 'SUBMITTED'
                    WHERE g.quiz_id = q.id AND g.student_id = m.student_id
                    ORDER BY g.id DESC
                    LIMIT 1
                ) ovr ON q.graded
                WHERE q.classroom_id = :classroomId
                  AND q.status IN ('PUBLISHED', 'CLOSED')
                  AND (COALESCE(qc.completed, FALSE)
                       OR COALESCE(att.submitted_count, 0) > 0
                       OR ovr.final_score IS NOT NULL)
                """,
                new MapSqlParameterSource("classroomId", classroomId),
                (rs, rowNum) -> new QuizActivityRecord(
                        rs.getObject("quiz_id", UUID.class),
                        rs.getObject("student_id", UUID.class),
                        rs.getBoolean("explicit_completed"),
                        rs.getLong("submitted_count"),
                        rs.getLong("late_count"),
                        rs.getBigDecimal("best_score_100")
                ));
    }

    List<PracticeItem> findPublishedPractices(UUID classroomId) {
        return jdbc.query("""
                SELECT p.id, p.title
                FROM tbl_classroom_practice p
                WHERE p.classroom_id = :classroomId AND p.status = 'PUBLISHED'
                ORDER BY p.created_at ASC, p.id ASC
                """,
                new MapSqlParameterSource("classroomId", classroomId),
                (rs, rowNum) -> new PracticeItem(
                        rs.getObject("id", UUID.class),
                        rs.getString("title")
                ));
    }

    List<PracticeActivityRecord> findPracticeActivities(UUID classroomId) {
        return jdbc.query("""
                SELECT p.id AS practice_id, m.student_id,
                       (pc.student_id IS NOT NULL) AS completed,
                       COALESCE(sub.submission_count, 0) AS submission_count
                FROM tbl_classroom_practice p
                JOIN tbl_classroom_membership m ON m.classroom_id = p.classroom_id AND m.status = 'ACTIVE'
                LEFT JOIN tbl_practice_completion pc ON pc.practice_id = p.id AND pc.student_id = m.student_id
                LEFT JOIN LATERAL (
                    SELECT COUNT(*) AS submission_count
                    FROM tbl_practice_submission s
                    WHERE s.practice_id = p.id AND s.student_id = m.student_id
                ) sub ON TRUE
                WHERE p.classroom_id = :classroomId
                  AND p.status = 'PUBLISHED'
                  AND (pc.student_id IS NOT NULL OR COALESCE(sub.submission_count, 0) > 0)
                """,
                new MapSqlParameterSource("classroomId", classroomId),
                (rs, rowNum) -> new PracticeActivityRecord(
                        rs.getObject("practice_id", UUID.class),
                        rs.getObject("student_id", UUID.class),
                        rs.getBoolean("completed"),
                        rs.getLong("submission_count")
                ));
    }

    private static Instant toInstant(Timestamp value) {
        return value == null ? null : value.toInstant();
    }

    record ClassroomSummary(UUID classroomId, String name, String classCode, String teacherName) {
    }

    record StudentSummary(UUID studentId, String username, String fullName) {
    }

    record LessonItem(UUID id, String title) {
    }

    record ItemCompletion(UUID itemId, UUID studentId) {
    }

    record AssignmentItem(UUID id, String title, boolean graded, String scoringPolicy, Instant deadline,
                          BigDecimal questionPoints) {
    }

    record AssignmentAttemptRecord(UUID assignmentId, UUID studentId, int attemptNumber, boolean late,
                                   BigDecimal earned, BigDecimal snapshotPossible) {
    }

    record QuizItem(UUID id, String title, boolean graded, Instant closesAt) {
    }

    record QuizActivityRecord(UUID quizId, UUID studentId, boolean explicitCompleted,
                              long submittedCount, long lateCount, BigDecimal bestScore100) {
    }

    record PracticeItem(UUID id, String title) {
    }

    record PracticeActivityRecord(UUID practiceId, UUID studentId, boolean completed, long submissionCount) {
    }
}
