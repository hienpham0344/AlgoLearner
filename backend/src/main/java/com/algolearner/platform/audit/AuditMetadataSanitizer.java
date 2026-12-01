package com.algolearner.platform.audit;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/** Redacts sensitive fields from audit JSON payloads per SRS FR-AUD-001. */
final class AuditMetadataSanitizer {
    static final String REDACTED = "[REDACTED]";
    private static final Pattern SENSITIVE_KEY_PATTERN =
            Pattern.compile("password|otp|token|secret|credential", Pattern.CASE_INSENSITIVE);
    private static final TypeReference<Object> ANY_JSON = new TypeReference<>() { };

    private final ObjectMapper objectMapper;

    AuditMetadataSanitizer(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    Map<String, Object> parseAndSanitizeMetadata(String rawJson) {
        if (rawJson == null || rawJson.isBlank()) {
            return Map.of();
        }
        try {
            Object parsed = objectMapper.readValue(rawJson, ANY_JSON);
            if (parsed instanceof Map<?, ?> map) {
                RedactionFlag flag = new RedactionFlag();
                return Collections.unmodifiableMap(sanitizeMap(map, flag));
            }
            if (parsed == null) {
                return Map.of();
            }
            RedactionFlag flag = new RedactionFlag();
            return Map.of("value", sanitizeValue(parsed, flag));
        } catch (JsonProcessingException ex) {
            return Map.of();
        }
    }

    String sanitizeStateText(String rawState) {
        if (rawState == null || rawState.isBlank()) {
            return rawState;
        }
        String trimmed = rawState.trim();
        if (!(trimmed.startsWith("{") || trimmed.startsWith("["))) {
            return rawState;
        }
        try {
            Object parsed = objectMapper.readValue(trimmed, ANY_JSON);
            RedactionFlag flag = new RedactionFlag();
            Object sanitized = sanitizeValue(parsed, flag);
            if (!flag.redacted) {
                return rawState;
            }
            return objectMapper.writeValueAsString(sanitized);
        } catch (JsonProcessingException ex) {
            return rawState;
        }
    }

    static boolean isSensitiveKey(String key) {
        return key != null && SENSITIVE_KEY_PATTERN.matcher(key).find();
    }

    private Object sanitizeValue(Object value, RedactionFlag flag) {
        if (value instanceof Map<?, ?> map) {
            return sanitizeMap(map, flag);
        }
        if (value instanceof List<?> list) {
            List<Object> sanitized = new ArrayList<>(list.size());
            for (Object item : list) {
                sanitized.add(sanitizeValue(item, flag));
            }
            return sanitized;
        }
        return value;
    }

    private Map<String, Object> sanitizeMap(Map<?, ?> source, RedactionFlag flag) {
        Map<String, Object> sanitized = new LinkedHashMap<>();
        for (Map.Entry<?, ?> entry : source.entrySet()) {
            String key = entry.getKey() == null ? "null" : String.valueOf(entry.getKey());
            if (isSensitiveKey(key)) {
                sanitized.put(key, REDACTED);
                flag.redacted = true;
            } else {
                sanitized.put(key, sanitizeValue(entry.getValue(), flag));
            }
        }
        return sanitized;
    }

    private static final class RedactionFlag {
        boolean redacted;
    }
}
