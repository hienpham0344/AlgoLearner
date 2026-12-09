package com.algolearner.platform.report;

import com.algolearner.platform.common.dto.ApiResponse;
import com.algolearner.platform.common.exception.AppException;
import com.algolearner.platform.common.security.AccountAccess;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("!mock")
@RequestMapping("/api/v1/classrooms/{classId}/analytics")
@PreAuthorize("hasRole('TEACHER')")
@SecurityRequirement(name="bearerAuth")
@Tag(name="Classroom Analytics")
public class ClassroomAnalyticsController {
    private final ClassroomAnalyticsService service;
    public ClassroomAnalyticsController(ClassroomAnalyticsService service) { this.service=service; }
    @GetMapping
    @Operation(summary="Read owned classroom analytics", description="Active owning Teacher only; all source records and access are read in one database snapshot.")
    public ApiResponse<AdminReportDtos.ClassAnalyticsView> get(Authentication actor,@PathVariable UUID classId) {
        return ApiResponse.success(service.get(UUID.fromString(actor.getName()),classId));
    }
}

@Service
@Profile("!mock")
@Transactional(readOnly=true)
class ClassroomAnalyticsService {
    private final AccountAccess accounts;
    private final JdbcTemplate jdbc;
    private final AdminClassAnalyticsService analytics;
    ClassroomAnalyticsService(AccountAccess accounts,JdbcTemplate jdbc,AdminClassAnalyticsService analytics) {
        this.accounts=accounts;this.jdbc=jdbc;this.analytics=analytics;
    }
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public AdminReportDtos.ClassAnalyticsView get(UUID actor,UUID classroom) {
        if (!accounts.activeRole(actor).equals("TEACHER")) throw denied();
        var rows=jdbc.query("SELECT owner_id FROM tbl_classroom WHERE id=?",(r,i)->r.getObject(1,UUID.class),classroom);
        if(rows.isEmpty()) throw new com.algolearner.platform.common.exception.ResourceNotFoundException("Classroom",classroom);
        if(!rows.getFirst().equals(actor)) throw denied();
        return analytics.getClassAnalytics(classroom);
    }
    private static AppException denied() { return new AppException("Classroom owner required",HttpStatus.FORBIDDEN,"NOT_CLASS_OWNER") { }; }
}
