import { useMutation, useQueryClient } from '@tanstack/react-query';
import { courseApi } from '../courseApi';
import { courseKeys } from '../courseKeys';
import type {
  CourseContent,
  CreateCourseRequest,
  PublicationChangeRequest,
  ReviewRequest,
  SaveAnswersRequest,
} from '../types';

export function useEnrollCourseMutation(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => courseApi.enroll(courseId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courseKeys.detail(courseId) });
      qc.invalidateQueries({ queryKey: courseKeys.catalogs() });
      qc.invalidateQueries({ queryKey: courseKeys.enrollments() });
      qc.invalidateQueries({ queryKey: courseKeys.progress(courseId) });
    },
  });
}

export function useUnenrollCourseMutation(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => courseApi.unenroll(courseId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courseKeys.detail(courseId) });
      qc.invalidateQueries({ queryKey: courseKeys.catalogs() });
      qc.invalidateQueries({ queryKey: courseKeys.enrollments() });
      qc.removeQueries({ queryKey: courseKeys.progress(courseId) });
    },
  });
}

export function useCompleteLessonMutation(courseId: string, lessonId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => courseApi.completeLesson(courseId, lessonId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courseKeys.lesson(courseId, lessonId) });
      qc.invalidateQueries({ queryKey: courseKeys.detail(courseId) });
      qc.invalidateQueries({ queryKey: courseKeys.progress(courseId) });
      qc.invalidateQueries({ queryKey: courseKeys.enrollments() });
    },
  });
}

export function useAcknowledgeUpdateMutation(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => courseApi.acknowledgeUpdate(courseId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courseKeys.detail(courseId) });
      qc.invalidateQueries({ queryKey: courseKeys.progress(courseId) });
      qc.invalidateQueries({ queryKey: courseKeys.enrollments() });
    },
  });
}

export function useStartQuizAttemptMutation(courseId: string, quizId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => courseApi.startOrResumeQuizAttempt(courseId, quizId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courseKeys.quizStatus(courseId, quizId) });
      qc.invalidateQueries({ queryKey: courseKeys.detail(courseId) });
    },
  });
}

export function useSubmitQuizAttemptMutation(courseId: string, quizId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ attemptId, body }: { attemptId: string; body?: SaveAnswersRequest }) =>
      courseApi.submitQuizAttempt(courseId, quizId, attemptId, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courseKeys.quizStatus(courseId, quizId) });
      qc.invalidateQueries({ queryKey: courseKeys.detail(courseId) });
      qc.invalidateQueries({ queryKey: courseKeys.progress(courseId) });
      qc.invalidateQueries({ queryKey: courseKeys.enrollments() });
    },
  });
}

export function useCreateCourseMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateCourseRequest) => courseApi.createCourse(body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courseKeys.all });
    },
  });
}

export function useUpdateContributionMutation(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (content: CourseContent) => courseApi.updateContribution(courseId, content),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courseKeys.contribution(courseId) });
      qc.invalidateQueries({ queryKey: courseKeys.contributions() });
    },
  });
}

export function useSubmitForReviewMutation(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => courseApi.submitForReview(courseId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courseKeys.contribution(courseId) });
      qc.invalidateQueries({ queryKey: courseKeys.contributions() });
      qc.invalidateQueries({ queryKey: courseKeys.adminReviews() });
    },
  });
}

export function useCreateAdminCourseMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (content: CourseContent) => courseApi.createAdminCourse(content),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courseKeys.admin() });
    },
  });
}

export function useUpdateAdminCourseMutation(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (content: CourseContent) => courseApi.updateAdminCourseContent(courseId, content),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courseKeys.adminDetail(courseId) });
      qc.invalidateQueries({ queryKey: courseKeys.admin() });
      qc.invalidateQueries({ queryKey: courseKeys.detail(courseId) });
    },
  });
}

export function useReviewCourseMutation(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ReviewRequest) => courseApi.reviewCourse(courseId, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courseKeys.admin() });
      qc.invalidateQueries({ queryKey: courseKeys.catalogs() });
      qc.invalidateQueries({ queryKey: courseKeys.detail(courseId) });
    },
  });
}

export function useChangePublicationMutation(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: PublicationChangeRequest) => courseApi.changePublication(courseId, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courseKeys.admin() });
      qc.invalidateQueries({ queryKey: courseKeys.catalogs() });
      qc.invalidateQueries({ queryKey: courseKeys.detail(courseId) });
    },
  });
}

export function useDeleteCourseMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (courseId: string) => courseApi.deleteCourse(courseId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: courseKeys.admin() });
    },
  });
}
