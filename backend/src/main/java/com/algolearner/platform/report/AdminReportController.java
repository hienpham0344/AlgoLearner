package com.algolearner.platform.report;

import com.algolearner.platform.common.dto.ApiResponse;
import com.algolearner.platform.report.AdminReportDtos.ClassAnalyticsView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Read-only Admin Reports & Class Analytics endpoints (SRS 4.15). */
@RestController
@Profile("!mock")
@RequestMapping("/api/v1/admin/reports")
@PreAuthorize("hasRole('ADMIN')")
@SecurityRequirement(name = "bearerAuth")
@Tag(name = "Admin Reports", description = "Read-only administrative analytics and reporting endpoints")
public class AdminReportController {
    private final AdminClassAnalyticsService analyticsService;

    public AdminReportController(AdminClassAnalyticsService analyticsService) {
        this.analyticsService = analyticsService;
    }

    @GetMapping("/classrooms/{classroomId}/analytics")
    @Operation(
            summary = "Get read-only classroom analytics",
            description = "Aggregates active enrollment, completion rates, score distributions, and at-risk student indicators for a classroom without mutating state."
    )
    public ApiResponse<ClassAnalyticsView> getClassroomAnalytics(@PathVariable UUID classroomId) {
        return ApiResponse.success(analyticsService.getClassAnalytics(classroomId));
    }
}
