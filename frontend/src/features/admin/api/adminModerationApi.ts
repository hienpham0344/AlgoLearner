import { isAxiosError } from 'axios';
import { apiClient } from '@/services/apiClient';
import type { ApiErrorResponse, ApiResponse, PageResponse, PaginatedData } from '@/types/api';
import type {
  AdminProblemDifficulty,
  ProblemReportStatus,
  PublicationStatus,
  ReviewDecision,
  ReviewStatus,
  UnpublishPolicy,
} from '../types/admin';

// ---- Backend Course DTOs (CourseDtos.java) ----

export type BackendCourseLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
export type BackendCoursePublication = 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';
export type BackendCourseUnpublishPolicy = 'ENROLLED_CONTINUE' | 'LOCK_ALL';
export type BackendCourseReviewStatus = 'DRAFT' | ReviewStatus;
export type BackendReviewDecision = 'APPROVE' | 'CHANGES_REQUESTED' | 'REJECT';
export type BackendCoursePublicationAction = 'PUBLISH' | 'UNPUBLISH' | 'ARCHIVE';
export type BackendCourseBlockType = 'TEXT' | 'CODE' | 'IMAGE' | 'QUIZ' | 'PRACTICE_LINK';

export interface BackendCourseBlock {
  type: BackendCourseBlockType;
  text: string | null;
  code: string | null;
  language: string | null;
  imageUrl: string | null;
  alt: string | null;
  problemId: string | null;
  quizId: string | null;
}

export interface BackendCourseLessonContent {
  id: string | null;
  title: string;
  estimatedMinutes: number | null;
  prerequisiteNote: string | null;
  preview: boolean;
  blocks: BackendCourseBlock[];
}

export interface BackendCourseOptionContent {
  id: string | null;
  text: string;
  correct: boolean;
}

export interface BackendCourseQuestionContent {
  id: string | null;
  prompt: string;
  type: 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE' | 'TRUE_FALSE';
  points: number;
  explanation: string | null;
  options: BackendCourseOptionContent[];
}

export interface BackendCourseQuizContent {
  id: string | null;
  lessonId: string | null;
  title: string;
  mandatory: boolean;
  completionRule: 'SUBMIT' | 'PASSING_SCORE';
  passingScore: number | null;
  maxAttempts: number | null;
  timeLimitSeconds: number | null;
  answerVisibility: 'NEVER' | 'AFTER_SUBMIT' | 'AFTER_PASSED';
  questions: BackendCourseQuestionContent[];
}

export interface BackendCourseContent {
  title: string;
  description: string | null;
  level: BackendCourseLevel | null;
  topic: string | null;
  estimatedMinutes: number | null;
  lessons: BackendCourseLessonContent[];
  quizzes: BackendCourseQuizContent[];
}

