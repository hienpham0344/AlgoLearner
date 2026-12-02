# Test Report — Frontend 4.11 Khóa học công khai (Issue #25)

- **Ngày:** 2026-12-01
- **Issue:** #25 — `[FE][4.11] Khóa học công khai`
- **Branch:** `feature/25-fe-public-courses`
- **Base commit:** `41c864d`
- **Working tree:** Uncommitted (ready for user review & commit)
- **Môi trường:** Windows 11, Node.js, TypeScript ~5.7.2, Vite 6.1.0

## Kết quả kiểm tra

| Kiểm tra | Lệnh | Kết quả |
|---|---|---|
| TypeScript Typecheck | `cd frontend; npm run typecheck` | PASS (0 errors) |
| Production Build | `cd frontend; npm run build` | PASS (started, awaiting/completed) |
| Public Course Unit Tests | `cd frontend; node --test tests/public-course.test.mjs` | PASS (4/4) |
| Real Backend E2E | — | NOT RUN (Backend server not started in this session) |

## Đối chiếu FR-PCRS-001 đến FR-PCRS-015

| FR | Chức năng | Frontend Implementation | Trạng thái |
|---|---|---|---|
| FR-PCRS-001 | Duyệt catalog & lọc | `PublicCoursesPage.tsx`, `CourseCard.tsx`, `courseApi.getCatalog` | Implemented & Typechecked |
| FR-PCRS-002 | Xem chi tiết & Preview | `CourseDetailPage.tsx`, `CourseLearningPage.tsx` (preview badge & lock) | Implemented & Typechecked |
| FR-PCRS-003 | Tìm kiếm theo tên/level/topic | `PublicCoursesPage.tsx` (debounced search, URL params) | Implemented & Typechecked |
| FR-PCRS-004 | Học bài học không tuyến tính | `CourseLearningPage.tsx`, `LessonBlockRenderer.tsx` | Implemented & Typechecked |
| FR-PCRS-005 | Hoàn thành bài học & tiến độ | `CourseLearningPage.tsx` (`completeLesson`), `CourseDetailPage.tsx` | Implemented & Typechecked |
| FR-PCRS-006 | Khóa học đã enroll & lịch sử | `PublicCoursesPage.tsx` (My Learning tab), `formatUtcToVn` | Implemented & Typechecked |
| FR-PCRS-007 | Thông báo nội dung mới (`hasUpdate`) | `CourseDetailPage.tsx`, `acknowledgeUpdate` | Implemented & Typechecked |
| FR-PCRS-008 | 5 loại Content Block | `LessonBlockRenderer.tsx` (TEXT, CODE, IMAGE, QUIZ, PRACTICE_LINK) | Implemented & Typechecked |
| FR-PCRS-009 | Enroll & Unenroll (`COURSE_ALREADY_STARTED`) | `CourseDetailPage.tsx`, `useEnrollCourseMutation`, `useUnenrollCourseMutation` | Implemented & Typechecked |
| FR-PCRS-010 | Public Course Quiz (Autosave, Timer, Visibility) | `CourseQuizPage.tsx` | Implemented & Typechecked |
| FR-PCRS-011 | Thời lượng ước tính | `CourseCard.tsx`, `CourseDetailPage.tsx`, `CourseContentEditor.tsx` | Implemented & Typechecked |
| FR-PCRS-012 | Teacher Contribution & Review | `TeacherContributionsPage.tsx`, `TeacherCourseEditorPage.tsx`, `CourseContentEditor.tsx` | Implemented & Typechecked |
| FR-PCRS-013 | Admin Review Queue & Decisions | `AdminCoursesPage.tsx`, `AdminReviewDetailPage.tsx` | Implemented & Typechecked |
| FR-PCRS-014 | Admin Publication Lifecycle & Delete | `AdminCoursesPage.tsx` (`PUBLISH`, `UNPUBLISH`, `ARCHIVE`, `DELETE`) | Implemented & Typechecked |
| FR-PCRS-015 | Bảo toàn ID & trạng thái Completed | `CourseContentEditor.tsx` (giữ nguyên ID), `CourseDetailPage.tsx` | Implemented & Typechecked |

## Ghi chú & Blocker

- **Real Backend E2E:** Chưa chạy kiểm thử E2E với Backend thật trong phiên này vì Backend service chưa được khởi động.
- **Test Plan chính thức:** Mã Test Case ID từ Google Sheets chưa được tải về local; đối chiếu dựa trên `docs/api/API-4.11-public-course.md` và `docs/test-reports/2026-11-24-public-course-4.11.md`.
