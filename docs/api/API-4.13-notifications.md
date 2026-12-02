# API 4.13 — Thông báo trong ứng dụng

Nguồn: SRS ver 1.1 mục 4.13 (FR-NOT-001…007, BR-NOT-001…005), [NotificationController](../../backend/src/main/java/com/algolearner/platform/notification/NotificationController.java), [NotificationDtos](../../backend/src/main/java/com/algolearner/platform/notification/NotificationDtos.java). Xem [quy ước chung](README.md). Mọi route cần Bearer token; áp dụng cho **mọi role** (Student, Teacher, Admin) với tài khoản `ACTIVE`.

## Notification Center — `/api/v1/notifications`

| Method | Đường dẫn | Tham số / Body | Thành công | Ghi chú |
| :--- | :--- | :--- | :--- | :--- |
| GET | `/` | `unreadOnly` (bool, mặc định `false`), `type` (`NotificationType`), `page`, `size` (≤ 100) | 200 `PageResponse<NotificationView>` | Mới nhất trước, tie-break theo `id` |
| GET | `/unread-count` | — | 200 `ApiResponse<{count}>` | Dùng cho badge chuông |
| POST | `/{id}/read` | — | 204 | Idempotent |
| POST | `/read-all` | — | 200 `ApiResponse<{updated}>` | Chỉ tác động thông báo hiện hành của chính tài khoản |
| POST | `/{id}/open` | — | 200 `ApiResponse<OpenResult>` | Đánh dấu đã đọc **và** kiểm tra lại quyền truy cập đối tượng đích |

Chỉ chủ sở hữu thấy và thao tác được thông báo của mình: id của người khác, thông báo đã quá 90 ngày hoặc đã soft-delete đều trả `404 NOTIFICATION_NOT_FOUND` (không tiết lộ sự tồn tại). MVP **không** có route xóa thủ công, preferences hay push.

`NotificationView`:

| Trường | Ý nghĩa |
| :--- | :--- |
| `id`, `type`, `title`, `message` | `type` ∈ `CLASS_INVITATION`, `CLASS_JOIN_APPROVED`, `ANNOUNCEMENT`, `ASSIGNMENT_PUBLISHED`, `ASSIGNMENT_DEADLINE`, `ASSIGNMENT_LOCKED`, `ASSIGNMENT_REOPENED`, `ASSIGNMENT_REJUDGE`, `GRADE_PUBLISHED`, `GRADE_CHANGED`, `PUBLIC_COURSE_REVIEW`, `PUBLIC_PROBLEM_REVIEW`, `SYSTEM` |
| `targetType`, `targetId` | `CLASS_INVITATION`, `CLASSROOM`, `ANNOUNCEMENT`, `ASSIGNMENT`, `QUIZ`, `PUBLIC_COURSE`, `PUBLIC_PROBLEM`, `SYSTEM` (không có `targetId`) |
| `classroomId`, `classroomName` | Ngữ cảnh lớp, nếu có |
| `actionUrl` | Route nội bộ của FE (luôn bắt đầu bằng `/`, không bao giờ là URL ngoài) |
| `read`, `createdAt`, `readAt` | ISO-8601 UTC; FE hiển thị UTC+7 |
| `invitationId`, `invitationStatus`, `expiresAt`, `actions` | Chỉ với lời mời. `invitationStatus` ∈ `PENDING`, `ACCEPTED`, `DECLINED`, `REVOKED`, `EXPIRED`; `actions = ["ACCEPT","DECLINE"]` khi còn `PENDING`, ngược lại rỗng |
| `status` | *Deprecated* — giữ tương thích FE cũ (= `invitationStatus` hoặc `type`) |

`OpenResult`: `notificationId`, `targetType`, `targetId`, `accessible`, `actionUrl` (null khi bị từ chối), `reason` (`TARGET_NOT_FOUND` / `ACCESS_DENIED`), `readAt`. Thông báo vẫn được đánh dấu đã đọc khi bị từ chối (FR-NOT-007 AC-10). `open` chỉ là kiểm tra điều hướng — endpoint đích vẫn tự kiểm tra RBAC, thông báo không cấp quyền.

