package com.algolearner.platform.audit.diagnostic;

import com.algolearner.platform.common.dto.PageResponse;
import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import com.algolearner.platform.common.security.AccountAccess;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import java.time.Instant;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin/system-logs")
@PreAuthorize("hasRole('ADMIN')")
@SecurityRequirement(name = "bearerAuth")
@RequiredArgsConstructor
public class AdminSystemLogController {
    private final SystemDiagnosticLogService logs;
    private final AccountAccess accounts;

    @GetMapping
    @Operation(summary = "List technical runtime diagnostics")
    public PageResponse<SystemLogItem> list(Authentication auth,
            @RequestParam(required = false) SystemLogItem.Level level,
            @RequestParam(required = false) SystemLogItem.Service service,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) Instant from,
            @RequestParam(required = false) Instant to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        if (!"ADMIN".equals(accounts.activeRole(UUID.fromString(auth.getName()))))
            throw new ApiException(ErrorCode.FORBIDDEN_OPERATION);
        return logs.search(level, service, q, from, to, page, size);
    }
}