export interface BackendCourseSummary {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  description: string | null;
  level: BackendCourseLevel | null;
  topic: string | null;
  estimatedMinutes: number | null;
  status: BackendCoursePublication;
  unpublishPolicy: BackendCourseUnpublishPolicy | null;
  lessonCount: number;
  quizCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BackendCourseContributionSummary {
  revisionId: string;
  courseId: string;
  authorId: string;
  authorName: string;
  revisionNo: number;
  title: string;
  status: BackendCourseReviewStatus;
  reason: string | null;
  publicationStatus: BackendCoursePublication;
  lessonCount?: number | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  updatedAt: string;
}

export interface BackendCourseContribution {
  summary: BackendCourseContributionSummary;
  content: BackendCourseContent;
}

export interface BackendCourseAdminDetail {
  course: BackendCourseSummary;
  content: BackendCourseContent;
  openContribution: BackendCourseContributionSummary | null;
  enrollmentCount: number;
}

export interface ListAdminCoursesParams {
  status?: PublicationStatus;
  q?: string;
  page?: number;
  size?: number;
}

export interface ListAdminCourseReviewsParams {
  status?: BackendCourseReviewStatus;
  page?: number;
  size?: number;
}

export interface ReviewCourseRequestInput {
  decision: ReviewDecision;
  reason?: string | null;
  publish: boolean;
}

export interface ChangeCoursePublicationInput {
  action: BackendCoursePublicationAction;
  unpublishPolicy?: UnpublishPolicy | null;
  reason?: string | null;
}

// ---- Backend Problem & Report DTOs (ProblemService.java, ProblemDtos.java, PublicProblemCatalog.java) ----

export type BackendProblemLanguage = 'JAVA' | 'PYTHON';
export type BackendProblemFeedback = 'PASS_FAIL' | 'TESTCASE_STATUS' | 'FULL_DETAILS';
export type BackendProblemPublicationTarget = 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';
export type BackendProblemPublicationStatus = 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';
export type BackendProblemReviewStatus = 'DRAFT' | ReviewStatus;
export type BackendProblemAdminScope = 'PENDING_REVIEW' | 'ALL';

export interface BackendProblemLimits {
  compileSeconds: number;
  runtimeMillis: number;
  outputBytes: number;
}

export interface BackendProblemTestCaseSnapshot {
  input: string;
  expectedOutput: string;
  sample: boolean;
  allowDetails: boolean;
}

export interface BackendProblemContentSnapshot {
  revisionId: string;
  title: string;
  statement: string;
  languages: BackendProblemLanguage[];
  testCases: BackendProblemTestCaseSnapshot[];
  limits: BackendProblemLimits;
  feedback: BackendProblemFeedback;
  difficulty: AdminProblemDifficulty;
  tags: string[];
  editorial: string | null;
}

/** Exact payload shape for PUT /admin/problems/{id}/content (ProblemService.Content — strictly omits revisionId). */
export interface BackendProblemContentPayload {
  title: string;
  statement: string;
  languages: BackendProblemLanguage[];
  testCases: BackendProblemTestCaseSnapshot[];
  limits: BackendProblemLimits;
  feedback: BackendProblemFeedback;
  difficulty: AdminProblemDifficulty;
  tags: string[];
  editorial: string | null;
}

export interface BackendProblemAdminSummary {
  id: string;
  title: string;
  status: BackendProblemReviewStatus;
  publicationStatus: BackendProblemPublicationStatus;
  reviewStatus: BackendProblemReviewStatus;
  reviewReason: string | null;
  difficulty: AdminProblemDifficulty;
  tags: string[];
  languages: BackendProblemLanguage[];
  authorUsername: string | null;
  submissionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface BackendProblemContribution {
  id: string;
  status: BackendProblemReviewStatus;
  reviewReason: string | null;
  content: BackendProblemContentSnapshot;
  publicationStatus: BackendProblemPublicationStatus;
}

export interface ListAdminProblemsParams {
  scope?: BackendProblemAdminScope;
  status?: BackendProblemPublicationStatus;
  reviewStatus?: BackendProblemReviewStatus;
  q?: string;
  page?: number;
  size?: number;
}

export interface ReviewProblemRequestInput {
  decision: ReviewDecision;
  reason?: string | null;
  publish: boolean;
}

export type BackendProblemReportReason =
  | 'WRONG_TEST_CASE'
  | 'INCORRECT_DESCRIPTION'
  | 'INCORRECT_EDITORIAL'
  | 'INAPPROPRIATE_CONTENT'
  | 'OTHER';

export interface BackendProblemReport {
  id: string;
  problemId: string;
  problemTitle: string | null;
  reporterId: string;
  reporterUsername: string | null;
  reason: BackendProblemReportReason;
  description: string;
  status: ProblemReportStatus;
  hasImage: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ListAdminReportsParams {
  page?: number;
  size?: number;
}

// ---- Strict Enum Mappers ----

export function mapReviewDecisionToBackend(decision: ReviewDecision): BackendReviewDecision {
  switch (decision) {
    case 'APPROVED':
      return 'APPROVE';
    case 'REJECTED':
      return 'REJECT';
    case 'CHANGES_REQUESTED':
      return 'CHANGES_REQUESTED';
  }
}

export function mapUnpublishPolicyToBackend(policy: UnpublishPolicy): BackendCourseUnpublishPolicy {
  switch (policy) {
    case 'KEEP_ENROLLED_ACCESS':
      return 'ENROLLED_CONTINUE';
    case 'HIDE_FOR_ALL':
      return 'LOCK_ALL';
  }
}

export function mapUnpublishPolicyFromBackend(
  policy: BackendCourseUnpublishPolicy | null | undefined,
): UnpublishPolicy | null {
  if (policy === 'ENROLLED_CONTINUE') return 'KEEP_ENROLLED_ACCESS';
  if (policy === 'LOCK_ALL') return 'HIDE_FOR_ALL';
  return null;
}

export function formatBackendReportReason(reason: string): string {
  switch (reason) {
    case 'WRONG_TEST_CASE':
      return 'Wrong Test Case';
    case 'INCORRECT_DESCRIPTION':
      return 'Incorrect Description';
    case 'INCORRECT_EDITORIAL':
      return 'Incorrect Editorial';
    case 'INAPPROPRIATE_CONTENT':
      return 'Inappropriate Content';
    case 'OTHER':
      return 'Other';
    default:
      return reason;
  }
}

export function countLinkedProblemsInCourseContent(content: BackendCourseContent | null | undefined): number {
  if (!content) return 0;
  const linkedIds = new Set<string>();
  for (const lesson of content.lessons) {
    for (const block of lesson.blocks) {
      if (block.type === 'PRACTICE_LINK' && block.problemId) {
        linkedIds.add(block.problemId);
      }
    }
  }
  return linkedIds.size;
}

// ---- Pagination & Error Helpers ----

export function resolvePaginationBounds(pagination: PaginatedData<unknown>['pagination']): {
  isFirst: boolean;
  isLast: boolean;
} {
  const isFirst =
    typeof pagination.isFirst === 'boolean' ? pagination.isFirst : pagination.page <= 0;
  const isLast =
    typeof pagination.isLast === 'boolean'
      ? pagination.isLast
      : pagination.totalPages <= 0 || pagination.page + 1 >= pagination.totalPages;
  return { isFirst, isLast };
}

export function getModerationApiErrorMessage(error: unknown, fallback: string): string {
  if (!isAxiosError<ApiErrorResponse>(error)) {
    return error instanceof Error && error.message ? error.message : fallback;
  }

  const data = error.response?.data;
  const status = error.response?.status;
  const errorCode = data && typeof data === 'object' && 'errorCode' in data ? data.errorCode : undefined;
  const serverMessage = data && typeof data === 'object' && 'message' in data ? data.message : undefined;
  const validationErrors = data && typeof data === 'object' && 'errors' in data ? data.errors : undefined;

  switch (errorCode) {
    case 'COURSE_HAS_LEARNING_DATA':
      return 'Delete conflict (409 COURSE_HAS_LEARNING_DATA): Courses with active learner enrollments cannot be deleted. Use Unpublish or Archive instead.';
    case 'COURSE_EMPTY':
      return 'Cannot publish course (422 COURSE_EMPTY): A public course must contain at least one lesson before publication.';
    case 'COURSE_STATE_CONFLICT':
      return `Course state conflict (409): ${serverMessage || 'This action is not allowed in the current course status.'}`;
    case 'PROBLEM_ARCHIVE_REQUIRED':
      return 'Delete conflict (409 PROBLEM_ARCHIVE_REQUIRED): This problem is referenced by submissions, reports, saved items, or course blocks. Archive it instead.';
    case 'PROBLEM_NOT_EDITABLE':
      return 'Edit blocked (409 PROBLEM_NOT_EDITABLE): Problems cannot be edited while Pending Review or Archived.';
    case 'PROBLEM_STATE_CONFLICT':
      return `Problem state conflict (409): ${serverMessage || 'This publication transition is not allowed in the current problem state.'}`;
    case 'INVALID_REPORT_TRANSITION':
      return 'Invalid report transition (409 INVALID_REPORT_TRANSITION): Resolved and Rejected reports are terminal, and reports cannot be moved back to OPEN.';
    default:
      break;
  }

  if (Array.isArray(validationErrors) && validationErrors.length > 0) {
    const first = validationErrors[0];
    if (first?.message) {
      return first.field ? `${first.field}: ${first.message}` : first.message;
    }
  }

  if (typeof serverMessage === 'string' && serverMessage.trim().length > 0) {
    return status ? `${serverMessage} (HTTP ${status})` : serverMessage;
  }

  if (status === 403) {
    return 'Access denied (HTTP 403): Admin privileges are required for this operation.';
  }
  if (status === 404) {
    return 'Requested moderation item was not found (HTTP 404).';
  }

  return fallback;
}

// ---- TanStack Query v5 Key Factory ----

export const adminModerationKeys = {
  all: ['admin', 'moderation'] as const,
  courses: (params?: ListAdminCoursesParams) =>
    [...adminModerationKeys.all, 'courses', params ?? {}] as const,
  courseDetail: (courseId: string) =>
    [...adminModerationKeys.all, 'course-detail', courseId] as const,
  courseRevision: (revisionId: string) =>
    [...adminModerationKeys.all, 'course-revision', revisionId] as const,
  courseReviews: (params?: ListAdminCourseReviewsParams) =>
    [...adminModerationKeys.all, 'course-reviews', params ?? {}] as const,
  problems: (params?: ListAdminProblemsParams) =>
    [...adminModerationKeys.all, 'problems', params ?? {}] as const,
  problemDetail: (problemId: string) =>
    [...adminModerationKeys.all, 'problem-detail', problemId] as const,
  reports: (params?: ListAdminReportsParams) =>
    [...adminModerationKeys.all, 'reports', params ?? {}] as const,
};

// ---- Strict Payload Builders (Zero Unknown Keys, Strict Integer Bounds) ----

function buildCourseReviewBody(input: ReviewCourseRequestInput): {
  decision: BackendReviewDecision;
  reason: string | null;
  publish: boolean;
} {
  const trimmed = input.reason?.trim() ?? '';
  return {
    decision: mapReviewDecisionToBackend(input.decision),
    reason: trimmed.length > 0 ? trimmed : null,
    publish: Boolean(input.publish),
  };
}

function buildCoursePublicationBody(input: ChangeCoursePublicationInput): {
  action: BackendCoursePublicationAction;
  unpublishPolicy?: BackendCourseUnpublishPolicy;
  reason: string | null;
} {
  const trimmed = input.reason?.trim() ?? '';
  if (input.action === 'UNPUBLISH') {
    if (!input.unpublishPolicy) {
      throw new Error('Select an Unpublish Policy before unpublishing this course.');
    }
    return {
      action: input.action,
      unpublishPolicy: mapUnpublishPolicyToBackend(input.unpublishPolicy),
      reason: trimmed.length > 0 ? trimmed : null,
    };
  }
  return {
    action: input.action,
    reason: trimmed.length > 0 ? trimmed : null,
  };
}

function buildProblemContentBody(content: BackendProblemContentPayload): BackendProblemContentPayload {
  return {
    title: content.title,
    statement: content.statement,
    languages: [...content.languages],
    testCases: content.testCases.map((tc) => ({
      input: tc.input,
      expectedOutput: tc.expectedOutput,
      sample: Boolean(tc.sample),
      allowDetails: Boolean(tc.allowDetails),
    })),
    limits: {
      compileSeconds: Math.trunc(content.limits.compileSeconds),
      runtimeMillis: Math.trunc(content.limits.runtimeMillis),
      outputBytes: Math.trunc(content.limits.outputBytes),
    },
    feedback: content.feedback,
    difficulty: content.difficulty,
    tags: [...(content.tags ?? [])],
    editorial: content.editorial ?? null,
  };
}

function buildProblemReviewBody(input: ReviewProblemRequestInput): {
  decision: BackendReviewDecision;
  reason: string | null;
  publish: boolean;
} {
  const trimmed = input.reason?.trim() ?? '';
  return {
    decision: mapReviewDecisionToBackend(input.decision),
    reason: trimmed.length > 0 ? trimmed : null,
    publish: Boolean(input.publish),
  };
}

// ---- API Client ----

export const adminModerationApi = {
  // Courses
  listCourses: async (
    params: ListAdminCoursesParams = {},
  ): Promise<PaginatedData<BackendCourseSummary>> => {
    const queryParams: Record<string, string | number> = {
      page: params.page ?? 0,
      size: params.size ?? 20,
    };
    if (params.status) queryParams.status = params.status;
    if (params.q?.trim()) queryParams.q = params.q.trim();

    const response = await apiClient.get<PageResponse<BackendCourseSummary>>('/admin/courses', {
      params: queryParams,
    });
    return response.data.data;
  },

  listCourseReviews: async (
    params: ListAdminCourseReviewsParams = {},
  ): Promise<PaginatedData<BackendCourseContributionSummary>> => {
    const queryParams: Record<string, string | number> = {
      status: params.status ?? 'PENDING_REVIEW',
      page: params.page ?? 0,
      size: params.size ?? 20,
    };

    const response = await apiClient.get<PageResponse<BackendCourseContributionSummary>>(
      '/admin/courses/reviews',
      { params: queryParams },
    );
    return response.data.data;
  },

  getCourseDetail: async (courseId: string): Promise<BackendCourseAdminDetail> => {
    const response = await apiClient.get<ApiResponse<BackendCourseAdminDetail>>(
      `/admin/courses/${encodeURIComponent(courseId)}`,
    );
    return response.data.data;
  },

  getCourseRevision: async (revisionId: string): Promise<BackendCourseContribution> => {
    const response = await apiClient.get<ApiResponse<BackendCourseContribution>>(
      `/admin/courses/reviews/${encodeURIComponent(revisionId)}`,
    );
    return response.data.data;
  },

  reviewCourse: async (
    courseId: string,
    input: ReviewCourseRequestInput,
  ): Promise<BackendCourseContributionSummary> => {
    const response = await apiClient.post<ApiResponse<BackendCourseContributionSummary>>(
      `/admin/courses/${encodeURIComponent(courseId)}/reviews`,
      buildCourseReviewBody(input),
    );
    return response.data.data;
  },

  changeCoursePublication: async (
    courseId: string,
    input: ChangeCoursePublicationInput,
  ): Promise<BackendCourseSummary> => {
    const response = await apiClient.post<ApiResponse<BackendCourseSummary>>(
      `/admin/courses/${encodeURIComponent(courseId)}/publication`,
      buildCoursePublicationBody(input),
    );
    return response.data.data;
  },

  deleteCourse: async (courseId: string): Promise<void> => {
    await apiClient.delete<ApiResponse<null>>(`/admin/courses/${encodeURIComponent(courseId)}`);
  },

  // Problems
  listProblems: async (
    params: ListAdminProblemsParams = {},
  ): Promise<PaginatedData<BackendProblemAdminSummary>> => {
    const queryParams: Record<string, string | number> = {
      scope: params.scope ?? 'ALL',
      page: params.page ?? 0,
      size: params.size ?? 20,
    };
    if (params.status) queryParams.status = params.status;
    if (params.reviewStatus) queryParams.reviewStatus = params.reviewStatus;
    if (params.q?.trim()) queryParams.q = params.q.trim();

    const response = await apiClient.get<PageResponse<BackendProblemAdminSummary>>(
      '/admin/problems',
      { params: queryParams },
    );
    return response.data.data;
  },

  getProblemDetail: async (problemId: string): Promise<BackendProblemContribution> => {
    const response = await apiClient.get<ApiResponse<BackendProblemContribution>>(
      `/admin/problems/${encodeURIComponent(problemId)}`,
    );
    return response.data.data;
  },

  updateProblemContent: async (
    problemId: string,
    contentPayload: BackendProblemContentPayload,
  ): Promise<void> => {
    await apiClient.put<ApiResponse<null>>(
      `/admin/problems/${encodeURIComponent(problemId)}/content`,
      buildProblemContentBody(contentPayload),
    );
  },

  reviewProblem: async (problemId: string, input: ReviewProblemRequestInput): Promise<void> => {
    await apiClient.post<ApiResponse<null>>(
      `/admin/problems/${encodeURIComponent(problemId)}/review`,
      buildProblemReviewBody(input),
    );
  },

  changeProblemPublication: async (
    problemId: string,
    status: BackendProblemPublicationTarget,
  ): Promise<void> => {
    await apiClient.put<ApiResponse<null>>(
      `/admin/problems/${encodeURIComponent(problemId)}/publication`,
      undefined,
      { params: { status } },
    );
  },

  deleteProblem: async (problemId: string): Promise<void> => {
    await apiClient.delete<ApiResponse<null>>(`/admin/problems/${encodeURIComponent(problemId)}`);
  },

  // Problem Reports
  listReports: async (
    params: ListAdminReportsParams = {},
  ): Promise<PaginatedData<BackendProblemReport>> => {
    const response = await apiClient.get<PageResponse<BackendProblemReport>>(
      '/admin/problems/reports',
      {
        params: {
          page: params.page ?? 0,
          size: params.size ?? 20,
        },
      },
    );
    return response.data.data;
  },

  updateReportStatus: async (reportId: string, status: ProblemReportStatus): Promise<void> => {
    await apiClient.put<ApiResponse<null>>(
      `/admin/problems/reports/${encodeURIComponent(reportId)}/status`,
      undefined,
      { params: { status } },
    );
  },

  fetchReportImageBlob: async (reportId: string, signal?: AbortSignal): Promise<Blob> => {
    const response = await apiClient.get<Blob>(
      `/admin/problems/reports/${encodeURIComponent(reportId)}/image`,
      {
        responseType: 'blob',
        signal,
      },
    );
    return response.data;
  },
};
