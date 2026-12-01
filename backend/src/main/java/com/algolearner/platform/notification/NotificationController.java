package com.algolearner.platform.notification;

import com.algolearner.platform.common.dto.ApiResponse;
import com.algolearner.platform.common.dto.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Profile("!mock")
@RequestMapping("/api/v1/notifications")
@Tag(name = "Notifications", description = "In-app notifications")
@SecurityRequirement(name = "bearerAuth")
public class NotificationController {
    private final NotificationService service;

    public NotificationController(NotificationService service) { this.service = service; }

    @GetMapping
    @Operation(summary = "List the current Student or Teacher's notifications")
    public PageResponse<NotificationDtos.InvitationNotificationView> list(Authentication auth,
            @PageableDefault(size = 20, sort = "createdAt", direction = Sort.Direction.DESC) Pageable pageable) {
        return service.myInvitations(UUID.fromString(auth.getName()), pageable);
    }

    @GetMapping("/unread-count")
    @Operation(summary = "Get the current Student or Teacher's unread notification count")
    public ApiResponse<NotificationDtos.UnreadCountResponse> unreadCount(Authentication auth) {
        return ApiResponse.success(service.unreadCount(UUID.fromString(auth.getName())));
    }

    @PostMapping("/{notificationId}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Mark one of the current Student or Teacher's notifications as read")
    public void markRead(Authentication auth, @PathVariable UUID notificationId) {
        service.markRead(UUID.fromString(auth.getName()), notificationId);
    }

    @PostMapping("/read-all")
    @Operation(summary = "Mark all unread notifications for the current Student or Teacher as read")
    public ApiResponse<NotificationDtos.MarkAllReadResponse> markAllRead(Authentication auth) {
        return ApiResponse.success(service.markAllRead(UUID.fromString(auth.getName())));
    }
}
