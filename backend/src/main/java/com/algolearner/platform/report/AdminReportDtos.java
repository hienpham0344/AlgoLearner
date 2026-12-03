package com.algolearner.platform.report;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class AdminReportDtos {
    private AdminReportDtos() {
    }

    @Schema(description = "Score distribution histogram bucket on a 0–10 composite scale")
    public record ScoreBucket(
            String label,
            String range,
            int count,
            double percentage
    ) {
    }

    @Schema(description = "Completion and average score summary for a single classroom learning item")
    public record AssessmentCompletion(
            UUID id,
            String title,
            String kind,
            int completedCount,
            int totalCount,
            double completionRate,
            Double averageScore,
            Instant dueAt
    ) {
    }

    @Schema(description = "Student flagged as at-risk based on score, completion, or lateness signals")
    public record AtRiskStudent(
            UUID studentId,
            String username,
            String fullName,
            double completionRate,
            double averageScore,
            int missedCount,
            int lateCount,
            String riskReason
    ) {
    }

    @Schema(description = "Read-only administrative class analytics snapshot (SRS 4.15)")
    public record ClassAnalyticsView(
            UUID classroomId,
            String classroomName,
            String classCode,
            String teacherName,
            int activeStudentCount,
            double completionRate,
            double averageScore,
            double medianScore,
            long totalSubmissions,
            long lateSubmissions,
            double onTimeRate,
            List<ScoreBucket> scoreDistribution,
            List<AssessmentCompletion> assessmentCompletion,
            List<AtRiskStudent> atRiskStudents,
            Instant generatedAt
    ) {
    }
}
