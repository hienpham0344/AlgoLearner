package com.algolearner.platform.notification;

import java.util.Objects;
import java.util.UUID;

/**
 * One business event to deliver. {@code dedupKey} identifies the event: a recipient receives at most one
 * Notification per key (BR-NOT-001).
 */
public record NotificationCommand(NotificationType type, NotificationTargetType targetType, UUID targetId,
                                  UUID classroomId, String title, String message, String linkUrl, String dedupKey) {
    static final int MAX_TITLE = 255;
    static final int MAX_MESSAGE = 1000;
    static final int MAX_LINK = 512;
    static final int MAX_DEDUP = 200;

    public NotificationCommand {
        Objects.requireNonNull(type, "type");
        Objects.requireNonNull(targetType, "targetType");
        if ((targetType == NotificationTargetType.SYSTEM) != (targetId == null))
            throw new IllegalArgumentException("SYSTEM notifications have no target; other targets require an id");
        if (title == null || title.isBlank()) throw new IllegalArgumentException("title is required");
        if (dedupKey == null || dedupKey.isBlank() || dedupKey.length() > MAX_DEDUP)
            throw new IllegalArgumentException("dedupKey is required and at most " + MAX_DEDUP + " characters");
        title = truncate(title.strip(), MAX_TITLE);
        message = message == null ? null : truncate(message.strip(), MAX_MESSAGE);
        if (linkUrl != null && !isSafeRoute(linkUrl))
            throw new IllegalArgumentException("linkUrl must be an application-relative path");
    }

    /** Builds a key of the form {@code TYPE:part1:part2}. */
    public static String key(NotificationType type, Object... parts) {
        var builder = new StringBuilder(type.name());
        for (Object part : parts) builder.append(':').append(part);
        return builder.toString();
    }

    private static final java.util.regex.Pattern SAFE_ROUTE = java.util.regex.Pattern.compile("^/(?![/\\\\])[A-Za-z0-9._~/?=&%-]*$");

    /** Application-relative route only: no scheme, no protocol-relative {@code //host}, no backslashes or whitespace. */
    public static boolean isSafeRoute(String route) {
        return route != null && route.length() <= MAX_LINK && SAFE_ROUTE.matcher(route).matches();
    }

    private static String truncate(String value, int max) {
        return value.length() <= max ? value : value.substring(0, max - 1) + "…";
    }
}
