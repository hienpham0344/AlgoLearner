package com.algolearner.platform.report;

import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;

record AnalyticsFilter(Instant fromInclusive, Instant toExclusive) {
    private static final ZoneOffset CLASSROOM_OFFSET = ZoneOffset.ofHours(7);

    static AnalyticsFilter parse(String from, String to) {
        var start = boundary(from);
        var end = boundary(to);
        if (start != null && end != null && !start.isBefore(end)) {
            throw new ApiException(ErrorCode.VALIDATION_FAILED, "from must be before to");
        }
        return new AnalyticsFilter(start, end);
    }

    private static Instant boundary(String value) {
        if (value == null) {
            return null;
        }
        try {
            if (value.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}") && !value.startsWith("0000")) {
                return LocalDate.parse(value).atStartOfDay().toInstant(CLASSROOM_OFFSET);
            }
        } catch (DateTimeParseException exception) {
            throw invalidDate();
        }
        throw invalidDate();
    }

    private static ApiException invalidDate() {
        return new ApiException(ErrorCode.VALIDATION_FAILED, "Dates must be valid calendar dates in YYYY-MM-DD format");
    }
}
