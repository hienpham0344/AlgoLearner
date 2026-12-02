package com.algolearner.platform.notification;

import com.algolearner.platform.common.dto.ApiResponse;
import com.algolearner.platform.common.dto.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** SRS 4.13 Notification Center. No preferences, push or manual delete endpoints in the MVP (FR-NOT-001/007). */
@RestController
@Profile("!mock")
@RequestMapping("/api/v1/notifications")
@Tag(name = "Notifications", description = "In-app Notification Center (SRS 4.13)")
@SecurityRequirement(name = "bearerAuth")
public class NotificationController {
    private final NotificationService service;

    public NotificationController(NotificationService service) { this.service = service; }

    @GetMapping
    @Operation(summary = "List the current account's notifications within the 90-day retention window, newest first")
    public PageResponse<NotificationDtos.NotificationView> list(Authentication auth,
            @Parameter(description = "Only unread notifications") @RequestParam(defaultValue = "false") boolean unreadOnly,
            @Parameter(description = "Filter by event type") @RequestParam(required = false) NotificationType type,
    @Operation(summary = "List the current Student or Teacher's notifications")
    public PageResponse<NotificationDtos.InvitationNotificationView> list(Authentication auth,
            @PageableDefault(size = 20, sort = "createdAt", direction = Sort.Direction.DESC) Pageable pageable) {
        return service.list(actor(auth), unreadOnly, type, pageable);
    }

    @GetMapping("/unread-count")
    @Operation(summary = "Count the current account's unread notifications")
    public ApiResponse<NotificationDtos.UnreadCount> unreadCount(Authentication auth) {
        return ApiResponse.success(service.unreadCount(actor(auth)));
    }

    @GetMapping("/unread-count")
    @Operation(summary = "Get the current Student or Teacher's unread notification count")
    public ApiResponse<NotificationDtos.UnreadCountResponse> unreadCount(Authentication auth) {
        return ApiResponse.success(service.unreadCount(UUID.fromString(auth.getName())));
    }

    @PostMapping("/{notificationId}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Mark one of the current account's notifications as read (idempotent)")
    @Operation(summary = "Mark one of the current Student or Teacher's notifications as read")
    public void markRead(Authentication auth, @PathVariable UUID notificationId) {
        service.markRead(actor(auth), notificationId);
    }

    @PostMapping("/read-all")
    @Operation(summary = "Mark all current notifications of the current account as read")
    public ApiResponse<NotificationDtos.ReadAllResult> markAllRead(Authentication auth) {
        return ApiResponse.success(service.markAllRead(actor(auth)));
    }

    @PostMapping("/{notificationId}/open")
    @Operation(summary = "Mark as read and re-check access to the deep-link target before navigating")
    public ApiResponse<NotificationDtos.OpenResult> open(Authentication auth, @PathVariable UUID notificationId) {
        return ApiResponse.success(service.open(actor(auth), notificationId));
    }

    private static UUID actor(Authentication auth) { return UUID.fromString(auth.getName()); }
    @Operation(summary = "Mark all unread notifications for the current Student or Teacher as read")
    public ApiResponse<NotificationDtos.MarkAllReadResponse> markAllRead(Authentication auth) {
        return ApiResponse.success(service.markAllRead(UUID.fromString(auth.getName())));
    }
}
