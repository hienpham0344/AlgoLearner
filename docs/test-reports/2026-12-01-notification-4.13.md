# BE 4.13 — Thông báo trong ứng dụng: Test Report

## Môi trường

- Nhánh `feat/be-4.11-public-course` (base `f9f154f`) + thay đổi 4.13 chưa commit, ngày 01-12-2026.
- JDK 21, Maven 3.9 (`backend/mvn-local.ps1 -o`), Spring Boot 3, Windows 11.
- PostgreSQL 16 (container `algolearner-postgres`), database riêng `algolearner_test`, mỗi lần chạy dùng schema cô lập (`PostgresIntegrationTest`); Flyway chạy toàn bộ migration thật, gồm `V202612010001__notification_center.sql` (cả `db/migration` và `db/main-auth`).

## Kết quả

| Lần chạy | Kết quả |
| --- | --- |
| Toàn bộ suite, không có DB (unit) | 653 test; chỉ lỗi `JwtAuthenticationConfigurationTest` (2) và `DockerSandboxLifecycleTest` (6) — **lỗi có sẵn**: chạy trên code gốc (stash) cho kết quả y hệt |
| Toàn bộ suite + PostgreSQL, pool Hikari mặc định | Không hợp lệ: PostgreSQL local `max_connections=100` cạn kết nối do nhiều Spring context được cache (`FATAL: sorry, too many clients already`) |
| Toàn bộ suite + PostgreSQL, `SPRING_DATASOURCE_HIKARI_MAXIMUMPOOLSIZE=2` | 719 test, 3 skipped. Ngoài 2 class lỗi có sẵn: `ClassroomApiTest` (kỳ vọng cũ, đã cập nhật — xem dưới) và `LessonLinkedContentSafetyTest` (test đồng thời cần ≥3 kết nối, chỉ lỗi do pool = 2) |
| Chạy lại các class bị ảnh hưởng, pool mặc định: `NotificationApiTest`, `NotificationServiceTest`, `NotificationCommandTest`, `AssignmentServiceTest`, `ClassroomApiTest`, `LessonLinkedContentSafetyTest`, `QuizIntegrationTest` | **98/98 pass** |
| Thêm: `AnnouncementApiTest`, `AuthProfileAuthorizationAcceptanceTest`, `ProblemPracticePersistenceTest`, `BackendMigrationVerificationTest`, `MainAuthMigrationUpgradeTest` | Pass |

Thay đổi kỳ vọng có chủ đích: `ClassroomApiTest` trước đây yêu cầu Teacher nhận `403` khi gọi `/notifications`. SRS 4.13 yêu cầu Notification Center cho Student, Teacher và Admin, nên Teacher giờ nhận `200` với inbox của chính mình và `404 NOTIFICATION_NOT_FOUND` với thông báo của người khác.

## Đối chiếu tiêu chí chấp nhận

