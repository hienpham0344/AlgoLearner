package com.algolearner.platform.report;

import com.algolearner.platform.common.dto.ApiResponse;
import com.algolearner.platform.report.TeacherAnalyticsDtos.Analytics;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Profile("!mock")
@RequiredArgsConstructor
@RequestMapping("/api/v1/classrooms/{classId}/reports")
@PreAuthorize("hasRole('TEACHER')")
@SecurityRequirement(name = "bearerAuth")
@Tag(name = "Teacher Reports")
public class TeacherClassAnalyticsController {
    private final TeacherClassAnalyticsService service;

    @GetMapping("/analytics")
    @Operation(summary = "Read classroom analytics as the current Teacher owner",
            description = "Submission counts use the optional UTC+7 date range. Progress and grades are current.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "Class analytics"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "Invalid filter or class ID"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "Authentication required"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "403", description = "Access denied"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "404", description = "Classroom not found")
    })
    public ApiResponse<Analytics> analytics(Authentication principal, @PathVariable UUID classId,
            @Parameter(description = "Inclusive UTC+7 date (YYYY-MM-DD)") @RequestParam(required = false) String from,
            @Parameter(description = "Exclusive UTC+7 date (YYYY-MM-DD)") @RequestParam(required = false) String to) {
        return ApiResponse.success(service.analytics(principal, classId, from, to));
    }
}
