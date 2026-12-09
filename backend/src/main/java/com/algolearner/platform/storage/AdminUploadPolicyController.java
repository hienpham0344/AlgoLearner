package com.algolearner.platform.storage;

import com.algolearner.platform.common.dto.ApiResponse;
import com.algolearner.platform.storage.UploadPolicyDtos.UpdateUploadPolicy;
import com.algolearner.platform.storage.UploadPolicyDtos.UploadPolicyResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("!mock")
@RequestMapping("/api/v1/admin/settings/upload-policy")
@PreAuthorize("hasRole('ADMIN')")
@SecurityRequirement(name = "bearerAuth")
@RequiredArgsConstructor
public class AdminUploadPolicyController {
    private final FilePolicyService policies;

    @GetMapping
    @Operation(summary = "Read the active upload policy")
    public ApiResponse<UploadPolicyResponse> read(Authentication auth) {
        return ApiResponse.success(policies.readUploadPolicy(UUID.fromString(auth.getName())));
    }

    @PutMapping
    @Operation(summary = "Replace the active upload policy and audit the change")
    public ApiResponse<UploadPolicyResponse> update(Authentication auth, @RequestBody UpdateUploadPolicy request) {
        return ApiResponse.success(policies.updateUploadPolicy(UUID.fromString(auth.getName()), request));
    }
}
