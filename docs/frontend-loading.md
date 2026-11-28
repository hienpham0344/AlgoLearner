# Frontend loading

- `LoadingScreen variant="page"`: thanh mảnh khi chưa có skeleton khớp bố cục; không tạo khung danh sách giả dùng chung.
- `LoadingScreen variant="page" appearance="line"`: thanh chạy 2px cho chuyển route hoặc kết nối workspace.
- `variant="fullscreen"`: thanh chạy mảnh cho khởi tạo phiên; `variant="inline"`: thanh chạy gọn trong panel.
- `ProfileSkeleton`: dùng chung `ProfileFolderFrame`, tiêu đề từng tab và `LiveProfilePreview` với nội dung thật. Nhãn, nút và ô nhập giữ nguyên vị trí; skeleton chỉ thay dữ liệu bên trong, các điều khiển bị vô hiệu hóa khi chờ.
- `ClassroomCardSkeleton`: dùng chung khung card thật. Tiêu đề, toolbar, nhãn thống kê và grid được giữ khi đang tải; chỉ giá trị và nội dung card chờ dữ liệu.
- `DashboardSkeleton` giữ nguyên. Các loading mới tắt chuyển động khi người dùng bật `prefers-reduced-motion`.

## Phạm vi áp dụng

- Lớp học: summary, số thành viên tải riêng, bài học/thông báo tổng quan, bài tập/quiz nhúng, thành viên, yêu cầu tham gia và lời mời. Header, tìm kiếm và điều hướng giữ nguyên.
- Bài học: curriculum, nội dung đọc, thanh tiến độ/outline và bảng tiến độ sinh viên.
- Bài tập: danh sách, hub giáo viên, chi tiết, bảng bài nộp, lịch sử nộp và khung assessment.
- Quiz: danh sách, chi tiết/briefing, editor, bảng kết quả, lịch sử chấm/attempt và khung làm bài.
- Tài khoản: cả bốn tab hồ sơ, danh sách phiên đăng nhập, hồ sơ công khai và danh sách quản trị tài khoản. Các hành động phụ thuộc dữ liệu bị khóa trong lúc chờ.
- Trang `/notifications`: giữ từng hàng thông báo tại vị trí nội dung; không hiện trạng thái rỗng trong lúc tải.

Chỉ thay giá trị dữ liệu; không tạo record/attempt/question giả. Khung làm bài pending không khởi chạy timer hay autosave giả. Các gate xác thực, kiểm tra quyền và tải mã route vẫn dùng thanh mảnh khi chưa xác định được nội dung. Các trang placeholder chưa có API không thêm loading giả. Dashboard và dropdown thông báo dùng trên dashboard giữ nguyên.

`LoadingValue` giữ nguyên font line box của dữ liệu; đặt trong heading, badge hoặc ô bảng thật. Khi một vùng có CSS riêng, dùng cùng wrapper và khoảng cách của trạng thái đã tải. Không thay cả trang bằng một skeleton danh sách chung.

Chạy frontend bằng `npm run dev`, mở `/preview/loading` để xem các mẫu và fullscreen. Chạy `node --test tests/loading-states.test.mjs` trong `frontend` để kiểm tra markup của component.

Kiểm thử vị trí trước/sau khi API trả dữ liệu: từ `frontend`, chạy `npm run test:e2e -- e2e/loading.spec.ts e2e/classroom-loading.spec.ts e2e/lesson-loading.spec.ts e2e/account-loading.spec.ts e2e/assignment-loading.spec.ts e2e/quiz-loading.spec.ts`. Fixture chủ động giữ request pending để đo cùng data slot với sai số tối đa 1px, không làm chậm ứng dụng thật.
