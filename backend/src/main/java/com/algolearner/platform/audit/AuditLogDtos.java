package com.algolearner.platform.audit;

import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

public final class AuditLogDtos {
    private AuditLogDtos() {
    }

    public enum AuditCategory {
        AUTH,
        GRADING,
        ACCOUNT,
        CLASSROOM,
        PUBLICATION,
        CONFIG,
        REPORT;

        public static AuditCategory parseOptional(String raw) {
            if (raw == null || raw.isBlank()) {
                return null;
            }
            try {
                return AuditCategory.valueOf(raw.trim().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException ex) {
                throw new ApiException(ErrorCode.INVALID_REQUEST, "Unsupported audit category: " + raw.trim());
            }
        }

        public static AuditCategory derive(String targetType, String action, UUID classroomId) {
            String normalizedTarget = targetType == null ? "" : targetType.trim().toUpperCase(Locale.ROOT);
            String normalizedAction = action == null ? "" : action.trim().toUpperCase(Locale.ROOT);

            if (normalizedTarget.equals("REPORT")
                    || normalizedTarget.equals("REPORT_TEMPLATE")
                    || normalizedAction.contains("EXPORT")
                    || (normalizedAction.contains("REPORT") && !normalizedTarget.equals("PROBLEM_REPORT"))) {
                return REPORT;
            }
            if (normalizedTarget.equals("AUTH")
                    || normalizedTarget.equals("SESSION")
                    || normalizedTarget.equals("OTP")
                    || normalizedAction.startsWith("LOGIN")
                    || normalizedAction.startsWith("SIGN_IN")
                    || normalizedAction.startsWith("LOGOUT")
                    || normalizedAction.startsWith("SIGN_OUT")
                    || normalizedAction.startsWith("REGISTER")
                    || normalizedAction.startsWith("OTP")
                    || normalizedAction.startsWith("PASSWORD")
                    || normalizedAction.startsWith("REFRESH")
                    || normalizedAction.startsWith("SESSION")
                    || normalizedAction.startsWith("AUTH")) {
                return AUTH;
            }
            if (normalizedTarget.equals("GRADEBOOK")
                    || normalizedTarget.equals("ASSIGNMENT_ATTEMPT")
                    || normalizedTarget.equals("ASSIGNMENT_QUESTION")
                    || normalizedAction.contains("GRADE")
                    || normalizedAction.contains("EVALUATION")
                    || normalizedAction.contains("SCORE")
                    || normalizedAction.contains("REJUDGE")
                    || normalizedAction.contains("WEIGHT")) {
                return GRADING;
            }
            if (normalizedTarget.equals("PUBLIC_COURSE")
                    || normalizedTarget.equals("PUBLIC_PROBLEM")
                    || normalizedTarget.equals("PROBLEM_REPORT")
                    || normalizedTarget.equals("COURSE")
                    || normalizedTarget.equals("PROBLEM")
                    || normalizedAction.startsWith("PUBLIC_COURSE")
                    || normalizedAction.startsWith("PUBLIC_PROBLEM")
                    || normalizedAction.startsWith("PROBLEM_REPORT")) {
                return PUBLICATION;
            }
            if (normalizedTarget.equals("FILE_POLICY")
                    || normalizedTarget.equals("SYSTEM_CONFIG")
                    || normalizedTarget.equals("CODE_LANGUAGE")
                    || normalizedTarget.equals("SETTINGS")
                    || normalizedAction.contains("POLICY")
                    || normalizedAction.contains("CONFIG")) {
                return CONFIG;
            }
            if (normalizedTarget.equals("CLASSROOM")
                    || normalizedTarget.equals("CLASS_PRACTICE")
                    || normalizedTarget.equals("LESSON")
                    || normalizedTarget.equals("ANNOUNCEMENT")
                    || normalizedTarget.equals("ASSIGNMENT")
                    || normalizedTarget.equals("ASSIGNMENT_PARTICIPATION")
                    || normalizedTarget.equals("QUIZ")
                    || classroomId != null) {
                return CLASSROOM;
            }
            if (normalizedTarget.equals("ACCOUNT")
                    || normalizedTarget.equals("USER")
                    || normalizedTarget.equals("PROFILE")) {
                return ACCOUNT;
            }
            return CONFIG;
        }
    }

    public enum AuditOutcome {
        SUCCESS,
        FAILURE;

        static String normalize(String outcome, String action) {
            if ("FAILED".equalsIgnoreCase(outcome)
                    || "SUCCESS".equalsIgnoreCase(outcome) && action != null
                    && action.toUpperCase(Locale.ROOT).endsWith("_FAILED")) return FAILURE.name();
            return outcome;
        }

        public static AuditOutcome parseOptional(String raw) {
            if (raw == null || raw.isBlank()) {
                return null;
            }
            try {
                String normalized = raw.trim().toUpperCase(Locale.ROOT);
                return normalized.equals("FAILED") ? FAILURE : AuditOutcome.valueOf(normalized);
            } catch (IllegalArgumentException ex) {
                throw new ApiException(ErrorCode.INVALID_REQUEST, "Unsupported audit outcome: " + raw.trim());
            }
        }
    }

    public enum AuditActorRole {
        ADMIN,
        TEACHER,
        STUDENT,
        SYSTEM;

        public static AuditActorRole parseOptional(String raw) {
            if (raw == null || raw.isBlank()) {
                return null;
            }
            try {
                return AuditActorRole.valueOf(raw.trim().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException ex) {
                throw new ApiException(ErrorCode.INVALID_REQUEST, "Unsupported actor role: " + raw.trim());
            }
        }
    }

    public record AuditLogFilter(
            String q,
            String category,
            String action,
            String outcome,
            String actorRole,
            UUID classroomId,
            Instant from,
            Instant to
    ) {
    }

    @Schema(description = "Unified read-only audit log record across platform and account moderation events")
    public record AuditLogView(
            String id,
            String outcome,
            UUID actorId,
            String actorUsername,
            String actorRole,
            String targetType,
            String targetId,
            UUID classroomId,
            String action,
            String category,
            String beforeState,
            String afterState,
            String reason,
            String correlationId,
            String clientIp,
            String userAgent,
            Map<String, Object> metadata,
            Instant createdAt
    ) {
    }
}
