package com.algolearner.platform.audit;

import com.algolearner.platform.audit.AuditLogDtos.AuditLogFilter;
import com.algolearner.platform.audit.AuditLogDtos.AuditLogView;
import com.algolearner.platform.common.dto.PageResponse;
import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ApiExceptionHandler;
import com.algolearner.platform.common.exception.ErrorCode;
import com.algolearner.platform.common.exception.ResourceNotFoundException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Profile;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.web.PageableHandlerMethodArgumentResolver;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.RequestMapping;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AdminAuditLogControllerTest {
    private AuditLogQueryService queryService;
    private AdminAuditLogController controller;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        queryService = mock(AuditLogQueryService.class);
        controller = new AdminAuditLogController(queryService);
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new ApiExceptionHandler())
                .setCustomArgumentResolvers(new PageableHandlerMethodArgumentResolver())
                .build();
    }

    @Test
    void listDelegatesAllFiltersAndPageableToQueryService() {
        UUID classroomId = UUID.randomUUID();
        Instant from = Instant.parse("2026-11-01T00:00:00Z");
        Instant to = Instant.parse("2026-12-01T00:00:00Z");
        var pageable = PageRequest.of(0, 20);
        var view = sampleView("audit-10", classroomId);
        var expectedFilter = new AuditLogFilter(
                "corr-1", "GRADING", "GRADEBOOK_PUBLISHED", "SUCCESS", "TEACHER", classroomId, from, to);

        when(queryService.search(expectedFilter, pageable))
                .thenReturn(PageResponse.fromPage(new PageImpl<>(List.of(view), pageable, 1)));

        var response = controller.list(
                "corr-1", "GRADING", "GRADEBOOK_PUBLISHED", "SUCCESS", "TEACHER", classroomId, from, to, pageable);

        verify(queryService).search(expectedFilter, pageable);
        assertThat(response.isSuccess()).isTrue();
        assertThat(response.getData().getItems()).containsExactly(view);
        assertThat(response.getData().getPagination().getTotalElements()).isEqualTo(1L);
    }

    @Test
    void getByIdReturnsApiResponseAndPropagatesNotFound() {
        var view = sampleView("account-3", null);
        when(queryService.getById("account-3")).thenReturn(view);

        var response = controller.getById("account-3");
        assertThat(response.isSuccess()).isTrue();
        assertThat(response.getData()).isEqualTo(view);

        when(queryService.getById("malformed"))
                .thenThrow(new ResourceNotFoundException("Audit log", "malformed"));
        assertThatThrownBy(() -> controller.getById("malformed"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void mockMvcRoutesListDetailAndErrorResponses() throws Exception {
        UUID classroomId = UUID.randomUUID();
        var view = sampleView("audit-42", classroomId);
        when(queryService.search(any(), any()))
                .thenReturn(PageResponse.fromPage(new PageImpl<>(List.of(view), PageRequest.of(0, 20), 1)));
        when(queryService.getById("audit-42")).thenReturn(view);
        when(queryService.getById("bad-id"))
                .thenThrow(new ResourceNotFoundException("Audit log", "bad-id"));

        mockMvc.perform(get("/api/v1/admin/audit-logs")
                        .param("q", "suspend")
                        .param("category", "ACCOUNT")
                        .param("outcome", "SUCCESS")
                        .param("actorRole", "ADMIN")
                        .param("classroomId", classroomId.toString())
                        .param("from", "2026-11-01T00:00:00Z")
                        .param("to", "2026-12-01T00:00:00Z")
                        .param("page", "0")
                        .param("size", "20"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.items[0].id").value("audit-42"))
                .andExpect(jsonPath("$.data.items[0].actorUsername").value("admin_user"))
                .andExpect(jsonPath("$.data.items[0].category").value("ACCOUNT"))
                .andExpect(jsonPath("$.data.pagination.totalElements").value(1));

        mockMvc.perform(get("/api/v1/admin/audit-logs/audit-42"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.id").value("audit-42"))
                .andExpect(jsonPath("$.data.metadata.source").value("audit"));

        mockMvc.perform(get("/api/v1/admin/audit-logs/bad-id"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.errorCode").value("RESOURCE_NOT_FOUND"));

        when(queryService.search(any(), any()))
                .thenThrow(new ApiException(ErrorCode.INVALID_REQUEST, "Unsupported audit category: BAD"));
        mockMvc.perform(get("/api/v1/admin/audit-logs").param("category", "BAD"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.errorCode").value("INVALID_REQUEST"));
    }

    @Test
    void controllerEnforcesAdminRoleNonMockProfileAndExpectedPath() {
        assertThat(AdminAuditLogController.class.getAnnotation(PreAuthorize.class).value())
                .isEqualTo("hasRole('ADMIN')");
        assertThat(AdminAuditLogController.class.getAnnotation(Profile.class).value())
                .containsExactly("!mock");
        assertThat(AdminAuditLogController.class.getAnnotation(RequestMapping.class).value())
                .containsExactly("/api/v1/admin/audit-logs");
    }

    private static AuditLogView sampleView(String id, UUID classroomId) {
        return new AuditLogView(
                id,
                "SUCCESS",
                UUID.randomUUID(),
                "admin_user",
                "ADMIN",
                "ACCOUNT",
                UUID.randomUUID().toString(),
                classroomId,
                "SUSPEND",
                "ACCOUNT",
                null,
                null,
                "Moderation action",
                "corr-1",
                "127.0.0.1",
                "JUnit",
                Map.of("source", "audit"),
                Instant.parse("2026-12-01T00:00:00Z")
        );
    }
}
