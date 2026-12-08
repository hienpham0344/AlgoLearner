package com.algolearner.platform.admin;

import com.algolearner.platform.common.dto.ApiResponse;
import com.algolearner.platform.judge.JudgeGateway;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.security.core.Authentication;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Profile("!mock")
@RequestMapping("/api/v1/admin/code-languages")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Code language administration")
@SecurityRequirement(name = "bearerAuth")
public class AdminCodeLanguageController {
    private static final int DEFAULT_COMPILE_TIMEOUT_SECONDS = 10;
    private static final int DEFAULT_MEMORY_LIMIT_MB = 256;
    private static final int MAX_OUTPUT_BYTES = 65536;

    public record CodeLanguageView(
            String id,
            String name,
            String version,
            String runtimeImage,
            boolean enabled,
            boolean judgeSupported,
            boolean readOnly,
            int defaultCompileTimeoutSeconds,
            int defaultTimeLimitMs,
            int defaultMemoryLimitMb,
            int maxOutputBytes,
            String notes) { }

    private final String imageJava;
    private final String imagePython;
    private final CodeLanguagePolicyService policy;

    @Autowired
    public AdminCodeLanguageController(
            @Value("${app.judge.docker.image-java:eclipse-temurin:21-alpine}") String imageJava,
            @Value("${app.judge.docker.image-python:python:3.11-alpine}") String imagePython,
            CodeLanguagePolicyService policy) {
        this.imageJava = imageJava;
        this.imagePython = imagePython;
        this.policy = policy;
    }

    public AdminCodeLanguageController(String imageJava, String imagePython) { this(imageJava, imagePython, null); }

    public AdminCodeLanguageController() {
        this("eclipse-temurin:21-alpine", "python:3.11-alpine");
    }

    @GetMapping
    @Operation(
            summary = "List configured code execution languages",
            description = "Admin only. Returns judge-backed languages derived from JudgeGateway.Language alongside planned languages.")
    public ApiResponse<List<CodeLanguageView>> list() {
        var supported = EnumSet.allOf(JudgeGateway.Language.class);
        var items = new ArrayList<CodeLanguageView>();
        for (JudgeGateway.Language language : supported) {
            items.add(toView(language));
        }
        items.add(new CodeLanguageView(
                "CPP",
                "C++",
                "GCC / C++20 (Planned)",
                null,
                false,
                false,
                true,
                DEFAULT_COMPILE_TIMEOUT_SECONDS,
                2000,
                DEFAULT_MEMORY_LIMIT_MB,
                MAX_OUTPUT_BYTES,
                "Not supported by the active JudgeGateway sandbox runtime."));
        return ApiResponse.success(List.copyOf(items));
    }

    public record ChangeLanguage(@NotNull Boolean enabled) { }

    @PatchMapping("/{id}")
    @Operation(summary = "Enable or disable a supported Judge language", description = "Updates the persisted global policy and audit atomically; unsupported runtimes cannot be enabled.")
    public ApiResponse<CodeLanguageView> update(Authentication authentication, @PathVariable String id,
            @Valid @RequestBody ChangeLanguage request) {
        policy.update(UUID.fromString(authentication.getName()), id, request.enabled());
        return ApiResponse.success(toView(JudgeGateway.Language.valueOf(id.toUpperCase(java.util.Locale.ROOT))));
    }

    private CodeLanguageView toView(JudgeGateway.Language language) {
        return switch (language) {
            case JAVA -> new CodeLanguageView(
                    language.name(),
                    "Java",
                    "Java 21 LTS",
                    imageJava,
                    policy == null || policy.enabled("JAVA"),
                    true,
                    policy == null,
                    DEFAULT_COMPILE_TIMEOUT_SECONDS,
                    2000,
                    DEFAULT_MEMORY_LIMIT_MB,
                    MAX_OUTPUT_BYTES,
                    "Compiled and executed inside isolated Docker sandbox (--network none, 256 MiB RAM, 1 CPU).");
            case PYTHON -> new CodeLanguageView(
                    language.name(),
                    "Python",
                    "Python 3.11",
                    imagePython,
                    policy == null || policy.enabled("PYTHON"),
                    true,
                    policy == null,
                    DEFAULT_COMPILE_TIMEOUT_SECONDS,
                    3000,
                    DEFAULT_MEMORY_LIMIT_MB,
                    MAX_OUTPUT_BYTES,
                    "Executed inside isolated Docker sandbox (--network none, 256 MiB RAM, 1 CPU).");
        };
    }
}
