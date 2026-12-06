package com.algolearner.platform.admin;

import com.algolearner.platform.common.dto.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("!mock")
@RequestMapping("/api/v1/admin/judge-languages")
@PreAuthorize("hasRole('ADMIN')")
@SecurityRequirement(name = "bearerAuth")
public class JudgeLanguageAdministrationController {
    public record Update(@NotEmpty Set<String> languages, @NotBlank @Size(max = 500) String reason) { }
    private final JudgeLanguageAdministration service;

    public JudgeLanguageAdministrationController(JudgeLanguageAdministration service) { this.service = service; }

    @GetMapping
    @Operation(summary = "Read enabled Code Judge languages")
    public ApiResponse<Set<String>> read() { return ApiResponse.success(service.enabled()); }

    @PutMapping
    @Operation(summary = "Enable supported Judge languages and audit the configuration change")
    public ApiResponse<Set<String>> update(Authentication auth, @Valid @RequestBody Update input) {
        return ApiResponse.success(service.replace(UUID.fromString(auth.getName()), input.languages(), input.reason()));
    }
}
