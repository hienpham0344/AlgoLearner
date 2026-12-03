package com.algolearner.platform.report;

import com.algolearner.platform.audit.AuditService;
import com.algolearner.platform.auth.InternalSessionAccess;
import com.algolearner.platform.common.dto.PageResponse.Pagination;
import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import com.algolearner.platform.common.export.CsvSpreadsheetWriter;
import com.algolearner.platform.common.export.SpreadsheetWriter;
import com.algolearner.platform.common.export.XlsxSpreadsheetWriter;
import com.algolearner.platform.common.security.AccountAccess;
import com.algolearner.platform.report.SystemReportDtos.Metadata;
import com.algolearner.platform.report.SystemReportDtos.Preview;
import com.algolearner.platform.report.SystemReportDtos.Summary;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
@Profile("!mock")
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class SystemReportService {
    private static final int MAX_ROWS = 10_000;
    private static final long MAX_BYTES = 32L * 1024 * 1024;
    private static final String TIMEZONE = "UTC+7";

    private final SystemReportRepository repository;
    private final AccountAccess accounts;
    private final ObjectProvider<InternalSessionAccess> sessions;
    private final AuditService audit;
    private final ObjectMapper json;
    private final Clock clock;
    private final Path tempDirectory;

    SystemReportService(SystemReportRepository repository, AccountAccess accounts,
                        ObjectProvider<InternalSessionAccess> sessions, AuditService audit, ObjectMapper json,
                        Clock clock, @Value("${app.system-report.temp-directory:${java.io.tmpdir}}") String tempDirectory) {
        this.repository = repository;
        this.accounts = accounts;
        this.sessions = sessions;
        this.audit = audit;
        this.json = json;
        this.clock = clock;
        this.tempDirectory = Path.of(tempDirectory);
    }

    @PreAuthorize("hasRole('ADMIN')")
    public Preview preview(Authentication principal, String type, Map<String, String> parameters) {
        requireAdmin(principal);
        var filters = new LinkedHashMap<>(parameters);
        int page = number(filters.remove("page"), 0, 0, Integer.MAX_VALUE, "page");
        int size = number(filters.remove("size"), 20, 1, 100, "size");
        var now = clock.instant();
        var query = SystemReportQuery.parse(type, filters, now);
        long count = repository.count(query, now);
        long offset = (long) page * size;
        int pages = (int) Math.min(Integer.MAX_VALUE, (count + size - 1) / size);
        List<Map<String, Object>> items = offset < count ? repository.rows(query, now, offset, size) : List.of();
        var pagination = Pagination.builder().page(page).size(size).totalElements(count).totalPages(pages)
                .isFirst(page == 0).isLast((long) page + 1 >= pages).build();
        return new Preview(new Summary(count), metadata(query), items, pagination);
    }

    @PreAuthorize("hasRole('ADMIN')")
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ, rollbackFor = IOException.class)
    public Download export(Authentication principal, String type, Map<String, String> parameters) throws IOException {
        UUID actor = requireAdmin(principal);
        var filters = new LinkedHashMap<>(parameters);
        Format format = Format.parse(filters.remove("format"));
        var now = clock.instant();
        var query = SystemReportQuery.parse(type, filters, now);

        // One bounded projection query. One extra row detects excessive result sets without a count query.
        var rows = repository.rows(query, now, 0, MAX_ROWS + 1);
        if (rows.size() > MAX_ROWS) throw limitExceeded();

        var path = Files.createTempFile(tempDirectory, "system-report-", "." + format.extension());
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCompletion(int status) {
                if (status != STATUS_COMMITTED) {
                    try {
                        Files.deleteIfExists(path);
                    } catch (IOException error) {
                        LoggerFactory.getLogger(SystemReportService.class)
                                .warn("Could not clean up temporary system report", error);
                    }
                }
            }
        });
        try {
            var columns = query.type().columns;
            try (SpreadsheetWriter writer = format == Format.CSV
                    ? new CsvSpreadsheetWriter(path) : new XlsxSpreadsheetWriter(path, query.type().name())) {
                writer.row(columns);
                for (var row : rows) writer.row(columns.stream().map(row::get).toList());
                writer.finish();
            }
            long bytes = Files.size(path);
            if (bytes > MAX_BYTES) throw limitExceeded();
            return new Download(path, format, actor, query.type(), rows.size(), bytes);
        } catch (IOException | RuntimeException error) {
            try {
                Files.deleteIfExists(path);
            } catch (IOException cleanup) {
                error.addSuppressed(cleanup);
            }
            throw error;
        }
    }

    @Transactional
    public void recordDelivered(Download file, AuditService.RequestContext request) throws IOException {
        var metadata = json.writeValueAsString(Map.of("reportType", file.type().name(),
                "format", file.format().extension(), "rows", file.rows(), "bytes", file.bytes()));
        audit.record(file.actor(), "ADMIN", "SYSTEM_REPORT", file.type().name(), "SYSTEM_REPORT_EXPORTED",
                null, metadata, null, null, request);
    }

    private UUID requireAdmin(Authentication principal) {
        if (!(principal instanceof JwtAuthenticationToken jwt) || !jwt.isAuthenticated()
                || jwt.getToken().getExpiresAt() == null || !jwt.getToken().getExpiresAt().isAfter(clock.instant())) {
            throw new ApiException(ErrorCode.UNAUTHORIZED_ACCESS);
        }
        UUID actor = uuid(jwt.getToken().getSubject());
        var sessionAccess = sessions.getIfAvailable();
        String role = sessionAccess == null ? accounts.activeRole(actor)
                : sessionAccess.resolveActiveRoleReadOnly(actor, uuid(jwt.getToken().getClaimAsString("sid")))
                        .orElseThrow(() -> new ApiException(ErrorCode.UNAUTHORIZED_ACCESS));
        if (!"ADMIN".equals(role)) throw new ApiException(ErrorCode.FORBIDDEN_OPERATION);
        return actor;
    }

    private static UUID uuid(String value) {
        if (value != null) {
            try {
                return UUID.fromString(value);
            } catch (IllegalArgumentException ignored) {
                // Invalid subject or session identifier.
            }
        }
        throw new ApiException(ErrorCode.UNAUTHORIZED_ACCESS);
    }

    private static Metadata metadata(SystemReportQuery query) {
        var filters = new LinkedHashMap<String, String>();
        if (query.scope() != null) filters.put(query.type().scopeKey, query.scope());
        if (query.type() == SystemReportQuery.Type.JUDGE) filters.put("interval", query.interval());
        return new Metadata(query.type().name(), query.type().columns, query.from(), query.to(),
                Map.copyOf(filters), query.sortKey() + "," + query.direction(), TIMEZONE);
    }

    private static int number(String raw, int defaultValue, int min, int max, String name) {
        if (raw == null) return defaultValue;
        try {
            int value = Integer.parseInt(raw);
            if (value >= min && value <= max) return value;
        } catch (NumberFormatException ignored) {
            // Report the same validation error for invalid syntax and range.
        }
        throw SystemReportQuery.invalid(name + " must be in " + min + ".." + max);
    }

    private static ApiException limitExceeded() {
        return new ApiException(ErrorCode.SYSTEM_REPORT_EXPORT_LIMIT_EXCEEDED,
                "Export supports at most " + MAX_ROWS + " rows and " + MAX_BYTES + " bytes");
    }

    enum Format {
        CSV("text/csv;charset=UTF-8"),
        XLSX("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

        final MediaType mediaType;

        Format(String mediaType) {
            this.mediaType = MediaType.parseMediaType(mediaType);
        }

        String extension() {
            return name().toLowerCase(Locale.ROOT);
        }

        static Format parse(String requested) {
            if ("csv".equalsIgnoreCase(requested)) return CSV;
            if ("xlsx".equalsIgnoreCase(requested)) return XLSX;
            throw SystemReportQuery.invalid("Format must be csv or xlsx");
        }
    }

    record Download(Path path, Format format, UUID actor, SystemReportQuery.Type type, int rows, long bytes)
            implements AutoCloseable {
        String filename() {
            return "system-report-" + type.name().toLowerCase(Locale.ROOT) + "." + format.extension();
        }

        @Override public void close() throws IOException {
            Files.deleteIfExists(path);
        }
    }
}
