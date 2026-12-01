export const gradebookKeys = {
  all: ['gradebook'] as const,
  classroom: (classId: string) => [...gradebookKeys.all, classId] as const,
  roster: (classId: string, page: number, search: string) =>
    [...gradebookKeys.classroom(classId), 'roster', page, search] as const,
  summary: (classId: string) => [...gradebookKeys.classroom(classId), 'summary'] as const,
  student: (classId: string, studentId: string) =>
    [...gradebookKeys.classroom(classId), 'student', studentId] as const,
  scheme: (classId: string) => [...gradebookKeys.classroom(classId), 'scheme'] as const,
  submissions: (
    classId: string,
    sourceType: string,
    sourceId: string,
    studentId: string,
    page: number,
  ) =>
    [...gradebookKeys.classroom(classId), 'submissions', sourceType, sourceId, studentId, page] as const,
  me: (classId: string) => [...gradebookKeys.classroom(classId), 'me'] as const,
  visibility: (classId: string) => [...gradebookKeys.classroom(classId), 'visibility'] as const,
  history: (classId: string, page: number, size: number) =>
    [...gradebookKeys.classroom(classId), 'history', page, size] as const,
  overrideAudit: (classId: string, sourceType: string, sourceId: string, subjectId: string) =>
    [...gradebookKeys.classroom(classId), 'override-audit', sourceType, sourceId, subjectId] as const,
};

