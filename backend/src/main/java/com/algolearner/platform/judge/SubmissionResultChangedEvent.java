package com.algolearner.platform.judge;
import java.util.UUID;
public record SubmissionResultChangedEvent(UUID submissionId, UUID submitterId,
        JudgeTypes.JudgeStatus previousStatus, JudgeTypes.JudgeStatus newStatus, UUID evaluationId,
        UUID contextId, JudgeTypes.JudgeContextType contextType, UUID classroomId) {
    public SubmissionResultChangedEvent(UUID submissionId, UUID submitterId, JudgeTypes.JudgeStatus previousStatus, JudgeTypes.JudgeStatus newStatus) {
        this(submissionId,submitterId,previousStatus,newStatus,null,null,null,null);
    }
}
