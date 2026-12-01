package com.algolearner.platform.notification;

import com.algolearner.platform.auth.AccountRepository;
import com.algolearner.platform.auth.AccountEntity;
import com.algolearner.platform.auth.AccountRole;
import com.algolearner.platform.auth.AccountStatus;
import com.algolearner.platform.common.dto.PageResponse;
import com.algolearner.platform.common.exception.AppException;
import java.time.Clock;
import java.sql.Timestamp;
import java.util.Collection;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.lang.Nullable;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!mock")
@Transactional(readOnly = true)
public class NotificationService {
    private final NotificationRepository notifications;
    private final AccountRepository accounts;
    private final Clock clock;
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
        requireActiveRecipient(accountId);
        var notification = notifications.findById(notificationId)
                .filter(item -> item.getRecipient().getId().equals(accountId))
                .orElseThrow(() -> new NotificationAccessException(HttpStatus.NOT_FOUND, "Notification not found"));
        if (notification.getReadAt() == null) notification.setReadAt(clock.instant());
    }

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
