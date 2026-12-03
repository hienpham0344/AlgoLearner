package com.algolearner.platform.report;

import com.algolearner.platform.common.exception.ApiExceptionHandler;
import com.algolearner.platform.common.exception.ResourceNotFoundException;
import com.algolearner.platform.report.AdminReportDtos.AssessmentCompletion;
import com.algolearner.platform.report.AdminReportDtos.AtRiskStudent;
import com.algolearner.platform.report.AdminReportDtos.ClassAnalyticsView;
import com.algolearner.platform.report.AdminReportDtos.ScoreBucket;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Profile;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.RequestMapping;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AdminReportControllerTest {
    private AdminClassAnalyticsService analyticsService;
    private AdminReportController controller;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        analyticsService = mock(AdminClassAnalyticsService.class);
        controller = new AdminReportController(analyticsService);
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new ApiExceptionHandler())
                .build();
    }

    @Test
    void getClassroomAnalyticsReturnsApiResponseEnvelope() {
        UUID classroomId = UUID.randomUUID();
        var view = sampleAnalytics(classroomId);
        when(analyticsService.getClassAnalytics(classroomId)).thenReturn(view);

        var response = controller.getClassroomAnalytics(classroomId);

        verify(analyticsService).getClassAnalytics(classroomId);
        assertThat(response.isSuccess()).isTrue();
        assertThat(response.getData()).isEqualTo(view);
    }

    @Test
    void getClassroomAnalyticsPropagatesNotFoundException() {
        UUID missingId = UUID.randomUUID();
        when(analyticsService.getClassAnalytics(missingId))
                .thenThrow(new ResourceNotFoundException("Classroom", missingId));

        assertThatThrownBy(() -> controller.getClassroomAnalytics(missingId))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void mockMvcServesClassAnalyticsPayloadAndReturns404ForMissingClassroom() throws Exception {
        UUID classroomId = UUID.randomUUID();
        UUID missingId = UUID.randomUUID();
        when(analyticsService.getClassAnalytics(classroomId)).thenReturn(sampleAnalytics(classroomId));
        when(analyticsService.getClassAnalytics(missingId))
                .thenThrow(new ResourceNotFoundException("Classroom", missingId));

        mockMvc.perform(get("/api/v1/admin/reports/classrooms/{classroomId}/analytics", classroomId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.classroomId").value(classroomId.toString()))
                .andExpect(jsonPath("$.data.classroomName").value("Algorithms"))
                .andExpect(jsonPath("$.data.classCode").value("ALGO2026"))
                .andExpect(jsonPath("$.data.activeStudentCount").value(12))
                .andExpect(jsonPath("$.data.completionRate").value(84.5))
                .andExpect(jsonPath("$.data.averageScore").value(7.8))
                .andExpect(jsonPath("$.data.medianScore").value(8.0))
                .andExpect(jsonPath("$.data.totalSubmissions").value(40))
                .andExpect(jsonPath("$.data.lateSubmissions").value(4))
                .andExpect(jsonPath("$.data.onTimeRate").value(90.0))
                .andExpect(jsonPath("$.data.scoreDistribution[0].label").value("Proficient"))
                .andExpect(jsonPath("$.data.scoreDistribution[0].count").value(8))
                .andExpect(jsonPath("$.data.assessmentCompletion[0].kind").value("ASSIGNMENT"))
                .andExpect(jsonPath("$.data.atRiskStudents[0].username").value("stu_risk"))
                .andExpect(jsonPath("$.data.atRiskStudents[0].lateCount").value(2));

        mockMvc.perform(get("/api/v1/admin/reports/classrooms/{classroomId}/analytics", missingId))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void controllerEnforcesAdminRoleNonMockProfileAndExpectedPath() {
        assertThat(AdminReportController.class.getAnnotation(PreAuthorize.class).value())
                .isEqualTo("hasRole('ADMIN')");
        assertThat(AdminReportController.class.getAnnotation(Profile.class).value())
                .containsExactly("!mock");
        assertThat(AdminReportController.class.getAnnotation(RequestMapping.class).value())
                .containsExactly("/api/v1/admin/reports");
    }

    private static ClassAnalyticsView sampleAnalytics(UUID classroomId) {
        return new ClassAnalyticsView(
                classroomId,
                "Algorithms",
                "ALGO2026",
                "Prof. Ada",
                12,
                84.5,
                7.8,
                8.0,
                40L,
                4L,
                90.0,
                List.of(new ScoreBucket("Proficient", "7–<8.5", 8, 66.7)),
                List.of(new AssessmentCompletion(
                        UUID.randomUUID(), "HW 1", "ASSIGNMENT", 10, 12, 83.3, 8.1,
                        Instant.parse("2026-11-28T23:59:59Z"))),
                List.of(new AtRiskStudent(
                        UUID.randomUUID(), "stu_risk", "Risk Student", 40.0, 4.2, 3, 2,
                        "Low average score (< 5.0 / 10)")),
                Instant.parse("2026-12-01T12:00:00Z")
        );
    }
}
