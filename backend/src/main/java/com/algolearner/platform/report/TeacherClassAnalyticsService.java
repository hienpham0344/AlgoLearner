package com.algolearner.platform.report;

import com.algolearner.platform.grading.GradebookAccess;
import com.algolearner.platform.grading.GradebookAnalyticsReader;
import com.algolearner.platform.report.TeacherAnalyticsDtos.Analytics;
import com.algolearner.platform.report.TeacherAnalyticsDtos.Metrics;
import com.algolearner.platform.report.TeacherAnalyticsDtos.Student;
import com.algolearner.platform.report.TeacherAnalyticsRepository.Activity;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!mock")
@RequiredArgsConstructor
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class TeacherClassAnalyticsService {
    private final GradebookAccess access;
    private final GradebookAnalyticsReader gradebook;
    private final AdminReportRepository roster;
    private final TeacherAnalyticsRepository repository;

    public Analytics analytics(Authentication principal, UUID classroomId, String from, String to) {
        access.requireTeacherRead(principal, classroomId);
        var filter = AnalyticsFilter.parse(from, to);
        var members = roster.findActiveStudents(classroomId);
        long itemCount = repository.countItems(classroomId);
        if (members.isEmpty()) {
            return response(classroomId, filter, itemCount, List.of());
        }

        var activity = repository.activity(classroomId, filter);
        var grades = gradebook.currentPercentages(principal, classroomId);
        var students = members.stream().map(member -> {
            var counts = activity.getOrDefault(member.studentId(), Activity.EMPTY);
            return new Student(member.studentId(), member.username(), member.fullName(),
                    metrics(counts.completed(), itemCount, counts.submissions(), counts.late(),
                            grades.get(member.studentId())));
        }).toList();
        return response(classroomId, filter, itemCount, students);
    }

    private static Analytics response(UUID classroomId, AnalyticsFilter filter, long items, List<Student> students) {
        long completed = 0;
        long submissions = 0;
        long late = 0;
        long graded = 0;
        BigDecimal gradeSum = BigDecimal.ZERO;
        for (var student : students) {
            var metrics = student.metrics();
            completed += metrics.completedItemCount();
            submissions += metrics.submissionCount();
            late += metrics.lateSubmissionCount();
            if (metrics.currentGradePercentage() != null) {
                graded++;
                gradeSum = gradeSum.add(metrics.currentGradePercentage());
            }
        }
        var totals = metrics(completed, items * students.size(), submissions, late, divide(gradeSum, graded));
        return new Analytics(classroomId, filter.fromInclusive(), filter.toExclusive(), students.size(), items, totals, students);
    }

    private static Metrics metrics(long completed, long opportunities, long submissions, long late, BigDecimal grade) {
        return new Metrics(completed, percent(completed, opportunities), submissions, late, percent(late, submissions), grade);
    }

    private static BigDecimal percent(long numerator, long denominator) {
        return divide(BigDecimal.valueOf(numerator).movePointRight(2), denominator);
    }

    private static BigDecimal divide(BigDecimal numerator, long denominator) {
        return denominator == 0 ? null : numerator.divide(BigDecimal.valueOf(denominator), 4, RoundingMode.HALF_UP);
    }
}
