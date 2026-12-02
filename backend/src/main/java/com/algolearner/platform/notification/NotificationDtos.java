package com.algolearner.platform.notification;

import java.time.Instant;
import java.util.UUID;

public final class NotificationDtos {
    private NotificationDtos() { }

    public record InvitationNotificationView(UUID id, UUID invitationId, UUID classroomId,
            String classroomName, String status, Instant expiresAt, Instant createdAt, Instant readAt,
            String type, String title, String message, String targetType, UUID targetId, String actionUrl) { }

    public record MarkAllReadResponse(int updatedCount) { }

    public record UnreadCountResponse(long unreadCount) { }
}
