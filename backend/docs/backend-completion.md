# Hoàn thiện backend 4.1–4.16 — 2026-12-04

Trạng thái: ĐANG TRIỂN KHAI, chưa nghiệm thu toàn bộ SRS. Không thay đổi frontend trong đợt này.

## Hợp đồng đã chốt

- Chỉ các module đã có mã nghiệp vụ, được bổ sung API cần thiết; không triển khai Future Enhancement/TBD.
- Production Admin bắt buộc MFA; dev giữ hợp đồng đăng nhập hiện tại.
- Function/Method Java/Python: tên hàm cấu hình, INT/LONG/DOUBLE/BOOLEAN/STRING và mảng một chiều; JSON input `{ "args": [...] }`, output giá trị JSON; legacy function defaults `solve(INT_ARRAY) -> INT`.
- Migration mới ở cả hai track, không thay migration đã áp dụng; không sửa frontend, không commit/push hoặc migrate DB ứng dụng.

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

Tên bảng/field thực tế theo migration; sơ đồ mô tả quan hệ nghiệp vụ. Baseline cũ chỉ giữ dữ liệu còn lưu, không dựng lại kết quả quá khứ.

## Kiểm chứng

Chạy trên source snapshot và PostgreSQL16 riêng `algolearner_completion_test`, schema ngẫu nhiên; không đọc `.env` hoặc truy cập DB ứng dụng. Unit/API/integration được ghi theo selector, số pass/fail/skip và SHA snapshot. Mock và HTTP fixture không thay thế kiểm thử worker Docker thật.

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

`lesson` là nội dung thay thế đầy đủ; null content/codeExample xóa trường tương ứng. `items` thay toàn bộ thứ tự links; tối đa100, không trùng. `AUTO_ITEMS` yêu cầu completionRule, `MANUAL` yêu cầu null. GET detail trả thêm `version` (authoring revision). `409 LESSON_VERSION_CONFLICT` yêu cầu tải lại. Nội dung, links, rule và progress commit/rollback cùng nhau. API cũ giữ nguyên và tăng revision khi thay đổi nội dung/links/material/rule/status. Không tự chuyển frontend sang API mới.

## Bằng chứng kết thúc

Sẽ bổ sung sau khi source cuối cùng vượt qua test và review. Không dùng việc tồn tại API hoặc test bị skip để đánh dấu AC đạt.
