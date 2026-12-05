package com.algolearner.platform.report;

import com.algolearner.platform.audit.AuditService.RequestContext;
import com.algolearner.platform.common.dto.ApiErrorResponse;
import com.algolearner.platform.common.dto.ApiResponse;
import com.algolearner.platform.report.SystemReportDtos.Preview;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.enums.ParameterIn;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.file.Files;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Slf4j
@RestController
@Profile("!mock")
@RequestMapping("/api/v1/admin/reports")
@PreAuthorize("hasRole('ADMIN')")
@SecurityRequirement(name = "bearerAuth")
@Tag(name = "Admin Reports")
@io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Invalid report parameters",
        content = @Content(mediaType = "application/json", schema = @Schema(implementation = ApiErrorResponse.class)))
@io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Authentication required",
        content = @Content(mediaType = "application/json", schema = @Schema(implementation = ApiErrorResponse.class)))
@io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Admin role required",
        content = @Content(mediaType = "application/json", schema = @Schema(implementation = ApiErrorResponse.class)))
@io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "500", description = "Report generation failed",
        content = @Content(mediaType = "application/json", schema = @Schema(implementation = ApiErrorResponse.class)))
public class SystemReportController {
    private final SystemReportService service;

    public SystemReportController(SystemReportService service) {
        this.service = service;
    }

    @GetMapping("/{reportType}")
    @Operation(summary = "Preview a system report", description =
            "Filters by UTC+7 date range and report scope. Returns summary, column metadata, and a page of rows.")
    @Parameter(name = "from", in = ParameterIn.QUERY,
            description = "Inclusive ISO-8601 timestamp with offset or YYYY-MM-DD in UTC+7")
    @Parameter(name = "to", in = ParameterIn.QUERY,
            description = "Exclusive ISO-8601 timestamp with offset or YYYY-MM-DD in UTC+7")
    @Parameter(name = "sort", in = ParameterIn.QUERY,
            description = "Allowed column followed by asc or desc, separated by a comma")
    @Parameter(name = "role", in = ParameterIn.QUERY,
            description = "USERS scope",
            schema = @Schema(allowableValues = {"STUDENT", "TEACHER", "ADMIN", "ALL"}))
    @Parameter(name = "status", in = ParameterIn.QUERY,
            description = "CLASSROOMS scope",
            schema = @Schema(allowableValues = {"ACTIVE", "ARCHIVED", "ALL"}))
    @Parameter(name = "contentType", in = ParameterIn.QUERY,
            description = "CONTENT scope",
            schema = @Schema(allowableValues = {"COURSE", "PROBLEM", "ALL"}))
    @Parameter(name = "period", in = ParameterIn.QUERY,
            description = "JUDGE scope, DD/MM for day or week, English month and two-digit year for month, or ALL")
    @Parameter(name = "interval", in = ParameterIn.QUERY,
            description = "JUDGE interval",
            schema = @Schema(allowableValues = {"day", "week", "month"}, defaultValue = "week"))
    @Parameter(name = "page", in = ParameterIn.QUERY,
            description = "Zero-based page",
            schema = @Schema(type = "integer", minimum = "0", defaultValue = "0"))
    @Parameter(name = "size", in = ParameterIn.QUERY,
            description = "Page size",
            schema = @Schema(type = "integer", minimum = "1", maximum = "100", defaultValue = "20"))
    public ApiResponse<Preview> preview(
            Authentication principal,
            @Parameter(description = "Report type (case-insensitive)",
                    schema = @Schema(allowableValues = {"USERS", "CLASSROOMS", "CONTENT", "JUDGE"}))
            @PathVariable String reportType,
            @Parameter(hidden = true) @RequestParam MultiValueMap<String, String> parameters) {
        return ApiResponse.success(service.preview(principal, reportType, singleValues(parameters)));
    }

    @GetMapping("/{reportType}/export")
    @Operation(summary = "Download a system report", description =
            "Exports the complete filtered dataset as CSV or XLSX, subject to file limits.")
    @Parameter(name = "from", in = ParameterIn.QUERY,
            description = "Inclusive ISO-8601 timestamp with offset or YYYY-MM-DD in UTC+7")
    @Parameter(name = "to", in = ParameterIn.QUERY,
            description = "Exclusive ISO-8601 timestamp with offset or YYYY-MM-DD in UTC+7")
    @Parameter(name = "sort", in = ParameterIn.QUERY,
            description = "Allowed column followed by asc or desc, separated by a comma")
    @Parameter(name = "role", in = ParameterIn.QUERY,
            description = "USERS scope",
            schema = @Schema(allowableValues = {"STUDENT", "TEACHER", "ADMIN", "ALL"}))
    @Parameter(name = "status", in = ParameterIn.QUERY,
            description = "CLASSROOMS scope",
            schema = @Schema(allowableValues = {"ACTIVE", "ARCHIVED", "ALL"}))
    @Parameter(name = "contentType", in = ParameterIn.QUERY,
            description = "CONTENT scope",
            schema = @Schema(allowableValues = {"COURSE", "PROBLEM", "ALL"}))
    @Parameter(name = "period", in = ParameterIn.QUERY,
            description = "JUDGE scope, DD/MM for day or week, English month and two-digit year for month, or ALL")
    @Parameter(name = "interval", in = ParameterIn.QUERY,
            description = "JUDGE interval",
            schema = @Schema(allowableValues = {"day", "week", "month"}, defaultValue = "week"))
    @Parameter(name = "format", in = ParameterIn.QUERY, required = true,
            description = "Export file format",
            schema = @Schema(allowableValues = {"csv", "xlsx"}))
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Report attachment",
            content = {@Content(mediaType = "text/csv", schema = @Schema(type = "string", format = "binary")),
                    @Content(mediaType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                            schema = @Schema(type = "string", format = "binary"))})
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "422", description = "Export exceeds configured limits",
            content = @Content(mediaType = "application/json", schema = @Schema(implementation = ApiErrorResponse.class)))
    public void export(
            Authentication principal,
            @Parameter(description = "Report type (case-insensitive)",
                    schema = @Schema(allowableValues = {"USERS", "CLASSROOMS", "CONTENT", "JUDGE"}))
            @PathVariable String reportType,
            @Parameter(hidden = true) @RequestParam MultiValueMap<String, String> parameters,
            HttpServletRequest request, HttpServletResponse response) throws IOException {
        try (var file = service.export(principal, reportType, singleValues(parameters))) {
            try {
                response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
                response.setHeader(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(file.filename()).build().toString());
                response.setContentType(file.format().mediaType.toString());
                response.setContentLengthLong(file.bytes());
                if (HttpMethod.HEAD.matches(request.getMethod())) return;
                Files.copy(file.path(), response.getOutputStream());
                response.flushBuffer();
            } catch (IOException | RuntimeException failure) {
                if (!response.isCommitted()) response.reset();
                throw failure;
            }
            try {
                service.recordDelivered(file, new RequestContext(request.getRemoteAddr(), request.getHeader("User-Agent")));
            } catch (IOException | RuntimeException failure) {
                log.error("System report export audit failed after delivery: actorId={}, reportType={}, format={}, exceptionType={}",
                        file.actor(), file.type(), file.format(), failure.getClass().getName());
            }
        }
    }

    private static Map<String, String> singleValues(MultiValueMap<String, String> parameters) {
        if (parameters.values().stream().anyMatch(values -> values.size() != 1)) {
            throw SystemReportQuery.invalid("Report parameters may only be specified once");
        }
        return parameters.toSingleValueMap();
    }
}
