package com.algolearner.platform.classroom;

import com.algolearner.platform.auth.*;
import com.algolearner.platform.common.exception.AppException;
import com.algolearner.platform.grading.GradebookRepository;
import com.algolearner.platform.grading.GradeSchemeRevisionRepository;
import com.algolearner.platform.notification.NotificationRepository;
import jakarta.persistence.EntityManager;
import org.hibernate.exception.ConstraintViolationException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import java.sql.SQLException;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import com.algolearner.platform.common.exception.ApiExceptionHandler;
import org.springframework.data.web.PageableHandlerMethodArgumentResolver;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;

class ClassroomServiceTest {
    private final ClassroomRepository classrooms = mock(ClassroomRepository.class);
    private final ClassroomMembershipRepository memberships = mock(ClassroomMembershipRepository.class);
    private final ClassroomJoinRequestRepository requests = mock(ClassroomJoinRequestRepository.class);
    private final ClassroomInvitationRepository invitations = mock(ClassroomInvitationRepository.class);
    private final NotificationRepository notifications = mock(NotificationRepository.class);
    private final AccountRepository accounts = mock(AccountRepository.class);
    private final ClassroomPairLock pairLock = mock(ClassroomPairLock.class);
    private final EntityManager entityManager = mock(EntityManager.class);
    private final Clock clock = Clock.fixed(Instant.parse("2026-11-01T00:00:00Z"), ZoneOffset.UTC);
    private final com.algolearner.platform.practice.ClassroomPracticeRepository practices = mock(com.algolearner.platform.practice.ClassroomPracticeRepository.class);
    private final com.algolearner.platform.notification.NotificationPublisher publisher = mock(com.algolearner.platform.notification.NotificationPublisher.class);
    private final GradebookRepository gradebooks = mock(GradebookRepository.class);
    private final GradeSchemeRevisionRepository revisions = mock(GradeSchemeRevisionRepository.class);
    private final ClassroomService service = new ClassroomService(classrooms, memberships, requests, invitations, notifications, accounts, clock, pairLock, entityManager, mock(com.algolearner.platform.audit.AuditService.class), new AccountIdentityResolver(accounts), practices, publisher, gradebooks, revisions);

    @Test
    void classmatesUseActiveMembershipAndExposeOnlyPrivacySafeFields() throws Exception {
        var teacher = account(AccountRole.TEACHER);
        var student = account(AccountRole.STUDENT);
        var admin = account(AccountRole.ADMIN);
        var outsider = account(AccountRole.STUDENT);
        var removed = account(AccountRole.STUDENT);
        var classroom = classroom(teacher);
        var id = classroom.getId();
        for (var actor : List.of(teacher, student, admin, outsider, removed))
            when(accounts.findById(actor.getId())).thenReturn(Optional.of(actor));
        student.setShortBio("private bio");
        student.setAvatarKey("private-object-key.png");
        var enrolled = new ClassroomMembershipEntity();
        enrolled.setStudent(student);
        enrolled.setStatus(MembershipStatus.ACTIVE);
        enrolled.setJoinedAt(clock.instant());
        var former = new ClassroomMembershipEntity();
        former.setStudent(removed);
        former.setStatus(MembershipStatus.REMOVED);
        when(memberships.findByClassroomIdAndStudentId(id, student.getId())).thenReturn(Optional.of(enrolled));
        when(memberships.findByClassroomIdAndStudentId(id, removed.getId())).thenReturn(Optional.of(former));
        var page = PageRequest.of(0, 100);
        when(memberships.findClassmates(id, MembershipStatus.ACTIVE, AccountStatus.ACTIVE, "Sample", page))
                .thenReturn(new PageImpl<>(List.of(enrolled), page, 1));

        var mvc = MockMvcBuilders
                .standaloneSetup(new ClassroomController(service))
                .setControllerAdvice(new ApiExceptionHandler())
                .setCustomArgumentResolvers(new PageableHandlerMethodArgumentResolver())
                .build();
        String url = "/api/v1/classrooms/{id}/classmates";
        for (var viewer : List.of(student, teacher, admin)) {
            mvc.perform(get(url, id)
                            .param("q", " Sample ").param("size", "500").principal(new UsernamePasswordAuthenticationToken(viewer.getId().toString(), null, List.of())))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.pagination.size").value(100))
                    .andExpect(jsonPath("$.data.items[0].email").doesNotHaveJsonPath())
                    .andExpect(jsonPath("$.data.items[0].bio").doesNotExist())
                    .andExpect(jsonPath("$.data.items[0].displayName").value(student.getUsername()))
                    .andExpect(jsonPath("$.data.items[0].avatarUrl")
                            .value("/api/v1/users/" + student.getUsername() + "/profile/avatar"));
        }
        for (var viewer : List.of(outsider, removed)) {
            mvc.perform(get(url, id)
                            .principal(new UsernamePasswordAuthenticationToken(viewer.getId().toString(), null, List.of())))
                    .andExpect(status().isForbidden());
        }
        student.setProfilePublic(true);
        student.setFullName("Sample Name");
        var item = service.classmates(admin.getId(), id, "Sample", page).getData().getItems().getFirst();
        assertThat(item.bio()).isEqualTo("private bio");
        assertThat(item.displayName()).isEqualTo("Sample Name");
        assertThat(item.joinedAt()).isEqualTo(clock.instant());
    }

