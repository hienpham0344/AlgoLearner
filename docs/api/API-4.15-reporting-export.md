# API 4.15 — Báo cáo và xuất dữ liệu

Các endpoint yêu cầu header `Authorization: Bearer <access_token>`.

| Chức năng | Vai trò | Tham chiếu SRS |
| --- | --- | --- |
| Thống kê lớp học | Teacher sở hữu lớp | FR-RPT-003 / UC-RPT-10 |
| Xem và xuất báo cáo hệ thống | Admin | FR-RPT-002 / UC-RPT-20 |
| Xuất bảng điểm lớp học | Theo phân quyền sổ điểm | FR-RPT-001 / UC-GRD-11. Xem [API sổ điểm lớp học 4.10](classroom-gradebook-4.10.md) |

## Thống kê lớp học

`GET /api/v1/classrooms/{classId}/reports/analytics`

`classId` là UUID.
Tài khoản phải là Teacher đang hoạt động và là owner hiện tại của lớp theo DB. Owner có thể đọc lớp đã lưu trữ (`ARCHIVED`) theo quy tắc đọc của Gradebook.

| Tham số query | Ý nghĩa |
| --- | --- |
| `from` | Ngày bắt đầu, tùy chọn, định dạng `YYYY-MM-DD` |
| `to` | Ngày kết thúc loại trừ, tùy chọn, định dạng `YYYY-MM-DD` |

Hai ngày được chuyển từ 00:00 UTC+7 sang UTC, áp dụng khoảng `[from,to)` trên thời điểm nộp. Ví dụ `from=2026-12-04&to=2026-12-05` tương ứng `[2026-12-03T17:00:00Z,2026-12-04T17:00:00Z)`. Biên vắng mặt được bỏ qua. Bộ lọc chỉ áp dụng cho các chỉ số lượt nộp và nộp trễ. Tiến độ và điểm phản ánh trạng thái hiện hành.

### Response

Trả về `ApiResponse` gồm `success`, `message`, `data`, `timestamp` (ISO-8601 UTC). Ví dụ `data` của lớp rỗng:

```json
{
  "classroomId": "0d44550d-5745-46a1-9b27-915ebf603c53",
  "fromInclusive": null,
  "toExclusive": null,
  "activeStudentCount": 0,
  "trackableItemCount": 0,
  "metrics": {
    "completedItemCount": 0,
    "completionRate": null,
    "submissionCount": 0,
    "lateSubmissionCount": 0,
    "lateSubmissionRate": null,
    "currentGradePercentage": null
  },
  "students": []
}
```

- `fromInclusive` và `toExclusive` là các biên UTC đã chuẩn hóa. `students` gồm các membership ACTIVE, theo username rồi UUID. Mỗi dòng có `studentId`, `username`, `fullName` và `metrics` cùng cấu trúc với lớp.
- `trackableItemCount` gồm lesson/practice PUBLISHED và assignment/quiz PUBLISHED hoặc CLOSED. Mỗi cặp học viên–nội dung hoàn thành được đếm một lần. Tiến độ hiện hành dựa vào lesson đã đánh dấu hoàn thành, assignment đã nộp, quiz đã nộp hoặc đã đánh dấu hoàn thành, và practice có bản ghi hoàn thành.
- `completionRate` là phần trăm số nội dung hoàn thành trên số nội dung theo dõi, nhân theo số học viên đối với chỉ số cấp lớp. Mẫu số 0 cho kết quả `null`.
- `submissionCount` đếm từng lượt nộp hợp lệ của assignment, quiz và classroom practice. `lateSubmissionCount` dùng cờ trễ đã lưu của assignment và quiz. `lateSubmissionRate` là phần trăm lượt nộp trễ trên tổng lượt nộp trong khoảng, hoặc `null` khi chưa có lượt nộp.
- `currentGradePercentage` lấy điểm hiện hành từ Gradebook. Chỉ số cấp lớp là trung bình các điểm xác định, gồm cả điểm 0. Khi chưa có điểm hiện hành, giá trị là `null`. Tỷ lệ và trung bình cấp lớp làm tròn đến 4 chữ số thập phân.
- Count không có dữ liệu bằng 0. Danh sách không có dữ liệu bằng `[]`.

### Mã lỗi

