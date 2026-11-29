# Kiểm tra UI với backend thật — 2026-11-29

## Phạm vi

- Dùng Teacher và Student do người dùng cung cấp; không lưu thông tin đăng nhập trong repository hoặc báo cáo.
- Backend Spring Boot đang chạy với Supabase thật. Kiểm tra `/api/v1/status` và header proxy xác nhận `source=backend`.
- Chỉ đăng nhập, đọc API và mở form xem. Test chặn các mutation nghiệp vụ: không tạo/xóa lớp, thay đổi thành viên, gửi lời mời, nộp bài hoặc bắt đầu quiz.
- Do workspace được chỉnh sửa đồng thời, kiểm tra live được chạy thêm trên bản chụp UI cô lập cổng 3002, vẫn proxy trực tiếp backend 8080. Các sửa đổi nằm trong source chính; không dùng fixture để thay dữ liệu trong test live.

## Kết quả xác minh

- Teacher: đăng nhập, dashboard, hồ sơ, danh sách/chi tiết lớp, Overview, roster, mã lớp, Settings và danh sách lesson/assignment/quiz đã qua kiểm tra trình duyệt với API thật. Form tạo lớp được mở để xác nhận có ngày hết hạn, sau đó hủy.
- Student: dashboard, hồ sơ, danh sách/chi tiết lớp, lesson/assignment/quiz và layout mobile đã qua kiểm tra trên backend thật; không xuất hiện các điều khiển quản trị hoặc mã lớp.
- Test live chờ HTTP 200 của từng API trước khi đánh giá UI. Các lượt đầu có lỗi do source đang chỉnh đồng thời và timeout; Teacher và Student được xác minh lại riêng trên bản UI ổn định. Không ghi nhận lỗi JavaScript trong các lượt đạt.
- Các API Teacher gọi trực tiếp cho danh sách lớp, chi tiết lớp, lessons, assignments, quizzes, announcements đều trả HTTP 200; không thay đổi dữ liệu nghiệp vụ.
- 132 unit tests, kiểm tra TypeScript và production build đạt. Build có cảnh báo chunk lớn hơn 500 kB.

## Các điểm lệch đã sửa

- Overview Teacher dùng chung component với demo, gồm metrics, Published/Draft/Archived, New lesson, Teaching & Evaluation Hub và rail nội dung. Không dùng số lượng mẫu khi API thiếu dữ liệu.
- Student có bảng tin của giáo viên như demo; trạng thái loading/error và tổng phân trang lấy từ API thật.
- Admin dùng chung phần chính sách và tóm tắt cấu hình nhập học, giữ chỉ đọc theo quyền API.
- Danh sách rỗng/no-match dùng giao diện demo; form tạo lớp dùng chung, hỗ trợ `codeExpiresAt` và chờ server trước khi đóng.
- Sửa noticeboard bị CSS toàn cục ép thành hàng ngang; bỏ username lặp lại khi API không có tên đầy đủ.

## Giới hạn

- Chưa có tài khoản Admin thật; kiểm tra quyền/giao diện Admin bằng fixture và rà soát mã nguồn, không coi là xác minh Admin với Supabase thật.
- Kiểm tra lớp hiện có của hai tài khoản. Không xác nhận các màn làm quiz, nộp bài, chấm điểm hoặc thao tác ghi trong lượt chỉ đọc này.
- API không cung cấp tên giáo viên/tổng tiến độ ở mọi endpoint, và chỉ trả thành viên đang hoạt động. Những trường thiếu hoặc quyền không được cấp không được thay bằng dữ liệu demo để làm giống ảnh.

Lệnh kiểm tra live và các biến cấu hình nằm trong [quy chuẩn đồng bộ UI](../frontend-ui-parity.md).