    @Test
    void ownerCanUnarchiveWithoutChangingClassroomDataOrJoinConfiguration() {
        var owner = account(AccountRole.TEACHER);
        var classroom = classroom(owner);
        classroom.setStatus(ClassroomStatus.ARCHIVED);
        classroom.setDescription("Retained classroom history");
        classroom.setCodeExpiresAt(clock.instant().minusSeconds(60));
        classroom.setCodeLocked(true);
        classroom.setJoiningOpen(false);
        classroom.setJoinMode(JoinMode.REQUIRE_APPROVAL);
        when(accounts.findById(owner.getId())).thenReturn(Optional.of(owner));

        service.unarchive(owner.getId(), classroom.getId());

        assertThat(classroom.getStatus()).isEqualTo(ClassroomStatus.ACTIVE);
        assertThat(classroom.getOwner()).isSameAs(owner);
        assertThat(classroom.getName()).isEqualTo("A");
        assertThat(classroom.getDescription()).isEqualTo("Retained classroom history");
        assertThat(classroom.getClassCode()).isEqualTo("ABCDEFGH");
        assertThat(classroom.getCodeExpiresAt()).isEqualTo(clock.instant().minusSeconds(60));
        assertThat(classroom.isCodeLocked()).isTrue();
        assertThat(classroom.isJoiningOpen()).isFalse();
        assertThat(classroom.getJoinMode()).isEqualTo(JoinMode.REQUIRE_APPROVAL);
        verify(entityManager).refresh(classroom, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);
        verifyNoInteractions(memberships, requests, invitations, notifications, practices, gradebooks, revisions);
    }

    @Test
    void adminCanUnarchiveAndRepeatedRequestsRemainActive() {
        var owner = account(AccountRole.TEACHER);
        var admin = account(AccountRole.ADMIN);
        var classroom = classroom(owner);
        classroom.setStatus(ClassroomStatus.ARCHIVED);
        when(accounts.findById(admin.getId())).thenReturn(Optional.of(admin));

        service.unarchive(admin.getId(), classroom.getId());
        service.unarchive(admin.getId(), classroom.getId());

        assertThat(classroom.getStatus()).isEqualTo(ClassroomStatus.ACTIVE);
        assertThat(classroom.getOwner()).isSameAs(owner);
    }

    @ParameterizedTest
    @EnumSource(value = AccountRole.class, names = {"STUDENT", "TEACHER"})
    void nonOwnerCannotUnarchive(AccountRole role) {
        var classroom = classroom(account(AccountRole.TEACHER));
        var actor = account(role);
        classroom.setStatus(ClassroomStatus.ARCHIVED);
        when(accounts.findById(actor.getId())).thenReturn(Optional.of(actor));

        assertThatThrownBy(() -> service.unarchive(actor.getId(), classroom.getId()))
                .isInstanceOf(AppException.class)
                .extracting(e -> ((AppException) e).getErrorCode()).isEqualTo("FORBIDDEN_OPERATION");
        assertThat(classroom.getStatus()).isEqualTo(ClassroomStatus.ARCHIVED);
        verifyNoInteractions(memberships, requests, invitations, notifications);
    }

    @Test
    void inactiveOwnerCannotUnarchive() {
        var owner = account(AccountRole.TEACHER);
        var classroom = classroom(owner);
        classroom.setStatus(ClassroomStatus.ARCHIVED);
        owner.setStatus(AccountStatus.SUSPENDED);
        when(accounts.findById(owner.getId())).thenReturn(Optional.of(owner));

        assertThatThrownBy(() -> service.unarchive(owner.getId(), classroom.getId()))
                .isInstanceOf(AppException.class)
                .extracting(e -> ((AppException) e).getErrorCode()).isEqualTo("FORBIDDEN_OPERATION");
        assertThat(classroom.getStatus()).isEqualTo(ClassroomStatus.ARCHIVED);
        verifyNoInteractions(entityManager);
    }