### Lời mời vào lớp

Accept/Decline đi qua domain Class (xem [API 4.3](API-4.3-classroom.md)): `POST /api/v1/classrooms/invitations/{invitationId}/accept|decline`. Lời mời `REVOKED` hoặc `EXPIRED` trả `400 INVITATION_UNAVAILABLE` với message `"Lời mời đã hết hạn"`; DB vẫn lưu riêng `REVOKED`. Thu hồi lời mời không xóa thông báo; thông báo chỉ hiển thị trạng thái mới và mất nút hành động.

## Cấu hình nhắc hạn nộp — `/api/v1/classrooms/{classId}/assignments/{assignmentId}/reminder`

| Method | Body | Thành công | Quyền |
| :--- | :--- | :--- | :--- |
| GET | — | 200 `ApiResponse<ReminderConfigView>` | Teacher chủ lớp |
| PUT | `{"offsetMinutes": 120}` hoặc `{"offsetMinutes": null}` (về mặc định) | 200 `ApiResponse<ReminderConfigView>` | Teacher chủ lớp, lớp đang hoạt động |

`offsetMinutes` trong khoảng 5…10080 (7 ngày), ngoài khoảng trả `400 VALIDATION_FAILED` và không đổi cấu hình đã lưu. `ReminderConfigView`: `assignmentId`, `customOffsetMinutes`, `effectiveOffsetMinutes` (mặc định 1440 = 24h), `usingDefault`, `deadline`, `remindAt`.

## Sự kiện sinh thông báo

| Type | Nguồn | Người nhận |
| :--- | :--- | :--- |
| `CLASS_INVITATION` | Teacher gửi lời mời | Student được mời |
| `CLASS_JOIN_APPROVED` | Teacher duyệt yêu cầu tham gia | Student được duyệt |
| `ANNOUNCEMENT` | Teacher tạo thông báo lớp | Student thành viên `ACTIVE` |
| `ASSIGNMENT_PUBLISHED` | Công bố bài tập (ngay hoặc theo lịch) | Student thành viên `ACTIVE` |
| `ASSIGNMENT_LOCKED` | Teacher đóng bài tập đang mở | Student thành viên `ACTIVE` |
| `ASSIGNMENT_DEADLINE` | Job nền, `deadline − offset` | Student `ACTIVE` chưa nộp bài chính thức; 1 lần/bài tập |
| `GRADE_PUBLISHED` | Lần đầu điểm bài tập/quiz trở thành chính thức | Student sở hữu bài làm |
| `GRADE_CHANGED` | Điểm chính thức đã công bố bị thay đổi (chấm tay, override) | Student sở hữu bài làm |
| `ASSIGNMENT_REJUDGE` | Chấm lại làm thay đổi kết quả/điểm chính thức | Student sở hữu bài làm |
| `PUBLIC_COURSE_REVIEW` | Admin duyệt/từ chối/yêu cầu sửa khóa học đóng góp | Teacher tác giả revision |
| `PUBLIC_PROBLEM_REVIEW` | Admin duyệt/từ chối bài toán đóng góp | Teacher tác giả |

Quy tắc chung: thông báo được ghi trong **cùng transaction** với nghiệp vụ (nghiệp vụ lỗi → không có thông báo); người nhận không `ACTIVE` bị bỏ qua; mỗi người nhận chỉ nhận một thông báo cho mỗi sự kiện nghiệp vụ (unique `recipient_id + dedup_key`). Nhắc nguy cơ mất Streak (FR-NOT-003) là **Deferred** theo SRS và không được triển khai.

## Lưu trữ

Thông báo hiện hành = chưa soft-delete và `createdAt` trong 90 ngày. Job hằng ngày (02:30 UTC+7) soft-delete thông báo quá hạn; hard-delete chỉ chạy khi cấu hình `app.notification.hard-delete-after-days > 0` (mặc định tắt). Cấu hình khác: `app.notification.retention-days` (90), `app.notification.reminder-poll-ms` (60000), `app.notification.retention-cron`.
