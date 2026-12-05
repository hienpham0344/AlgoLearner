package com.algolearner.platform.report;

import com.algolearner.platform.common.dto.PageResponse.Pagination;
import java.time.Instant;
import java.util.List;
import java.util.Map;

public final class SystemReportDtos {
    private SystemReportDtos() {}

    public record Summary(long matchingRows) {}

    public record Metadata(String reportType, List<String> columns, Instant from, Instant to,
                           Map<String, String> filters, String sort, String timezone) {}

    public record Preview(Summary summary, Metadata metadata, List<Map<String, Object>> items, Pagination pagination) {}
}
