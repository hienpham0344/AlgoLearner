import axios from 'axios';
import { apiClient } from '@/services/apiClient';
import type { ApiErrorResponse, ApiResponse, PaginatedData, PageResponse, ValidationError } from '@/types/api';
import type {
  AdminCourseDetail,
  AdminCourseFilters,
  CatalogFilters,
  CatalogItem,
  Contribution,
  ContributionSummary,
  CourseContent,
  CourseDetail,
  CourseLesson,
  CourseProgress,
  CourseSummary,
  CreateCourseRequest,
  EnrollmentHistory,
  PublicationChangeRequest,
  QuizAttempt,
  QuizStatus,
  ReviewRequest,
  ReviewStatus,
  SaveAnswersRequest,
} from './types';

export interface ParsedCourseError {
  status: number | null;
  errorCode: string | null;
  message: string;
  validationErrors: ValidationError[];
}

export function extractCourseError(error: unknown, fallback = 'An unexpected error occurred.'): ParsedCourseError {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    const status = error.response?.status ?? null;
    const data = error.response?.data;
    return {
      status,
      errorCode: data?.errorCode ?? null,
      message: data?.message ?? error.message ?? fallback,
      validationErrors: data?.errors ?? [],
    };
  }
  if (error instanceof Error) {
    return { status: null, errorCode: null, message: error.message || fallback, validationErrors: [] };
  }
  return { status: null, errorCode: null, message: fallback, validationErrors: [] };
}

