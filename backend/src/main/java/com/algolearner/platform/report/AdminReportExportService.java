package com.algolearner.platform.report;

import com.algolearner.platform.common.exception.AppException;
import com.algolearner.platform.common.security.AccountAccess;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVPrinter;
import org.apache.poi.xssf.streaming.SXSSFWorkbook;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** FR-RPT-002: bounded complete reports from a single read snapshot, never from a UI page. */
@Service
@Profile("!mock")
@Transactional(readOnly = true)
public class AdminReportExportService {
    public enum Dataset { USERS, CLASSROOMS, CONTENT, JUDGE }
    public record Download(byte[] bytes, String contentType, String filename) { }
    private record Query(String source, String dateColumn, String scopeColumn, Set<String> scopes, List<String> headers) { }
    private final NamedParameterJdbcTemplate jdbc;
    private final AccountAccess accounts;
    private final int maxRows;

    public AdminReportExportService(NamedParameterJdbcTemplate jdbc, AccountAccess accounts,
            @Value("${app.report.export.max-rows:10000}") int maxRows) {
        if (maxRows < 1 || maxRows > 10000) throw new IllegalArgumentException("Report row limit must be 1..10000");
        this.jdbc = jdbc; this.accounts = accounts; this.maxRows = maxRows;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Download export(UUID actor, String dataset, String format, Instant from, Instant to, String scope) throws IOException {
        if (!accounts.activeRole(actor).equals("ADMIN")) throw fail(HttpStatus.FORBIDDEN, "FORBIDDEN_OPERATION", "Admin required");
        Dataset kind;
        try { kind = Dataset.valueOf(dataset.toUpperCase(Locale.ROOT)); }
        catch (IllegalArgumentException | NullPointerException invalid) { throw invalid("Unsupported report dataset"); }
        String extension = format == null ? "" : format.toLowerCase(Locale.ROOT);
        if (!Set.of("csv", "xlsx").contains(extension)) throw invalid("Format must be csv or xlsx");
        if (from != null && to != null && !from.isBefore(to)) throw invalid("from must be before to");
        Query query = query(kind);
        String selectedScope = scope == null ? "ALL" : scope.toUpperCase(Locale.ROOT);
        if (!selectedScope.equals("ALL") && !query.scopes().contains(selectedScope)) throw invalid("Unsupported report scope");
        var params = new MapSqlParameterSource().addValue("limit", maxRows + 1);
        String sql = "SELECT * FROM (" + query.source() + ") report WHERE TRUE";
        if (from != null) { sql += " AND " + query.dateColumn() + ">=:from"; params.addValue("from", Timestamp.from(from)); }
        if (to != null) { sql += " AND " + query.dateColumn() + "<:to"; params.addValue("to", Timestamp.from(to)); }
        if (!selectedScope.equals("ALL")) { sql += " AND " + query.scopeColumn() + "=:scope"; params.addValue("scope", selectedScope); }
        sql += " ORDER BY " + query.dateColumn() + ", id LIMIT :limit";
        List<List<Object>> rows = jdbc.query(sql, params, (rs, index) -> {
            var row = new ArrayList<Object>();
            // id is only a stable ordering key and is deliberately excluded from exported columns.
            for (int column = 2; column <= rs.getMetaData().getColumnCount(); column++) {
                Object value = rs.getObject(column);
                row.add(value instanceof Timestamp timestamp ? timestamp.toInstant().toString() : value);
            }
            return row;
        });
        if (rows.size() > maxRows) throw fail(HttpStatus.UNPROCESSABLE_ENTITY, "REPORT_EXPORT_LIMIT_EXCEEDED", "Report exceeds " + maxRows + " rows; narrow the filters");
        byte[] bytes = extension.equals("csv") ? csv(query.headers(), rows) : xlsx(query.headers(), rows);
        return new Download(bytes, extension.equals("csv") ? "text/csv;charset=UTF-8"
                : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "report-" + kind.name().toLowerCase(Locale.ROOT) + "." + extension);
    }

    private static Query query(Dataset kind) {
        return switch (kind) {
            case USERS -> new Query("""
                    SELECT a.id,a.role,a.username,COALESCE(NULLIF(a.full_name,''),a.username) AS full_name,a.email,a.status,
                     (SELECT count(*) FROM tbl_account_violation v WHERE v.target_account_id=a.id AND v.revoked_at IS NULL) AS active_violations,
                     a.created_at FROM tbl_account a
                    """, "created_at", "role", Set.of("STUDENT","TEACHER","ADMIN"),
                    List.of("Role","Username","Full name","Email","Status","Active violations","Created (UTC)"));
            case CLASSROOMS -> new Query("""
                    SELECT c.id,c.status,c.name,c.class_code,c.join_mode,c.joining_open,c.created_at,c.updated_at FROM tbl_classroom c
                    """, "created_at", "status", Set.of("ACTIVE","ARCHIVED"),
                    List.of("Status","Name","Class code","Join mode","Joining open","Created (UTC)","Updated (UTC)"));
            case CONTENT -> new Query("""
                    SELECT c.id,'COURSE'::text AS content_type,c.title,a.username AS author,c.status,
                     COALESCE(c.level,'') AS review_or_level,
                     (SELECT count(*) FROM tbl_public_course_unit u WHERE u.course_id=c.id) AS activity_count,c.updated_at
                    FROM tbl_public_course c JOIN tbl_account a ON a.id=c.author_id
                    UNION ALL
                    SELECT p.id,'PROBLEM',COALESCE(r.title,'Untitled problem'),a.username,p.status,p.review_status,
                     (SELECT count(*) FROM tbl_submission s WHERE s.scope='PUBLIC_PROBLEM' AND s.resource_id=p.id),p.updated_at
                    FROM tbl_public_problem p JOIN tbl_account a ON a.id=p.author_id
                    LEFT JOIN tbl_problem_revision r ON r.id=p.current_revision_id
                    """, "updated_at", "content_type", Set.of("COURSE","PROBLEM"),
                    List.of("Content type","Title","Author","Publication status","Review / level","Lessons / submissions","Updated (UTC)"));
            case JUDGE -> new Query("""
                    SELECT s.id,s.scope,s.language,
                     COALESCE((SELECT j.status FROM tbl_judge_job j WHERE j.submission_id=s.id AND j.mode='SUBMIT'
                      ORDER BY j.generation DESC LIMIT 1),'QUEUED') AS status,s.created_at
                    FROM tbl_submission s
                    UNION ALL
                    SELECT p.id,'CLASS_PRACTICE',p.language,p.verdict,p.submitted_at
                    FROM tbl_practice_submission p
                    UNION ALL
                    SELECT s.id,p.context_type,s.language,s.status,s.created_at
                    FROM tbl_judge_submission s JOIN tbl_judge_problem p ON p.id=s.problem_id
                    """, "created_at", "scope", Set.of("CLASS_ASSIGNMENT","CLASS_PRACTICE","PUBLIC_PROBLEM"),
                    List.of("Scope","Language","Latest job status","Submitted (UTC)"));
        };
    }

    static String safeText(String value) {
        String stripped = value.stripLeading();
        if (!value.isEmpty() && (Character.isISOControl(value.codePointAt(0))
                || !stripped.isEmpty() && "=+-@".indexOf(stripped.charAt(0)) >= 0)) return "'" + value;
        return value;
    }

    private static byte[] csv(List<String> headers, List<List<Object>> rows) throws IOException {
        var output = new StringWriter();
        try (var printer = new CSVPrinter(output, CSVFormat.RFC4180)) {
            printer.printRecord(headers);
            for (var row : rows) printer.printRecord(row.stream().map(v -> v instanceof String s ? safeText(s) : v).toList());
        }
        return output.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static byte[] xlsx(List<String> headers, List<List<Object>> rows) throws IOException {
        try (var book = new SXSSFWorkbook(100); var output = new ByteArrayOutputStream()) {
            book.setCompressTempFiles(true);
            var sheet = book.createSheet("Report");
            var all = new ArrayList<List<?>>(); all.add(headers); all.addAll(rows);
            for (int i = 0; i < all.size(); i++) {
                var row = sheet.createRow(i);
                for (int j = 0; j < all.get(i).size(); j++) {
                    Object value = all.get(i).get(j); if (value == null) continue;
                    var cell = row.createCell(j);
                    if (value instanceof Number n) cell.setCellValue(n.doubleValue());
                    else if (value instanceof Boolean b) cell.setCellValue(b);
                    else cell.setCellValue(value.toString());
                }
            }
            book.write(output);
            return output.toByteArray();
        }
    }

    private static AppException invalid(String message) { return fail(HttpStatus.BAD_REQUEST, "INVALID_REPORT_REQUEST", message); }
    private static AppException fail(HttpStatus status, String code, String message) { return new AppException(message,status,code) { }; }
}
