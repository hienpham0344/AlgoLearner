package com.algolearner.platform.report;

import com.algolearner.platform.common.exception.ResourceNotFoundException;
import com.algolearner.platform.report.AdminReportDtos.AssessmentCompletion;
import com.algolearner.platform.report.AdminReportDtos.AtRiskStudent;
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
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Read-only class analytics aggregator for Admin SRS 4.15 (FR-RPT-003 AC-14: zero mutations). */
@Service
@Profile("!mock")
@Transactional(readOnly = true)
public class AdminClassAnalyticsService {
    private static final double LOW_SCORE_THRESHOLD = 5.0;
    private static final double LOW_COMPLETION_THRESHOLD = 50.0;
    private static final int MULTIPLE_LATE_THRESHOLD = 2;

    private final AdminReportRepository repository;
    private final Clock clock;

    public AdminClassAnalyticsService(AdminReportRepository repository, Clock clock) {
        this.repository = repository;
        this.clock = clock;
    }

    public ClassAnalyticsView getClassAnalytics(UUID classroomId) {
        ClassroomSummary classroom = repository.findClassroom(classroomId)
                .orElseThrow(() -> new ResourceNotFoundException("Classroom", classroomId));

        Instant now = clock.instant();
        List<StudentSummary> students = repository.findActiveStudents(classroomId);
        List<LessonItem> lessons = repository.findPublishedLessons(classroomId);
        List<AssignmentItem> assignments = repository.findActiveAssignments(classroomId);
        List<QuizItem> quizzes = repository.findActiveQuizzes(classroomId);
        List<PracticeItem> practices = repository.findPublishedPractices(classroomId);

        int activeStudentCount = students.size();
        if (activeStudentCount == 0) {
            List<AssessmentCompletion> emptyAssessments = buildZeroStudentAssessments(
                    lessons, assignments, quizzes, practices);
            return new ClassAnalyticsView(
                    classroom.classroomId(),
                    classroom.name(),
                    classroom.classCode(),
                    classroom.teacherName(),
                    0,
                    0.0,
                    0.0,
                    0.0,
                    0L,
                    0L,
                    0.0,
                    List.of(),
                    emptyAssessments,
                    List.of(),
                    now
            );
        }

        List<ItemCompletion> lessonCompletions = repository.findLessonCompletions(classroomId);
        List<AssignmentAttemptRecord> assignmentAttempts = repository.findAssignmentAttempts(classroomId);
        List<QuizActivityRecord> quizActivities = repository.findQuizActivities(classroomId);
        List<PracticeActivityRecord> practiceActivities = repository.findPracticeActivities(classroomId);

        Map<UUID, StudentMetrics> studentMetrics = new LinkedHashMap<>();
        for (StudentSummary student : students) {
            studentMetrics.put(student.studentId(), new StudentMetrics(student));
        }

        long totalSubmissions = 0L;
        long lateSubmissions = 0L;

        // 1. Lessons
        Map<UUID, Set<UUID>> lessonDoneByItem = new HashMap<>();
        for (ItemCompletion completion : lessonCompletions) {
            if (!studentMetrics.containsKey(completion.studentId())) {
                continue;
            }
            lessonDoneByItem.computeIfAbsent(completion.itemId(), k -> new HashSet<>())
                    .add(completion.studentId());
        }

        // 2. Assignments
        Map<UUID, AssignmentItem> assignmentById = new HashMap<>();
        for (AssignmentItem assignment : assignments) {
            assignmentById.put(assignment.id(), assignment);
        }
        Map<UUID, Set<UUID>> assignmentDoneByItem = new HashMap<>();
        Map<UUID, Map<UUID, AssignmentStudentScore>> assignmentScores = new HashMap<>();
        for (AssignmentAttemptRecord attempt : assignmentAttempts) {
            AssignmentItem assignment = assignmentById.get(attempt.assignmentId());
            StudentMetrics metrics = studentMetrics.get(attempt.studentId());
            if (assignment == null || metrics == null) {
                continue;
            }
            totalSubmissions++;
            if (attempt.late()) {
                lateSubmissions++;
                metrics.lateCount++;
            }
            assignmentDoneByItem.computeIfAbsent(assignment.id(), k -> new HashSet<>())
                    .add(attempt.studentId());

            if (assignment.graded() && attempt.earned() != null) {
                Double normalized = normalizeAssignmentScore10(
                        attempt.earned(), attempt.snapshotPossible(), assignment.questionPoints());
                if (normalized != null) {
                    assignmentScores
                            .computeIfAbsent(assignment.id(), k -> new HashMap<>())
                            .computeIfAbsent(attempt.studentId(), k -> new AssignmentStudentScore())
                            .record(attempt.attemptNumber(), normalized, assignment.scoringPolicy());
                }
            }
        }

        // 3. Quizzes
        Map<UUID, QuizItem> quizById = new HashMap<>();
        for (QuizItem quiz : quizzes) {
            quizById.put(quiz.id(), quiz);
        }
        Map<UUID, Set<UUID>> quizDoneByItem = new HashMap<>();
        Map<UUID, Map<UUID, Double>> quizScores = new HashMap<>();
        for (QuizActivityRecord activity : quizActivities) {
            QuizItem quiz = quizById.get(activity.quizId());
            StudentMetrics metrics = studentMetrics.get(activity.studentId());
            if (quiz == null || metrics == null) {
                continue;
            }
            totalSubmissions += Math.max(0L, activity.submittedCount());
            long boundedLate = Math.min(Math.max(0L, activity.lateCount()), Math.max(0L, activity.submittedCount()));
            lateSubmissions += boundedLate;
            metrics.lateCount += (int) boundedLate;

            if (activity.explicitCompleted() || activity.submittedCount() > 0) {
                quizDoneByItem.computeIfAbsent(quiz.id(), k -> new HashSet<>())
                        .add(activity.studentId());
            }
            if (quiz.graded() && activity.bestScore100() != null) {
                double score10 = clampScore10(activity.bestScore100().doubleValue() / 10.0);
                quizScores.computeIfAbsent(quiz.id(), k -> new HashMap<>())
                        .put(activity.studentId(), score10);
            }
        }

        // 4. Classroom practices (ungraded, no deadlines per SRS 4.8)
        Map<UUID, Set<UUID>> practiceDoneByItem = new HashMap<>();
        Set<UUID> activePracticeIds = new HashSet<>();
        for (PracticeItem practice : practices) {
            activePracticeIds.add(practice.id());
        }
        for (PracticeActivityRecord activity : practiceActivities) {
            if (!activePracticeIds.contains(activity.practiceId())
                    || !studentMetrics.containsKey(activity.studentId())) {
                continue;
            }
            totalSubmissions += Math.max(0L, activity.submissionCount());
            if (activity.completed()) {
                practiceDoneByItem.computeIfAbsent(activity.practiceId(), k -> new HashSet<>())
                        .add(activity.studentId());
            }
        }

        // 5. Build assessment completion rows & roll up per-student progress and scores
        List<AssessmentCompletion> assessmentCompletions = new ArrayList<>();
        long totalCompletedPairs = 0L;
        int totalTrackableItems = lessons.size() + assignments.size() + quizzes.size() + practices.size();

        for (LessonItem lesson : lessons) {
            Set<UUID> completedStudents = lessonDoneByItem.getOrDefault(lesson.id(), Set.of());
            totalCompletedPairs += completedStudents.size();
            recordStudentProgress(studentMetrics, completedStudents, null, now);
            assessmentCompletions.add(new AssessmentCompletion(
                    lesson.id(),
                    lesson.title(),
                    "LESSON",
                    completedStudents.size(),
                    activeStudentCount,
                    percent(completedStudents.size(), activeStudentCount),
                    null,
                    null
            ));
        }

        for (AssignmentItem assignment : assignments) {
            Set<UUID> completedStudents = assignmentDoneByItem.getOrDefault(assignment.id(), Set.of());
            totalCompletedPairs += completedStudents.size();
            recordStudentProgress(studentMetrics, completedStudents, assignment.deadline(), now);

            Map<UUID, AssignmentStudentScore> itemScores = assignmentScores.getOrDefault(assignment.id(), Map.of());
            List<Double> scores = new ArrayList<>();
            for (Map.Entry<UUID, AssignmentStudentScore> entry : itemScores.entrySet()) {
                Double score = entry.getValue().selectedScore;
                if (score != null) {
                    scores.add(score);
                    studentMetrics.get(entry.getKey()).scores.add(score);
                }
            }
            assessmentCompletions.add(new AssessmentCompletion(
                    assignment.id(),
                    assignment.title(),
                    "ASSIGNMENT",
                    completedStudents.size(),
                    activeStudentCount,
                    percent(completedStudents.size(), activeStudentCount),
                    scores.isEmpty() ? null : round1(mean(scores)),
                    assignment.deadline()
            ));
        }

        for (QuizItem quiz : quizzes) {
            Set<UUID> completedStudents = quizDoneByItem.getOrDefault(quiz.id(), Set.of());
            totalCompletedPairs += completedStudents.size();
            recordStudentProgress(studentMetrics, completedStudents, quiz.closesAt(), now);

            Map<UUID, Double> itemScores = quizScores.getOrDefault(quiz.id(), Map.of());
            List<Double> scores = new ArrayList<>();
            for (Map.Entry<UUID, Double> entry : itemScores.entrySet()) {
                scores.add(entry.getValue());
                studentMetrics.get(entry.getKey()).scores.add(entry.getValue());
            }
            assessmentCompletions.add(new AssessmentCompletion(
                    quiz.id(),
                    quiz.title(),
                    "QUIZ",
                    completedStudents.size(),
                    activeStudentCount,
                    percent(completedStudents.size(), activeStudentCount),
                    scores.isEmpty() ? null : round1(mean(scores)),
                    quiz.closesAt()
            ));
        }

        for (PracticeItem practice : practices) {
            Set<UUID> completedStudents = practiceDoneByItem.getOrDefault(practice.id(), Set.of());
            totalCompletedPairs += completedStudents.size();
            recordStudentProgress(studentMetrics, completedStudents, null, now);
            assessmentCompletions.add(new AssessmentCompletion(
                    practice.id(),
                    practice.title(),
                    "PRACTICE",
                    completedStudents.size(),
                    activeStudentCount,
                    percent(completedStudents.size(), activeStudentCount),
                    null,
                    null
            ));
        }

        // 6. Composite student scores, distribution buckets, and at-risk flags
        List<Double> scoredStudentAverages = new ArrayList<>();
        List<AtRiskStudent> atRiskStudents = new ArrayList<>();

        for (StudentMetrics metrics : studentMetrics.values()) {
            boolean hasScore = !metrics.scores.isEmpty();
            double studentAverage = hasScore ? round1(mean(metrics.scores)) : 0.0;
            if (hasScore) {
                scoredStudentAverages.add(studentAverage);
            }
            double studentCompletionRate = totalTrackableItems == 0
                    ? 0.0
                    : percent(metrics.completedItems, totalTrackableItems);

            List<String> reasons = new ArrayList<>();
            if (hasScore && studentAverage < LOW_SCORE_THRESHOLD) {
                reasons.add("Low average score (< 5.0 / 10)");
            }
            if (totalTrackableItems > 0
                    && studentCompletionRate < LOW_COMPLETION_THRESHOLD
                    && metrics.missedItems > 0) {
                reasons.add("Low completion rate (< 50%)");
            }
            if (metrics.lateCount >= MULTIPLE_LATE_THRESHOLD) {
                reasons.add("Multiple late submissions");
            }

            if (!reasons.isEmpty()) {
                atRiskStudents.add(new AtRiskStudent(
                        metrics.student.studentId(),
                        metrics.student.username(),
                        metrics.student.fullName(),
                        studentCompletionRate,
                        studentAverage,
                        metrics.missedItems,
                        metrics.lateCount,
                        String.join(" and ", reasons)
                ));
            }
        }

        atRiskStudents.sort(Comparator
                .comparingDouble(AtRiskStudent::averageScore)
                .thenComparingDouble(AtRiskStudent::completionRate)
                .thenComparing(Comparator.comparingInt(AtRiskStudent::missedCount).reversed())
                .thenComparing(AtRiskStudent::username));

        scoredStudentAverages.sort(Double::compareTo);
        double classAverage = scoredStudentAverages.isEmpty() ? 0.0 : round1(mean(scoredStudentAverages));
        double classMedian = scoredStudentAverages.isEmpty() ? 0.0 : round1(median(scoredStudentAverages));
        List<ScoreBucket> distribution = buildScoreDistribution(scoredStudentAverages);

        long totalExpectedPairs = (long) activeStudentCount * totalTrackableItems;
        double overallCompletionRate = totalExpectedPairs == 0L
                ? 0.0
                : percent(totalCompletedPairs, totalExpectedPairs);
        long boundedLateTotal = Math.min(lateSubmissions, totalSubmissions);
        double onTimeRate = totalSubmissions == 0L
                ? 0.0
                : percent(totalSubmissions - boundedLateTotal, totalSubmissions);

        return new ClassAnalyticsView(
                classroom.classroomId(),
                classroom.name(),
                classroom.classCode(),
                classroom.teacherName(),
                activeStudentCount,
                overallCompletionRate,
                classAverage,
                classMedian,
                totalSubmissions,
                boundedLateTotal,
                onTimeRate,
                distribution,
                assessmentCompletions,
                atRiskStudents,
                now
        );
    }

