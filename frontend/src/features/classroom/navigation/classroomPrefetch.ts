import type { ComponentType } from 'react';
import type { ClassroomSection } from './classroomNavigation';
import type { DemoRole } from '../types';

export type ClassroomLazyKey =
  | 'lessons'
  | 'teacher-assignments'
  | 'student-assignments'
  | 'teacher-quizzes'
  | 'student-quizzes'
  | 'teacher-practice'
  | 'student-practice';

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

export const loadTeacherPracticeLibraryPage = () =>
  cachedImport('teacher-practice', () =>
    import('@/features/classroom/practice/pages/TeacherPracticeLibraryPage').then((module) => ({
      default: module.TeacherPracticeLibraryPage,
    })),
  );

type PracticeStudioImporter = () => Promise<{ default: ComponentType }>;

let practiceStudioImporter: PracticeStudioImporter | null = null;

/**
 * Registers the Vite-chunked PracticeStudioPage dynamic importer from App.tsx so
 * ClassroomNavigation/esbuild unit bundles do not pull Monaco worker assets into Node tests.
 */
export function registerPracticeStudioLoader(importer: PracticeStudioImporter): void {
  practiceStudioImporter = importer;
}

export const loadPracticeStudioPage = (): Promise<{ default: ComponentType }> => {
  if (!practiceStudioImporter) {
    return Promise.reject(new Error('PracticeStudioPage loader has not been registered.'));
  }
  return cachedImport('student-practice', practiceStudioImporter);
};

const sectionLoaders: Partial<Record<DemoRole, Partial<Record<ClassroomSection, () => Promise<unknown>>>>> = {
  TEACHER: {
    lessons: loadLessonWorkspacePage,
    assignments: loadTeacherAssignmentsPage,
    quizzes: loadTeacherQuizzesPage,
    practice: loadTeacherPracticeLibraryPage,
  },
  STUDENT: {
    lessons: loadLessonWorkspacePage,
    assignments: loadStudentAssignmentsPage,
    quizzes: loadStudentQuizzesPage,
    practice: loadPracticeStudioPage,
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
