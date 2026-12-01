# Frontend loading

- `ComponentLoading`: ba chấm nhỏ và tối đa một dòng ngắn (mặc định `Loading…`), không có description. Chỉ dùng làm fallback khi module/component chưa sẵn sàng, không thay skeleton dữ liệu. Tắt animation khi `prefers-reduced-motion`.
- `LoadingScreen`: chỉ thông báo cho screen reader ở mọi variant; không còn thanh chạy hoặc chữ chờ ở giữa màn hình. Placeholder hiển thị do từng trang dựng trong bố cục thật.
- Khôi phục phiên ở `/profile` và `/account/security` dùng `ProfileSessionSkeleton`, chung `ProfilePageFrame` và `ProfileSkeleton` với trang thật. Giữ đúng tab đang mở; chưa truy vấn hồ sơ/thiết bị hoặc hiển thị dữ liệu cache trước khi xác minh phiên.
- `ProfileSkeleton`: dùng chung `ProfileFolderFrame`, tiêu đề từng tab và `LiveProfilePreview` với nội dung thật. Nhãn, nút và ô nhập giữ nguyên vị trí; skeleton chỉ thay dữ liệu bên trong, các điều khiển bị vô hiệu hóa khi chờ.
- `ClassroomCardSkeleton`: dùng chung khung card thật. Tiêu đề, toolbar, nhãn thống kê và grid được giữ khi đang tải; chỉ giá trị và nội dung card chờ dữ liệu.
- Dashboard Student, Teacher và Admin dùng chính markup trang thật trong lúc chờ API: giữ tiêu đề, nhãn, cột và khung hero; chỉ thay text/số liệu bằng skeleton trong cùng line box. Không dùng khung `DashboardSkeleton` chung để đoán bố cục. Các loading mới tắt chuyển động khi người dùng bật `prefers-reduced-motion`.

## Phạm vi áp dụng

- Lớp học: summary, số thành viên tải riêng, bài học/thông báo tổng quan, bài tập/quiz nhúng, thành viên, yêu cầu tham gia và lời mời. Header, tìm kiếm và điều hướng giữ nguyên.
- Bài học: curriculum, nội dung đọc, thanh tiến độ/outline và bảng tiến độ sinh viên.
- Bài tập: danh sách, hub giáo viên, chi tiết, bảng bài nộp, lịch sử nộp và khung assessment.
- Quiz: danh sách, chi tiết/briefing, editor, bảng kết quả, lịch sử chấm/attempt và khung làm bài.
- Tài khoản: cả bốn tab hồ sơ, danh sách phiên đăng nhập, hồ sơ công khai và danh sách quản trị tài khoản. Các hành động phụ thuộc dữ liệu bị khóa trong lúc chờ.
- Trang `/notifications`: giữ từng hàng thông báo tại vị trí nội dung; không hiện trạng thái rỗng trong lúc tải.

Chỉ thay giá trị dữ liệu; không tạo record/attempt/question giả. Khung làm bài pending không khởi chạy timer hay autosave giả. Các gate xác thực và kiểm tra quyền vẫn chờ xác minh trước khi mount nội dung. Nhóm trang bài học, bài tập và quiz dùng `React.lazy`; `Suspense` nằm sau gate xác thực/quyền, key theo pathname để hiện `ComponentLoading` thay vì giữ nội dung route trước. Khi module sẵn sàng, component thật dựng khung và skeleton cho API còn chờ. Không thêm thời gian chờ giả. Hồ sơ và dashboard giữ import trực tiếp cùng loading hiện có. Các trang placeholder chưa có API không thêm loading giả. Dropdown thông báo giữ hành vi hiện có.

`LoadingValue` giữ nguyên font line box của dữ liệu; đặt trong heading, badge hoặc ô bảng thật. Khi một vùng có CSS riêng, dùng cùng wrapper và khoảng cách của trạng thái đã tải. Không thay cả trang bằng một skeleton danh sách chung.

Chạy frontend bằng `npm run dev`, mở `/preview/loading` để xem skeleton hồ sơ, danh sách và ba chấm chờ component. Chạy `node --test tests/loading-states.test.mjs` trong `frontend` để kiểm tra markup của component.

Kiểm thử vị trí trước/sau khi API trả dữ liệu: từ `frontend`, chạy `npm run test:e2e -- e2e/loading.spec.ts e2e/classroom-loading.spec.ts e2e/lesson-loading.spec.ts e2e/account-loading.spec.ts e2e/assignment-loading.spec.ts e2e/quiz-loading.spec.ts`. Fixture chủ động giữ request pending để đo cùng data slot với sai số tối đa 1px, không làm chậm ứng dụng thật.

Kiểm thử điều hướng lần đầu và auth/role guard: `npm run test:e2e -- e2e/route-loading.spec.ts`.

Kiểm thử khôi phục phiên chậm, bốn tab hồ sơ, vị trí khung xuyên suốt hai bước tải và phiên hết hạn: `npm run test:e2e -- e2e/session-loading.spec.ts`.

Kiểm thử dashboard trên desktop/mobile: `npm run test:e2e -- e2e/dashboard-loading-position.spec.ts`. Đo trực tiếp thanh skeleton hiển thị với text Range sau khi API trả về; kiểm tra vị trí bắt đầu dòng và tâm dọc trong cùng component, thay vì chỉ so khung bao ngoài. Số hàng chưa biết trước có thể đổi chiều cao danh sách; kiểm thử sidebar xếp dưới danh sách trên mobile đo slot tương đối trong khối thống kê.

Căn text dùng chung cho hồ sơ, lớp học, bài học, bài tập và quiz: thanh nằm giữa line box kế thừa font hiện tại; ô nhập dùng đúng border/padding của text thật. Giữ avatar/image skeleton riêng theo kích thước ảnh. Các E2E loading so trực tiếp thanh hiển thị với text Range, không chỉ so wrapper.
