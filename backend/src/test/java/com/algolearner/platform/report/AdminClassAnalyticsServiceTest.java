package com.algolearner.platform.report;

import com.algolearner.platform.common.exception.ResourceNotFoundException;
import com.algolearner.platform.report.AdminReportDtos.AssessmentCompletion;
import com.algolearner.platform.report.AdminReportDtos.ClassAnalyticsView;
import com.algolearner.platform.report.AdminReportDtos.ScoreBucket;
import com.algolearner.platform.report.AdminReportRepository.AssignmentAttemptRecord;
import com.algolearner.platform.report.AdminReportRepository.AssignmentItem;
import com.algolearner.platform.report.AdminReportRepository.ClassroomSummary;
import com.algolearner.platform.report.AdminReportRepository.ItemCompletion;
import com.algolearner.platform.report.AdminReportRepository.LessonItem;
import com.algolearner.platform.report.AdminReportRepository.PracticeActivityRecord;
import com.algolearner.platform.report.AdminReportRepository.PracticeItem;
import com.algolearner.platform.report.AdminReportRepository.QuizActivityRecord;
import com.algolearner.platform.report.AdminReportRepository.QuizItem;
import com.algolearner.platform.report.AdminReportRepository.StudentSummary;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AdminClassAnalyticsServiceTest {
    private static final Instant FIXED_NOW = Instant.parse("2026-12-01T12:00:00Z");

    private AdminReportRepository repository;
    private AdminClassAnalyticsService service;

    @BeforeEach
    void setUp() {
        repository = mock(AdminReportRepository.class);
        service = new AdminClassAnalyticsService(repository, Clock.fixed(FIXED_NOW, ZoneOffset.UTC));
    }

    @Test
    void throwsResourceNotFoundWhenClassroomDoesNotExist() {
        UUID missingId = UUID.randomUUID();
        when(repository.findClassroom(missingId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getClassAnalytics(missingId))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void handlesEmptyClassroomWithZeroStudentsAndZeroAssessmentsWithoutDivideByZero() {
        UUID classroomId = UUID.randomUUID();
        when(repository.findClassroom(classroomId))
                .thenReturn(Optional.of(new ClassroomSummary(classroomId, "Algorithms 101", "ALGO101", "Prof. Ada")));
        when(repository.findActiveStudents(classroomId)).thenReturn(List.of());
        when(repository.findPublishedLessons(classroomId)).thenReturn(List.of());
        when(repository.findActiveAssignments(classroomId)).thenReturn(List.of());
        when(repository.findActiveQuizzes(classroomId)).thenReturn(List.of());
        when(repository.findPublishedPractices(classroomId)).thenReturn(List.of());

        ClassAnalyticsView view = service.getClassAnalytics(classroomId);

        assertThat(view.classroomId()).isEqualTo(classroomId);
        assertThat(view.classroomName()).isEqualTo("Algorithms 101");
        assertThat(view.classCode()).isEqualTo("ALGO101");
        assertThat(view.teacherName()).isEqualTo("Prof. Ada");
        assertThat(view.activeStudentCount()).isZero();
        assertThat(view.completionRate()).isEqualTo(0.0);
        assertThat(view.averageScore()).isEqualTo(0.0);
        assertThat(view.medianScore()).isEqualTo(0.0);
        assertThat(view.totalSubmissions()).isZero();
        assertThat(view.lateSubmissions()).isZero();
        assertThat(view.onTimeRate()).isEqualTo(0.0);
        assertThat(view.scoreDistribution()).isEmpty();
        assertThat(view.assessmentCompletion()).isEmpty();
        assertThat(view.atRiskStudents()).isEmpty();
        assertThat(view.generatedAt()).isEqualTo(FIXED_NOW);

        verify(repository, never()).findLessonCompletions(classroomId);
        verify(repository, never()).findAssignmentAttempts(classroomId);
        verify(repository, never()).findQuizActivities(classroomId);
        verify(repository, never()).findPracticeActivities(classroomId);
    }

    @Test
    void handlesActiveStudentsWithZeroAssessmentsWithoutDivideByZero() {
        UUID classroomId = UUID.randomUUID();
        when(repository.findClassroom(classroomId))
                .thenReturn(Optional.of(new ClassroomSummary(classroomId, "New Class", "NEW001", "Teacher")));
        when(repository.findActiveStudents(classroomId))
                .thenReturn(List.of(new StudentSummary(UUID.randomUUID(), "stu1", "Student One")));
        when(repository.findPublishedLessons(classroomId)).thenReturn(List.of());
        when(repository.findActiveAssignments(classroomId)).thenReturn(List.of());
        when(repository.findActiveQuizzes(classroomId)).thenReturn(List.of());
        when(repository.findPublishedPractices(classroomId)).thenReturn(List.of());
        when(repository.findLessonCompletions(classroomId)).thenReturn(List.of());
        when(repository.findAssignmentAttempts(classroomId)).thenReturn(List.of());
        when(repository.findQuizActivities(classroomId)).thenReturn(List.of());
        when(repository.findPracticeActivities(classroomId)).thenReturn(List.of());

        ClassAnalyticsView view = service.getClassAnalytics(classroomId);

        assertThat(view.activeStudentCount()).isEqualTo(1);
        assertThat(view.completionRate()).isEqualTo(0.0);
        assertThat(view.averageScore()).isEqualTo(0.0);
        assertThat(view.medianScore()).isEqualTo(0.0);
        assertThat(view.onTimeRate()).isEqualTo(0.0);
        assertThat(view.scoreDistribution()).isEmpty();
        assertThat(view.assessmentCompletion()).isEmpty();
        assertThat(view.atRiskStudents()).isEmpty();
    }

    @Test
    void aggregatesLessonsAssignmentsQuizzesPracticesScoresBucketsAndAtRiskStudents() {
        UUID classroomId = UUID.randomUUID();
        UUID s1 = UUID.randomUUID(); // High performer: 9.0 avg, 100% completion, 0 late
        UUID s2 = UUID.randomUUID(); // Developing: 6.5 avg, 75% completion, 1 late
        UUID s3 = UUID.randomUUID(); // At-risk: 4.0 avg, 25% completion, 2 late (1 assignment + 1 quiz)

        UUID lessonId = UUID.randomUUID();
        UUID assignmentId = UUID.randomUUID();
        UUID quizId = UUID.randomUUID();
        UUID practiceId = UUID.randomUUID();
        Instant pastDue = FIXED_NOW.minusSeconds(3600);

        when(repository.findClassroom(classroomId))
                .thenReturn(Optional.of(new ClassroomSummary(classroomId, "Data Structures", "DSA2026", "Dr. Nguyen")));
        when(repository.findActiveStudents(classroomId)).thenReturn(List.of(
                new StudentSummary(s1, "alice", "Alice Tran"),
                new StudentSummary(s2, "bob", "Bob Le"),
                new StudentSummary(s3, "charlie", "Charlie Pham")
        ));
        when(repository.findPublishedLessons(classroomId))
                .thenReturn(List.of(new LessonItem(lessonId, "Trees & Graphs")));
        when(repository.findActiveAssignments(classroomId))
                .thenReturn(List.of(new AssignmentItem(
                        assignmentId, "BFS Homework", true, "HIGHEST", pastDue, BigDecimal.valueOf(20))));
        when(repository.findActiveQuizzes(classroomId))
                .thenReturn(List.of(new QuizItem(quizId, "Complexity Quiz", true, pastDue)));
        when(repository.findPublishedPractices(classroomId))
                .thenReturn(List.of(new PracticeItem(practiceId, "Two Sum Lab")));

        // Lesson completions: s1, s2 completed (2/3)
        when(repository.findLessonCompletions(classroomId)).thenReturn(List.of(
                new ItemCompletion(lessonId, s1),
                new ItemCompletion(lessonId, s2)
        ));

        // Assignment attempts (possible=20 -> score10 = earned/2):
        // s1: attempt 1 -> 14/20 (7.0), attempt 2 -> 18/20 (9.0) [HIGHEST -> 9.0], 0 late
        // s2: attempt 1 -> 12/20 (6.0), late=true
        // s3: attempt 1 -> 8/20 (4.0), late=true
        // Total assignment attempts = 4, late = 2
        when(repository.findAssignmentAttempts(classroomId)).thenReturn(List.of(
                new AssignmentAttemptRecord(assignmentId, s1, 2, false, BigDecimal.valueOf(18), BigDecimal.valueOf(20)),
                new AssignmentAttemptRecord(assignmentId, s1, 1, false, BigDecimal.valueOf(14), BigDecimal.valueOf(20)),
                new AssignmentAttemptRecord(assignmentId, s2, 1, true, BigDecimal.valueOf(12), null),
                new AssignmentAttemptRecord(assignmentId, s3, 1, true, BigDecimal.valueOf(8), BigDecimal.valueOf(20))
        ));

        // Quiz activities (score 0..100 -> /10):
        // s1: 1 submitted, 0 late, 90/100 -> 9.0
        // s2: 1 submitted, 0 late, 70/100 -> 7.0
        // s3: 1 submitted, 1 late, not graded yet (null score), explicitCompleted=false -> still counts as submitted & completed?
        // Wait: let's keep s3 NOT completing quiz & practice so s3 has 1/4 = 25% completion and 2 late via 2 late assignment attempts!
        when(repository.findAssignmentAttempts(classroomId)).thenReturn(List.of(
                new AssignmentAttemptRecord(assignmentId, s1, 2, false, BigDecimal.valueOf(18), BigDecimal.valueOf(20)),
                new AssignmentAttemptRecord(assignmentId, s1, 1, false, BigDecimal.valueOf(14), BigDecimal.valueOf(20)),
                new AssignmentAttemptRecord(assignmentId, s2, 1, true, BigDecimal.valueOf(12), null),
                new AssignmentAttemptRecord(assignmentId, s3, 2, true, BigDecimal.valueOf(8), BigDecimal.valueOf(20)),
                new AssignmentAttemptRecord(assignmentId, s3, 1, true, BigDecimal.valueOf(6), BigDecimal.valueOf(20))
        ));
        when(repository.findQuizActivities(classroomId)).thenReturn(List.of(
                new QuizActivityRecord(quizId, s1, true, 1L, 0L, BigDecimal.valueOf(90)),
                new QuizActivityRecord(quizId, s2, true, 1L, 0L, BigDecimal.valueOf(70))
        ));

        // Practice activities (ungraded): s1 completed (2 submissions), s2 tried (1 submission, not accepted)
        when(repository.findPracticeActivities(classroomId)).thenReturn(List.of(
                new PracticeActivityRecord(practiceId, s1, true, 2L),
                new PracticeActivityRecord(practiceId, s2, false, 1L)
        ));

        ClassAnalyticsView view = service.getClassAnalytics(classroomId);

        assertThat(view.activeStudentCount()).isEqualTo(3);
        // Completed pairs: lesson(2) + assignment(3) + quiz(2) + practice(1) = 8 out of 3*4 = 12 -> 66.7%
        assertThat(view.completionRate()).isEqualTo(66.7);
        // Student averages: s1 = (9.0 + 9.0)/2 = 9.0, s2 = (6.0 + 7.0)/2 = 6.5, s3 = 4.0
        // Class avg = (9.0 + 6.5 + 4.0)/3 = 6.5, median = 6.5
        assertThat(view.averageScore()).isEqualTo(6.5);
        assertThat(view.medianScore()).isEqualTo(6.5);
        // Submissions: assignment(5) + quiz(2) + practice(3) = 10; late: assignment(3) + quiz(0) = 3 -> on-time 70.0%
        assertThat(view.totalSubmissions()).isEqualTo(10L);
        assertThat(view.lateSubmissions()).isEqualTo(3L);
        assertThat(view.onTimeRate()).isEqualTo(70.0);

        // Score distribution: 1 Needs support (4.0), 1 Developing (6.5), 0 Proficient, 1 Advanced (9.0)
        assertThat(view.scoreDistribution()).containsExactly(
                new ScoreBucket("Needs support", "0–<5", 1, 33.3),
                new ScoreBucket("Developing", "5–<7", 1, 33.3),
                new ScoreBucket("Proficient", "7–<8.5", 0, 0.0),
                new ScoreBucket("Advanced", "8.5–10", 1, 33.3)
        );

        // Assessment completion rows
        assertThat(view.assessmentCompletion()).containsExactly(
                new AssessmentCompletion(lessonId, "Trees & Graphs", "LESSON", 2, 3, 66.7, null, null),
                new AssessmentCompletion(assignmentId, "BFS Homework", "ASSIGNMENT", 3, 3, 100.0, 6.3, pastDue),
                new AssessmentCompletion(quizId, "Complexity Quiz", "QUIZ", 2, 3, 66.7, 8.0, pastDue),
                new AssessmentCompletion(practiceId, "Two Sum Lab", "PRACTICE", 1, 3, 33.3, null, null)
        );

        // Only s3 (charlie) is at-risk (low score + low completion + multiple late submissions)
        assertThat(view.atRiskStudents()).hasSize(1);
        var atRisk = view.atRiskStudents().get(0);
        assertThat(atRisk.studentId()).isEqualTo(s3);
        assertThat(atRisk.username()).isEqualTo("charlie");
        assertThat(atRisk.completionRate()).isEqualTo(25.0);
        assertThat(atRisk.averageScore()).isEqualTo(4.0);
        assertThat(atRisk.missedCount()).isEqualTo(3);
        assertThat(atRisk.lateCount()).isEqualTo(2);
        assertThat(atRisk.riskReason())
                .contains("Low average score")
                .contains("Low completion rate")
                .contains("Multiple late submissions");
    }

    @Test
    void respectsLatestScoringPolicyAndEvenMedianCalculation() {
        UUID classroomId = UUID.randomUUID();
        UUID s1 = UUID.randomUUID();
        UUID s2 = UUID.randomUUID();
        UUID assignmentId = UUID.randomUUID();

        when(repository.findClassroom(classroomId))
                .thenReturn(Optional.of(new ClassroomSummary(classroomId, "DP Lab", "DP2026", "Prof. Lin")));
        when(repository.findActiveStudents(classroomId)).thenReturn(List.of(
                new StudentSummary(s1, "s1", "Student One"),
                new StudentSummary(s2, "s2", "Student Two")
        ));
        when(repository.findPublishedLessons(classroomId)).thenReturn(List.of());
        when(repository.findActiveAssignments(classroomId)).thenReturn(List.of(
                new AssignmentItem(assignmentId, "DP Set", true, "LATEST", null, BigDecimal.valueOf(10))
        ));
        when(repository.findActiveQuizzes(classroomId)).thenReturn(List.of());
        when(repository.findPublishedPractices(classroomId)).thenReturn(List.of());
        when(repository.findLessonCompletions(classroomId)).thenReturn(List.of());
        when(repository.findQuizActivities(classroomId)).thenReturn(List.of());
        when(repository.findPracticeActivities(classroomId)).thenReturn(List.of());

        // s1 attempt 1 = 9/10, attempt 2 = 6/10 -> LATEST picks 6.0
        // s2 attempt 1 = 8/10 -> 8.0
        // Even median of [6.0, 8.0] = 7.0
        when(repository.findAssignmentAttempts(classroomId)).thenReturn(List.of(
                new AssignmentAttemptRecord(assignmentId, s1, 1, false, BigDecimal.valueOf(9), BigDecimal.valueOf(10)),
                new AssignmentAttemptRecord(assignmentId, s1, 2, false, BigDecimal.valueOf(6), BigDecimal.valueOf(10)),
                new AssignmentAttemptRecord(assignmentId, s2, 1, false, BigDecimal.valueOf(8), BigDecimal.valueOf(10))
        ));

        ClassAnalyticsView view = service.getClassAnalytics(classroomId);

        assertThat(view.averageScore()).isEqualTo(7.0);
        assertThat(view.medianScore()).isEqualTo(7.0);
        assertThat(view.assessmentCompletion().get(0).averageScore()).isEqualTo(7.0);
        assertThat(view.atRiskStudents()).isEmpty();
    }
}
