package com.algolearner.platform.notification;

import com.algolearner.platform.auth.AccountRepository;
import com.algolearner.platform.auth.AccountEntity;
import com.algolearner.platform.auth.AccountRole;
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
import java.sql.Timestamp;
import java.util.Collection;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.lang.Nullable;
import org.springframework.data.domain.Pageable;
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
    private final JdbcTemplate jdbc;

    public NotificationService(NotificationRepository notifications, AccountRepository accounts, Clock clock) {
        this(notifications, accounts, clock, null);
    }

    @Autowired
    public NotificationService(NotificationRepository notifications, AccountRepository accounts, Clock clock, @Nullable JdbcTemplate jdbc) {
        this.notifications = notifications; this.accounts = accounts; this.clock = clock; this.jdbc = jdbc;
    }

    public PageResponse<NotificationDtos.InvitationNotificationView> myInvitations(UUID accountId, Pageable pageable) {
        requireActiveRecipient(accountId);
        var page = notifications.findByRecipientId(accountId, PageRequest.of(pageable.getPageNumber(),
                Math.min(pageable.getPageSize(), 100), Sort.by(Sort.Order.desc("createdAt"), Sort.Order.asc("id"))));
        var contexts = page.isEmpty() ? java.util.Map.<UUID, NotificationRepository.ClassroomContext>of()
                : notifications.findClassroomContexts(page.getContent().stream().map(NotificationEntity::getId).toList())
                        .stream().collect(java.util.stream.Collectors.toMap(NotificationRepository.ClassroomContext::getNotificationId, item -> item));
        return PageResponse.fromPage(page.map(notification -> {
            var invitation = notification.getInvitation();
            var context = contexts.get(notification.getId());
            var classroom = invitation != null ? invitation.getClassroom() : null;
            UUID classroomId = context != null ? context.getClassroomId() : classroom == null ? null : classroom.getId();
            String classroomName = context != null ? context.getClassroomName() : classroom == null ? null : classroom.getName();
            String targetType = invitation != null ? "CLASS_INVITATION"
                    : notification.getAnnouncementId() != null ? "ANNOUNCEMENT"
                    : notification.getAssignmentId() != null ? "ASSIGNMENT"
                    : notification.getGradebookResultId() != null ? "GRADEBOOK" : "SYSTEM";
            UUID targetId = invitation != null ? invitation.getId()
                    : notification.getAnnouncementId() != null ? notification.getAnnouncementId()
                    : notification.getAssignmentId() != null ? notification.getAssignmentId() : notification.getGradebookResultId();
            String actionUrl = classroomId == null ? safeInternalActionUrl(notification.getLinkUrl()) : "/classrooms/" + classroomId
                    + ("ANNOUNCEMENT".equals(targetType) ? "/announcements/" + targetId
                    : "ASSIGNMENT".equals(targetType) ? "/assignments/" + targetId
                    : "GRADEBOOK".equals(targetType) ? "/gradebook" : "");
            String title = notification.getTitle() != null ? notification.getTitle()
                    : invitation != null ? "Invitation to join " + classroomName : notification.getType();
            return new NotificationDtos.InvitationNotificationView(notification.getId(),
                    invitation != null ? invitation.getId() : null,
                    classroomId,
                    classroomName,
                    invitation != null ? invitation.effectiveStatus(clock.instant()).name() : notification.getType(),
                    invitation != null ? invitation.getExpiresAt() : null,
                    notification.getCreatedAt(), notification.getReadAt(), notification.getType(), title,
                    notification.getMessage(), targetType, targetId, actionUrl);
        }));
    }

    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public void notifyGradebookFinalChange(UUID student, UUID classroom, UUID result) {
        notifications.insertGradebookFinalChange(UUID.randomUUID(), student, classroom, result,
                "/classrooms/" + classroom + "/gradebook");
    }

    @Transactional
    public NotificationEntity notifyStudent(com.algolearner.platform.auth.AccountEntity recipient, String type,
                                            String title, String message, String linkUrl,
                                            UUID announcementId, UUID assignmentId) {
        var entity = new NotificationEntity();
        entity.setId(UUID.randomUUID());
        entity.setRecipient(recipient);
        entity.setType(type);
        entity.setTitle(title);
        entity.setMessage(message);
        entity.setLinkUrl(linkUrl);
        entity.setAnnouncementId(announcementId);
        entity.setAssignmentId(assignmentId);
        return notifications.save(entity);
    }

    @Transactional
    public void notifyStudents(Collection<AccountEntity> recipients, String type, String title, String message,
                               String linkUrl, UUID announcementId, UUID assignmentId) {
        if (recipients == null || recipients.isEmpty()) return;
        if (jdbc != null) {
            var now = Timestamp.from(clock.instant());
            jdbc.batchUpdate("""
                    INSERT INTO tbl_notification(id, recipient_id, type, title, message, link_url,
                    announcement_id, assignment_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)
                    """, recipients, 100, (ps, recipient) -> {
                        ps.setObject(1, UUID.randomUUID());
                        ps.setObject(2, recipient.getId());
                        ps.setString(3, type);
                        ps.setString(4, title);
                        ps.setString(5, message);
                        ps.setString(6, linkUrl);
                        if (announcementId != null) ps.setObject(7, announcementId);
                        else ps.setNull(7, java.sql.Types.OTHER);
                        if (assignmentId != null) ps.setObject(8, assignmentId);
                        else ps.setNull(8, java.sql.Types.OTHER);
                        ps.setTimestamp(9, now);
                        ps.setTimestamp(10, now);
                    });
        } else {
            var entities = recipients.stream().map(recipient -> {
                var entity = new NotificationEntity();
                entity.setId(UUID.randomUUID());
                entity.setRecipient(recipient);
                entity.setType(type);
                entity.setTitle(title);
                entity.setMessage(message);
                entity.setLinkUrl(linkUrl);
                entity.setAnnouncementId(announcementId);
                entity.setAssignmentId(assignmentId);
                return entity;
            }).toList();
            notifications.saveAll(entities);
        }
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
        var outcome = targetAccess.check(accountId, targetType, notification.getTargetId());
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

    private NotificationEntity markReadInternal(UUID accountId, UUID notificationId) {
        requireActiveAccount(accountId);
        var notification = notifications.findCurrent(notificationId, accountId, retentionCutoff())
        requireActiveRecipient(accountId);
        var notification = notifications.findById(notificationId)
                .filter(item -> item.getRecipient().getId().equals(accountId))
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
    @Transactional
    public NotificationDtos.MarkAllReadResponse markAllRead(UUID accountId) {
        requireActiveRecipient(accountId);
        int updated = notifications.markAllReadByRecipientId(accountId, clock.instant());
        return new NotificationDtos.MarkAllReadResponse(updated);
    }

    public NotificationDtos.UnreadCountResponse unreadCount(UUID accountId) {
        requireActiveRecipient(accountId);
        return new NotificationDtos.UnreadCountResponse(notifications.countByRecipientIdAndReadAtIsNull(accountId));
    }

    @Transactional
    public boolean insertReminderIfAbsent(UUID recipientId, String type, String title, String message,
                                          String linkUrl, @Nullable UUID assignmentId, String dedupeKey) {
        return notifications.insertReminderIfAbsent(
                UUID.randomUUID(),
                recipientId,
                type,
                title,
                message,
                linkUrl,
                assignmentId == null ? null : assignmentId.toString(),
                dedupeKey,
                clock.instant()) > 0;
    }

    private void requireActiveRecipient(UUID accountId) {
        var account = accounts.findById(accountId)
                .orElseThrow(() -> new NotificationAccessException(HttpStatus.UNAUTHORIZED, "Account not found"));
        boolean allowedRole = account.getRole() == AccountRole.STUDENT || account.getRole() == AccountRole.TEACHER;
        if (account.getStatus() != AccountStatus.ACTIVE || !allowedRole)
            throw new NotificationAccessException(HttpStatus.FORBIDDEN, "Only active Students and Teachers may access notifications");
    }

    private static String safeInternalActionUrl(@Nullable String linkUrl) {
        if (linkUrl == null) return null;
        String trimmed = linkUrl.trim();
        if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
        return trimmed;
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