    private static List<AssessmentCompletion> buildZeroStudentAssessments(
            List<LessonItem> lessons,
            List<AssignmentItem> assignments,
            List<QuizItem> quizzes,
            List<PracticeItem> practices
    ) {
        List<AssessmentCompletion> result = new ArrayList<>();
        for (LessonItem lesson : lessons) {
            result.add(new AssessmentCompletion(lesson.id(), lesson.title(), "LESSON", 0, 0, 0.0, null, null));
        }
        for (AssignmentItem assignment : assignments) {
            result.add(new AssessmentCompletion(
                    assignment.id(), assignment.title(), "ASSIGNMENT", 0, 0, 0.0, null, assignment.deadline()));
        }
        for (QuizItem quiz : quizzes) {
            result.add(new AssessmentCompletion(
                    quiz.id(), quiz.title(), "QUIZ", 0, 0, 0.0, null, quiz.closesAt()));
        }
        for (PracticeItem practice : practices) {
            result.add(new AssessmentCompletion(practice.id(), practice.title(), "PRACTICE", 0, 0, 0.0, null, null));
        }
        return result;
    }

    private static void recordStudentProgress(
            Map<UUID, StudentMetrics> studentMetrics,
            Set<UUID> completedStudents,
            Instant dueAt,
            Instant now
    ) {
        boolean countsAsMissedIfIncomplete = dueAt == null || !dueAt.isAfter(now);
        for (Map.Entry<UUID, StudentMetrics> entry : studentMetrics.entrySet()) {
            if (completedStudents.contains(entry.getKey())) {
                entry.getValue().completedItems++;
            } else if (countsAsMissedIfIncomplete) {
                entry.getValue().missedItems++;
            }
        }
    }

