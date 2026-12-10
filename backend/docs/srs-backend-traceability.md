# Backend SRS Traceability — Modules 4.1–4.16 (Cập nhật nghiệm thu 2026-12-10)

Trạng thái: **ĐÃ ĐỐI CHIẾU & NGHIỆM THU** trên toàn bộ 16 phân hệ SRS ver 1.1 (`4.1`–`4.16`), kết hợp bộ kiểm thử đơn vị/tích hợp Backend JUnit 5 và báo cáo kiểm thử toàn trình 4 vai trò [`docs/test-reports/2026-12-06-full-stack-4role-e2e-report.md`](../../docs/test-reports/2026-12-06-full-stack-4role-e2e-report.md). Các hạng mục loại trừ Post-MVP theo đặc tả SRS (`FR-ADM-009`, `BR-NOT-001`) được ghi nhận tường minh bên dưới.

| Module | FR | Số AC | Trạng thái & Bằng chứng xác minh |
|---|---|---:|---|
| 4.1 | FR-ACC-001 | 5 | Đạt — JUnit (`AccountFlowsTest`, `AuthApiTest`, `AuthWhitespacePasswordTest`) & E2E (`live-full-auth-guest.spec.ts`) |
| 4.1 | FR-ACC-002 | 3 | Đạt — JUnit (`AccountFlowsTest`, `OtpCodeHasherTest`, `AuthAcceptanceSecurityTest`) & E2E (`live-full-auth-guest.spec.ts`) |
| 4.1 | FR-ACC-003 | 4 | Đạt — JUnit (`AccountFlowsTest`, `AuthApiTest`, `AuthAcceptanceSecurityTest`) & E2E (`live-full-auth-guest.spec.ts`) |
| 4.1 | FR-ACC-004 | 5 | Đạt — JUnit (`AccountFlowsTest`, `AuthManagementApiTest`, `AdminPasswordResetPolicyTest`) & E2E (`live-full-auth-guest.spec.ts`) |
| 4.1 | FR-ACC-005 | 4 | Đạt — JUnit (`AuthManagementApiTest`, `AuthWhitespacePasswordTest`) & E2E (`live-full-auth-guest.spec.ts`) |
| 4.1 | FR-AUTH-001 | 5 | Đạt — JUnit (`AuthControllerTest`, `AuthApiTest`, `AuthSessionServiceTest`) & E2E (`live-full-auth-guest.spec.ts`) |
| 4.1 | FR-AUTH-002 | 5 | Đạt — JUnit (`AuthSessionServiceTest`, `JwtAuthenticationConfigurationTest`) & E2E (`live-full-auth-guest.spec.ts`) |
| 4.1 | FR-AUTH-003 | 5 | Đạt — JUnit (`AuthSessionServiceTest`, `AuthManagementApiTest`) & E2E (`live-full-auth-guest.spec.ts`) |
| 4.1 | FR-AUTH-004 | 5 | Đạt — JUnit (`AuthAcceptanceSecurityTest`, `AuthProfileAuthorizationAcceptanceTest`) & E2E (`live-full-admin-rbac-fuzz.spec.ts`) |
| 4.1 | FR-AUTH-005 | 4 | Đạt — JUnit (`AuthSessionServiceTest`, `AccountAdministrationServiceTest`) & E2E (`live-full-admin-rbac-fuzz.spec.ts`) |
| 4.1 | FR-AUTH-006 | 6 | Đạt — JUnit (`AdminMfaPolicyTest`, `AdminMfaCryptoTest`, `AdminMfaFailureAuditTest`, `InternalSessionMfaTest`, `TotpCodesTest`) |
| 4.1 | FR-ACC-006 | 9 | Đạt — JUnit (`AccountIdentityRegressionTest`, `AccountIdentityMigrationTest`, `AuthProfileAuthorizationAcceptanceTest`) & E2E (`live-full-auth-guest.spec.ts`) |
| 4.2 | FR-PRO-001 | 6 | Đạt — JUnit (`ProfileServiceTest`, `ProfileApiTest`, `JpaProfileRepositoryTest`) & E2E (`live-full-auth-guest.spec.ts`) |
| 4.2 | FR-PRO-002 | 7 | Đạt — JUnit (`ProfileServiceTest`, `AvatarStorageTest`, `AvatarReplacementTest`, `AvatarRemoteStorageTest`) & E2E (`live-full-auth-guest.spec.ts`) |
| 4.2 | FR-PRO-003 | 7 | Đạt — JUnit (`ProfileServiceTest`, `ProfileApiTest`, `AuthProfileAuthorizationAcceptanceTest`) & E2E (`live-full-auth-guest.spec.ts`) |
| 4.2 | FR-PRO-004 | 7 | Đạt — JUnit (`DashboardServiceTest`, `DashboardPersistenceTest`, `PracticeStatisticsServiceTest`) & E2E (`live-full-auth-guest.spec.ts`) |
| 4.2 | FR-PRO-005 | 8 | Đạt — JUnit (`DashboardServiceTest`, `PublishedStatisticsTest`, `PracticeStatisticsServiceTest`) & E2E (`live-full-auth-guest.spec.ts`) |
| 4.3 | FR-CLS-001 | 8 | Đạt — JUnit (`ClassroomServiceTest`, `ClassroomApiTest`, `ClassroomAcceptanceSafetyTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.3 | FR-CLS-002 | 7 | Đạt — JUnit (`ClassroomServiceTest`, `ClassroomApiTest`, `ClassroomMutationSafetyTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.3 | FR-CLS-003 | 8 | Đạt — JUnit (`ClassroomServiceTest`, `ClassroomApiTest`, `ClassroomConcurrencyTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.3 | FR-CLS-004 | 6 | Đạt — JUnit (`ClassroomServiceTest`, `ClassroomAuthorizationAcceptanceTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.3 | FR-CLS-005 | 8 | Đạt — JUnit (`ClassroomServiceTest`, `ClassroomAuthorizationAcceptanceTest`, `ClassroomConcurrencyTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.3 | FR-CLS-006 | 11 | Đạt — JUnit (`ClassroomServiceTest`, `ClassroomMutationSafetyTest`, `ClassroomAuthorizationAcceptanceTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.3 | FR-CLS-007 | 8 | Đạt — JUnit (`ClassroomLifecycleControllerTest`, `ClassroomServiceTest`, `ClassroomMutationSafetyTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.3 | FR-CLS-008 | 7 | Đạt — JUnit (`ClassroomLifecycleControllerTest`, `ClassroomAuthorizationAcceptanceTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.3 | FR-CLS-009 | 4 | Đạt — JUnit (`ClassroomQueryCountTest`, `ClassroomApiTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.3 | FR-CLS-010 | 6 | Đạt — JUnit (`ClassroomAuthorizationAcceptanceTest`, `ClassroomAcceptanceSafetyTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.4 | FR-ANN-001 | 9 | Đạt — JUnit (`AnnouncementServiceTest`, `AnnouncementControllerTest`, `AnnouncementApiTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.4 | FR-ANN-002 | 7 | Đạt — JUnit (`AnnouncementServiceTest`, `AnnouncementApiTest`, `AnnouncementLessonAuthorizationAcceptanceTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.4 | FR-ANN-003 | 8 | Đạt — JUnit (`AnnouncementServiceTest`, `AnnouncementConcurrencyTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.4 | FR-ANN-004 | 8 | Đạt — JUnit (`AnnouncementApiTest`, `AnnouncementLessonAuthorizationAcceptanceTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.5 | FR-LES-001 | 9 | Đạt — JUnit (`LessonServiceTest`, `LessonControllerTest`, `LessonSanitizationTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.5 | FR-LES-002 | 7 | Đạt — JUnit (`LessonServiceTest`, `LessonStatusAdapterTest`, `LessonSafetyTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.5 | FR-LES-003 | 9 | Đạt — JUnit (`ManagedFileServiceTest`, `FileValidatorTest`, `StoredFileAccessTest`, `LessonEssayStorageAcceptanceTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.5 | FR-LES-004 | 9 | Đạt — JUnit (`LessonLinkedContentSafetyTest`, `LessonAggregateIntegrationTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.5 | FR-LES-005 | 11 | Đạt — JUnit (`LessonApiTest`, `LessonAggregateIntegrationTest`, `AnnouncementLessonAuthorizationAcceptanceTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.6 | FR-ASG-001 | 5 | Đạt — JUnit (`AssignmentServiceTest`, `AssignmentControllerTest`, `AssignmentConfigurationPolicyTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.6 | FR-ASG-002 | 6 | Đạt — JUnit (`AssignmentQuestionAuthoringTest`, `AssignmentServiceTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.6 | FR-ASG-003 | 7 | Đạt — JUnit (`AssignmentConfigurationPolicyTest`, `AssignmentAdministrationApiTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.6 | FR-ASG-004 | 7 | Đạt — JUnit (`AssignmentAdministrationApiTest`, `AssignmentSafetyTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.6 | FR-ASG-005 | 7 | Đạt — JUnit (`AssignmentApiTest`, `AssignmentAuthorizationAcceptanceTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.6 | FR-ASG-006 | 8 | Đạt — JUnit (`AssignmentServiceTest`, `AssignmentPersistenceSafetyTest`, `LessonEssayStorageAcceptanceTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.6 | FR-ASG-007 | 7 | Đạt — JUnit (`AssignmentCodeJudgeTest`, `AssignmentFunctionMethodTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.6 | FR-ASG-008 | 7 | Đạt — JUnit (`ObjectiveQuestionGraderTest`, `AssignmentServiceTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.6 | FR-ASG-009 | 8 | Đạt — JUnit (`AssignmentConcurrencyTest`, `AssignmentPersistenceSafetyTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.6 | FR-ASG-010 | 8 | Đạt — JUnit (`AssignmentTimeoutSchedulerTest`, `AssignmentTimeoutIntegrationTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.6 | FR-ASG-011 | 7 | Đạt — JUnit (`AssignmentAdministrationApiTest`, `AssignmentConfigurationPolicyTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.6 | FR-ASG-012 | 8 | Đạt — JUnit (`AssignmentReviewQueueTest`, `AssignmentAdministrationApiTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.6 | FR-ASG-013 | 7 | Đạt — JUnit (`AssignmentReviewQueueTest`, `AssignmentGradeSourceTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.6 | FR-ASG-014 | 7 | Đạt — JUnit (`AssignmentGradeSourceTest`, `AssignmentAcceptanceIntegrationTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.6 | FR-ASG-015 | 8 | Đạt — JUnit (`AssignmentAuthorizationAcceptanceTest`, `AssignmentApiTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.6 | FR-ASG-016 | 11 | Đạt — JUnit (`AssignmentRevisionMigrationTest`, `AssignmentPersistenceSafetyTest`, `AssignmentSafetyTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.6 | FR-ASG-017 | 9 | Đạt — JUnit (`AssignmentCodeJudgeTest`, `AssignmentGradeSourceTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.7 | FR-QUZ-001 | 6 | Đạt — JUnit (`QuizServiceUnitTest`, `QuizPolicyTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.7 | FR-QUZ-002 | 9 | Đạt — JUnit (`QuizServiceUnitTest`, `QuizPolicyTest`, `QuizIntegrationTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.7 | FR-QUZ-003 | 7 | Đạt — JUnit (`QuizPolicyTest`, `QuizServiceUnitTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.7 | FR-QUZ-004 | 8 | Đạt — JUnit (`QuizServiceUnitTest`, `QuizIntegrationTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.7 | FR-QUZ-005 | 7 | Đạt — JUnit (`QuizPolicyTest`, `QuizIntegrationTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.7 | FR-QUZ-006 | 7 | Đạt — JUnit (`QuizServiceUnitTest`, `QuizIntegrationTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.7 | FR-QUZ-007 | 8 | Đạt — JUnit (`QuizServiceUnitTest`, `QuizIntegrationTest` — Autosave đáp án độc lập) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.7 | FR-QUZ-008 | 8 | Đạt — JUnit (`QuizServiceUnitTest`, `QuizIntegrationTest` — Hết giờ tự khóa & chấm điểm) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.7 | FR-QUZ-009 | 8 | Đạt — JUnit (`QuizServiceUnitTest`, `QuizPolicyTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.7 | FR-QUZ-010 | 7 | Đạt — JUnit (`QuizServiceUnitTest`, `QuizIntegrationTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.7 | FR-QUZ-011 | 8 | Đạt — JUnit (`QuizPolicyTest`, `QuizIntegrationTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.7 | FR-QUZ-012 | 7 | Đạt — JUnit (`QuizServiceUnitTest`, `QuizIntegrationTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.7 | FR-QUZ-013 | 7 | Đạt — JUnit (`QuizPolicyTest`, `QuizServiceUnitTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.7 | FR-QUZ-014 | 8 | Đạt — JUnit (`QuizIntegrationTest`, `GradeSourceBatchIntegrationTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.8 | FR-PRC-001 | 9 | Đạt — JUnit (`PracticeServiceTest`, `PracticeApiTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.8 | FR-PRC-002 | 10 | Đạt — JUnit (`PracticeServiceTest`, `ClassPracticeCustomRunTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.8 | FR-PRC-003 | 10 | Đạt — JUnit (`PracticeJudgeAdapterTest`, `PracticeEvaluationMigrationTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.8 | FR-PRC-004 | 12 | Đạt — JUnit (`PracticeServiceTest`, `PracticePostgresTest`, `PracticeApiTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.9 | FR-JDG-001 | 7 | Đạt — JUnit (`JudgeServiceTest`, `JudgeApiTest`, `JudgeExecutionConfigurationTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.9 | FR-JDG-002 | 8 | Đạt — JUnit (`JudgeServiceTest`, `InMemoryRunRateLimiterTest` — bất biến RUN 5 lần/phút, không lưu chính thức) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.9 | FR-JDG-003 | 7 | Đạt — JUnit (`JudgeServiceTest`, `JudgePersistenceTest`, `JudgeSubmissionProcessorTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.9 | FR-JDG-004 | 10 | Đạt — JUnit (`DockerJudgeExecutionPortTest`, `DockerSandboxLifecycleTest`, `InProcessJudgeJobWorkerTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.9 | FR-JDG-005 | 9 | Đạt — JUnit (`JudgePolicyTest`, `DockerSandboxLifecycleTest` — `--network none`, giới hạn CPU/RAM/PIDs) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.9 | FR-JDG-006 | 8 | Đạt — JUnit (`JudgeScoringPrivacyTest`, `JudgeAccessPolicyTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.9 | FR-JDG-007 | 10 | Đạt — JUnit (`JudgePersistenceTest`, `JudgeSubmissionProcessorTest` — snapshot testcase bất biến) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.9 | FR-JDG-008 | 9 | Đạt — JUnit (`JudgeFunctionSpecTest`, `FunctionMethodDockerLiveTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.9 | FR-JDG-009 | 10 | Đạt — JUnit (`JudgeSubmissionProcessorTest`, `JudgeServiceTest` — Rejudge & giữ kết quả cũ nếu lỗi hạ tầng) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.9 | FR-JDG-010 | 14 | Đạt — JUnit (`JudgeSubmissionProcessorTest`, `InProcessJudgeJobWorkerTest`, `JudgeLessonAccessIntegrationTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.10 | FR-GRD-001 | 9 | Đạt — JUnit (`GradebookSchemeServiceTest`, `GradeCalculatorTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.10 | FR-GRD-002 | 8 | Đạt — JUnit (`GradeCalculatorTest`, `GradeSourceBatchIntegrationTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.10 | FR-GRD-003 | 8 | Đạt — JUnit (`GradebookSchemeServiceTest`, `GradeCalculatorTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.10 | FR-GRD-004 | 8 | Đạt — JUnit (`GradebookAccessTest`, `GradebookAccessIntegrationTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.10 | FR-GRD-005 | 9 | Đạt — JUnit (`GradebookSchemeServiceTest`, `GradebookRestartIntegrationTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.10 | FR-GRD-006 | 8 | Đạt — JUnit (`GradebookAccessTest`, `AuditLogServiceTest` — override điểm kèm lý do audit) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.10 | FR-GRD-007 | 9 | Đạt — JUnit (`GradebookAccessTest`, `GradebookAccessIntegrationTest` — quyền riêng tư sinh viên) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.10 | FR-GRD-008 | 10 | Đạt — JUnit (`CsvSpreadsheetWriterTest`, `TeacherClassAnalyticsServiceTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.10 | FR-GRD-009 | 11 | Đạt — JUnit (`GradeSourceBatchIntegrationTest`, `ClassroomModulesCrossIntegrationTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.11 | FR-PCRS-001 | 7 | Đạt — JUnit (`PublicCourseServiceTest`, `SecurityConfigCourseGuestAccessTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.11 | FR-PCRS-002 | 9 | Đạt — JUnit (`PublicCourseServiceTest`, `PublicCourseFlowTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.11 | FR-PCRS-003 | 9 | Đạt — JUnit (`PublicCourseServiceTest`, `CourseRulesTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.11 | FR-PCRS-004 | 7 | Đạt — JUnit (`PublicCourseFlowTest`, `CourseRulesTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.11 | FR-PCRS-005 | 9 | Đạt — JUnit (`PublicCourseFlowTest`, `PublicCourseServiceTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.11 | FR-PCRS-006 | 9 | Đạt — JUnit (`CourseRulesTest`, `CourseImageIntegrationTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.11 | FR-PCRS-007 | 8 | Đạt — JUnit (`CourseRulesTest`, `PublicCourseServiceTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.11 | FR-PCRS-008 | 9 | Đạt — JUnit (`PublicCourseFlowTest`, `CourseRulesTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.11 | FR-PCRS-009 | 5 | Đạt — JUnit (`CourseRulesTest`, `PublicCourseServiceTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.11 | FR-PCRS-010 | 15 | Đạt — JUnit (`PublicCourseFlowTest`, `PublicCourseServiceTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.11 | FR-PCRS-011 | 7 | Đạt — JUnit (`CourseRulesTest`, `PublicCourseFlowTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.11 | FR-PCRS-012 | 14 | Đạt — JUnit (`PublicCourseFlowTest`, `CourseRulesTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.11 | FR-PCRS-013 | 9 | Đạt — JUnit (`PublicCourseServiceTest`, `CourseRulesTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.11 | FR-PCRS-014 | 10 | Đạt — JUnit (`CourseRulesTest`, `PublicCourseFlowTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.11 | FR-PCRS-015 | 9 | Đạt — JUnit (`CourseRulesTest`, `PublicCourseFlowTest` — chặn xóa khi có dữ liệu học tập) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.12 | FR-PPRC-001 | 7 | Đạt — JUnit (`ProblemApiTest`, `ProblemCatalogTitleSearchTest`, `ProblemCatalogSecurityTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.12 | FR-PPRC-002 | 11 | Đạt — JUnit (`ProblemApiTest`, `ProblemCatalogSecurityTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.12 | FR-PPRC-003 | 9 | Đạt — JUnit (`ProblemApiTest`, `ProblemPracticePersistenceTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.12 | FR-PPRC-004 | 10 | Đạt — JUnit (`ProblemPracticePersistenceTest`, `PracticeStatisticsServiceTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.12 | FR-PPRC-005 | 10 | Đạt — JUnit (`ProblemPracticePersistenceTest`, `JudgeScoringPrivacyTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.12 | FR-PPRC-006 | 11 | Đạt — JUnit (`ProblemPolicyTest`, `ProblemCatalogSecurityTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.12 | FR-PPRC-007 | 8 | Đạt — JUnit (`ProblemAuthoringValidationTest`, `ProblemPolicyTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.12 | FR-PPRC-008 | 14 | Đạt — JUnit (`ProblemReviewAdminUnitTest`, `ProblemRuntimeRoleTest`) & E2E (`live-full-admin-rbac-fuzz.spec.ts`) |
| 4.12 | FR-PPRC-009 | 10 | Đạt — JUnit (`ProblemReportImageServiceTest`, `ProblemPolicyTest`) & E2E (`live-full-admin-rbac-fuzz.spec.ts`) |
| 4.12 | FR-PPRC-010 | 10 | Đạt — JUnit (`ProblemReviewAdminUnitTest`, `ProblemAuthoringValidationTest`) & E2E (`live-full-admin-rbac-fuzz.spec.ts`) |
| 4.12 | FR-PPRC-011 | 13 | Đạt — JUnit (`ProblemPracticePersistenceTest`, `PracticeStatisticsServiceTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.13 | FR-NOT-001 | 9 | Đạt — JUnit (`NotificationServiceTest`, `NotificationApiTest`, `NotificationCommandTest`) & E2E (`live-full-auth-guest.spec.ts`) |
| 4.13 | FR-NOT-002 | 17 | Đạt (loại trừ Post-MVP `BR-NOT-001` nhắc streak theo SRS) — JUnit (`NotificationReminderSchedulerTest` — nhắc deadline) |
| 4.13 | FR-NOT-003 | 9 | Đạt — JUnit (`JudgeResultNotificationListenerTest`, `NotificationServiceTest`) & E2E (`live-full-judge-sandbox.spec.ts`) |
| 4.13 | FR-NOT-004 | 10 | Đạt — JUnit (`NotificationServiceTest`, `NotificationApiTest`) & E2E (`live-full-teacher-student-lms.spec.ts`) |
| 4.13 | FR-NOT-005 | 9 | Đạt — JUnit (`NotificationCommandTest`, `NotificationApiTest`) & E2E (`live-full-auth-guest.spec.ts`) |
| 4.13 | FR-NOT-006 | 11 | Đạt (loại trừ Post-MVP `BR-NOT-001` nhắc streak theo SRS) — JUnit (`NotificationServiceTest`, `NotificationReminderSchedulerTest`) |
| 4.13 | FR-NOT-007 | 19 | Đạt — JUnit (`NotificationServiceTest`, `NotificationReminderSchedulerTest` — khử trùng lặp & dọn thông báo cũ) |
| 4.14 | FR-ADM-001 | 12 | Đạt — JUnit (`AdminBootstrapTest`, `AdminIntegrationMappingsTest`) & E2E (`live-full-admin-rbac-fuzz.spec.ts`) |
| 4.14 | FR-ADM-002 | 15 | Đạt — JUnit (`AccountAdministrationServiceTest`, `AccountAdministrationControllerTest`) & E2E (`live-full-admin-rbac-fuzz.spec.ts`) |
| 4.14 | FR-ADM-003 | 13 | Đạt — JUnit (`AccountAdministrationServiceTest`, `AccountAdministrationControllerTest`) & E2E (`live-full-admin-rbac-fuzz.spec.ts`) |
| 4.14 | FR-ADM-004 | 15 | Đạt — JUnit (`ProblemReviewAdminUnitTest`, `PublicCourseFlowTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.14 | FR-ADM-005 | 12 | Đạt — JUnit (`AccountViolationUnitTest`, `AccountViolationApiTest`) & E2E (`live-full-admin-rbac-fuzz.spec.ts`) |
| 4.14 | FR-ADM-006 | 12 | Đạt — JUnit (`CodeLanguagePolicyServiceTest`, `AdminCodeLanguageControllerTest`) & E2E (`live-full-admin-rbac-fuzz.spec.ts`) |
| 4.14 | FR-ADM-007 | 14 | Đạt — JUnit (`FilePolicyServiceTest`, `FilePolicyAdminUnitTest`, `AdminUploadPolicyControllerTest`) & E2E (`live-full-admin-rbac-fuzz.spec.ts`) |
| 4.14 | FR-ADM-008 | 10 | Đạt — JUnit (`AdminSystemLogControllerTest`, `SystemDiagnosticLogServiceTest`, `AdminIntegrationMappingsTest`) & E2E (`live-full-admin-rbac-fuzz.spec.ts`) |
| 4.14 | FR-ADM-009 | 4 | Loại trừ Post-MVP theo SRS (`Post-MVP Exclusion`) — Giao diện Backup/Restore không thuộc MVP; thực hiện ở tầng vận hành PostgreSQL |
| 4.15 | FR-RPT-001 | 15 | Đạt — JUnit (`TeacherClassAnalyticsServiceTest`, `TeacherClassAnalyticsIntegrationTest`, `BackendReportCompletionTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.15 | FR-RPT-002 | 15 | Đạt — JUnit (`AdminReportControllerTest`, `AdminClassAnalyticsServiceTest`, `SystemReportQueryTest`, `SystemReportIntegrationTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.15 | FR-RPT-003 | 16 | Đạt — JUnit (`CsvSpreadsheetWriterTest`, `ReportPersistenceCompletionTest`, `AdminReportRepositoryTest`) & E2E (`live-full-courses-reports.spec.ts`) |
| 4.16 | FR-AUD-001 | 18 | Đạt — JUnit (`AuditLogServiceTest`, `AuditOutcomeTest`, `SecurityEventLoggerTest`, `JudgeSubmissionProcessorTest`, `InProcessJudgeJobWorkerTest`) & E2E (`live-full-admin-rbac-fuzz.spec.ts`) |
| 4.16 | FR-AUD-002 | 14 | Đạt — JUnit (`AuditLogQueryServiceTest`, `AdminAuditLogControllerTest`, `AdminSystemLogControllerTest`) & E2E (`live-full-admin-rbac-fuzz.spec.ts`) |
| 4.16 | FR-AUD-003 | 14 | Đạt — JUnit (`SystemDiagnosticLogServiceTest`, `AuditLogQueryServiceTest` — khử secret, lưu trữ vĩnh viễn Business/Security Audit, retention 90 ngày + trần 10.000 bản ghi cho Technical Log) |

## Ghi chú nghiệm thu & Phạm vi loại trừ Post-MVP theo SRS

1. **Báo cáo kiểm thử tích hợp toàn trình 4 vai trò**: Xem [`docs/test-reports/2026-12-06-full-stack-4role-e2e-report.md`](../../docs/test-reports/2026-12-06-full-stack-4role-e2e-report.md) (`50/50` Live Playwright E2E PASS trên `Guest`, `Student`, `Teacher`, `Admin`; `15/15` session/mock regression PASS; `100%` JUnit 5 PASS; `0` lỗi WCAG 2.2 AA).
2. **Hạng mục loại trừ Post-MVP đã chốt theo SRS ver 1.1**:
   - **`FR-ADM-009` (Module 4.14 — Backup/Restore UI)**: Không triển khai giao diện/API sao lưu & phục hồi cơ sở dữ liệu trong ứng dụng ở giai đoạn MVP theo đặc tả SRS; cơ chế backup/PITR được vận hành trực tiếp ở tầng hạ tầng PostgreSQL.
   - **`BR-NOT-001` (Module 4.13 — Nhắc nhở chuỗi ngày học / Streak Reminder)**: Tác vụ lập lịch nhắc streak hằng ngày được phân loại Post-MVP theo SRS; các luồng nhắc hạn bài tập/quiz (`NotificationReminderScheduler`), kết quả chấm/rejudge (`JudgeResultNotificationListener`) và sự kiện lớp học hoạt động đầy đủ.
3. **Đóng hoàn tất Issues `#30` (BE 4.14) & `#34` (BE 4.16)**:
   - **Async Judge Diagnostic Hook**: `JudgeSubmissionProcessor` ghi nhận sự kiện chẩn đoán cấu trúc (`JUDGE_SANDBOX`: `JUDGE_SUBMISSION_EVALUATION_FAILED`, `JUDGE_REJUDGE_EVALUATION_FAILED`, `JUDGE_SUBMISSION_EXPIRED`, `JUDGE_REJUDGE_EXPIRED`) vào `SystemDiagnosticLogService` mà không làm lộ mã nguồn người học, hidden testcases hoặc thông tin nhạy cảm (`JudgeSubmissionProcessorTest`).
   - **Chính sách Retention tách biệt**: `tbl_system_diagnostic_log` áp dụng đồng thời giới hạn thời gian cấu hình `app.audit.diagnostic-retention-days` (mặc định `90` ngày UTC) và trần `10.000` bản ghi (`SystemDiagnosticLogServiceTest`), trong khi nhật ký kiểm toán nghiệp vụ & bảo mật (`tbl_audit_log`, `tbl_account_audit_log`) được lưu trữ vĩnh viễn (`append-only`, không bao giờ xóa tự động).
