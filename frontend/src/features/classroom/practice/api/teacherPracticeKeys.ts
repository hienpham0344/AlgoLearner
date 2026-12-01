/** Query Key Factory for SRS 4.8 Teacher Classroom Practice */
export const teacherPracticeKeys = {
  all: ['teacher-practice'] as const,
  classList: (classroomId: string, page = 0) =>
    [...teacherPracticeKeys.all, 'list', classroomId, page] as const,
  detail: (classroomId: string, practiceId: string) =>
    [...teacherPracticeKeys.all, 'detail', classroomId, practiceId] as const,
  testcases: (classroomId: string, practiceId: string) =>
    [...teacherPracticeKeys.all, 'testcases', classroomId, practiceId] as const,
  progress: (classroomId: string, practiceId: string, page = 0) =>
    [...teacherPracticeKeys.all, 'progress', classroomId, practiceId, page] as const,
  submissions: (classroomId: string, practiceId: string, studentId?: string | null, page = 0) =>
    [...teacherPracticeKeys.all, 'submissions', classroomId, practiceId, studentId ?? 'ALL', page] as const,
  submissionDetail: (classroomId: string, practiceId: string, submissionId: string) =>
    [...teacherPracticeKeys.all, 'submission', classroomId, practiceId, submissionId] as const,
};

