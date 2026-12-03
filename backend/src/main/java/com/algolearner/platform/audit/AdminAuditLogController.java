package com.algolearner.platform.audit;

import com.algolearner.platform.audit.AuditLogDtos.AuditLogFilter;
import com.algolearner.platform.audit.AuditLogDtos.AuditLogView;
import com.algolearner.platform.common.dto.ApiResponse;
import com.algolearner.platform.common.dto.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Instant;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Read-only Admin Audit Log endpoints (SRS 4.16). */
@RestController
@Profile("!mock")
@RequestMapping("/api/v1/admin/audit-logs")
@PreAuthorize("hasRole('ADMIN')")
@SecurityRequirement(name = "bearerAuth")
@Tag(name = "Admin Audit Logs", description = "Read-only audit trail query endpoints for administrators")
public class AdminAuditLogController {
    private final AuditLogQueryService queryService;

    public AdminAuditLogController(AuditLogQueryService queryService) {
        this.queryService = queryService;
    }

    @GetMapping
    @Operation(
            summary = "Search audit logs",
            description = "Returns paginated unified audit records across tbl_audit_log and tbl_account_audit_log."
    )
    public PageResponse<AuditLogView> list(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String action,
            @RequestParam(required = false) String outcome,
            @RequestParam(required = false) String actorRole,
            @RequestParam(required = false) UUID classroomId,
            @RequestParam(required = false) Instant from,
            @RequestParam(required = false) Instant to,
            @PageableDefault(size = 20) Pageable pageable
    ) {
        return queryService.search(
                new AuditLogFilter(q, category, action, outcome, actorRole, classroomId, from, to),
                pageable
        );
    }

    @GetMapping("/{id}")
    @Operation(
            summary = "Get audit log detail",
            description = "Fetches a single audit record by composite ID (audit-{id} or account-{id})."
    )
    public ApiResponse<AuditLogView> getById(@PathVariable String id) {
        return ApiResponse.success(queryService.getById(id));
    }
}
