package com.algolearner.platform.audit.diagnostic;

import com.fasterxml.jackson.annotation.JsonFormat;
import java.time.Instant;
import java.util.UUID;

public record SystemLogItem(UUID id, @JsonFormat(shape = JsonFormat.Shape.STRING) Instant timestamp,
                            Level level, Service service, String event, String message, String correlationId,
                            String httpMethod, String path, Integer statusCode, Long durationMs,
                            String actorUsername) {
    public enum Level { INFO, WARN, ERROR }
    public enum Service { API_GATEWAY, AUTH_SERVICE, JUDGE_SANDBOX, CLASSROOM_LMS, STORAGE_ENGINE, SCHEDULER }
}