| HTTP | Điều kiện |
| --- | --- |
| 400 | UUID/ngày sai định dạng hoặc `from >= to` |
| 401 `UNAUTHORIZED_ACCESS` | Thiếu token, token không hợp lệ/hết hạn hoặc phiên không còn xác thực. Lớp xác thực có thể từ chối token của tài khoản inactive ở bước này |
| 403 `FORBIDDEN_OPERATION` | Student, Admin, Teacher không phải owner hoặc owner cũ. Tài khoản đã có principal nhưng không còn active cũng bị từ chối |
| 404 `RESOURCE_NOT_FOUND` | Teacher đang hoạt động yêu cầu UUID lớp không tồn tại |

## Báo cáo hệ thống

### Endpoint và quyền

| Phương thức | Endpoint | Kết quả |
| --- | --- | --- |
| GET | `/api/v1/admin/reports/{reportType}` | JSON gồm summary, metadata, items và pagination |
| GET | `/api/v1/admin/reports/{reportType}/export?format=csv\|xlsx` | Tệp CSV hoặc XLSX đầy đủ trong giới hạn xuất |

Chỉ Admin đang hoạt động được truy cập. Backend xác thực JWT và kiểm tra lại vai trò cùng trạng thái tài khoản tại service. Với `internal-auth`, JWT phải trỏ đến phiên còn hạn và chưa bị thu hồi. Với cấu hình xác thực ngoài, backend dựa trên JWT hợp lệ do nhà cung cấp phát hành và quyền hiện tại của tài khoản.

`reportType` chấp nhận `USERS`, `CLASSROOMS`, `CONTENT` và `JUDGE`, không phân biệt hoa thường.

### Tham số

| Tham số | Phạm vi | Quy tắc |
| --- | --- | --- |
| `page` | Preview | Chỉ số trang từ 0, mặc định 0 |
| `size` | Preview | 1–100, mặc định 20 |
| `sort` | Cả hai | `column,asc` hoặc `column,desc`. Chọn đúng một tên cột trong danh sách của báo cáo. Giá trị null đứng cuối, khóa nội bộ duy nhất giữ thứ tự ổn định khi giá trị trùng |
| `from`, `to` | Cả hai | Khoảng `[from,to)` theo UTC. Ngày `YYYY-MM-DD` được hiểu là 00:00 UTC+7. Cũng chấp nhận ISO-8601 có offset, ví dụ `2026-12-04T00:00:00+07:00`. Nếu gửi offset dương trong URL, mã hóa dấu `+` thành `%2B` |
| `role` | USERS | `STUDENT`, `TEACHER`, `ADMIN` hoặc `ALL` |
| `status` | CLASSROOMS | `ACTIVE`, `ARCHIVED` hoặc `ALL` |
| `contentType` | CONTENT | `COURSE`, `PROBLEM` hoặc `ALL` |
| `period` | JUDGE | `day` và `week` dùng `DD/MM` (ví dụ `04/12`). `month` dùng tháng tiếng Anh và năm hai chữ số (ví dụ `Dec 26`, `Sept 26`). Bỏ qua hoặc dùng `ALL` để lấy mọi kỳ. Nhãn sai trả `400 VALIDATION_FAILED`. Nhãn hợp lệ ngoài khoảng lọc trả `200` với danh sách rỗng |
| `interval` | JUDGE | `day`, `week`, `month`. Mặc định `week`. Tuần bắt đầu vào thứ Hai |
| `format` | Export | Bắt buộc. `csv` hoặc `xlsx`, không phân biệt hoa thường |

Ví dụ, để lấy trọn ngày 04/12 theo UTC+7, dùng `from=2026-12-04&to=2026-12-05`. USERS và CLASSROOMS lọc theo `createdAt`, CONTENT lọc theo `updatedAt`. Bỏ một mốc để mở khoảng về phía đó. JUDGE mặc định `to` là thời điểm yêu cầu và `from` là 30 ngày trước `to`, tối đa 366 ngày. Các kỳ JUDGE được tính theo UTC+7 và cắt tại hai đầu khoảng lọc.

Sort mặc định là `createdAt,desc` cho USERS và CLASSROOMS, `updatedAt,desc` cho CONTENT, `startsAt,asc` cho JUDGE. Dữ liệu hoạt động dạng chuỗi được sắp theo chuỗi. Để đối chiếu preview và export JUDGE qua các yêu cầu riêng, gửi cùng hai mốc thời gian.

### Cột và nguồn dữ liệu

Thứ tự sau đây là thứ tự trong metadata, header CSV và hàng đầu XLSX. Mốc thời gian trong JSON, CSV và XLSX dùng ISO-8601 UTC với hậu tố `Z`.

