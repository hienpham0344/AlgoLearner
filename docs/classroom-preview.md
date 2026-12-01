# Classroom student preview

Teachers can select **Preview as student** on the classroom shell header or on a saved lesson, assignment, or quiz detail page, including drafts. **Exit preview** strips `preview=student` and returns to management at the current pathname. The URL uses `?preview=student`; existing teacher ownership checks and API authorization still apply.

- **Cross-section navigation**: Switching between Overview, Class lessons, Class assignments, Class quizzes, Announcements, and Classmates preserves `?preview=student`, renders the student presentation (with a single `StudentPreviewBanner`), and keeps teacher management routes (`create`, `edit`, `submissions`, `results`) redirected back to the previewed item or list.
- **Lessons**: Show student content and materials, hide management and student progress, and simulate manual completion without saving completion or reading progress. Linked assignments and quizzes open in preview too.
- **Assignments**: Show the student briefing and allow temporary objective, essay, file, and code answers. Selected files remain local; code execution is disabled. The timer and Finish preview end the rehearsal without submitting.
- **Quizzes**: Support temporary answers, question navigation, review flags, configured shuffling, countdown expiry, and restart. Correct answers and explanations are hidden.

Preview uses saved teacher content. It bypasses publication, schedule, deadline, and attempt limits for rehearsal, without changing those settings. Answers and selected files disappear on exit or reload; previews never create student attempts, autosaved drafts, submissions, or grades. Unsaved editor changes must be saved before previewing. Student and Admin accounts cannot activate teacher preview.
