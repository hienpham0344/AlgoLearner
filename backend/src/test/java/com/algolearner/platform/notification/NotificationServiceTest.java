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
    void activeTeacherCanReadMarkReadMarkAllReadAndCheckUnreadCount() {
        var teacher = account(AccountRole.TEACHER);
        var notification = new NotificationEntity();
        notification.setId(UUID.randomUUID());
        notification.setRecipient(teacher);
        notification.setType("PUBLIC_PROBLEM_REVIEW");
        notification.setTitle("Problem approved");
        notification.setMessage("Your submission was approved");
        notification.setLinkUrl("/problems/123");
        when(accounts.findById(teacher.getId())).thenReturn(Optional.of(teacher));
        when(notifications.findByRecipientId(eq(teacher.getId()), any())).thenReturn(new PageImpl<>(List.of(notification)));
        when(notifications.findById(notification.getId())).thenReturn(Optional.of(notification));
        when(notifications.countByRecipientIdAndReadAtIsNull(teacher.getId())).thenReturn(3L);
        when(notifications.markAllReadByRecipientId(teacher.getId(), clock.instant())).thenReturn(3);

        var page = service.myInvitations(teacher.getId(), PageRequest.of(0, 20));
        assertThat(page.getData().getItems()).hasSize(1);
        assertThat(page.getData().getItems().getFirst().actionUrl()).isEqualTo("/problems/123");

        assertThat(service.unreadCount(teacher.getId()).unreadCount()).isEqualTo(3L);
        service.markRead(teacher.getId(), notification.getId());
        assertThat(notification.getReadAt()).isEqualTo(clock.instant());
        assertThat(service.markAllRead(teacher.getId()).updatedCount()).isEqualTo(3);
    }

    @Test
    void adminAndInactiveAccountsCannotAccessNotifications() {
        var admin = account(AccountRole.ADMIN);
        var suspendedStudent = account(AccountRole.STUDENT);
        suspendedStudent.setStatus(AccountStatus.SUSPENDED);
        var suspendedTeacher = account(AccountRole.TEACHER);
        suspendedTeacher.setStatus(AccountStatus.DEACTIVATED);
        UUID missingId = UUID.randomUUID();
        when(accounts.findById(admin.getId())).thenReturn(Optional.of(admin));
        when(accounts.findById(suspendedStudent.getId())).thenReturn(Optional.of(suspendedStudent));
        when(accounts.findById(suspendedTeacher.getId())).thenReturn(Optional.of(suspendedTeacher));
        when(accounts.findById(missingId)).thenReturn(Optional.empty());

        for (var blocked : List.of(admin, suspendedStudent, suspendedTeacher)) {
            assertThatThrownBy(() -> service.myInvitations(blocked.getId(), PageRequest.of(0, 20)))
                    .isInstanceOf(AppException.class)
                    .extracting(error -> ((AppException) error).getHttpStatus().value()).isEqualTo(403);
            assertThatThrownBy(() -> service.markAllRead(blocked.getId()))
                    .isInstanceOf(AppException.class)
                    .extracting(error -> ((AppException) error).getHttpStatus().value()).isEqualTo(403);
            assertThatThrownBy(() -> service.unreadCount(blocked.getId()))
                    .isInstanceOf(AppException.class)
                    .extracting(error -> ((AppException) error).getHttpStatus().value()).isEqualTo(403);
        }
        assertThatThrownBy(() -> service.unreadCount(missingId))
                .isInstanceOf(AppException.class)
                .extracting(error -> ((AppException) error).getHttpStatus().value()).isEqualTo(401);
        verifyNoInteractions(notifications);
    }

    @Test
    void nullClassroomNotificationsFallBackToSafeRelativeLinkUrlOnly() {
        var student = account(AccountRole.STUDENT);
        var quizNotice = new NotificationEntity();
        quizNotice.setId(UUID.randomUUID()); quizNotice.setRecipient(student);
        quizNotice.setType("QUIZ_DEADLINE"); quizNotice.setTitle("Quiz due soon");
        quizNotice.setLinkUrl("/classrooms/c1/quizzes/q1");
        var streakNotice = new NotificationEntity();
        streakNotice.setId(UUID.randomUUID()); streakNotice.setRecipient(student);
        streakNotice.setType("STREAK_REMINDER"); streakNotice.setTitle("Keep streak");
        streakNotice.setLinkUrl("/practice?scope=public");
        var protocolRelativeNotice = new NotificationEntity();
        protocolRelativeNotice.setId(UUID.randomUUID()); protocolRelativeNotice.setRecipient(student);
        protocolRelativeNotice.setType("SYSTEM"); protocolRelativeNotice.setTitle("Suspicious");
        protocolRelativeNotice.setLinkUrl("//evil.example/phish");

        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(notifications.findByRecipientId(eq(student.getId()), any()))
                .thenReturn(new PageImpl<>(List.of(quizNotice, streakNotice, protocolRelativeNotice)));

        var items = service.myInvitations(student.getId(), PageRequest.of(0, 20)).getData().getItems();
        assertThat(items).hasSize(3);
        assertThat(items.get(0).actionUrl()).isEqualTo("/classrooms/c1/quizzes/q1");
        assertThat(items.get(1).actionUrl()).isEqualTo("/practice?scope=public");
        assertThat(items.get(2).actionUrl()).isNull();
    }

    @Test
    void insertReminderIfAbsentDelegatesWithNullableAssignmentIdAndReturnsInsertionState() {
        UUID studentId = UUID.randomUUID();
        UUID assignmentId = UUID.randomUUID();
        when(notifications.insertReminderIfAbsent(any(UUID.class), eq(studentId), eq("ASSIGNMENT_DEADLINE"),
                eq("Due"), eq("Msg"), eq("/classrooms/c/assignments/" + assignmentId),
                eq(assignmentId.toString()), eq("ASSIGNMENT_DEADLINE:" + assignmentId + ":24h"), eq(clock.instant())))
                .thenReturn(1, 0);
        when(notifications.insertReminderIfAbsent(any(UUID.class), eq(studentId), eq("STREAK_REMINDER"),
                eq("Streak"), eq("Keep going"), eq("/practice?scope=public"),
                isNull(), eq("STREAK_REMINDER:2026-11-12"), eq(clock.instant())))
                .thenReturn(1);

        assertThat(service.insertReminderIfAbsent(studentId, "ASSIGNMENT_DEADLINE", "Due", "Msg",
                "/classrooms/c/assignments/" + assignmentId, assignmentId, "ASSIGNMENT_DEADLINE:" + assignmentId + ":24h"))
                .isTrue();
        assertThat(service.insertReminderIfAbsent(studentId, "ASSIGNMENT_DEADLINE", "Due", "Msg",
                "/classrooms/c/assignments/" + assignmentId, assignmentId, "ASSIGNMENT_DEADLINE:" + assignmentId + ":24h"))
                .isFalse();
        assertThat(service.insertReminderIfAbsent(studentId, "STREAK_REMINDER", "Streak", "Keep going",
                "/practice?scope=public", null, "STREAK_REMINDER:2026-11-12"))
                .isTrue();
    }

    @Test
    void controllerExposesReadAllAndUnreadCountWithApiResponseEnvelope() throws Exception {
        var teacher = account(AccountRole.TEACHER);
        when(accounts.findById(teacher.getId())).thenReturn(Optional.of(teacher));
        when(notifications.countByRecipientIdAndReadAtIsNull(teacher.getId())).thenReturn(4L);
        when(notifications.markAllReadByRecipientId(teacher.getId(), clock.instant())).thenReturn(4);

        var mvc = org.springframework.test.web.servlet.setup.MockMvcBuilders
                .standaloneSetup(new NotificationController(service))
                .setControllerAdvice(new com.algolearner.platform.common.exception.ApiExceptionHandler())
                .build();
        var auth = new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                teacher.getId().toString(), null, List.of());

        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .get("/api/v1/notifications/unread-count").principal(auth))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.success").value(true))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.data.unreadCount").value(4));

        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .post("/api/v1/notifications/read-all").principal(auth))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.success").value(true))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.data.updatedCount").value(4));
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

    @Test
    void notifyStudentsFallsBackToSaveAllWithCompletePayload() {
        var first = account(AccountRole.STUDENT);
        var second = account(AccountRole.STUDENT);
        var announcement = UUID.randomUUID();
        service.notifyStudents(List.of(first, second), "ANNOUNCEMENT", "Title", "Message", "/link", announcement, null);
        @SuppressWarnings("unchecked")
        var entities = org.mockito.ArgumentCaptor.forClass((Class<Iterable<NotificationEntity>>) (Class<?>) Iterable.class);
        verify(notifications).saveAll(entities.capture());
        assertThat(entities.getValue()).hasSize(2).allSatisfy(entity -> {
            assertThat(entity.getId()).isNotNull();
            assertThat(entity.getType()).isEqualTo("ANNOUNCEMENT");
            assertThat(entity.getTitle()).isEqualTo("Title");
            assertThat(entity.getMessage()).isEqualTo("Message");
            assertThat(entity.getLinkUrl()).isEqualTo("/link");
            assertThat(entity.getAnnouncementId()).isEqualTo(announcement);
            assertThat(entity.getAssignmentId()).isNull();
        });
        assertThat(entities.getValue()).extracting(NotificationEntity::getRecipient).containsExactly(first, second);
        assertThat(entities.getValue()).extracting(NotificationEntity::getId).doesNotHaveDuplicates();
        verifyNoMoreInteractions(notifications);
    }

    @Test
    void notifyStudentsWithJdbcBindsNullableTargetsAndUtcTimestamps() throws Exception {
        var jdbc = mock(org.springframework.jdbc.core.JdbcTemplate.class);
        var batched = new NotificationService(notifications, accounts, clock, jdbc);
        var recipients = java.util.stream.IntStream.range(0, 101).mapToObj(i -> account(AccountRole.STUDENT)).toList();
        var assignment = UUID.randomUUID();
        var announcement = UUID.randomUUID();
        batched.notifyStudents(recipients, "ASSIGNMENT_PUBLISHED", "Title", "Message", "/link", null, assignment);
        batched.notifyStudents(recipients, "ANNOUNCEMENT", "Title", "Message", "/link", announcement, null);
        @SuppressWarnings("unchecked")
        var setter = org.mockito.ArgumentCaptor.forClass(
                (Class<org.springframework.jdbc.core.ParameterizedPreparedStatementSetter<AccountEntity>>) (Class<?>)
                        org.springframework.jdbc.core.ParameterizedPreparedStatementSetter.class);
        verify(jdbc, times(2)).batchUpdate(contains("INSERT INTO tbl_notification"), eq(recipients), eq(100), setter.capture());
        var ps = mock(java.sql.PreparedStatement.class);
        setter.getAllValues().get(0).setValues(ps, recipients.getFirst());
        verify(ps).setObject(eq(1), any(UUID.class));
        verify(ps).setObject(2, recipients.getFirst().getId());
        verify(ps).setString(3, "ASSIGNMENT_PUBLISHED");
        verify(ps).setString(4, "Title");
        verify(ps).setString(5, "Message");
        verify(ps).setString(6, "/link");
        verify(ps).setNull(7, java.sql.Types.OTHER);
        verify(ps).setObject(8, assignment);
        verify(ps).setTimestamp(9, java.sql.Timestamp.from(clock.instant()));
        verify(ps).setTimestamp(10, java.sql.Timestamp.from(clock.instant()));
        var secondPs = mock(java.sql.PreparedStatement.class);
        setter.getAllValues().get(1).setValues(secondPs, recipients.getLast());
        verify(secondPs).setObject(7, announcement);
        verify(secondPs).setNull(8, java.sql.Types.OTHER);
        verifyNoInteractions(notifications);
    }

    @Test
    void notifyStudentsSkipsNullAndEmptyRecipientsForBothStoragePaths() {
        var jdbc = mock(org.springframework.jdbc.core.JdbcTemplate.class);
        var batched = new NotificationService(notifications, accounts, clock, jdbc);
        for (var target : List.of(service, batched)) {
            target.notifyStudents(null, "ANNOUNCEMENT", "Title", "Message", "/link", null, null);
            target.notifyStudents(List.of(), "ANNOUNCEMENT", "Title", "Message", "/link", null, null);
        }
        verifyNoInteractions(jdbc, notifications, accounts);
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
}
