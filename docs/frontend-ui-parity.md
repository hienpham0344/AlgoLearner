# Đồng bộ giao diện demo và backend

Giao diện demo là chuẩn trình bày. Đổi nguồn dữ liệu không được thay thiết kế của cùng một chức năng. Giữ nguyên API, dữ liệu, phân quyền và các trạng thái loading/error/read-only của backend.

## Thành phần dùng chung

- Danh sách lớp của Teacher, Student, Admin dùng `ClassroomCardView`; `ClassroomCard` chỉ bổ sung dữ liệu prototype cho presenter này. Luồng backend không đọc mock store.
- Chi tiết lớp dùng **Unified `ClassroomShell` (Option B — 3 cấp giao diện)** và `ClassroomSourceRoute` để thống nhất nguồn dữ liệu kể cả khi mở thẳng URL con:
  - **Cấp 1 (Primary Classroom Tabs & Lists)**: `Overview`, `Class lessons`, `Class assignments`, `Class quizzes`, `Announcements`, `Members & Access` / `Classmates`, `Settings` (Teacher) dùng chung một khung `ClassroomSummaryCard` (full banner) và thanh điều hướng `<nav aria-label="Classroom sections">` (`.classroom-subnav`, liên kết `<Link>` với `aria-current="page"`, badge đếm chỉ hiện khi `status === 'ready'`). Teacher quản lý mã lớp và bảo mật nhập học trong tab `Settings`; các liên kết cũ `?tab=code` và `?tab=security` mở tab `Settings`, còn `?tab=lessons|assignments|quizzes` chuẩn hóa sang route con tương ứng.
  - **Cấp 2 (Item Detail / Create / Edit / Submissions / Results)**: Dùng `ClassroomShell` ở chế độ `level="detail"` với `ClassroomBackBar` thống nhất (không lặp lại banner lớp và thanh tab, bảo toàn `?preview=student`).
  - **Cấp 3 (Focus Mode)**: Workspace làm bài code (`StudentWorkspacePage`) và làm quiz tính giờ (`StudentQuizAttemptPage`) giữ toàn màn hình không classroom chrome.
  - **Classmates & Admin capabilities**: Ở chế độ backend/preview chưa có API roster công khai cho Student, tab `Classmates` vẫn hiển thị trong thanh điều hướng với thông báo chưa khả dụng (không gọi endpoint quản trị, không bịa dữ liệu giả). Admin giữ đúng các section backend hỗ trợ.
- Overview Teacher dùng `ClassroomTeacherOverview` chung: thống kê thật, trạng thái bài học, Teaching & Evaluation Hub, syllabus và noticeboard. Student dùng noticeboard chung. Admin dùng `ClassroomPolicyOverview` và `ClassroomAccessSummary` chung, không suy quyền xóa từ danh sách thành viên đang hoạt động.
- Form tạo lớp dùng `CreateClassroomModal` chung, bao gồm ngày hết hạn mã lớp tùy chọn. Backend chờ thành công trước khi đóng; ngày hết hạn được gửi qua trường `codeExpiresAt` có sẵn, không tạo API mới.
- Roster, yêu cầu tham gia, lời mời và cấu hình mã lớp dùng các panel chung. Nút thêm sinh viên, gửi lời mời, tham gia lớp và xác nhận thao tác giữ cùng thiết kế giữa hai chế độ.
- Dashboard theo vai trò, Auth, Profile/PublicProfile, Notifications, LessonWorkspace, Assignments và Quizzes dùng chung page/component cho hai nguồn. Khác biệt dữ liệu không được tạo nhánh giao diện thứ hai.
- CTA dashboard trống dẫn tới `Join a classroom` ở cả hai nguồn; không đưa liên kết khóa học placeholder vào luồng backend.

## Khác biệt cần giữ do hợp đồng thật

- Trang `/teacher/assignments` quản lý xuyên các lớp do Teacher sở hữu, với hai tab `Assignments` và `Quizzes`. Danh sách lấy đủ trang lớp; bộ lọc lớp, trạng thái, tìm kiếm và phân trang được giữ trên URL. Nút tạo yêu cầu chọn lớp đang hoạt động; Assignment dùng form hiện có, Quiz mở trang soạn của lớp đã chọn. Sau khi tạo Assignment, danh sách chuyển sang lớp đích và bỏ bộ lọc để hiển thị draft mới.
- Danh sách Assignment/Quiz trong lớp nằm trong `ClassroomShell` cấp 1 giữ nguyên banner lớp và thanh `Classroom sections` đầy đủ (không dùng thanh phụ riêng và không tạo link đến Gradebook khi chưa có route). Quiz giữ các trạng thái `DRAFT/PUBLISHED/CLOSED`; `SCHEDULED` chỉ áp dụng cho Assignment. Các lỗi tải phải có đường thử lại, không thay bằng danh sách trống hoặc dữ liệu demo (kể cả khi mock chưa hỗ trợ assessment).

