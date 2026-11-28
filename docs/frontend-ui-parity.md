# Đồng bộ giao diện demo và backend

Giao diện demo là chuẩn trình bày. Đổi nguồn dữ liệu không được thay thiết kế của cùng một chức năng. Giữ nguyên API, dữ liệu, phân quyền và các trạng thái loading/error/read-only của backend.

## Thành phần dùng chung

- Danh sách lớp của Teacher, Student, Admin dùng `ClassroomCardView`; `ClassroomCard` chỉ bổ sung dữ liệu prototype cho presenter này. Luồng backend không đọc mock store.
- Chi tiết lớp dùng `ClassroomSummaryCard` và các class giao diện của demo. Teacher có `Class Code & Security`; Admin xem cấu hình nhập học ở chế độ chỉ đọc. Các đường dẫn lesson, assignment, quiz đang hoạt động được giữ nguyên.
- Overview Teacher dùng `ClassroomTeacherOverview` chung: thống kê thật, trạng thái bài học, Teaching & Evaluation Hub, syllabus và noticeboard. Student dùng noticeboard chung. Admin dùng `ClassroomPolicyOverview` và `ClassroomAccessSummary` chung, không suy quyền xóa từ danh sách thành viên đang hoạt động.
- Form tạo lớp dùng `CreateClassroomModal` chung, bao gồm ngày hết hạn mã lớp tùy chọn. Backend chờ thành công trước khi đóng; ngày hết hạn được gửi qua trường `codeExpiresAt` có sẵn, không tạo API mới.
- Roster, yêu cầu tham gia, lời mời và cấu hình mã lớp dùng các panel chung. Nút thêm sinh viên, gửi lời mời, tham gia lớp và xác nhận thao tác giữ cùng thiết kế giữa hai chế độ.
- Dashboard theo vai trò, Auth, Profile/PublicProfile, Notifications, LessonWorkspace, Assignments và Quizzes dùng chung page/component cho hai nguồn. Khác biệt dữ liệu không được tạo nhánh giao diện thứ hai.
- CTA dashboard trống dẫn tới `Join a classroom` ở cả hai nguồn; không đưa liên kết khóa học placeholder vào luồng backend.

## Khác biệt cần giữ do hợp đồng thật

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
```

Các test trình duyệt trên dùng fixture HTTP hoặc prototype local, không ghi vào Supabase thật. Kiểm thử `live-backend.spec.ts` cần cấu hình và tài khoản kiểm thử riêng; không coi fixture là bằng chứng cho toàn bộ nghiệp vụ backend.

## Kiểm tra chỉ đọc trên backend thật

`playwright.live-ui.config.ts` dùng frontend/backend đang chạy, không khởi động mock hoặc tạo dữ liệu. Cấu hình các biến `LIVE_TEACHER_USERNAME` (hoặc `LIVE_TEACHER_EMAIL`), `LIVE_TEACHER_PASSWORD`, `LIVE_STUDENT_EMAIL`, `LIVE_STUDENT_PASSWORD` trong `frontend/.env.live.local` được Git bỏ qua. Admin là tùy chọn qua `LIVE_ADMIN_EMAIL` và `LIVE_ADMIN_PASSWORD`; thiếu tài khoản thì test vai trò đó được bỏ qua rõ ràng.

```bash
npx playwright test --config playwright.live-ui.config.ts
```

Test kiểm tra HTTP 200 của API thật trước khi đánh giá UI, mở dashboard/profile/classroom/lesson/assignment/quiz và chụp desktop/mobile. Chỉ cho phép đăng nhập, làm mới phiên và GET; mọi mutation nghiệp vụ bị chặn. Không nộp bài, bắt đầu quiz, gửi lời mời hay thay đổi lớp học. Các form quản lý chỉ được mở xem rồi đóng. Trace/video tắt để tránh lưu thông tin đăng nhập; ảnh nằm ngoài repo tại `/tmp/algolearner-live-ui-artifacts`.

Có thể dùng `ALGOLEARN_LIVE_CREDENTIALS_FILE` để trỏ tới file tạm quyền `0600` ngoài repo, và `ALGOLEARN_LIVE_UI_URL` để kiểm tra bản UI cô lập vẫn trỏ trực tiếp backend thật khi workspace đang được chỉnh sửa đồng thời.
