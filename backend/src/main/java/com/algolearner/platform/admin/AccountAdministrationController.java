package com.algolearner.platform.admin;

import com.algolearner.platform.admin.AccountAdministrationService.InvalidAccountFieldException;
import com.algolearner.platform.auth.AccountRole;
import com.algolearner.platform.common.dto.ApiErrorResponse;
import com.algolearner.platform.common.dto.ApiResponse;
import com.algolearner.platform.common.dto.PageResponse;
import com.algolearner.platform.common.exception.ErrorCode;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import static com.algolearner.platform.admin.AccountAdminDtos.*;

@RestController
@RequestMapping("/api/v1/admin/accounts")
@Profile("internal-auth")
@PreAuthorize("hasRole('ADMIN')")
@SecurityRequirement(name = "bearerAuth")
public class AccountAdministrationController {
    private final AccountAdministrationService service;

    public AccountAdministrationController(AccountAdministrationService service) { this.service = service; }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create an active Student or Teacher account")
    public ApiResponse<AccountView> createAccount(Authentication auth, @Valid @RequestBody CreateAccountRequest input) {
        return ApiResponse.success("Account created successfully", service.createAccount(actor(auth), input));
    }

    @GetMapping
    @Operation(summary = "List accounts for moderation")
    public PageResponse<AccountView> list(
            Authentication auth,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) AccountRole role,
            @RequestParam(required = false) String status,
            @PageableDefault(size = 20, sort = "createdAt", direction = Sort.Direction.DESC) Pageable pageable) {
        return service.list(actor(auth), q, role, status, pageable);
    }

    @PostMapping("/{id}/suspend")
    @Operation(summary = "Suspend an active Student or Teacher with a reason and optional end time")
    public ApiResponse<AccountView> suspend(Authentication auth, @PathVariable UUID id,
            @Valid @RequestBody SuspendRequest input) {
        return ApiResponse.success(service.suspend(actor(auth), id, input));
    }

    @PostMapping("/{id}/unsuspend")
    @Operation(summary = "Remove an account suspension")
    public ApiResponse<AccountView> unsuspend(
            Authentication auth,
            @PathVariable UUID id,
            @Valid @RequestBody(required = false) ReasonRequest input) {
        return ApiResponse.success(service.unsuspend(actor(auth), id, input == null ? null : input.reason()));
    }

    @PostMapping("/{id}/reactivate")
    @Operation(summary = "Reactivate a deactivated Student or Teacher account")
    public ApiResponse<AccountView> reactivate(
            Authentication auth,
            @PathVariable UUID id,
            @Valid @RequestBody(required = false) ReasonRequest input) {
        return ApiResponse.success(service.reactivate(actor(auth), id, input == null ? null : input.reason()));
    }

    @ExceptionHandler(InvalidAccountFieldException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiErrorResponse invalidAccountField(InvalidAccountFieldException ex, HttpServletRequest request) {
        var field = ApiErrorResponse.ValidationError.builder().field(ex.field()).message(ex.getMessage()).build();
        return ApiErrorResponse.builder().errorCode(ex.getErrorCode()).message(ErrorCode.VALIDATION_FAILED.getMessage())
                .path(request.getRequestURI()).errors(List.of(field)).build();
    }

    @PostMapping("/{id}/deactivate")
    @Operation(summary = "Deactivate a Student or Teacher account")
    public ApiResponse<AccountView> deactivate(Authentication auth, @PathVariable UUID id) {
        return ApiResponse.success(service.deactivateByAdmin(actor(auth), id));
    }

    private UUID actor(Authentication auth) { return UUID.fromString(auth.getName()); }
}