| Loại | Cột theo thứ tự | Diễn giải |
| --- | --- | --- |
| USERS | `role`, `username`, `fullName`, `email`, `status`, `activeViolationCount`, `createdAt` | `fullName` dùng username nếu không có tên. Trạng thái hiệu lực có thể là `TEMPORARILY_LOCKED`. Vi phạm đang hiệu lực là bản ghi chưa bị thu hồi |
| CLASSROOMS | `status`, `name`, `classCode`, `joinMode`, `joiningOpen`, `createdAt`, `updatedAt` | Lớp đang hoạt động và lớp đã lưu trữ. `updatedAt` dùng `createdAt` khi thiếu |
| CONTENT | `contentType`, `title`, `author`, `publicationStatus`, `reviewOrLevel`, `activityMetric`, `updatedAt` | Khóa học dùng cấp độ và số bài học/quiz chưa bị gỡ. Bài toán dùng tiêu đề và độ khó của revision hiện tại cùng trạng thái duyệt và số submission công khai chính thức |
| JUDGE | `period`, `startsAt`, `endsAt`, `officialSubmissionCount`, `studentCreatedCount`, `classroomCreatedCount` | Đếm lượt nộp chính thức của assignment, quiz, hai luồng luyện tập lớp, bài công khai và Code Judge. Kỳ không có hoạt động có các số đếm bằng 0 |

JUDGE đếm mỗi bài nộp code theo UUID. Khi UUID xuất hiện ở nhiều nguồn, ưu tiên mốc của `tbl_submission`, sau đó đến `tbl_practice_submission` và `tbl_judge_submission`. Mỗi lần nộp assignment hoặc quiz có danh tính riêng. Snapshot code của assignment trong `tbl_submission` thuộc lượt nộp assignment đã đếm. RUN và rejudge không tạo thêm lượt nộp chính thức.

Mật khẩu, hash, OTP, token, secret, mã nguồn bài nộp và snapshot testcase nằm ngoài projection.

### Response preview

Payload `data` trong envelope chuẩn `ApiResponse` gồm:

- `summary.matchingRows` là tổng số hàng sau lọc, trước phân trang.
- `metadata` gồm `reportType`, `columns`, `from`, `to`, `filters`, `sort`, `timezone`. `from` và `to` là mốc UTC hiệu lực hoặc null nếu không có giới hạn. `filters` chứa giá trị lọc theo loại đã áp dụng và `interval` đối với JUDGE.
- `items` là các hàng của trang hiện tại, mỗi hàng có các khóa trong `metadata.columns`.
- `pagination` gồm `page`, `size`, `totalElements`, `totalPages`, `isFirst`, `isLast`.

Khi báo cáo không có hàng khớp, API trả 200 với `items: []`, `matchingRows: 0` và `totalPages: 0`. Trang vượt phạm vi trả mảng rỗng với tổng số hàng thực tế. Export rỗng vẫn có hàng header. Giá trị null trong JSON xuất thành trường CSV hoặc ô XLSX trống.

### Response export

HTTP 200 trả tệp đính kèm `system-report-<reportType viết thường>.<format>` và `Content-Length`. CSV dùng UTF-8 BOM và vô hiệu hóa chuỗi có thể được bảng tính diễn giải như công thức. XLSX ghi các giá trị chuỗi dưới dạng ô text.

Mỗi lần xuất dùng một snapshot đọc nhất quán và giới hạn tối đa 10.000 hàng dữ liệu, 32 MiB mỗi tệp. Backend chuẩn bị tệp tạm trước khi gửi header, dọn tệp sau khi dùng và chỉ thêm sự kiện `SYSTEM_REPORT_EXPORTED` sau khi ghi và flush response thành công.

### Mã lỗi

| HTTP | `errorCode` | Điều kiện |
| --- | --- | --- |
| 400 | `VALIDATION_FAILED` | Loại báo cáo, định dạng, sort, phân trang hoặc bộ lọc không hợp lệ |
| 401 | `UNAUTHORIZED_ACCESS` | JWT thiếu, không hợp lệ, hết hạn, phiên không hợp lệ hoặc tài khoản không hoạt động |
| 403 | `FORBIDDEN_OPERATION` | Phiên hợp lệ của tài khoản không có quyền Admin |
| 422 | `SYSTEM_REPORT_EXPORT_LIMIT_EXCEEDED` | Vượt giới hạn hàng hoặc byte |
| 500 | `INTERNAL_SERVER_ERROR` | Lỗi xử lý trước khi response được gửi. Nếu kết nối lỗi sau khi đã commit response, client có thể nhận tệp tải dở |

Lỗi trước khi commit response dùng envelope chuẩn `ApiErrorResponse`.
