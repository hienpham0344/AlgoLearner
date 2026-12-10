package com.algolearner.platform.practice;
import java.util.UUID;
public record PracticeSubmissionResultChangedEvent(UUID submissionId, UUID studentId, UUID practiceId,
        UUID classroomId, UUID evaluationId, PracticeVerdict previousVerdict, PracticeVerdict newVerdict,
        int previousPassed, int newPassed) { }
