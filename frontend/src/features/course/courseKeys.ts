import type { AdminCourseFilters, CatalogFilters, ReviewStatus } from './types';

export const courseKeys = {
  all: ['courses'] as const,
  catalogs: () => [...courseKeys.all, 'catalog'] as const,
  catalog: (filters: CatalogFilters) => [...courseKeys.catalogs(), filters] as const,
  enrollments: () => [...courseKeys.all, 'enrollments'] as const,
  details: () => [...courseKeys.all, 'detail'] as const,
  detail: (courseId: string) => [...courseKeys.details(), courseId] as const,
  lessons: (courseId: string) => [...courseKeys.detail(courseId), 'lessons'] as const,
  lesson: (courseId: string, lessonId: string) => [...courseKeys.lessons(courseId), lessonId] as const,
  progress: (courseId: string) => [...courseKeys.detail(courseId), 'progress'] as const,
  quizzes: (courseId: string) => [...courseKeys.detail(courseId), 'quizzes'] as const,
  quizStatus: (courseId: string, quizId: string) => [...courseKeys.quizzes(courseId), quizId] as const,
  contributions: (status?: ReviewStatus | '') => [...courseKeys.all, 'contributions', status ?? 'ALL'] as const,
  contribution: (courseId: string) => [...courseKeys.all, 'contribution', courseId] as const,
  admin: () => [...courseKeys.all, 'admin'] as const,
  adminCourses: (filters: AdminCourseFilters) => [...courseKeys.admin(), 'list', filters] as const,
  adminDetail: (courseId: string) => [...courseKeys.admin(), 'detail', courseId] as const,
  adminReviews: (status?: ReviewStatus | '') => [...courseKeys.admin(), 'reviews', status ?? 'ALL'] as const,
  adminReviewDetail: (revisionId: string) => [...courseKeys.admin(), 'review', revisionId] as const,
};
