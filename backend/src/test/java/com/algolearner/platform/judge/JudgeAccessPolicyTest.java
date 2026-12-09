package com.algolearner.platform.judge;

import com.algolearner.platform.auth.*;
import com.algolearner.platform.classroom.*;
import com.algolearner.platform.common.exception.AppException;
import org.junit.jupiter.api.Test;

import java.util.Optional;
import java.util.UUID;

import static com.algolearner.platform.judge.JudgeTypes.JudgeContextType.CLASS_ASSIGNMENT;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

class JudgeAccessPolicyTest {
    private final ClassroomRepository classrooms = mock(ClassroomRepository.class);
    private final ClassroomMembershipRepository memberships = mock(ClassroomMembershipRepository.class);
    private final org.springframework.jdbc.core.JdbcTemplate jdbc = mock(org.springframework.jdbc.core.JdbcTemplate.class);
    private final JudgeAccessPolicy policy = new JudgeAccessPolicy(classrooms, memberships, jdbc);

    @Test
    void unpublishedCatalogProblemRejectsExecution() {
        var actor=account(AccountRole.STUDENT);
        var problem=classProblem(actor);
        problem.setContextType(JudgeTypes.JudgeContextType.PUBLIC_PROBLEM);
        when(jdbc.queryForObject(anyString(),eq(Boolean.class),eq(problem.getContextId()))).thenReturn(false);
        assertThatThrownBy(() -> policy.requireExecute(actor,problem)).isInstanceOf(AppException.class);
    }

    @Test
    void ownershipTransferImmediatelyGivesNewOwnerManageAccess() {
        AccountEntity oldCreator = account(AccountRole.TEACHER);
        AccountEntity newOwner = account(AccountRole.TEACHER);
        JudgeProblemEntity problem = classProblem(oldCreator);
        ClassroomEntity classroom = classroom(problem.getClassroomId(), newOwner);
        when(classrooms.findById(problem.getClassroomId())).thenReturn(Optional.of(classroom));
        when(jdbc.queryForObject(anyString(),eq(Boolean.class),eq(problem.getContextId()),eq(problem.getClassroomId()))).thenReturn(true);

        policy.requireManage(newOwner, problem);
        policy.requireExecute(newOwner, problem);
    }

    @Test
    void ownershipTransferRevokesOldProblemCreatorAccess() {
        AccountEntity oldCreator = account(AccountRole.TEACHER);
        AccountEntity newOwner = account(AccountRole.TEACHER);
        JudgeProblemEntity problem = classProblem(oldCreator);
        when(classrooms.findById(problem.getClassroomId()))
                .thenReturn(Optional.of(classroom(problem.getClassroomId(), newOwner)));

        assertThatThrownBy(() -> policy.requireManage(oldCreator, problem))
                .isInstanceOf(AppException.class)
                .extracting(error -> ((AppException) error).getErrorCode()).isEqualTo("NOT_CLASS_OWNER");
        assertThatThrownBy(() -> policy.requireExecute(oldCreator, problem)).isInstanceOf(AppException.class);
    }

    @Test
    void archivedClassRejectsExecutionButKeepsAuthorizedHistoryReadable() {
        var actor=account(AccountRole.TEACHER);var problem=classProblem(actor);
        var classroom=classroom(problem.getClassroomId(),actor);classroom.setStatus(ClassroomStatus.ARCHIVED);
        when(classrooms.findById(problem.getClassroomId())).thenReturn(Optional.of(classroom));
        when(jdbc.queryForObject(anyString(),eq(Boolean.class),eq(problem.getContextId()),eq(problem.getClassroomId()))).thenReturn(true);
        assertThatThrownBy(()->policy.requireExecute(actor,problem)).isInstanceOfSatisfying(AppException.class,
                error->org.assertj.core.api.Assertions.assertThat(error.getErrorCode()).isEqualTo("CLASSROOM_UNAVAILABLE"));
        policy.requireManageRead(actor,problem);
    }

    @Test
    void genericAssignmentCannotBypassAttemptValidation() {
        var owner=account(AccountRole.TEACHER);var actor=account(AccountRole.STUDENT);var problem=classProblem(owner);
        when(classrooms.findById(problem.getClassroomId())).thenReturn(Optional.of(classroom(problem.getClassroomId(),owner)));
        when(jdbc.queryForObject(anyString(),eq(Boolean.class),eq(problem.getContextId()),eq(problem.getClassroomId()))).thenReturn(true);
        var member=new ClassroomMembershipEntity();member.setStatus(MembershipStatus.ACTIVE);
        when(memberships.findByClassroomIdAndStudentId(problem.getClassroomId(),actor.getId())).thenReturn(Optional.of(member));
        assertThatThrownBy(()->policy.requireExecute(actor,problem)).isInstanceOfSatisfying(AppException.class,
                error->org.assertj.core.api.Assertions.assertThat(error.getErrorCode()).isEqualTo("ASSIGNMENT_EXECUTION_REQUIRES_ATTEMPT"));
    }

    private static JudgeProblemEntity classProblem(AccountEntity creator) {
        JudgeProblemEntity problem = new JudgeProblemEntity();
        problem.setOwner(creator);
        problem.setContextType(CLASS_ASSIGNMENT);
        problem.setContextId(UUID.randomUUID());
        problem.setClassroomId(UUID.randomUUID());
        problem.setActive(true);
        return problem;
    }

    private static ClassroomEntity classroom(UUID id, AccountEntity owner) {
        ClassroomEntity classroom = new ClassroomEntity();
        classroom.setId(id);
        classroom.setOwner(owner);
        classroom.setStatus(ClassroomStatus.ACTIVE);
        return classroom;
    }

    private static AccountEntity account(AccountRole role) {
        UUID id = UUID.randomUUID();
        AccountEntity account = new AccountEntity();
        account.setId(id);
        account.setUsername(id.toString());
        account.setEmail(id + "@test.local");
        account.setRole(role);
        account.setStatus(AccountStatus.ACTIVE);
        return account;
    }
}
