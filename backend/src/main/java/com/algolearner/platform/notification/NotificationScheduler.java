package com.algolearner.platform.notification;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Background jobs of module 4.13; each unit of work runs in its own transaction and failures are retried next poll. */
@Component
@Profile("!mock & !test")
public class NotificationScheduler {
    private static final Logger log = LoggerFactory.getLogger(NotificationScheduler.class);
    private static final int BATCH_SIZE = 100;

    private final DeadlineReminderService reminders;
    private final NotificationService notifications;

    public NotificationScheduler(DeadlineReminderService reminders, NotificationService notifications) {
        this.reminders = reminders; this.notifications = notifications;
    }

    @Scheduled(fixedDelayString = "${app.notification.reminder-poll-ms:60000}", initialDelayString = "${app.notification.reminder-initial-delay-ms:30000}")
    public void sendDeadlineReminders() {
        for (var assignmentId : reminders.dueAssignments(BATCH_SIZE)) {
            try { reminders.remind(assignmentId); }
            catch (RuntimeException failure) {
                log.warn("Could not send deadline reminders for assignment {} ({}); the next poll will retry",
                        assignmentId, failure.getClass().getSimpleName());
            }
        }
    }

    @Scheduled(cron = "${app.notification.retention-cron:0 30 19 * * *}", zone = "UTC")
    public void applyRetention() {
        try {
            var result = notifications.applyRetention();
            if (result.softDeleted() + result.hardDeleted() > 0)
                log.info("Notification retention: {} soft-deleted, {} hard-deleted", result.softDeleted(), result.hardDeleted());
        } catch (RuntimeException failure) {
            log.warn("Notification retention failed ({}); it will run again on the next schedule", failure.getClass().getSimpleName());
        }
    }
}
