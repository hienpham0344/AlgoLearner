package com.algolearner.platform.assignment;

import com.algolearner.platform.auth.AccountEntity;
import com.algolearner.platform.auth.AccountRepository;
import com.algolearner.platform.auth.AccountRole;
import com.algolearner.platform.auth.AccountStatus;
import com.algolearner.platform.classroom.ClassroomEntity;
import com.algolearner.platform.classroom.ClassroomMembershipEntity;
import com.algolearner.platform.classroom.ClassroomMembershipRepository;
import com.algolearner.platform.classroom.ClassroomRepository;
import com.algolearner.platform.classroom.ClassroomStatus;
import com.algolearner.platform.classroom.MembershipStatus;
import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ResourceNotFoundException;
import com.algolearner.platform.common.exception.ErrorCode;
import com.algolearner.platform.common.security.AccountAccess;
import com.algolearner.platform.notification.NotificationPublisher;
import com.algolearner.platform.lesson.LessonLinkedItemRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class AssignmentServiceTest {

    private final AssignmentRepository assignments = mock(AssignmentRepository.class);
    private final AssignmentQuestionRepository questions = mock(AssignmentQuestionRepository.class);
    private final AssignmentQuestionOptionRepository options = mock(AssignmentQuestionOptionRepository.class);
    private final AssignmentAttemptRepository attempts = mock(AssignmentAttemptRepository.class);
    private final AssignmentAnswerRepository answers = mock(AssignmentAnswerRepository.class);
    private final AssignmentRejudgeLogRepository rejudgeLogs = mock(AssignmentRejudgeLogRepository.class);
    private final ClassroomRepository classrooms = mock(ClassroomRepository.class);
    private final ClassroomMembershipRepository memberships = mock(ClassroomMembershipRepository.class);
    private final AccountRepository accounts = mock(AccountRepository.class);
    private final NotificationPublisher notifications = mock(NotificationPublisher.class);
    private final LessonLinkedItemRepository linkedItems = mock(LessonLinkedItemRepository.class);
    private final Clock clock = Clock.fixed(Instant.parse("2026-11-01T12:00:00Z"), ZoneOffset.UTC);

    private AssignmentService service;

    private AccountEntity teacher;
    private AccountEntity student;
    private ClassroomEntity classroom;
    private AssignmentEntity assignment;

    @BeforeEach
    void setUp() {
        service = new AssignmentService(
                assignments, questions, options, attempts, answers, rejudgeLogs,
                classrooms, memberships, accounts, notifications, linkedItems, clock
        );

        teacher = new AccountEntity();
        teacher.setId(UUID.randomUUID());
        teacher.setUsername("teacher");
        teacher.setFullName("Teacher");
        teacher.setRole(AccountRole.TEACHER);
        teacher.setStatus(AccountStatus.ACTIVE);

        student = new AccountEntity();
        student.setId(UUID.randomUUID());
        student.setUsername("student");
        student.setFullName("Student");
        student.setRole(AccountRole.STUDENT);
        student.setStatus(AccountStatus.ACTIVE);

        classroom = new ClassroomEntity();
        classroom.setId(UUID.randomUUID());
        classroom.setName("Algorithms");
        classroom.setOwner(teacher);
        classroom.setStatus(ClassroomStatus.ACTIVE);

        assignment = AssignmentEntity.builder()
                .id(UUID.randomUUID())
                .classroom(classroom)
                .title("Midterm Exam")
                .type(AssignmentType.GRADED)
                .status(AssignmentStatus.PUBLISHED)
                .maxAttempts(1)
                .durationMinutes(60)
                .startTime(clock.instant().minusSeconds(3600))
                .deadline(clock.instant().plusSeconds(3600))
                .allowLateSubmission(false)
                .latePenaltyPercent(BigDecimal.ZERO)
                .build();
        when(assignments.findForUpdate(assignment.getId(), classroom.getId())).thenReturn(Optional.of(assignment));
    }

    @Test
    void startAttempt_Success_CreatesAttempt() {
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(assignments.findByIdAndClassroomId(assignment.getId(), classroom.getId()))
                .thenReturn(Optional.of(assignment));

        var membership = new ClassroomMembershipEntity();
        membership.setStatus(MembershipStatus.ACTIVE);
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), student.getId()))
                .thenReturn(Optional.of(membership));

        when(attempts.findFirstByAssignmentIdAndStudentIdAndStatus(assignment.getId(), student.getId(), AttemptStatus.IN_PROGRESS))
                .thenReturn(Optional.empty());
        when(attempts.countByAssignmentIdAndStudentId(assignment.getId(), student.getId())).thenReturn(0L);
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(attempts.save(any(AssignmentAttemptEntity.class))).thenAnswer(i -> i.getArgument(0));

        var attemptView = service.startAttempt(student.getId(), classroom.getId(), assignment.getId());
        assertThat(attemptView).isNotNull();
        assertThat(attemptView.attemptNumber()).isEqualTo(1);
        assertThat(attemptView.status()).isEqualTo(AttemptStatus.IN_PROGRESS);
        assertThat(attemptView.remainingSeconds()).isGreaterThan(0L);
    }

    @Test
    void startAttempt_ThrowsWhenMaxAttemptsExceeded() {
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(assignments.findByIdAndClassroomId(assignment.getId(), classroom.getId()))
                .thenReturn(Optional.of(assignment));

        var membership = new ClassroomMembershipEntity();
        membership.setStatus(MembershipStatus.ACTIVE);
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), student.getId()))
                .thenReturn(Optional.of(membership));

        when(attempts.findFirstByAssignmentIdAndStudentIdAndStatus(assignment.getId(), student.getId(), AttemptStatus.IN_PROGRESS))
                .thenReturn(Optional.empty());
        when(attempts.findByAssignmentIdAndStudentIdOrderByAttemptNumberDesc(assignment.getId(), student.getId()))
                .thenReturn(List.of(AssignmentAttemptEntity.builder().id(UUID.randomUUID()).submittedAt(clock.instant()).attemptNumber(1).build()));

        assertThatThrownBy(() -> service.startAttempt(student.getId(), classroom.getId(), assignment.getId()))
                .isInstanceOf(ApiException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.ATTEMPT_LIMIT_EXCEEDED.getCode());
    }

    @Test
    void saveDraftAnswer_Idempotent_SavesAnswer() {
        var attempt = AssignmentAttemptEntity.builder()
                .id(UUID.randomUUID())
                .assignment(assignment)
                .student(student)
                .status(AttemptStatus.IN_PROGRESS)
                .startedAt(clock.instant())
                .build();

        var qId = UUID.randomUUID();
        var q = AssignmentQuestionEntity.builder()
                .id(qId)
                .assignment(assignment)
                .questionType(QuestionType.ESSAY)
                .title("Essay Question")
                .prompt("Describe Dijkstra algorithm")
                .build();

        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        var membership = new ClassroomMembershipEntity();
        membership.setStatus(MembershipStatus.ACTIVE);
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), student.getId()))
                .thenReturn(Optional.of(membership));

        when(attempts.findById(attempt.getId())).thenReturn(Optional.of(attempt));
        when(attempts.findForUpdateById(attempt.getId())).thenReturn(Optional.of(attempt));
        when(questions.findByIdAndAssignmentId(qId, assignment.getId())).thenReturn(Optional.of(q));
        when(answers.findByAttemptIdAndQuestionId(attempt.getId(), qId)).thenReturn(Optional.empty());
        when(answers.save(any(AssignmentAnswerEntity.class))).thenAnswer(i -> i.getArgument(0));

        var draftReq = new AssignmentDtos.SaveDraftAnswerRequest(qId, null, "Dijkstra is greedy...", null, null);
        var answerView = service.saveDraftAnswer(student.getId(), classroom.getId(), assignment.getId(), attempt.getId(), draftReq);

        assertThat(answerView.textAnswer()).isEqualTo("Dijkstra is greedy...");
        assertThat(answerView.isDraft()).isTrue();
    }

    @Test
    void submitAttempt_GradesSingleChoiceAutomatically() {
        assignment.setGradePublished(true);
        var attempt = AssignmentAttemptEntity.builder()
                .id(UUID.randomUUID())
                .assignment(assignment)
                .student(student)
                .status(AttemptStatus.IN_PROGRESS)
                .startedAt(clock.instant().minusSeconds(100))
                .build();

        var correctOptId = UUID.randomUUID();
        var optCorrect = AssignmentQuestionOptionEntity.builder()
                .id(correctOptId)
                .content("O(V + E)")
                .isCorrect(true)
                .build();

        var q = AssignmentQuestionEntity.builder()
                .id(UUID.randomUUID())
                .assignment(assignment)
                .questionType(QuestionType.SINGLE_CHOICE)
                .points(BigDecimal.valueOf(10.0))
                .options(List.of(optCorrect))
                .build();

        var ans = AssignmentAnswerEntity.builder()
                .id(UUID.randomUUID())
                .attempt(attempt)
                .question(q)
                .selectedOptionIds("[\"" + correctOptId + "\"]")
                .isDraft(true)
                .build();

        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        var membership = new ClassroomMembershipEntity();
        membership.setStatus(MembershipStatus.ACTIVE);
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), student.getId()))
                .thenReturn(Optional.of(membership));

        when(attempts.findById(attempt.getId())).thenReturn(Optional.of(attempt));
        when(attempts.findForUpdateById(attempt.getId())).thenReturn(Optional.of(attempt));
        when(answers.findByAttemptId(attempt.getId())).thenReturn(List.of(ans));
        when(options.findByQuestionIdOrderByDisplayOrderAsc(q.getId())).thenReturn(List.of(optCorrect));
        when(attempts.save(any(AssignmentAttemptEntity.class))).thenAnswer(i -> i.getArgument(0));

        var submittedView = service.submitAttempt(student.getId(), classroom.getId(), assignment.getId(), attempt.getId());

        assertThat(submittedView.status()).isEqualTo(AttemptStatus.GRADED);
        assertThat(submittedView.autoScore()).isEqualByComparingTo(BigDecimal.valueOf(10.0));
        assertThat(submittedView.finalScore()).isEqualByComparingTo(BigDecimal.valueOf(10.0));
    }

    @Test
    void overrideGrade_PreservesOriginalScore() {
        var attempt = AssignmentAttemptEntity.builder()
                .id(UUID.randomUUID())
                .assignment(assignment)
                .student(student)
                .status(AttemptStatus.GRADED)
                .submittedAt(clock.instant())
                .autoScore(BigDecimal.valueOf(7.0))
                .finalScore(BigDecimal.valueOf(7.0))
                .build();

        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(attempts.findById(attempt.getId())).thenReturn(Optional.of(attempt));
        when(attempts.findForUpdateById(attempt.getId())).thenReturn(Optional.of(attempt));

        var question = AssignmentQuestionEntity.builder().id(UUID.randomUUID()).assignment(assignment).questionType(QuestionType.SINGLE_CHOICE).points(BigDecimal.TEN).build();
        var answer = AssignmentAnswerEntity.builder().id(UUID.randomUUID()).question(question).score(BigDecimal.valueOf(7)).build();
        when(questions.findByAssignmentIdOrderByDisplayOrderAsc(assignment.getId())).thenReturn(List.of(question));
        when(answers.findByAttemptId(attempt.getId())).thenReturn(List.of(answer));
        var req = new AssignmentDtos.OverrideGradeRequest(BigDecimal.valueOf(9.5), "Bonus points for good explanation");
        service.overrideGrade(teacher.getId(), classroom.getId(), assignment.getId(), attempt.getId(), req);

        verify(attempts, atLeastOnce()).save(argThat(a ->
                a.getAutoScore().compareTo(BigDecimal.valueOf(7.0)) == 0 &&
                a.getOverriddenScore().compareTo(BigDecimal.valueOf(9.5)) == 0 &&
                a.getFinalScore().compareTo(BigDecimal.valueOf(9.5)) == 0 &&
                a.getOverrideReason().equals("Bonus points for good explanation")
        ));
    }

    @Test
    void cloneAssignment_CopiesQuestionsAndOptions() {
        var targetClassroom = new ClassroomEntity();
        targetClassroom.setId(UUID.randomUUID());
        targetClassroom.setOwner(teacher);
        targetClassroom.setStatus(ClassroomStatus.ACTIVE);

        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(classrooms.findById(targetClassroom.getId())).thenReturn(Optional.of(targetClassroom));
        when(assignments.findByIdAndClassroomId(assignment.getId(), classroom.getId()))
                .thenReturn(Optional.of(assignment));
        when(assignments.save(any(AssignmentEntity.class))).thenAnswer(i -> i.getArgument(0));

        var q = AssignmentQuestionEntity.builder()
                .id(UUID.randomUUID())
                .assignment(assignment)
                .questionType(QuestionType.SINGLE_CHOICE)
                .title("Q1")
                .prompt("Prompt 1")
                .points(BigDecimal.TEN)
                .options(new ArrayList<>())
                .build();

        var opt = AssignmentQuestionOptionEntity.builder()
                .id(UUID.randomUUID())
                .question(q)
                .content("Option A")
                .isCorrect(true)
                .build();
        q.getOptions().add(opt);

        var second = AssignmentQuestionEntity.builder().id(UUID.randomUUID()).assignment(assignment)
                .questionType(QuestionType.SINGLE_CHOICE).title("Q2").prompt("Prompt 2").points(BigDecimal.ONE).build();
        var secondOption = AssignmentQuestionOptionEntity.builder().id(UUID.randomUUID()).question(second)
                .content("Option B").displayOrder(1).build();
        when(questions.findByAssignmentIdOrderByDisplayOrderAsc(assignment.getId())).thenReturn(List.of(q, second));
        when(options.findByQuestionIdInOrderByQuestionIdAscDisplayOrderAsc(List.of(q.getId(), second.getId())))
                .thenReturn(List.of(opt, secondOption));

        var cloned = service.cloneAssignment(teacher.getId(), classroom.getId(), assignment.getId(), targetClassroom.getId());

        assertThat(cloned).isNotNull();
        assertThat(cloned.classroomId()).isEqualTo(targetClassroom.getId());
        verify(options).findByQuestionIdInOrderByQuestionIdAscDisplayOrderAsc(List.of(q.getId(), second.getId()));
        verify(questions).saveAll(argThat(copies -> {
            var copied = new ArrayList<AssignmentQuestionEntity>(); copies.forEach(copied::add);
            assertThat(copied).extracting(AssignmentQuestionEntity::getTitle).containsExactly("Q1", "Q2");
            assertThat(copied).allSatisfy(copy -> {
                assertThat(copy.getId()).isNotIn(q.getId(), second.getId());
                assertThat(copy.getAssignment().getId()).isEqualTo(cloned.id());
            });
            return true;
        }));
        verify(options).saveAll(argThat(copies -> {
            var copied = new ArrayList<AssignmentQuestionOptionEntity>(); copies.forEach(copied::add);
            assertThat(copied).extracting(AssignmentQuestionOptionEntity::getContent).containsExactly("Option A", "Option B");
            assertThat(copied).extracting(o -> o.getQuestion().getTitle()).containsExactly("Q1", "Q2");
            assertThat(copied.get(0).isCorrect()).isTrue();
            assertThat(copied.get(1).getDisplayOrder()).isEqualTo(1);
            assertThat(copied).extracting(AssignmentQuestionOptionEntity::getId).doesNotContain(opt.getId(), secondOption.getId());
            return true;
        }));
        verify(questions, never()).save(any());
        verify(options, never()).save(any());
        verify(options, never()).findByQuestionIdOrderByDisplayOrderAsc(any());
    }

    @Test
    void submitAttempt_GradesMultipleChoice_AllOrNothing() {
        assignment.setGradePublished(true);
        var attempt = AssignmentAttemptEntity.builder()
                .id(UUID.randomUUID())
                .assignment(assignment)
                .student(student)
                .status(AttemptStatus.IN_PROGRESS)
                .startedAt(clock.instant())
                .build();

        var opt1Id = UUID.randomUUID();
        var opt2Id = UUID.randomUUID();
        var opt3Id = UUID.randomUUID();

        var opt1 = AssignmentQuestionOptionEntity.builder().id(opt1Id).content("Correct 1").isCorrect(true).build();
        var opt2 = AssignmentQuestionOptionEntity.builder().id(opt2Id).content("Correct 2").isCorrect(true).build();
        var opt3 = AssignmentQuestionOptionEntity.builder().id(opt3Id).content("Wrong").isCorrect(false).build();

        var q = AssignmentQuestionEntity.builder()
                .id(UUID.randomUUID())
                .assignment(assignment)
                .questionType(QuestionType.MULTIPLE_CHOICE)
                .gradingPolicy(GradingPolicy.ALL_OR_NOTHING)
                .points(BigDecimal.valueOf(10.0))
                .build();

        var ans = AssignmentAnswerEntity.builder()
                .id(UUID.randomUUID())
                .attempt(attempt)
                .question(q)
                .selectedOptionIds("[\"" + opt1Id + "\", \"" + opt2Id + "\"]")
                .isDraft(true)
                .build();

        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        var membership = new ClassroomMembershipEntity();
        membership.setStatus(MembershipStatus.ACTIVE);
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), student.getId()))
                .thenReturn(Optional.of(membership));

        when(attempts.findById(attempt.getId())).thenReturn(Optional.of(attempt));
        when(attempts.findForUpdateById(attempt.getId())).thenReturn(Optional.of(attempt));
        when(answers.findByAttemptId(attempt.getId())).thenReturn(List.of(ans));
        when(options.findByQuestionIdOrderByDisplayOrderAsc(q.getId())).thenReturn(List.of(opt1, opt2, opt3));
        when(attempts.save(any(AssignmentAttemptEntity.class))).thenAnswer(i -> i.getArgument(0));

        var view = service.submitAttempt(student.getId(), classroom.getId(), assignment.getId(), attempt.getId());

        assertThat(view.status()).isEqualTo(AttemptStatus.GRADED);
        assertThat(view.autoScore()).isEqualByComparingTo(BigDecimal.valueOf(10.0));
        assertThat(view.finalScore()).isEqualByComparingTo(BigDecimal.valueOf(10.0));
    }

    @Test
    void submitAttempt_PreservesEarnedScoreWithoutLatePenalty() {
        assignment.setGradePublished(true);
        assignment.setDeadline(clock.instant().minusSeconds(3600)); // 1 hour ago
        assignment.setAllowLateSubmission(true);
        assignment.setLatePenaltyPercent(BigDecimal.valueOf(20.0)); // 20% penalty

        var attempt = AssignmentAttemptEntity.builder()
                .id(UUID.randomUUID())
                .assignment(assignment)
                .student(student)
                .status(AttemptStatus.IN_PROGRESS)
                .startedAt(clock.instant().minusSeconds(100))
                .build();

        var optId = UUID.randomUUID();
        var opt = AssignmentQuestionOptionEntity.builder().id(optId).content("Correct").isCorrect(true).build();
        var q = AssignmentQuestionEntity.builder()
                .id(UUID.randomUUID())
                .assignment(assignment)
                .questionType(QuestionType.SINGLE_CHOICE)
                .points(BigDecimal.valueOf(10.0))
                .build();

        var ans = AssignmentAnswerEntity.builder()
                .id(UUID.randomUUID())
                .attempt(attempt)
                .question(q)
                .selectedOptionIds("[\"" + optId + "\"]")
                .build();

        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        var membership = new ClassroomMembershipEntity();
        membership.setStatus(MembershipStatus.ACTIVE);
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), student.getId()))
                .thenReturn(Optional.of(membership));

        when(attempts.findById(attempt.getId())).thenReturn(Optional.of(attempt));
        when(attempts.findForUpdateById(attempt.getId())).thenReturn(Optional.of(attempt));
        when(answers.findByAttemptId(attempt.getId())).thenReturn(List.of(ans));
        when(options.findByQuestionIdOrderByDisplayOrderAsc(q.getId())).thenReturn(List.of(opt));
        when(attempts.save(any(AssignmentAttemptEntity.class))).thenAnswer(i -> i.getArgument(0));

        var view = service.submitAttempt(student.getId(), classroom.getId(), assignment.getId(), attempt.getId());

        assertThat(view.isLate()).isTrue();
        assertThat(view.submittedAt()).isEqualTo(clock.instant());
        assertThat(view.autoScore()).isEqualByComparingTo(BigDecimal.valueOf(10.0));
        assertThat(view.finalScore()).isEqualByComparingTo(BigDecimal.TEN);
    }

    @Test
    void updateAssignment_ModifiesFields() {
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(assignments.findByIdAndClassroomId(assignment.getId(), classroom.getId()))
                .thenReturn(Optional.of(assignment));
        when(assignments.save(any(AssignmentEntity.class))).thenAnswer(i -> i.getArgument(0));

        var updateReq = new AssignmentDtos.UpdateAssignmentRequest(
                "Updated Midterm", "New Description", AssignmentType.GRADED,
                clock.instant(), clock.instant().plusSeconds(7200),
                true, BigDecimal.ZERO,
                90, TimeExpiredAction.AUTO_SUBMIT,
                3, ScoringPolicy.HIGHEST,
                true, true,
                GradePublishMode.AFTER_DEADLINE, ViewAnswersMode.AFTER_SUBMIT,
                CodeFeedbackLevel.DETAILED
        );

        var updated = service.update(teacher.getId(), classroom.getId(), assignment.getId(), updateReq);

        assertThat(updated.title()).isEqualTo("Updated Midterm");
        assertThat(updated.maxAttempts()).isEqualTo(3);
        assertThat(updated.durationMinutes()).isEqualTo(90);
    }

    @Test
    void deleteAssignment_BlockedWhenAttemptsExist_ThrowsException() {
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(assignments.findByIdAndClassroomId(assignment.getId(), classroom.getId()))
                .thenReturn(Optional.of(assignment));
        when(attempts.existsByAssignmentId(assignment.getId())).thenReturn(true);

        assertThatThrownBy(() -> service.delete(teacher.getId(), classroom.getId(), assignment.getId()))
                .isInstanceOf(ApiException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.FORBIDDEN_OPERATION.getCode());

        verify(assignments, never()).delete(any());
    }

    @Test
    void deleteQuestion_RetiresAuthoringQuestionAndPreservesHistoricalReferences() {
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        var qId = UUID.randomUUID();
        var q = AssignmentQuestionEntity.builder().id(qId).assignment(assignment).build();
        when(questions.findByIdAndAssignmentId(qId, assignment.getId())).thenReturn(Optional.of(q));
        when(options.findByQuestionIdOrderByDisplayOrderAsc(qId)).thenReturn(List.of());

        service.deleteQuestion(teacher.getId(), classroom.getId(), assignment.getId(), qId);

        assertThat(q.isRetired()).isTrue();
        verify(questions).save(q);
        verify(questions, never()).delete(any());
        verify(options, never()).deleteAll(anyList());
    }

    @Test
    void startAttempt_ThrowsWhenAssignmentClosedByDeadline() {
        assignment.setDeadline(clock.instant().minusSeconds(100));
        assignment.setAllowLateSubmission(false);

        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(assignments.findByIdAndClassroomId(assignment.getId(), classroom.getId()))
                .thenReturn(Optional.of(assignment));

        var membership = new ClassroomMembershipEntity();
        membership.setStatus(MembershipStatus.ACTIVE);
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), student.getId()))
                .thenReturn(Optional.of(membership));

        assertThatThrownBy(() -> service.startAttempt(student.getId(), classroom.getId(), assignment.getId()))
                .isInstanceOf(ApiException.class)
                .hasFieldOrPropertyWithValue("errorCode", ErrorCode.ASSIGNMENT_CLOSED.getCode());
    }

    @Test
    void list_ReturnsSummariesForOwnerAndStudent() {
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(assignments.findByClassroomIdOrderByCreatedAtDesc(classroom.getId()))
                .thenReturn(List.of(assignment));

        var ownerList = service.list(teacher.getId(), classroom.getId());
        assertThat(ownerList).hasSize(1);
        assertThat(ownerList.get(0).title()).isEqualTo(assignment.getTitle());

        var membership = new ClassroomMembershipEntity();
        membership.setStatus(MembershipStatus.ACTIVE);
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), student.getId()))
                .thenReturn(Optional.of(membership));
        when(assignments.findByClassroomIdAndStatusInOrderByCreatedAtDesc(eq(classroom.getId()), anyList()))
                .thenReturn(List.of(assignment));

        var studentList = service.list(student.getId(), classroom.getId());
        assertThat(studentList).hasSize(1);
    }

    @Test
    void get_ReturnsDetailForOwnerAndActiveStudent() {
        assignment.setStatus(AssignmentStatus.PUBLISHED);
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(assignments.findByIdAndClassroomId(assignment.getId(), classroom.getId()))
                .thenReturn(Optional.of(assignment));

        var ownerView = service.get(teacher.getId(), classroom.getId(), assignment.getId());
        assertThat(ownerView).isNotNull();
        assertThat(ownerView.title()).isEqualTo(assignment.getTitle());

        var membership = new ClassroomMembershipEntity();
        membership.setStatus(MembershipStatus.ACTIVE);
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), student.getId()))
                .thenReturn(Optional.of(membership));

        var studentView = service.get(student.getId(), classroom.getId(), assignment.getId());
        assertThat(studentView).isNotNull();
        assertThat(studentView.title()).isEqualTo(assignment.getTitle());
    }

    @Test
    void closeAndPublishGrades_Success() {
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(assignments.findByIdAndClassroomId(assignment.getId(), classroom.getId()))
                .thenReturn(Optional.of(assignment));
        when(assignments.save(any(AssignmentEntity.class))).thenAnswer(i -> i.getArgument(0));

        var closed = service.close(teacher.getId(), classroom.getId(), assignment.getId());
        assertThat(closed.status()).isEqualTo(AssignmentStatus.CLOSED);

        service.publishGrades(teacher.getId(), classroom.getId(), assignment.getId());
        verify(assignments, atLeastOnce()).save(argThat(AssignmentEntity::isGradePublished));
    }

    @Test
    void closingOpenAssignmentNotifiesActiveStudentsOnlyOnce() {
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(assignments.findByIdAndClassroomId(assignment.getId(), classroom.getId())).thenReturn(Optional.of(assignment));
        when(assignments.save(any(AssignmentEntity.class))).thenAnswer(i -> i.getArgument(0));
        var membership = new ClassroomMembershipEntity();
        membership.setStudent(student); membership.setStatus(MembershipStatus.ACTIVE);
        when(memberships.findByClassroomIdAndStatus(classroom.getId(), MembershipStatus.ACTIVE)).thenReturn(List.of(membership));

        service.close(teacher.getId(), classroom.getId(), assignment.getId());
        service.close(teacher.getId(), classroom.getId(), assignment.getId());

        var command = org.mockito.ArgumentCaptor.forClass(com.algolearner.platform.notification.NotificationCommand.class);
        verify(notifications, times(1)).publish(command.capture(), eq(List.of(student.getId())));
        assertThat(command.getValue().type()).isEqualTo(com.algolearner.platform.notification.NotificationType.ASSIGNMENT_LOCKED);
        assertThat(command.getValue().targetId()).isEqualTo(assignment.getId());
        assertThat(command.getValue().classroomId()).isEqualTo(classroom.getId());
    }

    @Test
    void reminderConfigurationIsOwnerOnlyAndValidated() {
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(assignments.findById(assignment.getId())).thenReturn(Optional.of(assignment));
        when(assignments.findByIdAndClassroomId(assignment.getId(), classroom.getId())).thenReturn(Optional.of(assignment));
        when(assignments.save(any(AssignmentEntity.class))).thenAnswer(i -> i.getArgument(0));
        assignment.setDeadline(clock.instant().plusSeconds(7200));

        var defaults = service.reminder(teacher.getId(), classroom.getId(), assignment.getId());
        assertThat(defaults.usingDefault()).isTrue();
        assertThat(defaults.effectiveOffsetMinutes()).isEqualTo(1440);

        var custom = service.configureReminder(teacher.getId(), classroom.getId(), assignment.getId(),
                new AssignmentDtos.ReminderConfigRequest(30));
        assertThat(custom.customOffsetMinutes()).isEqualTo(30);
        assertThat(custom.remindAt()).isEqualTo(clock.instant().plusSeconds(5400));

        assertThatThrownBy(() -> service.configureReminder(teacher.getId(), classroom.getId(), assignment.getId(),
                new AssignmentDtos.ReminderConfigRequest(4))).isInstanceOf(com.algolearner.platform.common.exception.AppException.class);
        assertThatThrownBy(() -> service.configureReminder(student.getId(), classroom.getId(), assignment.getId(),
                new AssignmentDtos.ReminderConfigRequest(60))).isInstanceOf(com.algolearner.platform.common.exception.AppException.class);
        assertThat(assignment.getReminderOffsetMinutes()).isEqualTo(30);
    }

    @Test
    void rejudge_RecalculatesScoreAndLogsWithoutPrematureNotification() {
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(assignments.findByIdAndClassroomId(assignment.getId(), classroom.getId()))
                .thenReturn(Optional.of(assignment));
        when(accounts.findById(teacher.getId())).thenReturn(Optional.of(teacher));

        var attempt = AssignmentAttemptEntity.builder()
                .id(UUID.randomUUID())
                .assignment(assignment)
                .student(student)
                .status(AttemptStatus.GRADED)
                .submittedAt(clock.instant())
                .autoScore(BigDecimal.valueOf(5.0))
                .finalScore(BigDecimal.valueOf(5.0))
                .build();

        attempt.setRevisionSnapshot(AssignmentSnapshotPolicy.encode(new AssignmentSnapshotPolicy.Content(null,
                TimeExpiredAction.AUTO_SUBMIT,false,false,List.of())));
        attempt.setSnapshotProvenance("TRUSTED");
        when(attempts.findByAssignmentIdOrderByCreatedAtDesc(assignment.getId()))
                .thenReturn(List.of(attempt));
        when(answers.findByAttemptId(attempt.getId())).thenReturn(List.of());

        var req = new AssignmentDtos.RejudgeRequest("Recalculate with updated test cases");
        service.rejudge(teacher.getId(), classroom.getId(), assignment.getId(), req);

        verify(rejudgeLogs).save(any(AssignmentRejudgeLogEntity.class));
        verifyNoInteractions(notifications);
    }

    @Test
    void overrideGradeRejectsAttemptFromAnotherClassroom() {
        var otherClassroom = new ClassroomEntity();
        otherClassroom.setId(UUID.randomUUID());
        var otherAssignment = AssignmentEntity.builder().id(UUID.randomUUID()).classroom(otherClassroom).build();
        var attempt = AssignmentAttemptEntity.builder().id(UUID.randomUUID())
                .assignment(otherAssignment).student(student).status(AttemptStatus.GRADED).build();
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(attempts.findById(attempt.getId())).thenReturn(Optional.of(attempt));
        when(attempts.findForUpdateById(attempt.getId())).thenReturn(Optional.of(attempt));

        assertThatThrownBy(() -> service.overrideGrade(teacher.getId(), classroom.getId(),
                assignment.getId(), attempt.getId(),
                new AssignmentDtos.OverrideGradeRequest(BigDecimal.ONE, "incorrect scope")))
                .isInstanceOf(ResourceNotFoundException.class);
        verify(attempts, never()).save(any());
    }

    @Test
    void draftRejectsAttemptFromAnotherAssignmentBeforeSavingAnswer() {
        allowStudent();
        var otherAssignment = AssignmentEntity.builder().id(UUID.randomUUID()).classroom(classroom).build();
        var attempt = AssignmentAttemptEntity.builder().id(UUID.randomUUID())
                .assignment(otherAssignment).student(student).status(AttemptStatus.IN_PROGRESS)
                .startedAt(clock.instant()).build();
        when(attempts.findById(attempt.getId())).thenReturn(Optional.of(attempt));
        when(attempts.findForUpdateById(attempt.getId())).thenReturn(Optional.of(attempt));

        assertThatThrownBy(() -> service.saveDraftAnswer(student.getId(), classroom.getId(),
                assignment.getId(), attempt.getId(),
                new AssignmentDtos.SaveDraftAnswerRequest(UUID.randomUUID(), null, "answer", null, null)))
                .isInstanceOf(ResourceNotFoundException.class);
        verify(answers, never()).save(any());
    }

    @Test
    void codeAnswerRemainsUngradedWithoutJudge() {
        allowStudent();
        var attempt = AssignmentAttemptEntity.builder().id(UUID.randomUUID())
                .assignment(assignment).student(student).status(AttemptStatus.IN_PROGRESS)
                .startedAt(clock.instant()).build();
        var question = AssignmentQuestionEntity.builder().id(UUID.randomUUID())
                .assignment(assignment).questionType(QuestionType.CODE).points(BigDecimal.TEN).build();
        var answer = AssignmentAnswerEntity.builder().id(UUID.randomUUID())
                .attempt(attempt).question(question).codeSubmission("print('hello')").build();
        when(attempts.findById(attempt.getId())).thenReturn(Optional.of(attempt));
        when(attempts.findForUpdateById(attempt.getId())).thenReturn(Optional.of(attempt));
        when(answers.findByAttemptId(attempt.getId())).thenReturn(List.of(answer));
        when(attempts.save(any())).thenAnswer(i -> i.getArgument(0));

        var view = service.submitAttempt(student.getId(), classroom.getId(), assignment.getId(), attempt.getId());
        assertThat(view.status()).isEqualTo(AttemptStatus.SUBMITTED);
        assertThat(attempt.getFinalScore()).isNull();
        assertThat(answer.getScore()).isNull();
    }

    @Test
    void unpublishedGradesAreHiddenFromStudentAttemptResponse() {
        allowStudent();
        assignment.setGradePublished(false);
        var attempt = AssignmentAttemptEntity.builder().id(UUID.randomUUID())
                .assignment(assignment).student(student).status(AttemptStatus.IN_PROGRESS)
                .startedAt(clock.instant()).build();
        var option = AssignmentQuestionOptionEntity.builder().id(UUID.randomUUID()).isCorrect(true).build();
        var question = AssignmentQuestionEntity.builder().id(UUID.randomUUID())
                .assignment(assignment).questionType(QuestionType.SINGLE_CHOICE)
                .points(BigDecimal.TEN).build();
        var answer = AssignmentAnswerEntity.builder().id(UUID.randomUUID())
                .attempt(attempt).question(question)
                .selectedOptionIds("[\"" + option.getId() + "\"]").build();
        when(attempts.findById(attempt.getId())).thenReturn(Optional.of(attempt));
        when(attempts.findForUpdateById(attempt.getId())).thenReturn(Optional.of(attempt));
        when(answers.findByAttemptId(attempt.getId())).thenReturn(List.of(answer));
        when(options.findByQuestionIdOrderByDisplayOrderAsc(question.getId())).thenReturn(List.of(option));
        when(attempts.save(any())).thenAnswer(i -> i.getArgument(0));

        var view = service.submitAttempt(student.getId(), classroom.getId(), assignment.getId(), attempt.getId());
        assertThat(attempt.getFinalScore()).isEqualByComparingTo(BigDecimal.TEN);
        assertThat(view.finalScore()).isNull();
        assertThat(view.autoScore()).isNull();
        assertThat(view.answers().getFirst().score()).isNull();
    }

    @Test
    void cloneAssignment_AcquiresWritableLocksInSortedOrderBeforeOwnerChecks() {
        var entityManager = mock(jakarta.persistence.EntityManager.class);
        org.springframework.test.util.ReflectionTestUtils.setField(service, "entityManager", entityManager);
        var classroomService = mock(com.algolearner.platform.classroom.ClassroomService.class);
        org.springframework.test.util.ReflectionTestUtils.setField(service, "classroomService", classroomService);

        UUID lowId = UUID.fromString("00000000-0000-0000-0000-000000000001");
        UUID highId = UUID.fromString("00000000-0000-0000-0000-000000000002");
        var sourceClassroom = new ClassroomEntity();
        sourceClassroom.setId(highId);
        sourceClassroom.setOwner(teacher);
        sourceClassroom.setStatus(ClassroomStatus.ACTIVE);
        var targetClassroom = new ClassroomEntity();
        targetClassroom.setId(lowId);
        targetClassroom.setOwner(teacher);
        targetClassroom.setStatus(ClassroomStatus.ACTIVE);

        var src = AssignmentEntity.builder()
                .id(UUID.randomUUID())
                .classroom(sourceClassroom)
                .title("Source")
                .type(AssignmentType.GRADED)
                .status(AssignmentStatus.DRAFT)
                .maxAttempts(1)
                .build();

        when(classroomService.lockWritable(lowId)).thenReturn(targetClassroom);
        when(classroomService.lockWritable(highId)).thenReturn(sourceClassroom);
        when(classrooms.findById(highId)).thenReturn(Optional.of(sourceClassroom));
        when(classrooms.findById(lowId)).thenReturn(Optional.of(targetClassroom));
        when(assignments.findForUpdate(src.getId(), highId)).thenReturn(Optional.of(src));
        when(assignments.save(any(AssignmentEntity.class))).thenAnswer(i -> i.getArgument(0));
        when(questions.findByAssignmentIdOrderByDisplayOrderAsc(src.getId())).thenReturn(List.of());

        service.cloneAssignment(teacher.getId(), highId, src.getId(), lowId);

        var order = inOrder(classroomService, classrooms, assignments, entityManager);
        order.verify(classroomService).lockWritable(lowId);
        order.verify(classroomService).lockWritable(highId);
        order.verify(classrooms).findById(highId);
        order.verify(classrooms).findById(lowId);
        order.verify(assignments).findForUpdate(src.getId(), highId);
        order.verify(entityManager).refresh(src, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);
        verify(questions, never()).saveAll(any());
        verifyNoInteractions(options);
    }

    @Test
    void studentListBatchesStartedAssignmentsAndPreservesPublishedScoringAndAllowance() {
        allowStudent();
        var participation = mock(AssignmentParticipationPolicy.class);
        var evaluations = mock(AssignmentEvaluationHistory.class);
        org.springframework.test.util.ReflectionTestUtils.setField(service, "participation", participation);
        org.springframework.test.util.ReflectionTestUtils.setField(service, "evaluations", evaluations);
        assignment.setScoringPolicy(ScoringPolicy.LATEST);
        var highest = AssignmentEntity.builder().id(UUID.randomUUID()).classroom(classroom)
                .title("Highest").status(AssignmentStatus.PUBLISHED).maxAttempts(4)
                .scoringPolicy(ScoringPolicy.HIGHEST).build();
        var hidden = AssignmentEntity.builder().id(UUID.randomUUID()).classroom(classroom)
                .title("Future").status(AssignmentStatus.SCHEDULED).startTime(clock.instant().plusSeconds(60))
                .description("Secret").maxAttempts(2).build();
        when(assignments.findByClassroomIdAndStatusInOrderByCreatedAtDesc(eq(classroom.getId()), anyList()))
                .thenReturn(List.of(assignment, highest, hidden));
        var latestNew = scoredAttempt(assignment, 2, 3, 10);
        var latestOld = scoredAttempt(assignment, 1, 9, 10);
        var highestNew = scoredAttempt(highest, 3, 8, 20);
        var highestOld = scoredAttempt(highest, 2, 6, 10);
        var incomplete = scoredAttempt(highest, 4, 10, 10);
        var inProgress = scoredAttempt(highest, 5, 10, 10);
        inProgress.setStatus(AttemptStatus.IN_PROGRESS);
        inProgress.setSubmittedAt(null);
        var timedOut = scoredAttempt(highest, 6, 10, 10);
        timedOut.setStatus(AttemptStatus.TIMED_OUT);
        var history = List.of(latestNew, latestOld, timedOut, inProgress, incomplete, highestNew, highestOld);
        var startedIds = List.of(assignment.getId(), highest.getId());
        when(attempts.findByAssignmentIdInAndStudentIdOrderByAttemptNumberDesc(startedIds, student.getId()))
                .thenReturn(history);
        when(participation.allowances(startedIds, student.getId())).thenReturn(Map.of(
                assignment.getId(), new AssignmentParticipationPolicy.Allowance(2, 3, Instant.EPOCH)));
        var published = new HashMap<UUID, AssignmentEvaluationHistory.Evaluation>();
        for (var attempt : history) {
            published.put(attempt.getPublishedEvaluationId(), new AssignmentEvaluationHistory.Evaluation(
                    attempt.getPublishedEvaluationId(), "AUTO", null, null, null, attempt.getFinalScore(),
                    attempt != incomplete, null, "[]"));
            // Working grades must never replace the published generation.
            attempt.setFinalScore(BigDecimal.valueOf(999));
        }
        when(evaluations.publishedBatch(any())).thenReturn(published);

        var views = service.list(student.getId(), classroom.getId());

        assertThat(views.get(0).myBestScore()).isEqualByComparingTo("3");
        assertThat(views.get(0).myRemainingAttempts()).isEqualTo(4);
        assertThat(views.get(1).myBestScore()).isEqualByComparingTo("6");
        assertThat(views.get(1).myRemainingAttempts()).isZero();
        assertThat(views.get(2).type()).isNull();
        assertThat(views.get(2).deadline()).isNull();
        assertThat(views.get(2).maxAttempts()).isNull();
        assertThat(views.get(2).myRemainingAttempts()).isNull();
        assertThat(views.get(2).myBestScore()).isNull();
        verify(attempts).findByAssignmentIdInAndStudentIdOrderByAttemptNumberDesc(startedIds, student.getId());
        verify(participation).allowances(startedIds, student.getId());
        verify(evaluations).publishedBatch(argThat(ids -> ids.size() == history.size()
                && ids.containsAll(published.keySet())));
        verifyNoMoreInteractions(attempts, participation, evaluations);
        verifyNoInteractions(questions, options, answers);
    }

    @Test
    void studentListPreservesLegacyPublishedGradesAndUnlimitedAttempts() {
        allowStudent();
        var evaluations = mock(AssignmentEvaluationHistory.class);
        org.springframework.test.util.ReflectionTestUtils.setField(service, "evaluations", evaluations);
        assignment.setGradePublished(true);
        assignment.setMaxAttempts(0);
        assignment.setScoringPolicy(ScoringPolicy.LATEST);
        var unpublished = scoredAttempt(assignment, 2, 9, 10);
        unpublished.setPublishedEvaluationId(null);
        var legacy = scoredAttempt(assignment, 1, 7, 10);
        legacy.setPublishedEvaluationId(null);
        legacy.setCurrentEvaluationId(null);
        when(assignments.findByClassroomIdAndStatusInOrderByCreatedAtDesc(eq(classroom.getId()), anyList()))
                .thenReturn(List.of(assignment));
        when(attempts.findByAssignmentIdInAndStudentIdOrderByAttemptNumberDesc(List.of(assignment.getId()), student.getId()))
                .thenReturn(List.of(unpublished, legacy));

        var summary = service.list(student.getId(), classroom.getId()).getFirst();

        assertThat(summary.myBestScore()).isEqualByComparingTo("7");
        assertThat(summary.myRemainingAttempts()).isEqualTo(999);
        verifyNoInteractions(evaluations);
    }

    @Test
    void studentListWithOnlyFutureAssignmentsSkipsBatchQueries() {
        allowStudent();
        var participation = mock(AssignmentParticipationPolicy.class);
        var evaluations = mock(AssignmentEvaluationHistory.class);
        org.springframework.test.util.ReflectionTestUtils.setField(service, "participation", participation);
        org.springframework.test.util.ReflectionTestUtils.setField(service, "evaluations", evaluations);
        assignment.setStartTime(clock.instant().plusSeconds(60));
        when(assignments.findByClassroomIdAndStatusInOrderByCreatedAtDesc(eq(classroom.getId()), anyList()))
                .thenReturn(List.of(assignment));
        assertThat(service.list(student.getId(), classroom.getId()).getFirst().type()).isNull();
        verifyNoInteractions(attempts, participation, evaluations, questions, options);
    }

    @Test
    void detailBatchesOptionsForAllLiveQuestions() {
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(assignments.findByIdAndClassroomId(assignment.getId(), classroom.getId())).thenReturn(Optional.of(assignment));
        var first = AssignmentQuestionEntity.builder().id(UUID.randomUUID()).assignment(assignment).title("First").build();
        var second = AssignmentQuestionEntity.builder().id(UUID.randomUUID()).assignment(assignment).title("Second").build();
        var one = AssignmentQuestionOptionEntity.builder().id(UUID.randomUUID()).question(first).content("A").isCorrect(true).build();
        var two = AssignmentQuestionOptionEntity.builder().id(UUID.randomUUID()).question(second).content("B").build();
        when(questions.findByAssignmentIdOrderByDisplayOrderAsc(assignment.getId())).thenReturn(List.of(first, second));
        when(options.findByQuestionIdInOrderByQuestionIdAscDisplayOrderAsc(List.of(first.getId(), second.getId())))
                .thenReturn(List.of(two, one));

        var detail = service.get(teacher.getId(), classroom.getId(), assignment.getId());

        assertThat(detail.questions().get(0).options().getFirst().content()).isEqualTo("A");
        assertThat(detail.questions().get(1).options().getFirst().content()).isEqualTo("B");
        verify(options).findByQuestionIdInOrderByQuestionIdAscDisplayOrderAsc(List.of(first.getId(), second.getId()));
        verifyNoMoreInteractions(options);
    }

    @Test
    void studentDetailUsesSnapshotWithoutLiveQueriesAndReusesHistory() {
        var revisions = mock(AssignmentRevisionRepository.class);
        var evaluations = mock(AssignmentEvaluationHistory.class);
        service = new AssignmentService(assignments, questions, options, attempts, answers, rejudgeLogs,
                classrooms, memberships, accounts, notifications, linkedItems, clock, revisions, null, null);
        org.springframework.test.util.ReflectionTestUtils.setField(service, "evaluations", evaluations);
        allowStudent();
        assignment.setViewAnswersMode(ViewAnswersMode.AFTER_SUBMIT);
        var history = List.of(scoredAttempt(assignment, 1, 7, 10));
        var revision = new AssignmentRevisionEntity(assignment, history.getFirst().getRevisionSnapshot());
        assignment.setPublishedRevisionId(revision.getId());
        when(assignments.findByIdAndClassroomId(assignment.getId(), classroom.getId())).thenReturn(Optional.of(assignment));
        when(revisions.findById(revision.getId())).thenReturn(Optional.of(revision));
        when(attempts.findByAssignmentIdAndStudentIdOrderByAttemptNumberDesc(assignment.getId(), student.getId())).thenReturn(history);
        var id = history.getFirst().getPublishedEvaluationId();
        when(evaluations.publishedBatch(List.of(id))).thenReturn(Map.of(id,
                new AssignmentEvaluationHistory.Evaluation(id, "AUTO", null, null, null, BigDecimal.valueOf(7), true, null, "[]")));

        var detail = service.get(student.getId(), classroom.getId(), assignment.getId());

        assertThat(detail.myBestScore()).isEqualByComparingTo("7");
        assertThat(detail.questions()).hasSize(1);
        verify(attempts).findByAssignmentIdAndStudentIdOrderByAttemptNumberDesc(assignment.getId(), student.getId());
        verify(evaluations).publishedBatch(List.of(id));
        verifyNoMoreInteractions(attempts, evaluations);
        verifyNoInteractions(questions, options);
    }

    @Test
    void publishDispatchesOneNotificationBatch() {
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(assignments.saveAndFlush(any())).thenAnswer(invocation -> invocation.getArgument(0));
        var second = new AccountEntity(); second.setId(UUID.randomUUID());
        var firstMember = new ClassroomMembershipEntity(); firstMember.setStudent(student);
        var secondMember = new ClassroomMembershipEntity(); secondMember.setStudent(second);
        when(memberships.findByClassroomIdAndStatus(classroom.getId(), MembershipStatus.ACTIVE))
                .thenReturn(List.of(firstMember, secondMember));

        service.publish(teacher.getId(), classroom.getId(), assignment.getId());

        var order = inOrder(assignments, notifications);
        order.verify(assignments).saveAndFlush(assignment);
        var command = ArgumentCaptor.forClass(com.algolearner.platform.notification.NotificationCommand.class);
        order.verify(notifications).publish(command.capture(), eq(List.of(student.getId(), second.getId())));
        assertThat(command.getValue().type()).isEqualTo(com.algolearner.platform.notification.NotificationType.ASSIGNMENT_PUBLISHED);
        assertThat(command.getValue().linkUrl()).isEqualTo("/classrooms/" + classroom.getId() + "/assignments/" + assignment.getId());
        assertThat(command.getValue().dedupKey()).isEqualTo("ASSIGNMENT_PUBLISHED:" + assignment.getId());
        verifyNoMoreInteractions(notifications);
    }

    @Test
    void adminInspectionPermissionReadsAccountWithoutAcquiringLocks() {
        var jdbc = mock(JdbcTemplate.class);
        var accountAccess = mock(AccountAccess.class);
        var access = new AssignmentGradingAccess(jdbc, accountAccess, accounts, clock);
        var admin = new AccountEntity();
        admin.setId(UUID.randomUUID());
        admin.setRole(AccountRole.ADMIN);
        admin.setStatus(AccountStatus.ACTIVE);
        when(accountAccess.activeRole(admin.getId())).thenReturn("ADMIN");
        when(accounts.findById(admin.getId())).thenReturn(Optional.of(admin));
        var permission = AssignmentGradingAccess.Permission.INSPECT_CLASSROOM_ASSIGNMENTS;
        assertThat(access.requireAdmin(admin.getId(), permission)).isSameAs(admin);

        admin.setLoginLockedUntil(clock.instant().plusSeconds(60));
        assertThatThrownBy(() -> access.requireAdmin(admin.getId(), permission)).isInstanceOf(ApiException.class);
        admin.setLoginLockedUntil(clock.instant());
        assertThat(access.requireAdmin(admin.getId(), permission)).isSameAs(admin);
        admin.setStatus(AccountStatus.SUSPENDED);
        admin.setSuspensionEndsAt(clock.instant().minusSeconds(60));
        assertThatThrownBy(() -> access.requireAdmin(admin.getId(), permission)).isInstanceOf(ApiException.class);
        admin.setStatus(AccountStatus.ACTIVE);
        when(accountAccess.activeRole(admin.getId())).thenThrow(new ApiException(ErrorCode.FORBIDDEN_OPERATION, "Restricted"));
        assertThatThrownBy(() -> access.requireAdmin(admin.getId(), permission)).isInstanceOf(ApiException.class);
        verifyNoInteractions(jdbc);
    }

    @Test
    void adminAssignmentListBatchesCountsAndQuestions() {
        var access = mock(AssignmentGradingAccess.class);
        var admin = UUID.randomUUID();
        service = adminService(access);
        classroom.setStatus(ClassroomStatus.ARCHIVED);
        var empty = AssignmentEntity.builder().id(UUID.randomUUID()).classroom(classroom).title("Empty").build();
        var ids = List.of(assignment.getId(), empty.getId());
        var codeWithoutSnapshot = AssignmentQuestionEntity.builder().id(UUID.randomUUID()).assignment(assignment)
                .questionType(QuestionType.CODE).title("Missing snapshot").build();
        var malformedCode = AssignmentQuestionEntity.builder().id(UUID.randomUUID()).assignment(assignment)
                .questionType(QuestionType.CODE).title("Malformed snapshot").codeContentSnapshot("{}").build();
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(assignments.findByClassroomIdOrderByCreatedAtDescIdDesc(classroom.getId()))
                .thenReturn(List.of(assignment, empty));
        var counts = mock(AssignmentAttemptRepository.AttemptCounts.class);
        when(counts.getAssignmentId()).thenReturn(assignment.getId());
        when(counts.getTotal()).thenReturn(4L);
        when(counts.getSubmitted()).thenReturn(2L);
        when(counts.getGraded()).thenReturn(1L);
        when(attempts.countByAssignmentIds(ids, AttemptStatus.GRADED)).thenReturn(List.of(counts));
        when(questions.findByAssignmentIdInAndRetiredFalseOrderByDisplayOrderAscIdAsc(ids))
                .thenReturn(List.of(codeWithoutSnapshot, malformedCode));

        var result = service.adminAssignments(admin, classroom.getId());

        assertThat(result).extracting(AssignmentDtos.AdminAssignmentSummary::assignmentId).containsExactlyElementsOf(ids);
        assertThat(result.getFirst().totalAttemptCount()).isEqualTo(4);
        assertThat(result.getFirst().submittedAttemptCount()).isEqualTo(2);
        assertThat(result.getFirst().gradedAttemptCount()).isEqualTo(1);
        assertThat(result.getFirst().questions()).hasSize(2).allSatisfy(question -> {
            assertThat(question.codeCaseWeights()).isNull();
            assertThat(question.codeTestcaseCount()).isNull();
            assertThat(question.canEditCodeCaseWeights()).isFalse();
        });
        assertThat(result.getLast().totalAttemptCount()).isZero();
        assertThat(result.getLast().submittedAttemptCount()).isZero();
        assertThat(result.getLast().gradedAttemptCount()).isZero();
        assertThat(result.getLast().questions()).isEmpty();
        verify(access).requireAdmin(admin, AssignmentGradingAccess.Permission.INSPECT_CLASSROOM_ASSIGNMENTS);
        verify(attempts).countByAssignmentIds(ids, AttemptStatus.GRADED);
        verify(questions).findByAssignmentIdInAndRetiredFalseOrderByDisplayOrderAscIdAsc(ids);
        verifyNoMoreInteractions(attempts, questions);
    }

    @Test
    void adminAssignmentListSkipsBatchQueriesForEmptyClassroom() {
        var access = mock(AssignmentGradingAccess.class);
        service = adminService(access);
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));

        assertThat(service.adminAssignments(UUID.randomUUID(), classroom.getId())).isEmpty();

        verifyNoInteractions(attempts, questions);
    }

    @Test
    void adminSubmissionsBatchEvaluationSummariesWithoutLockingAssignment() {
        var access = mock(AssignmentGradingAccess.class);
        var evaluations = mock(AssignmentEvaluationHistory.class);
        var admin = UUID.randomUUID();
        service = adminService(access);
        org.springframework.test.util.ReflectionTestUtils.setField(service, "evaluations", evaluations);
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        when(assignments.findByIdAndClassroomId(assignment.getId(), classroom.getId())).thenReturn(Optional.of(assignment));
        var trusted = scoredAttempt(assignment, 2, 7, 10);
        trusted.setSnapshotProvenance("TRUSTED");
        trusted.setCurrentEvaluationId(UUID.randomUUID());
        var pending = scoredAttempt(assignment, 3, 2, 5);
        pending.setStatus(AttemptStatus.SUBMITTED);
        var legacy = scoredAttempt(assignment, 1, 2, 5);
        legacy.setCurrentEvaluationId(null);
        var official = List.of(pending, trusted, legacy);
        when(attempts.findByAssignmentIdAndSubmittedAtIsNotNullOrderByCreatedAtDescIdDesc(assignment.getId()))
                .thenReturn(official);
        when(evaluations.submissionSummaries(official)).thenReturn(Map.of(
                pending.getId(), new AssignmentEvaluationHistory.SubmissionEvaluation(1, pending.getCurrentEvaluationId(),
                        "REJUDGE", false, clock.instant()),
                trusted.getId(), new AssignmentEvaluationHistory.SubmissionEvaluation(2, trusted.getCurrentEvaluationId(),
                        "MANUAL", true, clock.instant())));

        var result = service.adminSubmissions(admin, classroom.getId(), assignment.getId());

        assertThat(result).extracting(AssignmentDtos.AdminSubmissionSummary::attemptId)
                .containsExactly(pending.getId(), trusted.getId(), legacy.getId());
        assertThat(result.getFirst().maxScore()).isNull();
        assertThat(result.getFirst().gradedAt()).isNull();
        assertThat(result.getFirst().gradeSource()).isEqualTo("REJUDGE");
        assertThat(result.get(1).maxScore()).isEqualByComparingTo("10");
        assertThat(result.get(1).gradedAt()).isEqualTo(clock.instant());
        assertThat(result.get(1).gradeSource()).isEqualTo("MANUAL");
        assertThat(result.get(1).evaluationCount()).isEqualTo(2);
        assertThat(result.getLast().maxScore()).isNull();
        assertThat(result.getLast().evaluationCount()).isZero();
        verify(access).requireAdmin(admin, AssignmentGradingAccess.Permission.INSPECT_CLASSROOM_ASSIGNMENTS);
        verify(assignments).findByIdAndClassroomId(assignment.getId(), classroom.getId());
        verify(attempts).findByAssignmentIdAndSubmittedAtIsNotNullOrderByCreatedAtDescIdDesc(assignment.getId());
        verify(evaluations).submissionSummaries(official);
        verifyNoMoreInteractions(assignments, attempts, evaluations);
    }

    private AssignmentService adminService(AssignmentGradingAccess access) {
        return new AssignmentService(assignments, questions, options, attempts, answers, rejudgeLogs,
                classrooms, memberships, accounts, notifications, linkedItems, clock, null, access, null);
    }

    private AssignmentAttemptEntity scoredAttempt(AssignmentEntity owner, int number, int score, int maximum) {
        var question = new AssignmentSnapshotPolicy.Question(UUID.randomUUID(), QuestionType.ESSAY, "Frozen", "Prompt",
                BigDecimal.valueOf(maximum), GradingPolicy.ALL_OR_NOTHING, null, null, null, null, 0, List.of(), null, null, null);
        var snapshot = AssignmentSnapshotPolicy.encode(new AssignmentSnapshotPolicy.Content(0, null, false, false, List.of(question), null));
        return AssignmentAttemptEntity.builder().id(UUID.randomUUID()).assignment(owner).student(student)
                .attemptNumber(number).status(AttemptStatus.GRADED).submittedAt(clock.instant())
                .publishedEvaluationId(UUID.randomUUID()).currentEvaluationId(UUID.randomUUID())
                .finalScore(BigDecimal.valueOf(score)).revisionSnapshot(snapshot).build();
    }

    private void allowStudent() {
        when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
        var membership = new ClassroomMembershipEntity();
        membership.setStatus(MembershipStatus.ACTIVE);
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), student.getId()))
                .thenReturn(Optional.of(membership));
    }
}
