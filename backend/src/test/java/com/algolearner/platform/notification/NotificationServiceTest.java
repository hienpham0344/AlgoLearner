package com.algolearner.platform.notification;

import com.algolearner.platform.auth.AccountEntity;
import com.algolearner.platform.auth.AccountRepository;
import com.algolearner.platform.auth.AccountRole;
import com.algolearner.platform.auth.AccountStatus;
import com.algolearner.platform.classroom.ClassroomEntity;
import com.algolearner.platform.classroom.ClassroomInvitationEntity;
import com.algolearner.platform.classroom.InvitationStatus;
import com.algolearner.platform.common.exception.AppException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import com.algolearner.platform.common.exception.ApiExceptionHandler;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class NotificationServiceTest {
    private static final Instant NOW = Instant.parse("2026-12-01T00:00:00Z");
    private static final Instant CUTOFF = NOW.minus(Duration.ofDays(90));

    private final NotificationRepository notifications = mock(NotificationRepository.class);
    private final AccountRepository accounts = mock(AccountRepository.class);
    private final NotificationTargetAccess targetAccess = mock(NotificationTargetAccess.class);
    private final Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
    private final NotificationService service = new NotificationService(notifications, accounts, targetAccess, clock, 90, 0);

    @ParameterizedTest
    @EnumSource(AccountRole.class)
    void everyRoleCanReadOwnInbox(AccountRole role) {
        var account = account(role);
        when(notifications.findInbox(eq(account.getId()), eq(CUTOFF), eq(false), isNull(), any())).thenReturn(new PageImpl<>(List.of()));
        assertThat(service.list(account.getId(), false, null, PageRequest.of(0, 20)).getData().getItems()).isEmpty();
    }

    @ParameterizedTest
    @EnumSource(AccountRole.class)
    void activeRolesCanUseBothReadMethodsAndCompatibilityCounts(AccountRole role) throws Exception {
        var recipient = account(role);
        var item = notification(recipient, "SYSTEM_ANNOUNCEMENT", "SYSTEM", null);
        var id = recipient.getId();
        when(notifications.findCurrent(item.getId(), id, CUTOFF)).thenReturn(Optional.of(item));
        when(notifications.countUnread(id, CUTOFF)).thenReturn(7L);
        when(notifications.markAllRead(id, CUTOFF, NOW)).thenReturn(3);
        when(targetAccess.check(id, NotificationTargetType.SYSTEM, null))
                .thenReturn(NotificationTargetAccess.Outcome.ACCESSIBLE);
        var principal = new UsernamePasswordAuthenticationToken(id.toString(), null,
                List.of(new SimpleGrantedAuthority("ROLE_" + role)));
        var mvc = MockMvcBuilders.standaloneSetup(new NotificationController(service))
                .setControllerAdvice(new ApiExceptionHandler()).build();
        String url = "/api/v1/notifications";
        mvc.perform(patch(url + "/{id}/read", item.getId()).principal(principal)).andExpect(status().isNoContent());
        mvc.perform(post(url + "/{id}/read", item.getId()).principal(principal)).andExpect(status().isNoContent());
        mvc.perform(post(url + "/{id}/read", UUID.randomUUID()).principal(principal)).andExpect(status().isNotFound());
        mvc.perform(post(url + "/{id}/open", item.getId()).principal(principal))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.accessible").value(true));
        mvc.perform(get(url + "/unread-count").principal(principal)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.count").value(7)).andExpect(jsonPath("$.data.unreadCount").value(7));
        mvc.perform(post(url + "/read-all").principal(principal)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.updated").value(3)).andExpect(jsonPath("$.data.updatedCount").value(3));
        assertThat(item.getReadAt()).isEqualTo(NOW);
    }

    @Test
    void malformedLegacyQuizReminderCannotOpenAsSystemNotification() {
        var student = account(AccountRole.STUDENT);
        var notification = notification(student, "QUIZ_DEADLINE", "SYSTEM", null);
        when(accounts.findById(student.getId())).thenReturn(java.util.Optional.of(student));
        when(notifications.findCurrent(notification.getId(), student.getId(), CUTOFF)).thenReturn(java.util.Optional.of(notification));
        when(targetAccess.check(student.getId(), NotificationTargetType.SYSTEM, null))
                .thenReturn(NotificationTargetAccess.Outcome.ACCESSIBLE);
        var result = service.open(student.getId(), notification.getId());
        assertThat(result.accessible()).isFalse();
        assertThat(result.actionUrl()).isNull();
        verifyNoInteractions(targetAccess);
    }

    @Test
    void inactiveAccountCannotUseNotifications() {
        var account = account(AccountRole.STUDENT); account.setStatus(AccountStatus.SUSPENDED);
        assertThatThrownBy(() -> service.unreadCount(account.getId())).isInstanceOf(AppException.class)
                .extracting(error -> ((AppException) error).getHttpStatus().value()).isEqualTo(403);
        verifyNoInteractions(notifications);
    }

    @Test
    void inboxIsScopedToRetentionWindowWithStableOrderingAndCappedPageSize() {
        var account = account(AccountRole.TEACHER);
        when(notifications.findInbox(any(), any(), anyBoolean(), any(), any())).thenReturn(new PageImpl<>(List.of()));
        service.list(account.getId(), true, NotificationType.PUBLIC_COURSE_REVIEW, PageRequest.of(2, 500));
        var page = ArgumentCaptor.forClass(Pageable.class);
        verify(notifications).findInbox(eq(account.getId()), eq(CUTOFF), eq(true), eq("PUBLIC_COURSE_REVIEW"), page.capture());
        assertThat(page.getValue().getPageNumber()).isEqualTo(2);
        assertThat(page.getValue().getPageSize()).isEqualTo(100);
        assertThat(page.getValue().getSort().getOrderFor("createdAt").isDescending()).isTrue();
        assertThat(page.getValue().getSort().getOrderFor("id")).isNotNull();
    }

    @Test
    void revokedInvitationStaysVisibleWithoutActions() {
        var student = account(AccountRole.STUDENT);
        var classroom = classroom();
        var invitation = invitation(classroom, student, InvitationStatus.REVOKED, NOW.plusSeconds(3600));
        var notification = notification(student, "CLASS_INVITATION", "CLASS_INVITATION", invitation.getId());
        notification.setInvitation(invitation);
        notification.setClassroomId(classroom.getId());
        inbox(student, notification, classroom);

        var view = service.list(student.getId(), false, null, PageRequest.of(0, 20)).getData().getItems().getFirst();

        assertThat(view.invitationStatus()).isEqualTo("REVOKED");
        assertThat(view.status()).isEqualTo("REVOKED");
        assertThat(view.actions()).isEmpty();
        assertThat(view.classroomName()).isEqualTo("Algorithms");
    }

    @Test
    void pendingInvitationOffersAcceptAndDecline() {
        var student = account(AccountRole.STUDENT);
        var classroom = classroom();
        var invitation = invitation(classroom, student, InvitationStatus.PENDING, NOW.plusSeconds(3600));
        var notification = notification(student, "CLASS_INVITATION", "CLASS_INVITATION", invitation.getId());
        notification.setInvitation(invitation);
        inbox(student, notification, classroom);

        var view = service.list(student.getId(), false, null, PageRequest.of(0, 20)).getData().getItems().getFirst();

        assertThat(view.actions()).containsExactly("ACCEPT", "DECLINE");
        assertThat(view.invitationId()).isEqualTo(invitation.getId());
        assertThat(view.classroomId()).isEqualTo(classroom.getId());
        assertThat(view.read()).isFalse();
    }

    @Test
    void expiredPendingInvitationIsReportedAsExpired() {
        var student = account(AccountRole.STUDENT);
        var classroom = classroom();
        var invitation = invitation(classroom, student, InvitationStatus.PENDING, NOW.minusSeconds(1));
        var notification = notification(student, "CLASS_INVITATION", "CLASS_INVITATION", invitation.getId());
        notification.setInvitation(invitation);
        inbox(student, notification, classroom);

        var view = service.list(student.getId(), false, null, PageRequest.of(0, 20)).getData().getItems().getFirst();

        assertThat(view.invitationStatus()).isEqualTo("EXPIRED");
        assertThat(view.actions()).isEmpty();
    }

    @Test
    void externalStoredRouteIsReplacedByServerBuiltRoute() {
        var student = account(AccountRole.STUDENT);
        var classroom = classroom();
        var announcementId = UUID.randomUUID();
        var notification = notification(student, "ANNOUNCEMENT", "ANNOUNCEMENT", announcementId);
        notification.setAnnouncementId(announcementId);
        notification.setClassroomId(classroom.getId());
        notification.setTitle("Exam");
        notification.setLinkUrl("//untrusted.example/path");
        inbox(student, notification, classroom);

        var view = service.list(student.getId(), false, null, PageRequest.of(0, 20)).getData().getItems().getFirst();

        assertThat(view.title()).isEqualTo("Exam");
        assertThat(view.targetType()).isEqualTo("ANNOUNCEMENT");
        assertThat(view.actionUrl()).isEqualTo("/classrooms/" + classroom.getId() + "/announcements/" + announcementId);
    }

    @Test
    void unreadCountUsesRetentionWindow() {
        var account = account(AccountRole.ADMIN);
        when(notifications.countUnread(account.getId(), CUTOFF)).thenReturn(7L);
        assertThat(service.unreadCount(account.getId()).count()).isEqualTo(7);
    }

    @Test
    void recipientCanMarkNotificationReadIdempotently() {
        var student = account(AccountRole.STUDENT);
        var notification = notification(student, "SYSTEM", "SYSTEM", null);
        when(notifications.findCurrent(notification.getId(), student.getId(), CUTOFF)).thenReturn(Optional.of(notification));

        service.markRead(student.getId(), notification.getId());
        Instant firstRead = notification.getReadAt();
        service.markRead(student.getId(), notification.getId());

        assertThat(firstRead).isEqualTo(NOW);
        assertThat(notification.getReadAt()).isEqualTo(firstRead);
    }

    @Test
    void foreignOrExpiredNotificationIsNotFound() {
        var other = account(AccountRole.STUDENT);
        var id = UUID.randomUUID();
        when(notifications.findCurrent(id, other.getId(), CUTOFF)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.markRead(other.getId(), id)).isInstanceOf(AppException.class)
                .extracting(error -> ((AppException) error).getHttpStatus().value()).isEqualTo(404);
        assertThatThrownBy(() -> service.open(other.getId(), id)).isInstanceOf(AppException.class)
                .extracting(error -> ((AppException) error).getErrorCode()).isEqualTo("NOTIFICATION_NOT_FOUND");
        verifyNoInteractions(targetAccess);
    }

    @Test
    void markAllReadOnlyTouchesOwnCurrentNotifications() {
        var account = account(AccountRole.TEACHER);
        when(notifications.markAllRead(account.getId(), CUTOFF, NOW)).thenReturn(3);
        assertThat(service.markAllRead(account.getId()).updated()).isEqualTo(3);
        verify(notifications).markAllRead(account.getId(), CUTOFF, NOW);
    }

    @Test
    void openingAccessibleTargetReturnsRouteAndMarksRead() {
        var student = account(AccountRole.STUDENT);
        var assignmentId = UUID.randomUUID();
        var notification = notification(student, "ASSIGNMENT_PUBLISHED", "ASSIGNMENT", assignmentId);
        notification.setLinkUrl("/classrooms/c1/assignments/" + assignmentId);
        when(notifications.findCurrent(notification.getId(), student.getId(), CUTOFF)).thenReturn(Optional.of(notification));
        when(targetAccess.check(student.getId(), NotificationTargetType.ASSIGNMENT, assignmentId))
                .thenReturn(NotificationTargetAccess.Outcome.ACCESSIBLE);

        var result = service.open(student.getId(), notification.getId());

        assertThat(result.accessible()).isTrue();
        assertThat(result.actionUrl()).isEqualTo("/classrooms/c1/assignments/" + assignmentId);
        assertThat(result.reason()).isNull();
        assertThat(notification.getReadAt()).isEqualTo(NOW);
    }

    @Test
    void openingRevokedTargetIsDeniedButStillMarksRead() {
        var student = account(AccountRole.STUDENT);
        var assignmentId = UUID.randomUUID();
        var notification = notification(student, "ASSIGNMENT_PUBLISHED", "ASSIGNMENT", assignmentId);
        notification.setLinkUrl("/classrooms/c1/assignments/" + assignmentId);
        when(notifications.findCurrent(notification.getId(), student.getId(), CUTOFF)).thenReturn(Optional.of(notification));
        when(targetAccess.check(student.getId(), NotificationTargetType.ASSIGNMENT, assignmentId))
                .thenReturn(NotificationTargetAccess.Outcome.ACCESS_DENIED);

        var result = service.open(student.getId(), notification.getId());

        assertThat(result.accessible()).isFalse();
        assertThat(result.actionUrl()).isNull();
        assertThat(result.reason()).isEqualTo("ACCESS_DENIED");
        assertThat(result.readAt()).isEqualTo(NOW);
    }

    @Test
    void retentionSoftDeletesPastNinetyDaysAndHardDeleteIsOptIn() {
        when(notifications.softDeleteOlderThan(CUTOFF, NOW)).thenReturn(4);
        assertThat(service.applyRetention()).isEqualTo(new NotificationService.RetentionResult(4, 0));
        verify(notifications, never()).hardDeleteSoftDeletedBefore(any());

        var withHardDelete = new NotificationService(notifications, accounts, targetAccess, clock, 90, 30);
        when(notifications.hardDeleteSoftDeletedBefore(NOW.minus(Duration.ofDays(30)))).thenReturn(2);
        assertThat(withHardDelete.applyRetention()).isEqualTo(new NotificationService.RetentionResult(4, 2));
    }

    @Test
    void invalidRetentionConfigurationIsRejected() {
        assertThatThrownBy(() -> new NotificationService(notifications, accounts, targetAccess, clock, 0, 0))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new NotificationService(notifications, accounts, targetAccess, clock, 90, -1))
                .isInstanceOf(IllegalArgumentException.class);
    }

    private void inbox(AccountEntity recipient, NotificationEntity notification, ClassroomEntity classroom) {
        when(notifications.findInbox(eq(recipient.getId()), eq(CUTOFF), anyBoolean(), any(), any()))
                .thenReturn(new PageImpl<>(List.of(notification)));
        var name = mock(NotificationRepository.ClassroomName.class);
        when(name.getId()).thenReturn(classroom.getId());
        when(name.getName()).thenReturn(classroom.getName());
        when(notifications.findClassroomNames(any())).thenReturn(List.of(name));
    }

    private AccountEntity account(AccountRole role) {
        var account = new AccountEntity(); account.setId(UUID.randomUUID());
        account.setRole(role); account.setStatus(AccountStatus.ACTIVE);
        when(accounts.findById(account.getId())).thenReturn(Optional.of(account));
        return account;
    }

    private static ClassroomEntity classroom() {
        var classroom = new ClassroomEntity(); classroom.setId(UUID.randomUUID()); classroom.setName("Algorithms");
        return classroom;
    }

    private static ClassroomInvitationEntity invitation(ClassroomEntity classroom, AccountEntity student,
                                                        InvitationStatus status, Instant expiresAt) {
        var invitation = new ClassroomInvitationEntity(); invitation.setId(UUID.randomUUID());
        invitation.setClassroom(classroom); invitation.setStudent(student); invitation.setStatus(status);
        invitation.setExpiresAt(expiresAt);
        return invitation;
    }

    private static NotificationEntity notification(AccountEntity recipient, String type, String targetType, UUID targetId) {
        var notification = new NotificationEntity(); notification.setId(UUID.randomUUID());
        notification.setRecipient(recipient); notification.setType(type);
        notification.setTargetType(targetType); notification.setTargetId(targetId);
        notification.setCreatedAt(NOW.minusSeconds(60));
        return notification;
    }

    @Test
    void insertReminderIfAbsentDelegatesWithNullableAssignmentAndReportsInsertion() {
        UUID student = UUID.randomUUID(), assignment = UUID.randomUUID();
        when(notifications.insertReminderIfAbsent(any(UUID.class), eq(student), eq("QUIZ_DEADLINE"), eq("Due"), eq("Msg"),
                eq("/q"), eq(assignment.toString()), eq("QUIZ_DEADLINE:k"), eq(NOW))).thenReturn(1);
        when(notifications.insertReminderIfAbsent(any(UUID.class), eq(student), eq("STREAK_REMINDER"), eq("Streak"), eq("Go"),
                eq("/practice"), isNull(), eq("STREAK_REMINDER:k"), eq(NOW))).thenReturn(0);

        assertThat(service.insertReminderIfAbsent(student, "QUIZ_DEADLINE", "Due", "Msg", "/q", assignment, "QUIZ_DEADLINE:k")).isTrue();
        assertThat(service.insertReminderIfAbsent(student, "STREAK_REMINDER", "Streak", "Go", "/practice", null, "STREAK_REMINDER:k")).isFalse();
    }

    @Test
    void gradebookFinalChangeTargetsTheClassroomGradebook() {
        UUID student = UUID.randomUUID(), classroom = UUID.randomUUID(), result = UUID.randomUUID();

        service.notifyGradebookFinalChange(student, classroom, result);

        verify(notifications).insertGradebookFinalChange(any(UUID.class), eq(student), eq(classroom), eq(result),
                eq("/classrooms/" + classroom + "/gradebook"), eq(NOW));
    }
}