export const courseApi = {
  // ---- Learner ----
  async getCatalog(
    filters: CatalogFilters = {},
    options?: { signal?: AbortSignal },
  ): Promise<PaginatedData<CatalogItem>> {
    const params: Record<string, string | number> = {};
    if (filters.q?.trim()) params.q = filters.q.trim();
    if (filters.level) params.level = filters.level;
    if (filters.topic?.trim()) params.topic = filters.topic.trim();
    if (filters.page !== undefined) params.page = filters.page;
    if (filters.size !== undefined) params.size = filters.size;
    const res = await apiClient.get<PageResponse<CatalogItem>>('/courses', {
      params,
      signal: options?.signal,
    });
    return res.data.data;
  },

  async getMyEnrollments(page = 0, size = 20): Promise<PaginatedData<EnrollmentHistory>> {
    const res = await apiClient.get<PageResponse<EnrollmentHistory>>('/courses/enrollments/me', {
      params: { page, size },
    });
    return res.data.data;
  },

  async getCourseDetail(courseId: string): Promise<CourseDetail> {
    const res = await apiClient.get<ApiResponse<CourseDetail>>(`/courses/${courseId}`);
    return res.data.data;
  },

  async getLesson(courseId: string, lessonId: string): Promise<CourseLesson> {
    const res = await apiClient.get<ApiResponse<CourseLesson>>(`/courses/${courseId}/lessons/${lessonId}`);
    return res.data.data;
  },

  async enroll(courseId: string): Promise<CourseProgress> {
    const res = await apiClient.post<ApiResponse<CourseProgress>>(`/courses/${courseId}/enrollments`);
    return res.data.data;
  },

  async unenroll(courseId: string): Promise<void> {
    await apiClient.delete(`/courses/${courseId}/enrollments/me`);
  },

  async completeLesson(courseId: string, lessonId: string): Promise<CourseProgress> {
    const res = await apiClient.post<ApiResponse<CourseProgress>>(`/courses/${courseId}/lessons/${lessonId}/completion`);
    return res.data.data;
  },

  async getProgress(courseId: string): Promise<CourseProgress> {
    const res = await apiClient.get<ApiResponse<CourseProgress>>(`/courses/${courseId}/progress`);
    return res.data.data;
  },

  async acknowledgeUpdate(courseId: string): Promise<CourseProgress> {
    const res = await apiClient.post<ApiResponse<CourseProgress>>(`/courses/${courseId}/progress/update-acknowledgement`);
    return res.data.data;
  },

  async getQuizStatus(courseId: string, quizId: string): Promise<QuizStatus> {
    const res = await apiClient.get<ApiResponse<QuizStatus>>(`/courses/${courseId}/quizzes/${quizId}`);
    return res.data.data;
  },

  async startOrResumeQuizAttempt(courseId: string, quizId: string): Promise<QuizAttempt> {
    const res = await apiClient.post<ApiResponse<QuizAttempt>>(`/courses/${courseId}/quizzes/${quizId}/attempts`);
    return res.data.data;
  },

  async saveQuizAnswers(courseId: string, quizId: string, attemptId: string, body: SaveAnswersRequest): Promise<QuizAttempt> {
    const res = await apiClient.put<ApiResponse<QuizAttempt>>(
      `/courses/${courseId}/quizzes/${quizId}/attempts/${attemptId}/answers`,
      body,
    );
    return res.data.data;
  },

  async submitQuizAttempt(courseId: string, quizId: string, attemptId: string, body?: SaveAnswersRequest): Promise<QuizAttempt> {
    const res = await apiClient.post<ApiResponse<QuizAttempt>>(
      `/courses/${courseId}/quizzes/${quizId}/attempts/${attemptId}/submission`,
      body,
    );
    return res.data.data;
  },

  // ---- Teacher Contribution ----
  async createCourse(body: CreateCourseRequest): Promise<CourseSummary> {
    const res = await apiClient.post<ApiResponse<CourseSummary>>('/courses', body);
    return res.data.data;
  },

  async getMyContributions(status?: ReviewStatus | '', page = 0, size = 20): Promise<PaginatedData<ContributionSummary>> {
    const params: Record<string, string | number> = { page, size };
    if (status) params.status = status;
    const res = await apiClient.get<PageResponse<ContributionSummary>>('/courses/contributions', { params });
    return res.data.data;
  },

  async getContribution(courseId: string): Promise<Contribution> {
    const res = await apiClient.get<ApiResponse<Contribution>>(`/courses/${courseId}/contribution`);
    return res.data.data;
  },

  async updateContribution(courseId: string, content: CourseContent): Promise<Contribution> {
    const res = await apiClient.put<ApiResponse<Contribution>>(`/courses/${courseId}/contribution`, content);
    return res.data.data;
  },

  async submitForReview(courseId: string): Promise<ContributionSummary> {
    const res = await apiClient.post<ApiResponse<ContributionSummary>>(`/courses/${courseId}/review-requests`);
    return res.data.data;
  },

  // ---- Admin ----
  async getAdminCourses(filters: AdminCourseFilters = {}): Promise<PaginatedData<CourseSummary>> {
    const params: Record<string, string | number> = {};
    if (filters.status) params.status = filters.status;
    if (filters.q?.trim()) params.q = filters.q.trim();
    if (filters.page !== undefined) params.page = filters.page;
    if (filters.size !== undefined) params.size = filters.size;
    const res = await apiClient.get<PageResponse<CourseSummary>>('/admin/courses', { params });
    return res.data.data;
  },

  async createAdminCourse(content: CourseContent): Promise<AdminCourseDetail> {
    const res = await apiClient.post<ApiResponse<AdminCourseDetail>>('/admin/courses', content);
    return res.data.data;
  },

  async getAdminCourseDetail(courseId: string): Promise<AdminCourseDetail> {
    const res = await apiClient.get<ApiResponse<AdminCourseDetail>>(`/admin/courses/${courseId}`);
    return res.data.data;
  },

  async updateAdminCourseContent(courseId: string, content: CourseContent): Promise<AdminCourseDetail> {
    const res = await apiClient.put<ApiResponse<AdminCourseDetail>>(`/admin/courses/${courseId}/content`, content);
    return res.data.data;
  },

  async getReviewQueue(status?: ReviewStatus | '', page = 0, size = 20): Promise<PaginatedData<ContributionSummary>> {
    const params: Record<string, string | number> = { page, size };
    if (status) params.status = status;
    const res = await apiClient.get<PageResponse<ContributionSummary>>('/admin/courses/reviews', { params });
    return res.data.data;
  },

  async getReviewDetail(revisionId: string): Promise<Contribution> {
    const res = await apiClient.get<ApiResponse<Contribution>>(`/admin/courses/reviews/${revisionId}`);
    return res.data.data;
  },

  async reviewCourse(courseId: string, body: ReviewRequest): Promise<ContributionSummary> {
    const res = await apiClient.post<ApiResponse<ContributionSummary>>(`/admin/courses/${courseId}/reviews`, body);
    return res.data.data;
  },

  async changePublication(courseId: string, body: PublicationChangeRequest): Promise<CourseSummary> {
    const res = await apiClient.post<ApiResponse<CourseSummary>>(`/admin/courses/${courseId}/publication`, body);
    return res.data.data;
  },

  async deleteCourse(courseId: string): Promise<void> {
    await apiClient.delete(`/admin/courses/${courseId}`);
  },
};