| SRS | Bằng chứng |
| --- | --- |
| FR-NOT-001 AC-01, 02, 07, 08 | `NotificationApiTest.markReadAndOpenAreScopedToRecipient`, `teacherAndAdminCanUseTheirOwnNotificationCenter`, `NotificationServiceTest.everyRoleCanReadOwnInbox` |
| FR-NOT-001 AC-03..06, 09 | Không có endpoint email/push/preferences; in-app không phụ thuộc mail (thiết kế) |
| FR-NOT-002 AC-01, 03 | `AssignmentServiceTest.closingOpenAssignmentNotifiesActiveStudentsOnlyOnce`; publish dùng chung `notifyClassStudents` |
| FR-NOT-002 AC-04 | `AssignmentEvaluationHistory.notifyOfficialResult` (GRADE_PUBLISHED / GRADE_CHANGED); quiz `publishGrades`/`overrideGrade`; `QuizIntegrationTest` hồi quy pass. **Chưa có assertion riêng cho thông báo điểm** — xem việc còn lại |
| FR-NOT-002 AC-05 | `NotificationApiTest.joinApprovalNotifiesOnlyTheApprovedStudent` |
| FR-NOT-002 AC-06, 07 | `AnnouncementServiceTest`, `AnnouncementApiTest`, `NotificationApiTest.announcementDeepLinkIsRecheckedAfterMembershipEnds` (Student ngoài lớp không nhận) |
| FR-NOT-002 AC-08..17, FR-NOT-007 AC-11..13 | `NotificationApiTest.invitationNotificationOffersActionsAndSurvivesRevocation`, `studentCannotActOnAnotherStudentsInvitation`, `ClassroomServiceTest`, `ClassroomApiTest` |
| FR-NOT-003 | **Deferred** theo SRS v1.1 / BR-NOT-001 — không triển khai, không có test case MVP |
| FR-NOT-004 AC-01..05, 10 | `ProblemPracticePersistenceTest` (từ chối + phê duyệt → đúng 2 thông báo cho tác giả, review lỗi không sinh thông báo); course review dùng chung publisher |
| FR-NOT-005 AC-01..05 | `AssignmentEvaluationHistory`: chỉ thông báo khi kết quả chính thức thay đổi và có REJUDGE trong khoảng; `AssignmentServiceTest.rejudge_RecalculatesScoreAndLogsWithoutPrematureNotification` |
| FR-NOT-006 AC-01, 04..07 | `NotificationApiTest.deadlineReminderUsesDefaultOffsetLatestDeadlineAndIsSentOnce` |
| FR-NOT-006 AC-02, 03, 09..11 | `NotificationApiTest.teacherOwnerConfiguresReminderOffset`, `AssignmentServiceTest.reminderConfigurationIsOwnerOnlyAndValidated` |
| FR-NOT-007 AC-01..07, 19 | `NotificationApiTest.markReadAndOpenAreScopedToRecipient`, `NotificationServiceTest` |
| FR-NOT-007 AC-08..10 | `NotificationApiTest.announcementDeepLinkIsRecheckedAfterMembershipEnds`, `NotificationServiceTest.openingRevokedTargetIsDeniedButStillMarksRead` |
| FR-NOT-007 AC-14, 15 / BR-NOT-005 | `NotificationApiTest.notificationsPastRetentionAreHiddenAndSoftDeleted` (biên đúng 90 ngày và 90 ngày + 1s), `NotificationServiceTest.retentionSoftDeletesPastNinetyDaysAndHardDeleteIsOptIn` |
| FR-NOT-007 AC-16 | `NotificationApiTest.manualDeleteIsNotOffered` |
| FR-NOT-007 AC-18 | Timestamp `...Z` được assert trong `NotificationApiTest` |
| BR-NOT-001 (chống trùng) | `NotificationApiTest.duplicateEventIsDeliveredOnceAndInactiveRecipientsAreSkipped`; unique index `(recipient_id, dedup_key)` |
| BR-NOT-003 | Đổi deadline không sinh thông báo; reminder chưa gửi theo deadline mới (`deadlineReminderUses...`) |
| Bảo mật deep link | `NotificationCommandTest` chặn `https://`, `//host`, `/\host`, `javascript:`; `NotificationServiceTest.externalStoredRouteIsReplacedByServerBuiltRoute` |

## Việc còn lại trước khi đóng issue

1. Integration test riêng cho GRADE_PUBLISHED/GRADE_CHANGED (assignment và quiz) và PUBLIC_COURSE_REVIEW.
2. Tích hợp với issue FE 4.13: badge `unread-count`, `read-all`, `open`, cấu hình reminder; xác nhận các route FE `/teacher/problems/{id}`, `/teacher/courses/{id}`, `/classrooms/{id}/quizzes/{id}`.
3. Email notification (tùy chọn) chưa làm.
4. Chạy lại toàn bộ suite trên PostgreSQL có `max_connections` đủ lớn (hoặc CI) để có một lần chạy sạch hoàn toàn.
5. Hai class lỗi có sẵn (`JwtAuthenticationConfigurationTest`, `DockerSandboxLifecycleTest`) nằm ngoài phạm vi 4.13.
