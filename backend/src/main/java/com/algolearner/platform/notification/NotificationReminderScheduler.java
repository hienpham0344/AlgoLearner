package com.algolearner.platform.notification;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.IntSupplier;
import com.algolearner.platform.audit.diagnostic.SystemDiagnosticLogService;
import com.algolearner.platform.audit.diagnostic.SystemLogItem.Level;
import static com.algolearner.platform.audit.diagnostic.SystemLogItem.Service.SCHEDULER;
import org.springframework.beans.factory.annotation.Autowired;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@Profile("!mock & !test")
@RequiredArgsConstructor
public class NotificationReminderScheduler {
    static final ZoneId STREAK_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    static final LocalTime STREAK_REMINDER_START = LocalTime.of(19, 0);
    private static final Duration DEADLINE_WINDOW = Duration.ofHours(24);
    private static final int MAX_TITLE_LENGTH = 255;

    private final NamedParameterJdbcTemplate jdbc;
    private final NotificationService notifications;
    private final Clock clock;
    private SystemDiagnosticLogService diagnostics;

    @Autowired(required = false)
    void useDiagnostics(SystemDiagnosticLogService diagnostics) {
        this.diagnostics = diagnostics;
    }

    @Scheduled(fixedDelayString = "${app.notification.reminder-poll-ms:300000}")
    public void runScheduledReminders() {
        // Assignment deadline reminders are owned by DeadlineReminderService (per-assignment offset, FR-NOT-006).
        runSafely("quiz-deadline", this::sendUpcomingQuizDeadlineReminders);
        runSafely("daily-streak", this::sendDailyStreakReminders);
    }

    public int sendUpcomingAssignmentDeadlineReminders() {
        Instant now = clock.instant();
        Instant horizon = now.plus(DEADLINE_WINDOW);
        List<AssignmentDeadlineCandidate> candidates = jdbc.query("""
                SELECT a.id AS assignment_id,
                       a.classroom_id,
                       c.name AS classroom_name,
                       a.title AS assignment_title,
                       a.deadline,
                       m.student_id
                FROM tbl_assignment a
                JOIN tbl_classroom c ON c.id = a.classroom_id
                JOIN tbl_classroom_membership m ON m.classroom_id = c.id
                JOIN tbl_account acc ON acc.id = m.student_id
                WHERE c.status = 'ACTIVE'
                  AND a.status = 'PUBLISHED'
                  AND a.deadline IS NOT NULL
                  AND a.deadline > :now
                  AND a.deadline <= :horizon
                  AND m.status = 'ACTIVE'
                  AND acc.role = 'STUDENT'
                  AND acc.status = 'ACTIVE'
                  AND NOT EXISTS (
                      SELECT 1
                      FROM tbl_assignment_attempt att
                      WHERE att.assignment_id = a.id
                        AND att.student_id = m.student_id
                        AND (att.status IN ('SUBMITTED', 'GRADED') OR att.submitted_at IS NOT NULL)
                  )
                ORDER BY a.deadline ASC, a.id ASC, m.student_id ASC
                """,
                Map.of("now", Timestamp.from(now), "horizon", Timestamp.from(horizon)),
                (rs, rowNum) -> new AssignmentDeadlineCandidate(
                        rs.getObject("assignment_id", UUID.class),
                        rs.getObject("classroom_id", UUID.class),
                        rs.getString("classroom_name"),
                        rs.getString("assignment_title"),
                        rs.getTimestamp("deadline").toInstant(),
                        rs.getObject("student_id", UUID.class)));

        int inserted = 0;
        for (var candidate : candidates) {
            String dedupeKey = "ASSIGNMENT_DEADLINE:" + candidate.assignmentId() + ":24h";
            String linkUrl = "/classrooms/" + candidate.classroomId() + "/assignments/" + candidate.assignmentId();
            String title = truncate("Assignment due soon: " + candidate.assignmentTitle());
            String message = "Assignment \"" + candidate.assignmentTitle() + "\" in " + candidate.classroomName()
                    + " is due within 24 hours (" + candidate.deadline() + ").";
            if (notifications.insertReminderIfAbsent(
                    candidate.studentId(),
                    "ASSIGNMENT_DEADLINE",
                    title,
                    message,
                    linkUrl,
                    candidate.assignmentId(),
                    dedupeKey)) {
                inserted++;
            }
        }
        return inserted;
    }

