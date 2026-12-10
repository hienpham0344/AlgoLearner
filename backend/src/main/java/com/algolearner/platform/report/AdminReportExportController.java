package com.algolearner.platform.report;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.io.IOException;
import java.time.Instant;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Profile("!mock")
@RequestMapping("/api/v1/admin/reports")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name="Admin Reports")
@SecurityRequirement(name="bearerAuth")
public class AdminReportExportController {
    private final AdminReportExportService exports;
    public AdminReportExportController(AdminReportExportService exports) { this.exports=exports; }
    @GetMapping("/export")
    @Operation(summary="Export a complete bounded administrative dataset", description="CSV/XLSX; UTC from inclusive/to exclusive. Scope is a dataset role/status/type/scope, or ALL. Limit errors never truncate the report.")
    public ResponseEntity<byte[]> export(Authentication actor, @RequestParam String dataset, @RequestParam String format,
            @RequestParam(required=false) Instant from, @RequestParam(required=false) Instant to,
            @RequestParam(defaultValue="ALL") String scope) throws IOException {
        var file=exports.export(UUID.fromString(actor.getName()),dataset,format,from,to,scope);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(file.contentType()))
                .header(HttpHeaders.CONTENT_DISPOSITION,ContentDisposition.attachment().filename(file.filename()).build().toString())
                .header(HttpHeaders.CACHE_CONTROL,"no-store").contentLength(file.bytes().length).body(file.bytes());
    }
}
