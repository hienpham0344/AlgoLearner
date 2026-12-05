package com.algolearner.platform.report;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class TeacherAnalyticsDtos {
    private TeacherAnalyticsDtos() {
    }

    @JsonInclude(JsonInclude.Include.ALWAYS)
    public record Metrics(long completedItemCount, BigDecimal completionRate, long submissionCount,
                          long lateSubmissionCount, BigDecimal lateSubmissionRate,
                          BigDecimal currentGradePercentage) {
    }

    public record Student(UUID studentId, String username, String fullName, Metrics metrics) {
    }

    @JsonInclude(JsonInclude.Include.ALWAYS)
    public record Analytics(UUID classroomId, Instant fromInclusive, Instant toExclusive,
                            int activeStudentCount, long trackableItemCount, Metrics metrics, List<Student> students) {
    }
}