    private static List<ScoreBucket> buildScoreDistribution(List<Double> sortedScores) {
        if (sortedScores.isEmpty()) {
            return List.of();
        }
        int needsSupport = 0;
        int developing = 0;
        int proficient = 0;
        int advanced = 0;
        for (double score : sortedScores) {
            if (score < 5.0) {
                needsSupport++;
            } else if (score < 7.0) {
                developing++;
            } else if (score < 8.5) {
                proficient++;
            } else {
                advanced++;
            }
        }
        int total = sortedScores.size();
        return List.of(
                new ScoreBucket("Needs support", "0–<5", needsSupport, percent(needsSupport, total)),
                new ScoreBucket("Developing", "5–<7", developing, percent(developing, total)),
                new ScoreBucket("Proficient", "7–<8.5", proficient, percent(proficient, total)),
                new ScoreBucket("Advanced", "8.5–10", advanced, percent(advanced, total))
        );
    }

    private static Double normalizeAssignmentScore10(
            BigDecimal earned,
            BigDecimal snapshotPossible,
            BigDecimal questionPoints
    ) {
        BigDecimal possible = (snapshotPossible != null && snapshotPossible.signum() > 0)
                ? snapshotPossible
                : questionPoints;
        if (possible == null || possible.signum() <= 0) {
            return null;
        }
        double raw = (earned.doubleValue() / possible.doubleValue()) * 10.0;
        return clampScore10(raw);
    }