    @Test
    void invitationCreatesNotificationForInvitedStudent() {
        var owner = account(AccountRole.TEACHER); var student = account(AccountRole.STUDENT); var classroom = classroom(owner);
        when(accounts.findById(owner.getId())).thenReturn(Optional.of(owner));
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(accounts.findByEmailIgnoreCase(student.getEmail())).thenReturn(Optional.of(student));
        var id = service.invite(owner.getId(), classroom.getId(), new ClassroomDtos.Invite(student.getEmail(), clock.instant().plusSeconds(3600)));
        verify(invitations).save(argThat(invitation -> invitation.getId().equals(id) && invitation.getStudent() == student));
        verify(publisher).publish(argThat(command -> command.type() == com.algolearner.platform.notification.NotificationType.CLASS_INVITATION
                && command.targetId().equals(id) && command.classroomId().equals(classroom.getId())
                && command.dedupKey().equals("CLASS_INVITATION:" + id)), eq(student.getId()));
    }

    @Test
    void acceptingInvitationMarksItsNotificationRead() {
        var owner = account(AccountRole.TEACHER); var student = account(AccountRole.STUDENT); var classroom = classroom(owner);
        var invitation = invitation(classroom, student, clock.instant().plusSeconds(3600));
        var notification = new com.algolearner.platform.notification.NotificationEntity();
        notification.setId(UUID.randomUUID()); notification.setRecipient(student); notification.setInvitation(invitation);
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(invitations.findById(invitation.getId())).thenReturn(Optional.of(invitation));
        when(notifications.findByInvitationId(invitation.getId())).thenReturn(Optional.of(notification));
        service.acceptInvitation(student.getId(), invitation.getId());
        assertThat(invitation.getStatus()).isEqualTo(InvitationStatus.ACCEPTED);
        assertThat(notification.getReadAt()).isEqualTo(clock.instant());
    }

    @Test
    void closedClassRejectsInvitationAcceptanceWithoutChangingMembership() {
        var owner = account(AccountRole.TEACHER); var student = account(AccountRole.STUDENT); var classroom = classroom(owner);
        classroom.setJoiningOpen(false);
        var invitation = invitation(classroom, student, clock.instant().plusSeconds(3600));
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(invitations.findById(invitation.getId())).thenReturn(Optional.of(invitation));

        assertThatThrownBy(() -> service.acceptInvitation(student.getId(), invitation.getId()))
                .isInstanceOf(AppException.class).extracting(e -> ((AppException) e).getErrorCode()).isEqualTo("JOINING_CLOSED");
        assertThat(invitation.getStatus()).isEqualTo(InvitationStatus.PENDING);
        verifyNoInteractions(memberships);
    }

    @Test
    void decliningInvitationMarksItsNotificationRead() {
        var owner = account(AccountRole.TEACHER); var student = account(AccountRole.STUDENT); var classroom = classroom(owner);
        var invitation = invitation(classroom, student, clock.instant().plusSeconds(3600));
        var notification = new com.algolearner.platform.notification.NotificationEntity();
        notification.setId(UUID.randomUUID()); notification.setRecipient(student); notification.setInvitation(invitation);
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(invitations.findById(invitation.getId())).thenReturn(Optional.of(invitation));
        when(notifications.findByInvitationId(invitation.getId())).thenReturn(Optional.of(notification));
        service.declineInvitation(student.getId(), invitation.getId());
        assertThat(invitation.getStatus()).isEqualTo(InvitationStatus.DECLINED);
        assertThat(notification.getReadAt()).isEqualTo(clock.instant());
    }

    @Test
    void studentCanDeclineInvitationAfterClassIsArchived() {
        var owner = account(AccountRole.TEACHER); var student = account(AccountRole.STUDENT); var classroom = classroom(owner);
        classroom.setStatus(ClassroomStatus.ARCHIVED);
        var invitation = invitation(classroom, student, clock.instant().plusSeconds(3600));
        var notification = new com.algolearner.platform.notification.NotificationEntity();
        notification.setId(UUID.randomUUID()); notification.setRecipient(student); notification.setInvitation(invitation);
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(invitations.findById(invitation.getId())).thenReturn(Optional.of(invitation));
        when(notifications.findByInvitationId(invitation.getId())).thenReturn(Optional.of(notification));

        service.declineInvitation(student.getId(), invitation.getId());

        assertThat(invitation.getStatus()).isEqualTo(InvitationStatus.DECLINED);
        assertThat(notification.getReadAt()).isEqualTo(clock.instant());
        verifyNoInteractions(memberships);
    }

    @Test
    void archivedClassRejectsInvitationAcceptance() {
        var owner = account(AccountRole.TEACHER); var student = account(AccountRole.STUDENT); var classroom = classroom(owner);
        classroom.setStatus(ClassroomStatus.ARCHIVED);
        var invitation = invitation(classroom, student, clock.instant().plusSeconds(3600));
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(invitations.findById(invitation.getId())).thenReturn(Optional.of(invitation));

        assertThatThrownBy(() -> service.acceptInvitation(student.getId(), invitation.getId()))
                .isInstanceOf(AppException.class).extracting(e -> ((AppException) e).getErrorCode()).isEqualTo("CLASS_ARCHIVED");
        verifyNoInteractions(memberships);
    }

