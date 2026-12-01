export const gradebookKeys = {
  all: ['gradebook'] as const,
  classroom: (classId: string) => [...gradebookKeys.all, classId] as const,
  roster: (classId: string, page: number, search: string) =>
    [...gradebookKeys.classroom(classId), 'roster', page, search] as const,
  summary: (classId: string) => [...gradebookKeys.classroom(classId), 'summary'] as const,
  student: (classId: string, studentId: string) => [...gradebookKeys.classroom(classId), 'student', studentId] as const,
  scheme: (classId: string) => [...gradebookKeys.classroom(classId), 'scheme'] as const,
  submissions: (classId: string, sourceType: string, sourceId: string, studentId: string, page: number) =>
    [...gradebookKeys.classroom(classId), 'submissions', sourceType, sourceId, studentId, page] as const,
};
