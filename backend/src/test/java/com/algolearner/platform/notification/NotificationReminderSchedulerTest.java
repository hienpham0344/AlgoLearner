package com.algolearner.platform.notification;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class NotificationReminderSchedulerTest {

    @Test
    void sendUpcomingAssignmentDeadlineRemindersQueries24hWindowAndDeduplicates() {
        var jdbc = mock(NamedParameterJdbcTemplate.class);
        var notifications = mock(NotificationService.class);
        Instant now = Instant.parse("2026-12-01T10:00:00Z");
        var scheduler = new NotificationReminderScheduler(jdbc, notifications, Clock.fixed(now, ZoneOffset.UTC));

        UUID assignmentId = UUID.randomUUID();
        UUID classroomId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        var candidate = new NotificationReminderScheduler.AssignmentDeadlineCandidate(
                assignmentId, classroomId, "DSA 101", "Dynamic Programming Lab",
                now.plus(Duration.ofHours(6)), studentId);

        when(jdbc.query(anyString(), anyMap(), any(RowMapper.class))).thenReturn(List.of(candidate));
        when(notifications.insertReminderIfAbsent(
                eq(studentId),
                eq("ASSIGNMENT_DEADLINE"),
                eq("Assignment due soon: Dynamic Programming Lab"),
                anyString(),
                eq("/classrooms/" + classroomId + "/assignments/" + assignmentId),
                eq(assignmentId),
                eq("ASSIGNMENT_DEADLINE:" + assignmentId + ":24h")))
                .thenReturn(true, false);

        int firstRun = scheduler.sendUpcomingAssignmentDeadlineReminders();
        int secondRun = scheduler.sendUpcomingAssignmentDeadlineReminders();

        assertThat(firstRun).isEqualTo(1);
        assertThat(secondRun).isEqualTo(0);

        var sqlCaptor = ArgumentCaptor.forClass(String.class);
        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, ?>> paramsCaptor = ArgumentCaptor.forClass(Map.class);
        verify(jdbc, times(2)).query(sqlCaptor.capture(), paramsCaptor.capture(), any(RowMapper.class));

        String sql = sqlCaptor.getValue();
        assertThat(sql)
                .contains("FROM tbl_assignment a")
                .contains("c.status = 'ACTIVE'")
                .contains("a.status = 'PUBLISHED'")
                .contains("a.deadline > :now")
                .contains("a.deadline <= :horizon")
                .contains("m.status = 'ACTIVE'")
                .contains("acc.role = 'STUDENT'")
                .contains("acc.status = 'ACTIVE'")
                .contains("NOT EXISTS")
                .contains("tbl_assignment_attempt");
        assertThat(paramsCaptor.getValue().get("now")).isEqualTo(Timestamp.from(now));
        assertThat(paramsCaptor.getValue().get("horizon")).isEqualTo(Timestamp.from(now.plus(Duration.ofHours(24))));
    }

    @Test
    void sendUpcomingQuizDeadlineRemindersUsesQuizLinkAndDedupeKey() {
        var jdbc = mock(NamedParameterJdbcTemplate.class);
        var notifications = mock(NotificationService.class);
        Instant now = Instant.parse("2026-12-01T10:00:00Z");
        var scheduler = new NotificationReminderScheduler(jdbc, notifications, Clock.fixed(now, ZoneOffset.UTC));

        UUID quizId = UUID.randomUUID();
        UUID classroomId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        var candidate = new NotificationReminderScheduler.QuizDeadlineCandidate(
                quizId, classroomId, "Algorithms", "Midterm Quiz",
                now.plus(Duration.ofHours(12)), studentId);

        when(jdbc.query(anyString(), anyMap(), any(RowMapper.class))).thenReturn(List.of(candidate));
        when(notifications.insertQuizReminderIfAbsent(
                eq(studentId),
                eq("Quiz due soon: Midterm Quiz"),
                anyString(),
                eq("/classrooms/" + classroomId + "/quizzes/" + quizId),
                eq(classroomId),
                eq(quizId),
                eq("QUIZ_DEADLINE:" + quizId + ":24h")))
                .thenReturn(true);

        int inserted = scheduler.sendUpcomingQuizDeadlineReminders();

        assertThat(inserted).isEqualTo(1);
        var sqlCaptor = ArgumentCaptor.forClass(String.class);
        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, ?>> paramsCaptor = ArgumentCaptor.forClass(Map.class);
        verify(jdbc).query(sqlCaptor.capture(), paramsCaptor.capture(), any(RowMapper.class));
        assertThat(sqlCaptor.getValue())
                .contains("FROM tbl_quiz q")
                .contains("q.status = 'PUBLISHED'")
                .contains("q.closes_at > :now")
                .contains("q.closes_at <= :horizon")
                .contains("tbl_quiz_attempt")
                .contains("qa.status = 'SUBMITTED'");
        assertThat(paramsCaptor.getValue().get("now")).isEqualTo(Timestamp.from(now));
        assertThat(paramsCaptor.getValue().get("horizon")).isEqualTo(Timestamp.from(now.plus(Duration.ofHours(24))));
    }

    @Test
    void sendDailyStreakRemindersSkipsBefore1900VietnamTime() {
        var jdbc = mock(NamedParameterJdbcTemplate.class);
        var notifications = mock(NotificationService.class);
        // 2026-12-01T11:59:59Z == 18:59:59 Asia/Ho_Chi_Minh (UTC+7)
        Instant beforeSevenPmVn = Instant.parse("2026-12-01T11:59:59Z");
        var scheduler = new NotificationReminderScheduler(jdbc, notifications, Clock.fixed(beforeSevenPmVn, ZoneOffset.UTC));

        int inserted = scheduler.sendDailyStreakReminders();

        assertThat(inserted).isEqualTo(0);
        verifyNoInteractions(jdbc, notifications);
    }

    @Test
    void sendDailyStreakRemindersRunsAtOrAfter1900VietnamTimeWithExactUtcBoundaries() {
        var jdbc = mock(NamedParameterJdbcTemplate.class);
        var notifications = mock(NotificationService.class);
        // 2026-12-01T12:00:00Z == 19:00:00 Asia/Ho_Chi_Minh (UTC+7)
        Instant sevenPmVn = Instant.parse("2026-12-01T12:00:00Z");
        var scheduler = new NotificationReminderScheduler(jdbc, notifications, Clock.fixed(sevenPmVn, ZoneOffset.UTC));

        UUID studentId = UUID.randomUUID();
        when(jdbc.query(anyString(), anyMap(), any(RowMapper.class))).thenReturn(List.of(studentId));
        when(notifications.insertReminderIfAbsent(
                eq(studentId),
                eq("STREAK_REMINDER"),
                anyString(),
                anyString(),
                eq("/practice?scope=public"),
                isNull(),
                eq("STREAK_REMINDER:2026-12-01")))
                .thenReturn(true);

        int inserted = scheduler.sendDailyStreakReminders();

        assertThat(inserted).isEqualTo(1);
        var sqlCaptor = ArgumentCaptor.forClass(String.class);
        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, ?>> paramsCaptor = ArgumentCaptor.forClass(Map.class);
        verify(jdbc).query(sqlCaptor.capture(), paramsCaptor.capture(), any(RowMapper.class));

        assertThat(sqlCaptor.getValue())
                .contains("vw_public_submission_outcome")
                .contains("v.status = 'ACCEPTED'")
                .contains("v.created_at >= :yesterdayStart")
                .contains("v.created_at < :todayStart")
                .contains("v.created_at >= :todayStart")
                .contains("v.created_at <= :now");
        // Yesterday 2026-11-30 00:00+07 = 2026-11-29T17:00:00Z; Today 2026-12-01 00:00+07 = 2026-11-30T17:00:00Z
        assertThat(paramsCaptor.getValue().get("yesterdayStart"))
                .isEqualTo(Timestamp.from(Instant.parse("2026-11-29T17:00:00Z")));
        assertThat(paramsCaptor.getValue().get("todayStart"))
                .isEqualTo(Timestamp.from(Instant.parse("2026-11-30T17:00:00Z")));
        assertThat(paramsCaptor.getValue().get("now"))
                .isEqualTo(Timestamp.from(sevenPmVn));
    }

    @Test
    void runScheduledRemindersIsolatesFailuresAcrossJobs() {
        var jdbc = mock(NamedParameterJdbcTemplate.class);
        var notifications = mock(NotificationService.class);
        Instant sevenPmVn = Instant.parse("2026-12-01T12:00:00Z");
        var scheduler = new NotificationReminderScheduler(jdbc, notifications, Clock.fixed(sevenPmVn, ZoneOffset.UTC));

        UUID studentId = UUID.randomUUID();
        when(jdbc.query(anyString(), anyMap(), any(RowMapper.class)))
                .thenThrow(new RuntimeException("transient DB error"))
                .thenReturn(List.of(studentId));
        when(notifications.insertReminderIfAbsent(eq(studentId), eq("STREAK_REMINDER"),
                anyString(), anyString(), eq("/practice?scope=public"), isNull(), eq("STREAK_REMINDER:2026-12-01")))
                .thenReturn(true);

        scheduler.runScheduledReminders();

        // quiz-deadline + daily-streak; assignment deadlines are owned by DeadlineReminderService.
        verify(jdbc, times(2)).query(anyString(), anyMap(), any(RowMapper.class));
        verify(notifications).insertReminderIfAbsent(eq(studentId), eq("STREAK_REMINDER"),
                anyString(), anyString(), eq("/practice?scope=public"), isNull(), eq("STREAK_REMINDER:2026-12-01"));
    }

    @Test
    void flywayMigrationPreservesExistingNotificationTypesAndAddsDedupeIndexes() throws Exception {
        Path migration = Path.of("src/main/resources/db/migration/V202612010001__notification_reminders_and_dedupe.sql");
        if (!Files.exists(migration)) {
            migration = Path.of("backend/src/main/resources/db/migration/V202612010001__notification_reminders_and_dedupe.sql");
        }
        String sql = Files.readString(migration);
        for (String expected : List.of(
                "'CLASS_INVITATION'", "'ANNOUNCEMENT'", "'ASSIGNMENT_PUBLISHED'", "'ASSIGNMENT_REJUDGE'",
                "'ASSIGNMENT_DEADLINE'", "'QUIZ_DEADLINE'", "'STREAK_REMINDER'", "'SYSTEM'",
                "'PUBLIC_COURSE_REVIEW'", "'GRADEBOOK_FINAL_CHANGED'", "'PUBLIC_PROBLEM_REVIEW'",
                "dedupe_key VARCHAR(128)",
                "uq_notification_recipient_dedupe",
                "WHERE dedupe_key IS NOT NULL",
                "idx_notification_recipient_unread",
                "WHERE read_at IS NULL")) {
            assertThat(sql).contains(expected);
        }
        long openParens = sql.chars().filter(c -> c == '(').count();
        long closeParens = sql.chars().filter(c -> c == ')').count();
        assertThat(openParens).isEqualTo(closeParens);
    }
}
