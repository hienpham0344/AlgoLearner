package com.algolearner.platform.problem;

import com.algolearner.platform.notification.NotificationCommand;
import com.algolearner.platform.notification.NotificationPublisher;
import com.algolearner.platform.notification.NotificationTargetType;
import com.algolearner.platform.notification.NotificationType;

import lombok.RequiredArgsConstructor;

import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.UUID;

/** FR-NOT-004 AC-03/AC-04: only the Problem's author is notified, after the review decision is persisted. */
@Component
@Profile("!mock")
@RequiredArgsConstructor
public class ProblemReviewNotifier {
    private final NamedParameterJdbcTemplate jdbc;
    private final NotificationPublisher notifications;

    public void notifyAuthor(UUID authorId, UUID problemId, String outcome, String reason) {
        var row = jdbc.queryForMap("""
                SELECT p.current_revision_id, r.title FROM tbl_public_problem p
                LEFT JOIN tbl_problem_revision r ON r.id = p.current_revision_id WHERE p.id = :id
                """, Map.of("id", problemId));
        boolean approved = "APPROVED".equals(outcome);
        var type = NotificationType.PUBLIC_PROBLEM_REVIEW;
        String title = switch (outcome) {
            case "APPROVED" -> "Bài toán đóng góp đã được phê duyệt";
            case "CHANGES_REQUESTED" -> "Bài toán đóng góp cần chỉnh sửa";
            default -> "Bài toán đóng góp bị từ chối";
        };
        String message = "\"" + row.get("title") + "\"" + (approved || reason == null || reason.isBlank() ? "" : ": " + reason.strip());
        notifications.publish(new NotificationCommand(type, NotificationTargetType.PUBLIC_PROBLEM, problemId, null,
                title, message, "/teacher/problems/" + problemId,
                NotificationCommand.key(type, problemId, row.get("current_revision_id"), outcome)), authorId);
    }
}
