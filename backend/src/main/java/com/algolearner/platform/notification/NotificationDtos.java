package com.algolearner.platform.notification;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class NotificationDtos {
    private NotificationDtos() { }

    /**
     * Notification Center item. Field set is a superset of the former invitation-only view so existing clients keep
     * working; {@code status} is the live invitation status for invitations and the type otherwise.
     */
    @Schema(name = "NotificationView")
    public record NotificationView(
            UUID id,
            @Schema(description = "Event type", example = "ASSIGNMENT_PUBLISHED") String type,
            String title,
            String message,
            @Schema(description = "Deep-link target kind", example = "ASSIGNMENT") String targetType,
            UUID targetId,
            UUID classroomId,
            String classroomName,
            @Schema(description = "Application route; open via POST /notifications/{id}/open to re-check access")
            String actionUrl,
            boolean read,
            @Schema(example = "2026-12-01T03:00:00Z") Instant createdAt,
            Instant readAt,
            UUID invitationId,
            @Schema(description = "PENDING, ACCEPTED, DECLINED, REVOKED or EXPIRED; null for non-invitations")
            String invitationStatus,
            Instant expiresAt,
            @Schema(description = "Actions the recipient may take now, e.g. [ACCEPT, DECLINE]") List<String> actions,
            @Deprecated @Schema(deprecated = true, description = "Use invitationStatus/type") String status) { }

    public record UnreadCount(long count) { }

    public record ReadAllResult(int updated) { }

    @Schema(description = "Result of opening a Notification's deep link; access is evaluated at request time")
    public record OpenResult(UUID notificationId, String targetType, UUID targetId, boolean accessible,
                             @Schema(description = "Route to navigate to; null when access is denied") String actionUrl,
                             @Schema(description = "TARGET_NOT_FOUND or ACCESS_DENIED when not accessible") String reason,
                             Instant readAt) { }
    public record InvitationNotificationView(UUID id, UUID invitationId, UUID classroomId,
            String classroomName, String status, Instant expiresAt, Instant createdAt, Instant readAt,
            String type, String title, String message, String targetType, UUID targetId, String actionUrl) { }

    public record MarkAllReadResponse(int updatedCount) { }

    public record UnreadCountResponse(long unreadCount) { }
}