- API danh sách lớp không cung cấp tên giáo viên, tổng thành viên hoặc tiến độ bài học. Không lấy giá trị mẫu hoặc suy diễn số 0 để điền những trường này.
- API thành viên chỉ trả thành viên đang hoạt động; roster backend không có bộ lọc lịch sử `All Records`. Search/filter trên dữ liệu phân trang phải ghi rõ phạm vi trang và giữ các điều khiển phân trang của server.
- Chỉ Teacher chủ lớp có thao tác quản lý thành viên và mã lớp. Student không tải danh sách thành viên hoặc hiển thị mã lớp. Quyền Admin được giữ đúng theo endpoint hiện có, không sao chép quyền mô phỏng của prototype.
- Backend chưa có API liệt kê toàn bộ Student/Teacher cho các form này: nhập username/email hoặc UUID thật; không đưa danh sách tài khoản demo vào form backend.
- Các thao tác lifecycle/security không mô phỏng được vẫn yêu cầu backend. HTTP 401/403/404/5xx không được thay bằng dữ liệu demo.
- Modal gửi request phải khóa thao tác trùng, đợi phản hồi và giữ form mở khi lỗi. Các thao tác remove/archive/delete/leave/regenerate/transfer có bước xác nhận.
- Ngày hết hạn mới được hiểu theo giờ Việt Nam, chuyển ISO-8601 UTC khi gửi; giữ nguyên timestamp có sẵn nếu ngày không được sửa.

## Kiểm tra hồi quy

Chạy từ `frontend`:

```bash
npm run typecheck
node --test --test-concurrency=1 --test-force-exit tests/*.test.mjs
npm run build
npm run test:e2e -- e2e/classroom-ui-parity.spec.ts e2e/account-classroom-integration.spec.ts e2e/backend-source.spec.ts
npm run test:e2e -- e2e/flows.spec.ts -g '4.3'
npm run test:e2e -- e2e/assessment-hub.spec.ts
```

Các test trình duyệt trên dùng fixture HTTP hoặc prototype local, không ghi vào Supabase thật. Kiểm thử `live-backend.spec.ts` cần cấu hình và tài khoản kiểm thử riêng; không coi fixture là bằng chứng cho toàn bộ nghiệp vụ backend.

## Kiểm tra chỉ đọc trên backend thật

`playwright.live-ui.config.ts` dùng frontend/backend đang chạy, không khởi động mock hoặc tạo dữ liệu. Cấu hình các biến `LIVE_TEACHER_USERNAME` (hoặc `LIVE_TEACHER_EMAIL`), `LIVE_TEACHER_PASSWORD`, `LIVE_STUDENT_EMAIL`, `LIVE_STUDENT_PASSWORD` trong `frontend/.env.live.local` được Git bỏ qua. Admin là tùy chọn qua `LIVE_ADMIN_EMAIL` và `LIVE_ADMIN_PASSWORD`; thiếu tài khoản thì test vai trò đó được bỏ qua rõ ràng.

```bash
npx playwright test --config playwright.live-ui.config.ts
```

Test kiểm tra HTTP 200 của API thật trước khi đánh giá UI, mở dashboard/profile/classroom/lesson/assignment/quiz và chụp desktop/mobile. Chỉ cho phép đăng nhập, làm mới phiên và GET; mọi mutation nghiệp vụ bị chặn. Không nộp bài, bắt đầu quiz, gửi lời mời hay thay đổi lớp học. Các form quản lý chỉ được mở xem rồi đóng. Trace/video tắt để tránh lưu thông tin đăng nhập; ảnh nằm ngoài repo tại `/tmp/algolearner-live-ui-artifacts`.

Có thể dùng `ALGOLEARN_LIVE_CREDENTIALS_FILE` để trỏ tới file tạm quyền `0600` ngoài repo, và `ALGOLEARN_LIVE_UI_URL` để kiểm tra bản UI cô lập vẫn trỏ trực tiếp backend thật khi workspace đang được chỉnh sửa đồng thời.

Classroom settings use the shared **Class access** panel in backend and demo views: a dark class-code strip, one status line, and flat enrollment/date/switch rows. **Save changes** applies the join configuration; archived classes remain read-only and code regeneration still requires confirmation.

Notifications use distinct unread dots, background and title weight, with a visible Read state after reading. Student classroom lists, the bell and the notifications page share a recipient-scoped paginated feed (30-second freshness); marking read updates optimistically and rolls back only the failed item. The bell preloads the feed, reuses cached rows and stays within the viewport. Teacher notifications retain the existing dashboard-preview API because the dedicated notification endpoint is Student-only.
