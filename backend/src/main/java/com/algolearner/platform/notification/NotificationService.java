package com.algolearner.platform.notification;

import com.algolearner.platform.auth.AccountRepository;
import com.algolearner.platform.auth.AccountStatus;
import com.algolearner.platform.classroom.InvitationStatus;
import com.algolearner.platform.common.dto.PageResponse;
import com.algolearner.platform.common.exception.AppException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Notification Center (FR-NOT-007): every operation is scoped to the authenticated recipient, any role. */
@Service
@Profile("!mock")
@Transactional(readOnly = true)
public class NotificationService {
    public static final int DEFAULT_RETENTION_DAYS = 90;
    private static final int MAX_PAGE_SIZE = 100;

    private final NotificationRepository notifications;
    private final AccountRepository accounts;
    private final NotificationTargetAccess targetAccess;
    private final Clock clock;
    private final Duration retention;
    private final Duration hardDeleteAfter;

    public NotificationService(NotificationRepository notifications, AccountRepository accounts,
                               NotificationTargetAccess targetAccess, Clock clock,
                               @Value("${app.notification.retention-days:90}") int retentionDays,
                               @Value("${app.notification.hard-delete-after-days:0}") int hardDeleteAfterDays) {
        if (retentionDays < 1) throw new IllegalArgumentException("app.notification.retention-days must be positive");
        if (hardDeleteAfterDays < 0) throw new IllegalArgumentException("app.notification.hard-delete-after-days must not be negative");
        this.notifications = notifications; this.accounts = accounts; this.targetAccess = targetAccess; this.clock = clock;
        this.retention = Duration.ofDays(retentionDays);
        this.hardDeleteAfter = hardDeleteAfterDays == 0 ? null : Duration.ofDays(hardDeleteAfterDays);
    }

    public PageResponse<NotificationDtos.NotificationView> list(UUID accountId, boolean unreadOnly, NotificationType type,
                                                                Pageable pageable) {
        requireActiveAccount(accountId);
        var request = PageRequest.of(Math.max(0, pageable.getPageNumber()), Math.max(1, Math.min(pageable.getPageSize(), MAX_PAGE_SIZE)),
                Sort.by(Sort.Order.desc("createdAt"), Sort.Order.asc("id")));
        var page = notifications.findInbox(accountId, retentionCutoff(), unreadOnly, type == null ? null : type.name(), request);
        var classroomIds = page.getContent().stream().map(this::classroomId).filter(Objects::nonNull).collect(Collectors.toSet());
        Map<UUID, String> names = classroomIds.isEmpty() ? Map.of()
                : notifications.findClassroomNames(classroomIds).stream()
                        .collect(Collectors.toMap(NotificationRepository.ClassroomName::getId, NotificationRepository.ClassroomName::getName));
        var now = clock.instant();
        return PageResponse.fromPage(page.map(item -> toView(item, names, now)));
    }

    public NotificationDtos.UnreadCount unreadCount(UUID accountId) {
        requireActiveAccount(accountId);
        return new NotificationDtos.UnreadCount(notifications.countUnread(accountId, retentionCutoff()));
    }

    @Transactional
    public void markRead(UUID accountId, UUID notificationId) {
        markReadInternal(accountId, notificationId);
    }

    @Transactional
    public NotificationDtos.ReadAllResult markAllRead(UUID accountId) {
        requireActiveAccount(accountId);
        return new NotificationDtos.ReadAllResult(notifications.markAllRead(accountId, retentionCutoff(), clock.instant()));
    }

    /** Marks the Notification read, then re-checks access to its target (FR-NOT-007 AC-08..AC-10). */
    @Transactional
    public NotificationDtos.OpenResult open(UUID accountId, UUID notificationId) {
        var notification = markReadInternal(accountId, notificationId);
        var targetType = NotificationTargetType.valueOf(notification.getTargetType());
        var outcome = notification.getType().equals("QUIZ_DEADLINE") && targetType != NotificationTargetType.QUIZ
                ? NotificationTargetAccess.Outcome.TARGET_NOT_FOUND
                : targetAccess.check(accountId, targetType, notification.getTargetId());
        boolean accessible = outcome == NotificationTargetAccess.Outcome.ACCESSIBLE;
        return new NotificationDtos.OpenResult(notification.getId(), targetType.name(), notification.getTargetId(), accessible,
                accessible ? route(notification) : null,
                accessible ? null : outcome.name(), notification.getReadAt());
    }

    /** BR-NOT-005: soft delete past retention; optional hard delete of rows soft-deleted long enough ago. */
    @Transactional
    public RetentionResult applyRetention() {
        var now = clock.instant();
        int softDeleted = notifications.softDeleteOlderThan(retentionCutoff(), now);
        int hardDeleted = hardDeleteAfter == null ? 0 : notifications.hardDeleteSoftDeletedBefore(now.minus(hardDeleteAfter));
        return new RetentionResult(softDeleted, hardDeleted);
    }

