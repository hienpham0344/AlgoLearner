package com.algolearner.platform.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import com.algolearner.platform.audit.AdminAuditLogController;
import com.algolearner.platform.audit.AuditLogController;
import com.algolearner.platform.audit.AuditLogQueryService;
import com.algolearner.platform.audit.AuditLogService;
import com.algolearner.platform.audit.diagnostic.AdminSystemLogController;
import com.algolearner.platform.audit.diagnostic.SystemDiagnosticLogService;
import com.algolearner.platform.common.security.AccountAccess;
import com.algolearner.platform.classroom.ClassroomController;
import com.algolearner.platform.notification.NotificationController;
import com.algolearner.platform.notification.NotificationService;
import com.algolearner.platform.storage.AdminUploadPolicyController;
import com.algolearner.platform.storage.FilePolicyController;
import com.algolearner.platform.storage.FilePolicyService;
import com.algolearner.platform.auth.AdminMfaController;
import com.algolearner.platform.auth.AdminMfaService;
import com.algolearner.platform.classroom.ClassroomService;
import com.algolearner.platform.problem.ProblemCatalogService;
import com.algolearner.platform.problem.ProblemController;
import com.algolearner.platform.problem.ProblemReportImageController;
import com.algolearner.platform.problem.ProblemReportImageService;
import com.algolearner.platform.problem.ProblemReviewController;
import com.algolearner.platform.problem.ProblemService;
import com.algolearner.platform.profile.dashboard.DashboardService;
import com.algolearner.platform.report.SystemReportService;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.WebApplicationContextRunner;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

class AdminIntegrationMappingsTest {
    @Test
    void registersBothBranchesControllersInOneMvcContext() {
        new WebApplicationContextRunner()
                .withPropertyValues("spring.profiles.active=internal-auth")
                .withUserConfiguration(Mvc.class,
                        AdminAuditLogController.class, AuditLogController.class,
                        SystemReportController.class, com.algolearner.platform.report.SystemReportController.class,
                        ClassroomAdministrationController.class, AccountAdministrationController.class,
                        AdminCodeLanguageController.class, JudgeLanguageAdministrationController.class,
                        AdminMfaController.class, ProblemController.class, ProblemReviewController.class,
                        ProblemReportImageController.class, AdminSystemLogController.class, AdminUploadPolicyController.class,
                        FilePolicyController.class, ClassroomController.class, NotificationController.class)
                .withBean(SystemDiagnosticLogService.class, () -> mock(SystemDiagnosticLogService.class))
                .withBean(AccountAccess.class, () -> mock(AccountAccess.class))
                .withBean(FilePolicyService.class, () -> mock(FilePolicyService.class))
                .withBean(NotificationService.class, () -> mock(NotificationService.class))
                .withBean(AuditLogQueryService.class, () -> mock(AuditLogQueryService.class))
                .withBean(AuditLogService.class, () -> mock(AuditLogService.class))
                .withBean(DashboardService.class, () -> mock(DashboardService.class))
                .withBean(SystemReportService.class, () -> mock(SystemReportService.class))
                .withBean(ClassroomService.class, () -> mock(ClassroomService.class))
                .withBean(AccountAdministrationService.class, () -> mock(AccountAdministrationService.class))
                .withBean(CodeLanguagePolicyService.class, () -> mock(CodeLanguagePolicyService.class))
                .withBean(JudgeLanguageAdministration.class, () -> mock(JudgeLanguageAdministration.class))
                .withBean(AdminMfaService.class, () -> mock(AdminMfaService.class))
                .withBean(ProblemService.class, () -> mock(ProblemService.class))
                .withBean(ProblemCatalogService.class, () -> mock(ProblemCatalogService.class))
                .withBean(ProblemReportImageService.class, () -> mock(ProblemReportImageService.class))
                .run(context -> {
                    assertThat(context).hasNotFailed();
                    var mappings = context.getBean(RequestMappingHandlerMapping.class);
                    assertThat(mappings.getHandlerMethods().values().stream()
                            .map(HandlerMethod::getBeanType).distinct().toList())
                            .containsExactlyInAnyOrder(
                                    AdminAuditLogController.class, AuditLogController.class,
                                    SystemReportController.class, com.algolearner.platform.report.SystemReportController.class,
                                    ClassroomAdministrationController.class, AccountAdministrationController.class,
                                    AdminCodeLanguageController.class, JudgeLanguageAdministrationController.class,
                                    AdminMfaController.class, ProblemController.class, ProblemReviewController.class,
                                    ProblemReportImageController.class, AdminSystemLogController.class,
                                    AdminUploadPolicyController.class, FilePolicyController.class,
                                    ClassroomController.class, NotificationController.class);
                });
    }

    @Configuration(proxyBeanMethods = false)
    @EnableWebMvc
    static class Mvc {}
}
