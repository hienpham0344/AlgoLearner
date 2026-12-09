package com.algolearner.platform.judge;

import java.util.UUID;

record SubmissionQueuedEvent(UUID evaluationId) {}
record RejudgeQueuedEvent(long historyId) {}
