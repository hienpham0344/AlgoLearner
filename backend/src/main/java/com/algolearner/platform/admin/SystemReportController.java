package com.algolearner.platform.admin;

import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import com.algolearner.platform.profile.dashboard.DashboardResponse;
import com.algolearner.platform.profile.dashboard.DashboardService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.UUID;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVPrinter;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Exports the supported system summary without mutating learning or audit records. */
@RestController("adminSystemSummaryReportController")
@RequestMapping("/api/v1/admin/reports")
@PreAuthorize("hasRole('ADMIN')")
@SecurityRequirement(name = "bearerAuth")
public class SystemReportController {
    private final DashboardService dashboards;

    public SystemReportController(DashboardService dashboards) { this.dashboards = dashboards; }

    @GetMapping("/summary")
    @Operation(summary = "Export system summary and daily activity as CSV or Excel")
    public ResponseEntity<byte[]> summary(Authentication authentication, @RequestParam(defaultValue = "csv") String format,
            @RequestParam(required = false) Instant from, @RequestParam(required = false) Instant to) {
        if (!format.equals("csv") && !format.equals("xlsx"))
            throw new ApiException(ErrorCode.VALIDATION_FAILED, "Format must be csv or xlsx");
        var report = dashboards.admin(UUID.fromString(authentication.getName()), 1, from, to, "day");
        try {
            byte[] bytes = format.equals("csv") ? csv(report) : xlsx(report);
            String contentType = format.equals("csv") ? "text/csv;charset=UTF-8"
                    : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
            return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION,
                    "attachment; filename=system-summary." + format).contentType(MediaType.parseMediaType(contentType)).body(bytes);
        } catch (IOException error) {
            throw new IllegalStateException("Unable to write system report", error);
        }
    }

    private static byte[] csv(DashboardResponse.Admin report) throws IOException {
        var output = new ByteArrayOutputStream();
        try (var writer = new java.io.OutputStreamWriter(output, StandardCharsets.UTF_8);
                var csv = new CSVPrinter(writer, CSVFormat.DEFAULT)) {
            csv.printRecord("metric", "value", "generated_at_utc");
            for (var row : rows(report)) csv.printRecord(row[0], row[1], report.generatedAt());
            csv.printRecord();
            csv.printRecord("starts_at_utc", "ends_at_utc", "students", "teachers", "classrooms", "courses", "problems", "submissions");
            for (var bucket : report.charts().items()) csv.printRecord(bucket.startsAt(), bucket.endsAt(),
                    bucket.studentCreatedCount(), bucket.teacherCreatedCount(), bucket.classroomCreatedCount(),
                    bucket.publicCourseCreatedCount(), bucket.publicProblemCreatedCount(), bucket.officialSubmissionCount());
        }
        return output.toByteArray();
    }

    private static byte[] xlsx(DashboardResponse.Admin report) throws IOException {
        try (var workbook = new XSSFWorkbook(); var output = new ByteArrayOutputStream()) {
            var summary = workbook.createSheet("Summary");
            var header = summary.createRow(0);
            header.createCell(0).setCellValue("Metric"); header.createCell(1).setCellValue("Value");
            header.createCell(2).setCellValue("Generated at UTC");
            int index = 1;
            for (var values : rows(report)) {
                var row = summary.createRow(index++);
                row.createCell(0).setCellValue(values[0]); row.createCell(1).setCellValue(values[1]);
                row.createCell(2).setCellValue(report.generatedAt().toString());
            }
            var chart = workbook.createSheet("Daily activity");
            var labels = new String[] {"Starts at UTC", "Ends at UTC", "Students", "Teachers", "Classrooms", "Courses", "Problems", "Submissions"};
            var chartHeader = chart.createRow(0);
            for (int i = 0; i < labels.length; i++) chartHeader.createCell(i).setCellValue(labels[i]);
            index = 1;
            for (var bucket : report.charts().items()) {
                var row = chart.createRow(index++);
                row.createCell(0).setCellValue(bucket.startsAt().toString());
                row.createCell(1).setCellValue(bucket.endsAt().toString());
                var counts = new long[] {bucket.studentCreatedCount(), bucket.teacherCreatedCount(), bucket.classroomCreatedCount(),
                        bucket.publicCourseCreatedCount(), bucket.publicProblemCreatedCount(), bucket.officialSubmissionCount()};
                for (int i = 0; i < counts.length; i++) row.createCell(i + 2).setCellValue(counts[i]);
            }
            workbook.write(output);
            return output.toByteArray();
        }
    }

    private static String[][] rows(DashboardResponse.Admin report) {
        var totals = report.totals();
        return new String[][] {{"student_count", Long.toString(totals.studentCount())},
                {"teacher_count", Long.toString(totals.teacherCount())},
                {"classroom_count", Long.toString(totals.classroomCount())},
                {"public_course_count", Long.toString(totals.publicCourseCount())},
                {"public_problem_count", Long.toString(totals.publicProblemCount())},
                {"official_submission_count", Long.toString(totals.officialSubmissionCount())}};
    }
}