    private static double clampScore10(double score) {
        if (Double.isNaN(score) || Double.isInfinite(score)) {
            return 0.0;
        }
        return Math.max(0.0, Math.min(10.0, score));
    }

    private static double mean(List<Double> values) {
        if (values.isEmpty()) {
            return 0.0;
        }
        double sum = 0.0;
        for (double value : values) {
            sum += value;
        }
        return sum / values.size();
    }

    private static double median(List<Double> sortedValues) {
        int n = sortedValues.size();
        if (n == 0) {
            return 0.0;
        }
        if ((n & 1) == 1) {
            return sortedValues.get(n / 2);
        }
        return (sortedValues.get(n / 2 - 1) + sortedValues.get(n / 2)) / 2.0;
    }

    private static double percent(long numerator, long denominator) {
        if (denominator <= 0L) {
            return 0.0;
        }
        return round1((numerator * 100.0) / denominator);
    }

    private static double round1(double value) {
        return BigDecimal.valueOf(value).setScale(1, RoundingMode.HALF_UP).doubleValue();
    }

    private static final class StudentMetrics {
        final StudentSummary student;
        int completedItems;
        int missedItems;
        int lateCount;
        final List<Double> scores = new ArrayList<>();

        StudentMetrics(StudentSummary student) {
            this.student = student;
        }
    }

    private static final class AssignmentStudentScore {
        Double selectedScore;
        int selectedAttemptNumber = Integer.MIN_VALUE;

        void record(int attemptNumber, double score10, String scoringPolicy) {
            if ("LATEST".equalsIgnoreCase(scoringPolicy)) {
                if (selectedScore == null || attemptNumber > selectedAttemptNumber) {
                    selectedScore = score10;
                    selectedAttemptNumber = attemptNumber;
                }
            } else {
                if (selectedScore == null || score10 > selectedScore) {
                    selectedScore = score10;
                    selectedAttemptNumber = attemptNumber;
                }
            }
        }
    }
}