    @Test
    void removingStudentRevokesOnlyTheirStillValidInvitations() {
        var owner = account(AccountRole.TEACHER); var student = account(AccountRole.STUDENT); var classroom = classroom(owner);
        var membership = new ClassroomMembershipEntity(); membership.setId(UUID.randomUUID()); membership.setClassroom(classroom);
        membership.setStudent(student); membership.setStatus(MembershipStatus.ACTIVE);
        var pending = invitation(classroom, student, clock.instant().plusSeconds(3600));
        var expired = invitation(classroom, student, clock.instant().minusSeconds(1));
        when(accounts.findById(owner.getId())).thenReturn(Optional.of(owner));
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), student.getId())).thenReturn(Optional.of(membership));
        when(invitations.findByClassroomIdAndStudentIdAndStatus(classroom.getId(), student.getId(), InvitationStatus.PENDING))
                .thenReturn(List.of(pending, expired));

        service.removeStudent(owner.getId(), classroom.getId(), student.getId());

        assertThat(membership.getStatus()).isEqualTo(MembershipStatus.REMOVED);
        assertThat(pending.getStatus()).isEqualTo(InvitationStatus.REVOKED);
        assertThat(expired.getStatus()).isEqualTo(InvitationStatus.PENDING);
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(invitations.findById(pending.getId())).thenReturn(Optional.of(pending));
        assertThatThrownBy(() -> service.acceptInvitation(student.getId(), pending.getId()))
                .isInstanceOf(AppException.class).extracting(e -> ((AppException) e).getErrorCode()).isEqualTo("INVITATION_UNAVAILABLE");
        assertThat(membership.getStatus()).isEqualTo(MembershipStatus.REMOVED);
    }

    @Test
    void leavingClassRevokesPreviousPendingInvitationsBeforeRejoin() {
        var owner = account(AccountRole.TEACHER); var student = account(AccountRole.STUDENT); var classroom = classroom(owner);
        var membership = new ClassroomMembershipEntity(); membership.setId(UUID.randomUUID()); membership.setClassroom(classroom);
        membership.setStudent(student); membership.setStatus(MembershipStatus.ACTIVE);
        var pending = invitation(classroom, student, clock.instant().plusSeconds(3600));
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), student.getId())).thenReturn(Optional.of(membership));
        when(invitations.findByClassroomIdAndStudentIdAndStatus(classroom.getId(), student.getId(), InvitationStatus.PENDING))
                .thenReturn(List.of(pending));

        service.leave(student.getId(), classroom.getId());

        assertThat(membership.getStatus()).isEqualTo(MembershipStatus.LEFT);
        assertThat(pending.getStatus()).isEqualTo(InvitationStatus.REVOKED);
    }

    @Test
    void ownerCanListSentInvitationsButOtherTeacherCannot() {
        var owner = account(AccountRole.TEACHER); var other = account(AccountRole.TEACHER); var student = account(AccountRole.STUDENT);
        var classroom = classroom(owner); var invitation = invitation(classroom, student, clock.instant().plusSeconds(3600));
        when(accounts.findById(owner.getId())).thenReturn(Optional.of(owner));
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(invitations.findByClassroomId(eq(classroom.getId()), any())).thenReturn(new PageImpl<>(List.of(invitation)));
        var page = service.sentInvitations(owner.getId(), classroom.getId(), PageRequest.of(0, 20));
        assertThat(page.getData().getItems()).hasSize(1);
        assertThat(page.getData().getItems().get(0).studentEmail()).isEqualTo(student.getEmail());
        when(accounts.findById(other.getId())).thenReturn(Optional.of(other));
        assertThatThrownBy(() -> service.sentInvitations(other.getId(), classroom.getId(), PageRequest.of(0, 20)))
                .isInstanceOf(AppException.class).extracting(e -> ((AppException) e).getHttpStatus().value()).isEqualTo(403);
    }

    @Test
    void studentSeesOwnExpiredAndRevokedInvitationNotifications() {
        var student = account(AccountRole.STUDENT); var owner = account(AccountRole.TEACHER); var classroom = classroom(owner);
        var expired = invitation(classroom, student, clock.instant().minusSeconds(1));
        var revoked = invitation(classroom, student, clock.instant().plusSeconds(3600)); revoked.setStatus(InvitationStatus.REVOKED);
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(invitations.findByStudentId(eq(student.getId()), any())).thenReturn(new PageImpl<>(List.of(expired, revoked)));
        var page = service.myInvitations(student.getId(), PageRequest.of(0, 20));
        assertThat(page.getData().getItems()).extracting(ClassroomDtos.InvitationView::status).containsExactly("EXPIRED", "REVOKED");
    }

    @Test
    void teacherCreatesPrivateActiveClassWithGeneratedCode() {
        var teacher = account(AccountRole.TEACHER); when(accounts.findById(teacher.getId())).thenReturn(Optional.of(teacher));
        when(classrooms.existsByClassCode(any())).thenReturn(false); when(classrooms.saveAndFlush(any())).thenAnswer(i -> i.getArgument(0));
        var result = service.create(teacher.getId(), new ClassroomDtos.Create(" Algorithms ", "desc", JoinMode.AUTO_JOIN, null, null));
        assertThat(result.name()).isEqualTo("Algorithms"); assertThat(result.status()).isEqualTo("ACTIVE");
        assertThat(result.ownerId()).isEqualTo(teacher.getId()); assertThat(result.classCode()).hasSize(8);
        verify(gradebooks).save(argThat(gradebook -> gradebook.getClassroomId().equals(result.id())
                && !gradebook.isShowOverall() && gradebook.getActiveSchemeRevisionId() == null
                && gradebook.getVersion() == 0));
    }

    @Test
    void nonOwnerCannotChangeJoiningConfiguration() {
        var owner = account(AccountRole.TEACHER); var other = account(AccountRole.TEACHER); var classroom = classroom(owner);
        when(accounts.findById(other.getId())).thenReturn(Optional.of(other));
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        assertThatThrownBy(() -> service.configureCode(other.getId(), classroom.getId(), new ClassroomDtos.CodeConfig(null, false, true, JoinMode.AUTO_JOIN)))
                .isInstanceOf(AppException.class).extracting(e -> ((AppException) e).getHttpStatus().value()).isEqualTo(403);
    }

    @Test
    void lockedCodeBlocksStudentJoinBeforeMembershipMutation() {
        var student = account(AccountRole.STUDENT); var owner = account(AccountRole.TEACHER); var classroom = classroom(owner); classroom.setCodeLocked(true);
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student)); when(classrooms.findByClassCode("ABCDEFGH")).thenReturn(Optional.of(classroom));
        assertThatThrownBy(() -> service.join(student.getId(), new ClassroomDtos.JoinByCode("abcdefgh")))
                .isInstanceOf(AppException.class).extracting(e -> ((AppException) e).getErrorCode()).isEqualTo("CLASS_CODE_LOCKED");
        verifyNoInteractions(memberships);
    }

    @Test
    void autoJoinActivatesExistingFormerMembershipWithoutCreatingAnotherHistoryRecord() {
        var student = account(AccountRole.STUDENT); var owner = account(AccountRole.TEACHER); var classroom = classroom(owner);
        var former = new ClassroomMembershipEntity(); former.setId(UUID.randomUUID()); former.setStatus(MembershipStatus.LEFT);
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student)); when(classrooms.findByClassCode("ABCDEFGH")).thenReturn(Optional.of(classroom));
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), student.getId())).thenReturn(Optional.of(former));
        var result = service.join(student.getId(), new ClassroomDtos.JoinByCode("ABCDEFGH"));
        assertThat(result.outcome()).isEqualTo("JOINED"); assertThat(former.getStatus()).isEqualTo(MembershipStatus.ACTIVE);
        assertThat(former.getEndedAt()).isNull(); verify(memberships, never()).save(any());
    }

    @Test
    void requireApprovalCreatesPendingRequestInsteadOfMembership() {
        var student = account(AccountRole.STUDENT); var owner = account(AccountRole.TEACHER); var classroom = classroom(owner); classroom.setJoinMode(JoinMode.REQUIRE_APPROVAL);
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student)); when(classrooms.findByClassCode("ABCDEFGH")).thenReturn(Optional.of(classroom));
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), student.getId())).thenReturn(Optional.empty());
        when(requests.findByClassroomIdAndStudentIdAndStatus(classroom.getId(), student.getId(), JoinRequestStatus.PENDING_APPROVAL)).thenReturn(Optional.empty());
        var result = service.join(student.getId(), new ClassroomDtos.JoinByCode("ABCDEFGH"));
        assertThat(result.outcome()).isEqualTo("PENDING_APPROVAL"); assertThat(result.requestId()).isNotNull();
        verify(requests).save(any(ClassroomJoinRequestEntity.class)); verify(memberships, never()).save(any());
    }

    @Test
    void regenerateChangesCodeWithoutTouchingMemberships() {
        var teacher = account(AccountRole.TEACHER); var classroom = classroom(teacher);
        when(accounts.findById(teacher.getId())).thenReturn(Optional.of(teacher));
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom)); when(classrooms.existsByClassCode(any())).thenReturn(false);
        var updated = service.regenerateCode(teacher.getId(), classroom.getId());
        assertThat(updated.classCode()).hasSize(8).isNotEqualTo("ABCDEFGH"); verifyNoInteractions(memberships);
    }

    @Test
    void deleteRejectsClassWithGradebookRevisionsBeforeDeleting() {
        var teacher = account(AccountRole.TEACHER);
        var classroom = classroom(teacher);
        when(accounts.findById(teacher.getId())).thenReturn(Optional.of(teacher));
        when(revisions.existsForClassroom(classroom.getId())).thenReturn(true);

        assertThatThrownBy(() -> service.delete(teacher.getId(), classroom.getId()))
                .isInstanceOfSatisfying(AppException.class, exception -> {
                    assertThat(exception.getHttpStatus().value()).isEqualTo(409);
                    assertThat(exception.getErrorCode()).isEqualTo("CLASS_HAS_RETAINED_DATA");
                });
        verify(classrooms, never()).delete(any());
    }

    @Test
    void deleteMapsConcurrentRevisionForeignKeyViolationToConflict() {
        var teacher = account(AccountRole.TEACHER);
        var classroom = classroom(teacher);
        when(accounts.findById(teacher.getId())).thenReturn(Optional.of(teacher));
        var violation = new ConstraintViolationException("revision FK", new SQLException("FK violation", "23503"),
                "tbl_grade_scheme_revision_gradebook_id_fkey");
        doThrow(new DataIntegrityViolationException("delete failed", violation)).when(classrooms).flush();

        assertThatThrownBy(() -> service.delete(teacher.getId(), classroom.getId()))
                .isInstanceOfSatisfying(AppException.class, exception -> {
                    assertThat(exception.getHttpStatus().value()).isEqualTo(409);
                    assertThat(exception.getErrorCode()).isEqualTo("CLASS_HAS_RETAINED_DATA");
                });
        verify(classrooms).delete(classroom);
    }

    @Test
    void deleteRejectsClassWithRetainedMembershipHistory() {
        var teacher = account(AccountRole.TEACHER); var classroom = classroom(teacher);
        when(accounts.findById(teacher.getId())).thenReturn(Optional.of(teacher)); when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(memberships.existsByClassroomId(classroom.getId())).thenReturn(true);
        assertThatThrownBy(() -> service.delete(teacher.getId(), classroom.getId()))
                .isInstanceOf(AppException.class).extracting(e -> ((AppException) e).getErrorCode()).isEqualTo("CLASS_HAS_RETAINED_DATA");
        verify(classrooms, never()).delete(any());
    }

    @Test
    void deleteRejectsClassWithPracticesInsteadOfFailingOnTheForeignKey() {
        var teacher = account(AccountRole.TEACHER); var classroom = classroom(teacher);
        when(accounts.findById(teacher.getId())).thenReturn(Optional.of(teacher)); when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(practices.existsByClassroomId(classroom.getId())).thenReturn(true);
        assertThatThrownBy(() -> service.delete(teacher.getId(), classroom.getId()))
                .isInstanceOf(AppException.class).extracting(e -> ((AppException) e).getErrorCode()).isEqualTo("CLASS_HAS_RETAINED_DATA");
        verify(classrooms, never()).delete(any());
    }

    @Test
    void closedClassRejectsJoinEvenWhenCodeIsOtherwiseValid() {
        var student = account(AccountRole.STUDENT); var owner = account(AccountRole.TEACHER); var classroom = classroom(owner); classroom.setJoiningOpen(false);
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student)); when(classrooms.findByClassCode("ABCDEFGH")).thenReturn(Optional.of(classroom));
        assertThatThrownBy(() -> service.join(student.getId(), new ClassroomDtos.JoinByCode("ABCDEFGH")))
                .isInstanceOf(AppException.class).extracting(e -> ((AppException) e).getErrorCode()).isEqualTo("JOINING_CLOSED");
    }

    @Test
    void ownerApprovalActivatesStudentMembershipAndCompletesRequest() {
        var owner = account(AccountRole.TEACHER); var student = account(AccountRole.STUDENT); var classroom = classroom(owner);
        var request = new ClassroomJoinRequestEntity(); request.setId(UUID.randomUUID()); request.setClassroom(classroom); request.setStudent(student); request.setStatus(JoinRequestStatus.PENDING_APPROVAL);
        when(accounts.findById(owner.getId())).thenReturn(Optional.of(owner)); when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom)); when(requests.findById(request.getId())).thenReturn(Optional.of(request));
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), student.getId())).thenReturn(Optional.empty());
        service.approve(owner.getId(), classroom.getId(), request.getId());
        assertThat(request.getStatus()).isEqualTo(JoinRequestStatus.APPROVED);
        verify(memberships).save(any(ClassroomMembershipEntity.class));
    }

    @Test
    void closedClassRejectsApprovalOfPendingRequest() {
        var owner = account(AccountRole.TEACHER); var student = account(AccountRole.STUDENT); var classroom = classroom(owner);
        classroom.setJoiningOpen(false);
        var request = new ClassroomJoinRequestEntity(); request.setId(UUID.randomUUID()); request.setClassroom(classroom);
        request.setStudent(student); request.setStatus(JoinRequestStatus.PENDING_APPROVAL);
        when(accounts.findById(owner.getId())).thenReturn(Optional.of(owner));
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));

        assertThatThrownBy(() -> service.approve(owner.getId(), classroom.getId(), request.getId()))
                .isInstanceOf(AppException.class).extracting(e -> ((AppException) e).getErrorCode()).isEqualTo("JOINING_CLOSED");
        verifyNoInteractions(memberships);
    }

    @Test
    void directAddApprovesExistingPendingRequest() {
        var owner = account(AccountRole.TEACHER); var student = account(AccountRole.STUDENT); var classroom = classroom(owner);
        var request = new ClassroomJoinRequestEntity(); request.setId(UUID.randomUUID()); request.setClassroom(classroom);
        request.setStudent(student); request.setStatus(JoinRequestStatus.PENDING_APPROVAL);
        when(accounts.findById(owner.getId())).thenReturn(Optional.of(owner));
        when(accounts.findForIdentityResolution(student.getUsername())).thenReturn(List.of(student));
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), student.getId())).thenReturn(Optional.empty());
        when(requests.findByClassroomIdAndStudentIdAndStatus(classroom.getId(), student.getId(), JoinRequestStatus.PENDING_APPROVAL))
                .thenReturn(Optional.of(request));

        service.directAdd(owner.getId(), classroom.getId(), new ClassroomDtos.DirectAdd(student.getUsername()));

        assertThat(request.getStatus()).isEqualTo(JoinRequestStatus.APPROVED);
        verify(memberships).save(any(ClassroomMembershipEntity.class));
    }

    @Test
    void expiredInvitationCannotCreateMembership() {
        var student = account(AccountRole.STUDENT); var owner = account(AccountRole.TEACHER); var classroom = classroom(owner);
        var invitation = new ClassroomInvitationEntity(); invitation.setId(UUID.randomUUID()); invitation.setClassroom(classroom); invitation.setStudent(student);
        invitation.setStatus(InvitationStatus.PENDING); invitation.setExpiresAt(clock.instant().minusSeconds(1));
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student)); when(invitations.findById(invitation.getId())).thenReturn(Optional.of(invitation));
        assertThatThrownBy(() -> service.acceptInvitation(student.getId(), invitation.getId()))
                .isInstanceOf(AppException.class).extracting(e -> ((AppException) e).getErrorCode()).isEqualTo("INVITATION_UNAVAILABLE");
        assertThat(invitation.getStatus()).isEqualTo(InvitationStatus.PENDING); verifyNoInteractions(memberships);
    }

    @Test
    void adminTransfersOwnershipAtomicallyToActiveTeacher() {
        var admin = account(AccountRole.ADMIN); var oldOwner = account(AccountRole.TEACHER); var newOwner = account(AccountRole.TEACHER); var classroom = classroom(oldOwner);
        when(accounts.findById(admin.getId())).thenReturn(Optional.of(admin)); when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(accounts.findById(newOwner.getId())).thenReturn(Optional.of(newOwner));
        service.transferOwner(admin.getId(), classroom.getId(), newOwner.getId());
        assertThat(classroom.getOwner()).isSameAs(newOwner);
    }

    @Test
    void inactiveOwnerCannotManageClassroom() {
        var teacher = account(AccountRole.TEACHER); teacher.setStatus(AccountStatus.SUSPENDED);
        var classroom = classroom(teacher);
        when(accounts.findById(teacher.getId())).thenReturn(Optional.of(teacher));
        assertThatThrownBy(() -> service.configureCode(teacher.getId(), classroom.getId(), new ClassroomDtos.CodeConfig(null, false, true, JoinMode.AUTO_JOIN)))
                .isInstanceOf(AppException.class).extracting(e -> ((AppException) e).getHttpStatus().value()).isEqualTo(403);
        verifyNoInteractions(classrooms);
    }

    @Test
    void inactiveOwnerMakesClassReadOnlyUntilRestored() {
        var student = account(AccountRole.STUDENT); var owner = account(AccountRole.TEACHER); var classroom = classroom(owner);
        owner.setStatus(AccountStatus.SUSPENDED);
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(classrooms.findByClassCode("ABCDEFGH")).thenReturn(Optional.of(classroom));
        assertThatThrownBy(() -> service.join(student.getId(), new ClassroomDtos.JoinByCode("ABCDEFGH")))
                .isInstanceOf(AppException.class).extracting(e -> ((AppException) e).getErrorCode()).isEqualTo("CLASS_READ_ONLY");
        verifyNoInteractions(memberships, requests);

        owner.setStatus(AccountStatus.ACTIVE);
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), student.getId())).thenReturn(Optional.empty());
        assertThat(service.join(student.getId(), new ClassroomDtos.JoinByCode("ABCDEFGH")).outcome()).isEqualTo("JOINED");
        verify(memberships).save(any(ClassroomMembershipEntity.class));
    }

    @Test
    void ownerCanRejectPendingJoinRequestWithoutCreatingMembership() {
        var owner = account(AccountRole.TEACHER);
        var student = account(AccountRole.STUDENT);
        var classroom = classroom(owner);
        var request = new ClassroomJoinRequestEntity();
        request.setId(UUID.randomUUID());
        request.setClassroom(classroom);
        request.setStudent(student);
        request.setStatus(JoinRequestStatus.PENDING_APPROVAL);
        when(accounts.findById(owner.getId())).thenReturn(Optional.of(owner));
        when(requests.findById(request.getId())).thenReturn(Optional.of(request));

        service.reject(owner.getId(), classroom.getId(), request.getId());

        assertThat(request.getStatus()).isEqualTo(JoinRequestStatus.REJECTED);
        verify(pairLock).lock(classroom.getId(), student.getId());
        verifyNoInteractions(memberships);
    }

    @Test
    void nonOwnerCannotRejectJoinRequest() {
        var owner = account(AccountRole.TEACHER);
        var intruder = account(AccountRole.TEACHER);
        var classroom = classroom(owner);
        when(accounts.findById(intruder.getId())).thenReturn(Optional.of(intruder));

        assertThatThrownBy(() -> service.reject(intruder.getId(), classroom.getId(), UUID.randomUUID()))
                .isInstanceOf(AppException.class)
                .extracting(e -> ((AppException) e).getHttpStatus().value())
                .isEqualTo(403);
        verifyNoInteractions(requests, memberships);
    }

    @Test
    void rejectingNonPendingJoinRequestThrowsNotFound() {
        var owner = account(AccountRole.TEACHER);
        var student = account(AccountRole.STUDENT);
        var classroom = classroom(owner);
        var request = new ClassroomJoinRequestEntity();
        request.setId(UUID.randomUUID());
        request.setClassroom(classroom);
        request.setStudent(student);
        request.setStatus(JoinRequestStatus.APPROVED);
        when(accounts.findById(owner.getId())).thenReturn(Optional.of(owner));
        when(requests.findById(request.getId())).thenReturn(Optional.of(request));

        assertThatThrownBy(() -> service.reject(owner.getId(), classroom.getId(), request.getId()))
                .isInstanceOf(AppException.class)
                .extracting(e -> ((AppException) e).getErrorCode())
                .isEqualTo("JOIN_REQUEST_NOT_FOUND");
        verifyNoInteractions(memberships);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"", "  ", "a", "ab", "  ab  "})
    void createAndUpdateRejectClassroomNamesShorterThanThreeTrimmedCharacters(String shortName) {
        var teacher = account(AccountRole.TEACHER);
        var existing = classroom(teacher);
        when(accounts.findById(teacher.getId())).thenReturn(Optional.of(teacher));

        assertThatThrownBy(() -> service.create(teacher.getId(),
                new ClassroomDtos.Create(shortName, "desc", JoinMode.AUTO_JOIN, null, null)))
                .isInstanceOf(AppException.class)
                .extracting(e -> ((AppException) e).getErrorCode())
                .isEqualTo("VALIDATION_FAILED");

        assertThatThrownBy(() -> service.update(teacher.getId(), existing.getId(),
                new ClassroomDtos.Update(shortName, "desc")))
                .isInstanceOf(AppException.class)
                .extracting(e -> ((AppException) e).getErrorCode())
                .isEqualTo("VALIDATION_FAILED");
    }

    private AccountEntity account(AccountRole role) { var a = new AccountEntity(); a.setId(UUID.randomUUID()); a.setRole(role); a.setStatus(AccountStatus.ACTIVE); a.setUsername(UUID.randomUUID().toString()); a.setEmail(UUID.randomUUID()+"@example.test"); return a; }
    private ClassroomEntity classroom(AccountEntity owner) { var c=new ClassroomEntity(); c.setId(UUID.randomUUID()); c.setOwner(owner); c.setName("A"); c.setStatus(ClassroomStatus.ACTIVE); c.setClassCode("ABCDEFGH"); c.setJoiningOpen(true); c.setJoinMode(JoinMode.AUTO_JOIN); when(classrooms.findById(c.getId())).thenReturn(Optional.of(c)); return c; }
    private ClassroomInvitationEntity invitation(ClassroomEntity classroom, AccountEntity student, Instant expiry) {
        var invitation = new ClassroomInvitationEntity(); invitation.setId(UUID.randomUUID()); invitation.setClassroom(classroom);
        invitation.setStudent(student); invitation.setStatus(InvitationStatus.PENDING); invitation.setExpiresAt(expiry);
        return invitation;
    }
}
