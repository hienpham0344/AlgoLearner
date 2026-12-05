import { useQuery } from '@tanstack/react-query';
import { courseApi } from '../courseApi';
import { courseKeys } from '../courseKeys';
import type { AdminCourseFilters, CatalogFilters, ReviewStatus } from '../types';

export function useCourseCatalogQuery(filters: CatalogFilters) {
  return useQuery({
    queryKey: courseKeys.catalog(filters),
    queryFn: () => courseApi.getCatalog(filters),
  });
}

export function useMyEnrollmentsQuery(page = 0, size = 20, enabled = true) {
  return useQuery({
    queryKey: [...courseKeys.enrollments(), page, size],
    queryFn: () => courseApi.getMyEnrollments(page, size),
    enabled,
  });
}

export function useCourseDetailQuery(courseId: string | undefined) {
  return useQuery({
    queryKey: courseKeys.detail(courseId ?? ''),
    queryFn: () => courseApi.getCourseDetail(courseId!),
    enabled: Boolean(courseId),
  });
}

export function useCourseLessonQuery(courseId: string | undefined, lessonId: string | undefined) {
  return useQuery({
    queryKey: courseKeys.lesson(courseId ?? '', lessonId ?? ''),
    queryFn: () => courseApi.getLesson(courseId!, lessonId!),
    enabled: Boolean(courseId && lessonId),
  });
}

export function useCourseProgressQuery(courseId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: courseKeys.progress(courseId ?? ''),
    queryFn: () => courseApi.getProgress(courseId!),
    enabled: Boolean(courseId) && enabled,
  });
}

export function useQuizStatusQuery(courseId: string | undefined, quizId: string | undefined) {
  return useQuery({
    queryKey: courseKeys.quizStatus(courseId ?? '', quizId ?? ''),
    queryFn: () => courseApi.getQuizStatus(courseId!, quizId!),
    enabled: Boolean(courseId && quizId),
  });
}

export function useMyContributionsQuery(status?: ReviewStatus | '', page = 0, size = 20) {
  return useQuery({
    queryKey: [...courseKeys.contributions(status), page, size],
    queryFn: () => courseApi.getMyContributions(status, page, size),
  });
}

export function useContributionDetailQuery(courseId: string | undefined) {
  return useQuery({
    queryKey: courseKeys.contribution(courseId ?? ''),
    queryFn: () => courseApi.getContribution(courseId!),
    enabled: Boolean(courseId),
  });
}

export function useAdminCoursesQuery(filters: AdminCourseFilters) {
  return useQuery({
    queryKey: courseKeys.adminCourses(filters),
    queryFn: () => courseApi.getAdminCourses(filters),
  });
}

export function useAdminCourseDetailQuery(courseId: string | undefined) {
  return useQuery({
    queryKey: courseKeys.adminDetail(courseId ?? ''),
    queryFn: () => courseApi.getAdminCourseDetail(courseId!),
    enabled: Boolean(courseId),
  });
}

export function useAdminReviewQueueQuery(status?: ReviewStatus | '', page = 0, size = 20) {
  return useQuery({
    queryKey: [...courseKeys.adminReviews(status), page, size],
    queryFn: () => courseApi.getReviewQueue(status, page, size),
  });
}

export function useAdminReviewDetailQuery(revisionId: string | undefined) {
  return useQuery({
    queryKey: courseKeys.adminReviewDetail(revisionId ?? ''),
    queryFn: () => courseApi.getReviewDetail(revisionId!),
    enabled: Boolean(revisionId),
  });
}
