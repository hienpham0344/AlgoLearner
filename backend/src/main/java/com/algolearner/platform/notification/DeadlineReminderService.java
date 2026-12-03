package com.algolearner.platform.notification;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * FR-NOT-006 / BR-NOT-003: Assignment deadline reminders. The reminder instant is derived from the current deadline
 * at evaluation time, so a reminder that has not fired yet always follows the latest deadline and deadline changes
 * never produce notifications of their own. Each Student is reminded at most once per Assignment.
 */
@Service
@Profile("!mock")
@Transactional(readOnly = true)
public class DeadlineReminderService {
    public static final int DEFAULT_OFFSET_MINUTES = 1440;
    private static final ZoneId DISPLAY_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter DISPLAY = DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy").withZone(DISPLAY_ZONE);

    /** Active Students of an active Class with no official submission and no reminder yet. */
    private static final String PENDING_STUDENTS = """
            SELECT m.student_id FROM tbl_classroom_membership m
            JOIN tbl_account acc ON acc.id = m.student_id AND acc.status = 'ACTIVE'
            WHERE m.classroom_id = %1$s AND m.status = 'ACTIVE'
              AND NOT EXISTS (SELECT 1 FROM tbl_assignment_attempt t
                              WHERE t.assignment_id = %2$s AND t.student_id = m.student_id AND t.submitted_at IS NOT NULL)
              AND NOT EXISTS (SELECT 1 FROM tbl_notification n
                              WHERE n.recipient_id = m.student_id AND n.dedup_key = 'ASSIGNMENT_DEADLINE:' || CAST(%2$s AS text))
            """;
    private static final String DUE = """
            SELECT a.id FROM tbl_assignment a
            JOIN tbl_classroom c ON c.id = a.classroom_id AND c.status = 'ACTIVE'
            WHERE a.status = 'PUBLISHED' AND a.deadline IS NOT NULL AND a.deadline > :now
              AND a.deadline - make_interval(mins => COALESCE(a.reminder_offset_minutes, %d)) <= :now
              AND EXISTS (%s)
            ORDER BY a.deadline, a.id
            LIMIT :limit
            """.formatted(DEFAULT_OFFSET_MINUTES, PENDING_STUDENTS.formatted("a.classroom_id", "a.id"));

    private final NamedParameterJdbcTemplate jdbc;
    private final NotificationPublisher publisher;
    private final Clock clock;

    public DeadlineReminderService(NamedParameterJdbcTemplate jdbc, NotificationPublisher publisher, Clock clock) {
        this.jdbc = jdbc; this.publisher = publisher; this.clock = clock;
    }

    public List<UUID> dueAssignments(int limit) {
        return jdbc.queryForList(DUE, Map.of("now", Timestamp.from(clock.instant()), "limit", Math.max(1, Math.min(limit, 500))), UUID.class);
    }

    /** Re-validates the Assignment under the current clock and reminds every pending Student; idempotent. */
    @Transactional
    public int remind(UUID assignmentId) {
        var now = Timestamp.from(clock.instant());
        var rows = jdbc.queryForList("""
                SELECT a.id, a.classroom_id, a.title, a.deadline, c.name AS classroom_name FROM tbl_assignment a
                JOIN tbl_classroom c ON c.id = a.classroom_id AND c.status = 'ACTIVE'
                WHERE a.id = :id AND a.status = 'PUBLISHED' AND a.deadline IS NOT NULL AND a.deadline > :now
                  AND a.deadline - make_interval(mins => COALESCE(a.reminder_offset_minutes, %d)) <= :now
                """.formatted(DEFAULT_OFFSET_MINUTES), Map.of("id", assignmentId, "now", now));
        if (rows.isEmpty()) return 0;
        var row = rows.getFirst();
        var recipients = jdbc.queryForList(PENDING_STUDENTS.formatted(":classroom", "CAST(:id AS uuid)"), Map.of("classroom", row.get("classroom_id"), "id", assignmentId), UUID.class);
        UUID classroomId = (UUID) row.get("classroom_id");
        Instant deadline = ((Timestamp) row.get("deadline")).toInstant();
        return publisher.publish(new NotificationCommand(NotificationType.ASSIGNMENT_DEADLINE, NotificationTargetType.ASSIGNMENT,
                assignmentId, classroomId, "Sắp đến hạn nộp: " + row.get("title"),
                "Hạn nộp " + DISPLAY.format(deadline) + " (UTC+7) — " + row.get("classroom_name"),
                "/classrooms/" + classroomId + "/assignments/" + assignmentId,
                NotificationCommand.key(NotificationType.ASSIGNMENT_DEADLINE, assignmentId)), recipients);
    }
}
