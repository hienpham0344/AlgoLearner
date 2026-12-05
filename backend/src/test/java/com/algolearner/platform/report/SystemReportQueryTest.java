package com.algolearner.platform.report;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.algolearner.platform.common.exception.ApiException;
import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.Test;

class SystemReportQueryTest {
    private static final Instant NOW = Instant.parse("2026-12-04T12:00:00Z");

    @Test
    void normalizesVietnameseDayBoundariesAndFilters() {
        var query = SystemReportQuery.parse("users", Map.of(
                "from", "2026-12-04", "to", "2026-12-05", "role", "STUDENT",
                "sort", "username,asc"), NOW);
        assertThat(query.from()).isEqualTo("2026-12-03T17:00:00Z");
        assertThat(query.to()).isEqualTo("2026-12-04T17:00:00Z");
        assertThat(query.scope()).isEqualTo("STUDENT");
        assertThat(query.orderBy()).isEqualTo("username ASC NULLS LAST, row_id");
    }

    @Test
    void rejectsUnsupportedTypesFiltersSortsAndRanges() {
        for (var params : java.util.List.of(
                Map.of("status", "ACTIVE"), Map.of("role", "GUEST"),
                Map.of("sort", "passwordHash,asc"), Map.of("sort", "username,delete"),
                Map.of("from", "2026-12-05", "to", "2026-12-04"),
                Map.of("from", "2026-02-30"))) {
            assertThatThrownBy(() -> SystemReportQuery.parse("USERS", params, NOW))
                    .isInstanceOf(ApiException.class);
        }
        assertThatThrownBy(() -> SystemReportQuery.parse("AUDIT", Map.of(), NOW))
                .isInstanceOf(ApiException.class);
    }

    @Test
    void validatesJudgePeriodSyntaxIndependentlyOfTheRange() {
        assertThat(SystemReportQuery.parse("JUDGE", Map.of("interval", "day", "period", "29/02"), NOW).scope())
                .isEqualTo("29/02");
        assertThat(SystemReportQuery.parse("JUDGE", Map.of("interval", "month", "period", "Sept 20"), NOW).scope())
                .isEqualTo("Sept 20");
        assertThat(SystemReportQuery.parse("JUDGE", Map.of("period", "ALL"), NOW).scope()).isNull();
        for (var params : java.util.List.of(
                Map.of("period", "Dec 26"), Map.of("period", "31/04"), Map.of("period", "4/12"),
                Map.of("interval", "month", "period", "04/12"), Map.of("interval", "month", "period", "Sep 20"))) {
            assertThatThrownBy(() -> SystemReportQuery.parse("JUDGE", params, NOW))
                    .isInstanceOfSatisfying(ApiException.class,
                            error -> assertThat(error.getErrorCode()).isEqualTo("VALIDATION_FAILED"));
        }
    }
}
