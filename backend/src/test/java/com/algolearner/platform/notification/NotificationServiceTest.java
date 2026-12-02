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
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class NotificationServiceTest {
    private final NotificationRepository notifications = mock(NotificationRepository.class);
    private final AccountRepository accounts = mock(AccountRepository.class);
    private final Clock clock = Clock.fixed(Instant.parse("2026-11-12T00:00:00Z"), ZoneOffset.UTC);
    private final NotificationService service = new NotificationService(notifications, accounts, clock);

    @Test
    void studentSeesOwnRevokedInvitationInInbox() {
        var student = account(AccountRole.STUDENT);
        var classroom = new ClassroomEntity(); classroom.setId(UUID.randomUUID()); classroom.setName("Algorithms");
        var invitation = new ClassroomInvitationEntity(); invitation.setId(UUID.randomUUID());
        invitation.setClassroom(classroom); invitation.setStudent(student); invitation.setStatus(InvitationStatus.REVOKED);
        invitation.setExpiresAt(clock.instant().plusSeconds(3600));
        var notification = new NotificationEntity(); notification.setId(UUID.randomUUID());
        notification.setRecipient(student); notification.setInvitation(invitation);
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(notifications.findByRecipientId(eq(student.getId()), any())).thenReturn(new PageImpl<>(List.of(notification)));

        var result = service.myInvitations(student.getId(), PageRequest.of(0, 20));

        assertThat(result.getData().getItems()).hasSize(1);
        assertThat(result.getData().getItems().get(0).status()).isEqualTo("REVOKED");
        assertThat(result.getData().getItems().get(0).classroomName()).isEqualTo("Algorithms");
    }

    @Test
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
        var notification = new NotificationEntity(); notification.setId(UUID.randomUUID()); notification.setRecipient(student);
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(notifications.findById(notification.getId())).thenReturn(Optional.of(notification));

        service.markRead(student.getId(), notification.getId());
        Instant firstRead = notification.getReadAt();
        service.markRead(student.getId(), notification.getId());

        assertThat(firstRead).isEqualTo(clock.instant());
        assertThat(notification.getReadAt()).isEqualTo(firstRead);
    }

    @Test
    void otherStudentCannotMarkNotificationRead() {
        var recipient = account(AccountRole.STUDENT); var other = account(AccountRole.STUDENT);
        var notification = new NotificationEntity(); notification.setId(UUID.randomUUID()); notification.setRecipient(recipient);
        when(accounts.findById(other.getId())).thenReturn(Optional.of(other));
        when(notifications.findById(notification.getId())).thenReturn(Optional.of(notification));

        assertThatThrownBy(() -> service.markRead(other.getId(), notification.getId()))
                .isInstanceOf(AppException.class)
                .extracting(error -> ((AppException) error).getHttpStatus().value()).isEqualTo(404);
        assertThat(notification.getReadAt()).isNull();
    }

    @Test
    void announcementInboxKeepsTypedContentAndIgnoresStoredExternalRoute() {
        var student = account(AccountRole.STUDENT);
        var notification = new NotificationEntity();
        notification.setId(UUID.randomUUID()); notification.setRecipient(student);
        notification.setType("ANNOUNCEMENT"); notification.setTitle("Exam"); notification.setMessage("Details");
        notification.setAnnouncementId(UUID.randomUUID()); notification.setLinkUrl("https://untrusted.example/path");
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(notifications.findByRecipientId(eq(student.getId()), any())).thenReturn(new PageImpl<>(List.of(notification)));
        var view = new com.fasterxml.jackson.databind.ObjectMapper().valueToTree(
                service.myInvitations(student.getId(), PageRequest.of(0, 20)).getData().getItems().getFirst());
        assertThat(view.path("title").asText()).isEqualTo("Exam");
        assertThat(view.path("message").asText()).isEqualTo("Details");
        assertThat(view.path("targetType").asText()).isEqualTo("ANNOUNCEMENT");
        assertThat(view.path("targetId").asText()).isEqualTo(notification.getAnnouncementId().toString());
        assertThat(view.path("actionUrl").isNull()).isTrue();
    }

    @Test
    void inboxPaginationAlwaysHasStableCreatedAtAndIdOrdering() {
        var student = account(AccountRole.STUDENT);
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(notifications.findByRecipientId(eq(student.getId()), any())).thenReturn(new PageImpl<>(List.of()));
        service.myInvitations(student.getId(), PageRequest.of(2, 5));
        var page = org.mockito.ArgumentCaptor.forClass(org.springframework.data.domain.Pageable.class);
        verify(notifications).findByRecipientId(eq(student.getId()), page.capture());
        assertThat(page.getValue().getPageNumber()).isEqualTo(2);
        assertThat(page.getValue().getPageSize()).isEqualTo(5);
        assertThat(page.getValue().getSort().getOrderFor("createdAt")).isNotNull();
        assertThat(page.getValue().getSort().getOrderFor("id")).isNotNull();
    }

    @Test
    void announcementHasClassroomAndServerGeneratedActionUrl() {
        var student = account(AccountRole.STUDENT);
        var classroom = new ClassroomEntity(); classroom.setId(UUID.randomUUID()); classroom.setName("Algorithms");
        var announcement = new com.algolearner.platform.announcement.AnnouncementEntity();
        announcement.setId(UUID.randomUUID()); announcement.setClassroom(classroom);
        var notification = new NotificationEntity(); notification.setId(UUID.randomUUID());
        notification.setType("ANNOUNCEMENT"); notification.setTitle("Exam");
        notification.setAnnouncementId(announcement.getId());
        var context = mock(NotificationRepository.ClassroomContext.class);
        when(context.getNotificationId()).thenReturn(notification.getId());
        when(context.getClassroomId()).thenReturn(classroom.getId());
        when(context.getClassroomName()).thenReturn(classroom.getName());
        when(notifications.findClassroomContexts(any())).thenReturn(List.of(context));
        notification.setLinkUrl("https://untrusted.example/path");
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(notifications.findByRecipientId(eq(student.getId()), any())).thenReturn(new PageImpl<>(List.of(notification)));
        var view = service.myInvitations(student.getId(), PageRequest.of(0, 20)).getData().getItems().getFirst();
        assertThat(view.classroomId()).isEqualTo(classroom.getId());
        assertThat(view.actionUrl()).isEqualTo("/classrooms/" + classroom.getId() + "/announcements/" + announcement.getId());
        assertThat(view.invitationId()).isNull();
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
        account.setRole(role); account.setStatus(AccountStatus.ACTIVE); return account;
    }
}
