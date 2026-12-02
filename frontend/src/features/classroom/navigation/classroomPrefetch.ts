import type { ClassroomSection } from './classroomNavigation';
import type { DemoRole } from '../types';

export type ClassroomLazyKey =
  | 'lessons'
  | 'teacher-assignments'
  | 'student-assignments'
  | 'teacher-quizzes'
  | 'student-quizzes';

const loaderCache = new Map<ClassroomLazyKey, Promise<unknown>>();

function cachedImport<T>(key: ClassroomLazyKey, loader: () => Promise<T>): Promise<T> {
  const existing = loaderCache.get(key) as Promise<T> | undefined;
  if (existing) {
    return existing;
  }
  const pending = loader().catch((error: unknown) => {
    loaderCache.delete(key);
    throw error;
  });
  loaderCache.set(key, pending);
  return pending;
}

export const loadLessonWorkspacePage = () =>
  cachedImport('lessons', () =>
    import('@/features/classroom/lessons/pages/LessonWorkspacePage').then((module) => ({
      default: module.LessonWorkspacePage,
    })),
  );

export const loadTeacherAssignmentsPage = () =>
  cachedImport('teacher-assignments', () =>
    import('@/features/classroom/assignments/pages/TeacherAssignmentsPage').then((module) => ({
      default: module.TeacherAssignmentsPage,
    })),
  );

export const loadStudentAssignmentsPage = () =>
  cachedImport('student-assignments', () =>
    import('@/features/classroom/assignments/pages/StudentAssignmentsPage').then((module) => ({
      default: module.StudentAssignmentsPage,
    })),
  );

export const loadTeacherQuizzesPage = () =>
  cachedImport('teacher-quizzes', () =>
    import('@/features/classroom/quizzes/pages/TeacherQuizzesPage').then((module) => ({
      default: module.TeacherQuizzesPage,
    })),
  );

export const loadStudentQuizzesPage = () =>
  cachedImport('student-quizzes', () =>
    import('@/features/classroom/quizzes/pages/StudentQuizzesPage').then((module) => ({
      default: module.StudentQuizzesPage,
    })),
  );

const sectionLoaders: Partial<Record<DemoRole, Partial<Record<ClassroomSection, () => Promise<unknown>>>>> = {
  TEACHER: {
    lessons: loadLessonWorkspacePage,
    assignments: loadTeacherAssignmentsPage,
    quizzes: loadTeacherQuizzesPage,
  },
  STUDENT: {
    lessons: loadLessonWorkspacePage,
    assignments: loadStudentAssignmentsPage,
    quizzes: loadStudentQuizzesPage,
  },
};

/**
 * Warm the lazy route chunk for a classroom section on explicit user intent
 * (hover, focus, or pointer down). Never called automatically on mount.
 */
export function prefetchClassroomSection(role: DemoRole, section: ClassroomSection): void {
  const loader = sectionLoaders[role]?.[section];
  if (!loader) {
    return;
  }
  void loader().catch(() => {
    // Non-fatal prefetch error; React.lazy handles load failures on actual navigation.
  });
}