    public record RetentionResult(int softDeleted, int hardDeleted) { }

    /** Runs inside the gradebook publication transaction so a rolled-back publication leaves no Notification. */
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public void notifyGradebookFinalChange(UUID student, UUID classroom, UUID result) {
        notifications.insertGradebookFinalChange(UUID.randomUUID(), student, classroom, result,
                "/classrooms/" + classroom + "/gradebook", clock.instant());
    }

    /** Scheduler-driven reminders (quiz deadline, streak); the dedup key makes each reminder fire at most once. */
    @Transactional
    public boolean insertReminderIfAbsent(UUID recipientId, String type, String title, String message,
                                          String linkUrl, UUID assignmentId, String dedupKey) {
        return notifications.insertReminderIfAbsent(UUID.randomUUID(), recipientId, type, title, message, linkUrl,
                assignmentId == null ? null : assignmentId.toString(), dedupKey, clock.instant()) > 0;
    }

    @Transactional
    public boolean insertQuizReminderIfAbsent(UUID recipientId, String title, String message,
            String linkUrl, UUID classroomId, UUID quizId, String dedupKey) {
        return notifications.insertQuizReminderIfAbsent(UUID.randomUUID(), recipientId, title, message, linkUrl,
                classroomId, quizId, dedupKey, clock.instant()) > 0;
    }

    private NotificationEntity markReadInternal(UUID accountId, UUID notificationId) {
        requireActiveAccount(accountId);
        var notification = notifications.findCurrent(notificationId, accountId, retentionCutoff())
                .orElseThrow(() -> new NotificationAccessException(HttpStatus.NOT_FOUND, "Notification not found"));
        if (notification.getReadAt() == null) notification.setReadAt(clock.instant());
        return notification;
    }

    private Instant retentionCutoff() { return clock.instant().minus(retention); }

    private UUID classroomId(NotificationEntity item) {
        if (item.getClassroomId() != null) return item.getClassroomId();
        var invitation = item.getInvitation();
        return invitation == null || invitation.getClassroom() == null ? null : invitation.getClassroom().getId();
    }

    private NotificationDtos.NotificationView toView(NotificationEntity item, Map<UUID, String> names, Instant now) {
        var invitation = item.getInvitation();
        UUID classroomId = classroomId(item);
        String classroomName = classroomId == null ? null : names.get(classroomId);
        InvitationStatus invitationStatus = invitation == null ? null : invitation.effectiveStatus(now);
        List<String> actions = invitationStatus == InvitationStatus.PENDING ? List.of("ACCEPT", "DECLINE") : List.of();
        String title = item.getTitle() != null ? item.getTitle()
                : invitation != null ? "Lời mời tham gia lớp " + (classroomName == null ? "" : classroomName).strip() : item.getType();
        String actionUrl = route(item);
        return new NotificationDtos.NotificationView(item.getId(), item.getType(), title, item.getMessage(),
                item.getTargetType(), item.getTargetId(), classroomId, classroomName, actionUrl, item.getReadAt() != null,
                item.getCreatedAt(), item.getReadAt(), invitation == null ? null : invitation.getId(),
                invitationStatus == null ? null : invitationStatus.name(), invitation == null ? null : invitation.getExpiresAt(),
                actions, invitationStatus == null ? item.getType() : invitationStatus.name());
    }

    /** Stored routes are only trusted when they are application-relative; otherwise a server-built route is used. */
    private String route(NotificationEntity item) {
        return NotificationCommand.isSafeRoute(item.getLinkUrl()) ? item.getLinkUrl() : fallbackUrl(item);
    }

    private String fallbackUrl(NotificationEntity item) {
        UUID classroomId = classroomId(item);
        if (item.getInvitation() != null) return "/notifications";
        if (classroomId == null) return null;
        String base = "/classrooms/" + classroomId;
        if (item.getAnnouncementId() != null) return base + "/announcements/" + item.getAnnouncementId();
        if (item.getAssignmentId() != null) return base + "/assignments/" + item.getAssignmentId();
        return base;
    }

    private void requireActiveAccount(UUID accountId) {
        var account = accounts.findById(accountId)
                .orElseThrow(() -> new NotificationAccessException(HttpStatus.UNAUTHORIZED, "Account not found"));
        if (account.getStatus() != AccountStatus.ACTIVE)
            throw new NotificationAccessException(HttpStatus.FORBIDDEN, "Only active accounts may use notifications");
    }

    private static final class NotificationAccessException extends AppException {
        private NotificationAccessException(HttpStatus status, String message) {
            super(message, status, switch (status) {
                case UNAUTHORIZED -> "UNAUTHORIZED_ACCESS";
                case NOT_FOUND -> "NOTIFICATION_NOT_FOUND";
                default -> "FORBIDDEN_OPERATION";
            });
        }
    }
}
