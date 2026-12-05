package com.algolearner.platform.report;

import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.MonthDay;
import java.time.format.DateTimeParseException;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

record SystemReportQuery(Type type, Instant from, Instant to, String scope, String interval,
                         String sortKey, String direction) {
    enum Type {
        USERS("role", Set.of("STUDENT", "TEACHER", "ADMIN"), "createdAt",
                "role username fullName email status activeViolationCount createdAt"),
        CLASSROOMS("status", Set.of("ACTIVE", "ARCHIVED"), "createdAt",
                "status name classCode joinMode joiningOpen createdAt updatedAt"),
        CONTENT("contentType", Set.of("COURSE", "PROBLEM"), "updatedAt",
                "contentType title author publicationStatus reviewOrLevel activityMetric updatedAt"),
        JUDGE("period", Set.of(), "startsAt",
                "period startsAt endsAt officialSubmissionCount studentCreatedCount classroomCreatedCount");

        final String scopeKey;
        final Set<String> scopes;
        final String dateKey;
        final List<String> columns;

        Type(String scopeKey, Set<String> scopes, String dateKey, String columns) {
            this.scopeKey = scopeKey;
            this.scopes = scopes;
            this.dateKey = dateKey;
            this.columns = List.of(columns.split(" "));
        }
    }

    static SystemReportQuery parse(String reportType, Map<String, String> parameters, Instant now) {
        Type type = Arrays.stream(Type.values()).filter(t -> t.name().equalsIgnoreCase(reportType))
                .findFirst().orElseThrow(() -> invalid("Unknown system report type"));
        for (var key : parameters.keySet()) {
            if (!Set.of("from", "to", "sort").contains(key) && !type.scopeKey.equals(key)
                    && !(type == Type.JUDGE && "interval".equals(key))) {
                throw invalid("Unsupported filter for " + type.name());
            }
        }

        String scope = parameters.get(type.scopeKey);
        if ("ALL".equals(scope)) scope = null;
        if (scope != null && type != Type.JUDGE && !type.scopes.contains(scope)) {
            throw invalid("Invalid " + type.scopeKey);
        }

        Instant from = boundary(parameters.get("from"));
        Instant to = boundary(parameters.get("to"));
        String interval = parameters.getOrDefault("interval", "week");
        if (type == Type.JUDGE) {
            if (!Set.of("day", "week", "month").contains(interval)) throw invalid("Invalid interval");
            if (scope != null) validatePeriod(scope, interval);
            if (to == null) to = now;
            if (from == null) from = to.minus(Duration.ofDays(30));
        }
        if (from != null && to != null && (!from.isBefore(to)
                || type == Type.JUDGE && Duration.between(from, to).compareTo(Duration.ofDays(366)) > 0)) {
            throw invalid("Invalid report date range");
        }

        String defaultDirection = type == Type.JUDGE ? "asc" : "desc";
        String[] sort = parameters.getOrDefault("sort", type.dateKey + "," + defaultDirection).split(",", -1);
        if (sort.length != 2 || !type.columns.contains(sort[0])
                || !Set.of("asc", "desc").contains(sort[1].toLowerCase(Locale.ROOT))) {
            throw invalid("Sort must specify an allowed column and asc or desc");
        }
        return new SystemReportQuery(type, from, to, scope, interval, sort[0], sort[1].toLowerCase(Locale.ROOT));
    }

    String orderBy() {
        String tieBreaker = type == Type.CONTENT ? "content_type, row_id" : "row_id";
        return sqlColumn(sortKey) + " " + direction.toUpperCase(Locale.ROOT) + " NULLS LAST, " + tieBreaker;
    }

    static String sqlColumn(String key) {
        return key.replaceAll("([A-Z])", "_$1").toLowerCase(Locale.ROOT);
    }

    static ApiException invalid(String message) {
        return new ApiException(ErrorCode.VALIDATION_FAILED, message);
    }

    private static void validatePeriod(String period, String interval) {
        if ("month".equals(interval)) {
            if (period.matches("(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept|Oct|Nov|Dec) [0-9]{2}")) return;
        } else if (period.matches("[0-9]{2}/[0-9]{2}")) {
            try {
                MonthDay.of(Integer.parseInt(period.substring(3)), Integer.parseInt(period.substring(0, 2)));
                return;
            } catch (DateTimeException ignored) {
                // Reject impossible dates. February 29 is valid for a label without a year.
            }
        }
        throw invalid("Invalid period for " + interval + " interval");
    }

    private static Instant boundary(String value) {
        if (value == null) return null;
        if (value.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) {
            return AnalyticsFilter.parse(value, null).fromInclusive();
        }
        try {
            return OffsetDateTime.parse(value).toInstant();
        } catch (DateTimeParseException exception) {
            throw invalid("Dates must be YYYY-MM-DD (UTC+7) or ISO-8601 with an offset");
        }
    }
}
