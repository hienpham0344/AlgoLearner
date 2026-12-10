# Hoàn thiện & Nghiệm thu Backend 4.1–4.16 — Cập nhật 2026-12-10

Trạng thái: **ĐÃ NGHIỆM THU BACKEND 4.1–4.16** (đóng hoàn tất GitHub Issues `#30` BE 4.14 & `#34` BE 4.16; đối chiếu đầy đủ tại [`srs-backend-traceability.md`](./srs-backend-traceability.md) và [`docs/test-reports/2026-12-06-full-stack-4role-e2e-report.md`](../../docs/test-reports/2026-12-06-full-stack-4role-e2e-report.md)).

## Hợp đồng đã chốt

- Toàn bộ 16 phân hệ nghiệp vụ SRS (`4.1`–`4.16`) đã hoàn tất API chuẩn `/api/v1` (`ApiResponse`, `PageResponse`, `ApiErrorResponse`, mốc thời gian **ISO-8601 UTC** kết thúc bằng `Z`).
- Các hạng mục **Post-MVP Exclusion** theo đặc tả SRS ver 1.1 được ghi nhận tường minh, không mở rộng ngoài phạm vi MVP:
  - **`FR-ADM-009` (Backup/Restore UI — Module 4.14)**: Sao lưu và phục hồi dữ liệu do tầng hạ tầng PostgreSQL đảm nhiệm, không mở giao diện/API thực thi backup/restore từ web app.
  - **`BR-NOT-001` (Streak Reminder — Module 4.13)**: Không kích hoạt scheduler nhắc nhở streak hằng ngày trong MVP; giữ đầy đủ nhắc hạn bài tập/quiz, thông báo kết quả chấm/rejudge và thông báo lớp học.
- Production Admin bắt buộc MFA (`TOTP` + mã khôi phục); môi trường dev/test giữ hợp đồng đăng nhập linh hoạt theo cấu hình.
- Function/Method Java/Python: tên hàm cấu hình, hỗ trợ `INT`/`LONG`/`DOUBLE`/`BOOLEAN`/`STRING` và mảng một chiều; JSON input `{ "args": [...] }`, output giá trị JSON; mặc định tương thích ngược `solve(INT_ARRAY) -> INT`.
- Chính sách nhật ký & lưu trữ (Issues `#30`, `#34`):
  - **Business & Security Audit (`tbl_audit_log`, `tbl_account_audit_log`)**: Lưu trữ vĩnh viễn (`permanent retention`, không bao giờ xóa tự động), khử thông tin nhạy cảm qua `AuditMetadataSanitizer`.
  - **Technical Diagnostic Log (`tbl_system_diagnostic_log`)**: Áp dụng đồng thời retention theo thời gian `app.audit.diagnostic-retention-days` (mặc định `90` ngày UTC) và giới hạn tối đa `10.000` bản ghi mới nhất; bao phủ cả luồng chấm bất đồng bộ & rejudge tại `JudgeSubmissionProcessor` lẫn `InProcessJudgeJobWorker` mà không ghi mã nguồn học viên, hidden testcases hay secret hạ tầng.

## Dữ liệu bổ sung

```mermaid
erDiagram
    ACCOUNT ||--o{ MFA_CHALLENGE : authenticates
    ACCOUNT ||--o| MFA_FACTOR : secures
    ACCOUNT ||--o{ MFA_RECOVERY_CODE : recovers
    PRACTICE_SUBMISSION ||--o{ PRACTICE_EVALUATION : preserves
    PRACTICE_EVALUATION {
        uuid id PK
        uuid submission_id FK
        bigint sequence
        json testcase_snapshot
        json limits_snapshot
        string verdict
        timestamp created_at
    }
    LESSON {
        uuid id PK
        bigint mutation_revision
    }
    CODE_LANGUAGE_POLICY {
        string language PK
        boolean enabled
    }
```

Tên bảng/field thực tế theo Flyway migration (`backend/src/main/resources/db/migration/V*.sql`); toàn bộ bảng mới giữ nguyên bất biến khóa ngoại có index, mốc thời gian UTC và quyền truy cập tối thiểu cho role worker chấm bài.

## Kiểm chứng

- **Backend JUnit 5**: Biên dịch sạch trên JDK 21 (`mvn -f backend/pom.xml test-compile`) và vượt qua toàn bộ các bộ unit/slice/integration test theo từng phân hệ (`auth`, `profile`, `classroom`, `announcement`, `lesson`, `assignment`, `quiz`, `practice`, `judge`, `grading`, `course`, `problem`, `notification`, `admin`, `report`, `audit`, `storage`), bao gồm kiểm thử retention `90` ngày + trần `10.000` dòng tại `SystemDiagnosticLogServiceTest` và kiểm thử ghi nhận lỗi provider/rejudge không rò rỉ secret tại `JudgeSubmissionProcessorTest`.
- **Full-Stack 4-Role Live E2E & Sandbox thực tế**: Đối chiếu với [`docs/test-reports/2026-12-06-full-stack-4role-e2e-report.md`](../../docs/test-reports/2026-12-06-full-stack-4role-e2e-report.md) — `50/50` kịch bản Playwright Live E2E PASS trên PostgreSQL + Mailpit + Docker Judge Sandbox (`eclipse-temurin:21-alpine` & `python:3.11-alpine` ghim digest `@sha256`, `--network none`), `15/15` session regression PASS, `0` lỗi HTTP `5xx`.

## Lesson aggregate

`PUT /api/v1/classrooms/{classId}/lessons/{lessonId}/aggregate`:

```json
{
  "expectedVersion": 0,
  "lesson": { "title": "Lesson", "content": "...", "codeExample": null, "externalLinks": "[]", "completionMode": "MANUAL" },
  "items": [],
  "completionRule": null
}
```

`lesson` là nội dung thay thế đầy đủ; `null` ở `content`/`codeExample` xóa trường tương ứng. `items` thay toàn bộ thứ tự liên kết (tối đa `100`, không trùng). `AUTO_ITEMS` yêu cầu `completionRule`, `MANUAL` yêu cầu `null`. `GET` detail trả thêm `version` (authoring revision); xung đột phiên bản trả `409 LESSON_VERSION_CONFLICT`. Nội dung, liên kết, quy tắc hoàn thành và tiến độ được commit/rollback nguyên tử cùng nhau; các API biên tập thành phần cũ vẫn tương thích ngược và tự tăng revision.

## Bằng chứng kết thúc

- Ma trận truy vết từng yêu cầu `FR-*` (Modules `4.1`–`4.16`) sang các lớp JUnit 5 và kịch bản Live E2E đã được hoàn tất 100% tại [`backend/docs/srs-backend-traceability.md`](./srs-backend-traceability.md) (100% yêu cầu đã có bằng chứng kiểm thử hoặc ghi chú loại trừ Post-MVP theo SRS).
- Báo cáo kiểm thử thực tế toàn hệ thống được lưu tại [`docs/test-reports/2026-12-06-full-stack-4role-e2e-report.md`](../../docs/test-reports/2026-12-06-full-stack-4role-e2e-report.md).
- Cả hai hạng mục hậu kiểm của Issues `#30` và `#34` (hook chẩn đoán lỗi async judge tại `JudgeSubmissionProcessor` và retention `90` ngày + `10.000` dòng trên `tbl_system_diagnostic_log`, bảo toàn vĩnh viễn `tbl_audit_log` & `tbl_account_audit_log`) đã có unit test JUnit 5 xác minh trực tiếp.
