package com.algolearner.platform.notification;

import com.algolearner.platform.audit.diagnostic.SystemDiagnosticLogService;
import com.algolearner.platform.audit.diagnostic.SystemLogItem.Level;
import static com.algolearner.platform.audit.diagnostic.SystemLogItem.Service.SCHEDULER;
import java.util.List;
import java.util.UUID;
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
    private final SystemDiagnosticLogService diagnostics;

    public NotificationScheduler(DeadlineReminderService reminders, NotificationService notifications,
                                 SystemDiagnosticLogService diagnostics) {
        this.reminders = reminders;
        this.notifications = notifications;
        this.diagnostics = diagnostics;
    }

    @Scheduled(fixedDelayString = "${app.notification.reminder-poll-ms:60000}", initialDelayString = "${app.notification.reminder-initial-delay-ms:30000}")
    public void sendDeadlineReminders() {
        List<UUID> due;
        try {
            due = reminders.dueAssignments(BATCH_SIZE);
        } catch (RuntimeException failure) {
            log.warn("Could not find due assignments ({})", failure.getClass().getSimpleName());
            diagnostics.record(Level.ERROR, SCHEDULER, "NOTIFICATION_DEADLINE_SCAN_FAILED", "Deadline reminder scan failed");
            return;
        }
        for (var assignmentId : due) {
            try {
                int count = reminders.remind(assignmentId);
                if (count > 0) diagnostics.record(Level.INFO, SCHEDULER, "NOTIFICATION_DEADLINE_REMINDERS_SENT",
                        "Deadline reminders sent: " + count, assignmentId.toString());
            } catch (RuntimeException failure) {
                diagnostics.record(Level.ERROR, SCHEDULER, "NOTIFICATION_DEADLINE_REMINDERS_FAILED",
                        "Deadline reminders failed", assignmentId.toString());
                log.warn("Could not send deadline reminders for assignment {} ({}); the next poll will retry",
                        assignmentId, failure.getClass().getSimpleName());
            }
        }
    }

    @Scheduled(cron = "${app.notification.retention-cron:0 30 19 * * *}", zone = "UTC")
    public void applyRetention() {
        try {
            var result = notifications.applyRetention();
            if (result.softDeleted() + result.hardDeleted() > 0) {
                log.info("Notification retention: {} soft-deleted, {} hard-deleted", result.softDeleted(), result.hardDeleted());
                diagnostics.record(Level.INFO, SCHEDULER, "NOTIFICATION_RETENTION_APPLIED",
                        "Notifications removed: " + result.softDeleted() + " soft-deleted, " + result.hardDeleted() + " hard-deleted");
            }
        } catch (RuntimeException failure) {
            diagnostics.record(Level.ERROR, SCHEDULER, "NOTIFICATION_RETENTION_FAILED", "Notification retention failed");
            log.warn("Notification retention failed ({}); it will run again on the next schedule", failure.getClass().getSimpleName());
        }
    }
}