    public int sendUpcomingQuizDeadlineReminders() {
        Instant now = clock.instant();
        Instant horizon = now.plus(DEADLINE_WINDOW);
        List<QuizDeadlineCandidate> candidates = jdbc.query("""
                SELECT q.id AS quiz_id,
                       q.classroom_id,
                       c.name AS classroom_name,
                       q.title AS quiz_title,
                       q.closes_at,
                       m.student_id
                FROM tbl_quiz q
                JOIN tbl_classroom c ON c.id = q.classroom_id
                JOIN tbl_classroom_membership m ON m.classroom_id = c.id
                JOIN tbl_account acc ON acc.id = m.student_id
                WHERE c.status = 'ACTIVE'
                  AND q.status = 'PUBLISHED'
                  AND q.closes_at IS NOT NULL
                  AND q.closes_at > :now
                  AND q.closes_at <= :horizon
                  AND m.status = 'ACTIVE'
                  AND acc.role = 'STUDENT'
                  AND acc.status = 'ACTIVE'
                  AND NOT EXISTS (
                      SELECT 1
                      FROM tbl_quiz_attempt qa
                      WHERE qa.quiz_id = q.id
                        AND qa.student_id = m.student_id
                        AND (qa.status = 'SUBMITTED' OR qa.submitted_at IS NOT NULL)
                  )
                ORDER BY q.closes_at ASC, q.id ASC, m.student_id ASC
                """,
                Map.of("now", Timestamp.from(now), "horizon", Timestamp.from(horizon)),
                (rs, rowNum) -> new QuizDeadlineCandidate(
                        rs.getObject("quiz_id", UUID.class),
                        rs.getObject("classroom_id", UUID.class),
                        rs.getString("classroom_name"),
                        rs.getString("quiz_title"),
                        rs.getTimestamp("closes_at").toInstant(),
                        rs.getObject("student_id", UUID.class)));

        int inserted = 0;
        for (var candidate : candidates) {
            String dedupeKey = "QUIZ_DEADLINE:" + candidate.quizId() + ":24h";
            String linkUrl = "/classrooms/" + candidate.classroomId() + "/quizzes/" + candidate.quizId();
            String title = truncate("Quiz due soon: " + candidate.quizTitle());
            String message = "Quiz \"" + candidate.quizTitle() + "\" in " + candidate.classroomName()
                    + " closes within 24 hours (" + candidate.closesAt() + ").";
            if (notifications.insertQuizReminderIfAbsent(
                    candidate.studentId(),
                    title,
                    message,
                    linkUrl,
                    candidate.classroomId(),
                    candidate.quizId(),
                    dedupeKey)) {
                inserted++;
            }
        }
        return inserted;
    }

    public int sendDailyStreakReminders() {
        Instant now = clock.instant();
        ZonedDateTime localNow = now.atZone(STREAK_ZONE);
        if (localNow.toLocalTime().isBefore(STREAK_REMINDER_START)) {
            return 0;
        }
        LocalDate today = localNow.toLocalDate();
        Instant yesterdayStart = today.minusDays(1).atStartOfDay(STREAK_ZONE).toInstant();
        Instant todayStart = today.atStartOfDay(STREAK_ZONE).toInstant();

        List<UUID> studentIds = jdbc.query("""
                SELECT acc.id
                FROM tbl_account acc
                WHERE acc.role = 'STUDENT'
                  AND acc.status = 'ACTIVE'
                  AND EXISTS (
                      SELECT 1
                      FROM vw_public_submission_outcome v
                      WHERE v.owner_id = acc.id
                        AND v.status = 'ACCEPTED'
                        AND v.created_at >= :yesterdayStart
                        AND v.created_at < :todayStart
                  )
                  AND NOT EXISTS (
                      SELECT 1
                      FROM vw_public_submission_outcome v
                      WHERE v.owner_id = acc.id
                        AND v.status = 'ACCEPTED'
                        AND v.created_at >= :todayStart
                        AND v.created_at <= :now
                  )
                ORDER BY acc.id ASC
                """,
                Map.of(
                        "yesterdayStart", Timestamp.from(yesterdayStart),
                        "todayStart", Timestamp.from(todayStart),
                        "now", Timestamp.from(now)),
                (rs, rowNum) -> rs.getObject("id", UUID.class));

        String dedupeKey = "STREAK_REMINDER:" + today.format(DateTimeFormatter.ISO_LOCAL_DATE);
        int inserted = 0;
        for (UUID studentId : studentIds) {
            if (notifications.insertReminderIfAbsent(
                    studentId,
                    "STREAK_REMINDER",
                    "Keep your coding streak alive",
                    "You solved a public practice problem yesterday. Complete one today before midnight (UTC+7) to keep your streak going.",
                    "/practice?scope=public",
                    null,
                    dedupeKey)) {
                inserted++;
            }
        }
        return inserted;
    }

    private void runSafely(String jobName, IntSupplier job) {
        try {
            int count = job.getAsInt();
            if (count > 0 && diagnostics != null)
                diagnostics.record(Level.INFO, SCHEDULER, "NOTIFICATION_REMINDERS_SENT", jobName + ": " + count);
        } catch (RuntimeException failure) {
            log.error("NOTIFICATION_REMINDER_FAILED job={} exception={}", jobName, failure.getClass().getSimpleName());
            if (diagnostics != null) diagnostics.record(Level.ERROR, SCHEDULER, "NOTIFICATION_REMINDER_FAILED",
                    "Notification reminder job failed: " + jobName);
        }
    }

    private static String truncate(String value) {
        if (value == null || value.length() <= MAX_TITLE_LENGTH) {
            return value;
        }
        return value.substring(0, MAX_TITLE_LENGTH);
    }

    record AssignmentDeadlineCandidate(
            UUID assignmentId,
            UUID classroomId,
            String classroomName,
            String assignmentTitle,
            Instant deadline,
            UUID studentId) { }

    record QuizDeadlineCandidate(
            UUID quizId,
            UUID classroomId,
            String classroomName,
            String quizTitle,
            Instant closesAt,
            UUID studentId) { }
}
