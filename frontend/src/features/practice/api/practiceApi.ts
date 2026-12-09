import { isAxiosError } from 'axios';
import { apiClient } from '@/services/apiClient';
import type { ApiErrorResponse, ApiResponse, PageResponse, PaginatedData } from '@/types/api';
import type {
  ClassPracticeDetail,
  ClassPracticeSummary,
  PracticeLanguage,
  PracticeSubmission,
  ProblemReportRequest,
  PublicEvaluationResult,
  PublicPracticeStatistics,
  PublicProblemDetail,
  PublicProblemListParams,
  PublicProblemSummary,
  PublicSubmissionRecord,
  PublicSubmissionDetail,
  PublicProblemContent,
  PublicProblemContribution,
  PublicProblemContributionSummary,
  RunResult,
  TeacherProblemContent,
  TeacherProblemContribution,
  TeacherProblemSummary,
} from '../types';

export type {
  ClassPracticeDetail as PracticeDetail,
  ClassPracticeSummary as PracticeSummary,
  PracticeLanguage,
  PracticeSubmission as Submission,
  RunResult,
};

export const practiceKeys = {
  all: ['practice'] as const,
  classList: (classroomId: string, page: number) =>
    [...practiceKeys.all, 'class-list', classroomId, page] as const,
  classDetail: (classroomId: string, practiceId: string) =>
    [...practiceKeys.all, 'class-detail', classroomId, practiceId] as const,
  classHistory: (classroomId: string, practiceId: string, page: number) =>
    [...practiceKeys.all, 'class-history', classroomId, practiceId, page] as const,
  classSubmission: (classroomId: string, practiceId: string, submissionId: string) =>
    [...practiceKeys.all, 'class-submission', classroomId, practiceId, submissionId] as const,
  publicList: (paramsOrPage: number | PublicProblemListParams = 0) =>
    typeof paramsOrPage === 'number'
      ? ([...practiceKeys.all, 'public-list', paramsOrPage] as const)
      : ([
          ...practiceKeys.all,
          'public-list',
          {
            q: paramsOrPage.q?.trim() ?? '',
            difficulty: paramsOrPage.difficulty ?? '',
            tag: paramsOrPage.tag?.trim() ?? '',
            order: paramsOrPage.order ?? 'NEWEST',
            page: paramsOrPage.page ?? 0,
            size: paramsOrPage.size ?? 20,
          },
        ] as const),
  publicSaved: (page = 0) => [...practiceKeys.all, 'public-saved', page] as const,
  publicDetail: (problemId: string) => [...practiceKeys.all, 'public-detail', problemId] as const,
  publicEditorial: (problemId: string) => [...practiceKeys.all, 'public-editorial', problemId] as const,
  publicHistory: (problemId: string, page: number) =>
    [...practiceKeys.all, 'public-history', problemId, page] as const,
  publicSubmission: (problemId: string, submissionId: string) =>
    [...practiceKeys.all, 'public-submission', problemId, submissionId] as const,
  publicJob: (problemId: string, jobId: string) =>
    [...practiceKeys.all, 'public-job', problemId, jobId] as const,
  publicStats: () => [...practiceKeys.all, 'public-stats'] as const,
  teacherContributions: () => [...practiceKeys.all, 'teacher-contributions'] as const,
  teacherContributionPage: (page: number, size: number) =>
    [...practiceKeys.teacherContributions(), 'page', page, size] as const,
  teacherContribution: (id: string) =>
    [...practiceKeys.teacherContributions(), 'detail', id] as const,
  contributions: (page: number) => [...practiceKeys.all, 'contributions', page] as const,
  contribution: (problemId: string) => [...practiceKeys.all, 'contribution', problemId] as const,
};

const classBase = (classroomId: string) =>
  `/classrooms/${encodeURIComponent(classroomId)}/practices`;
const publicBase = '/problems';

const unwrap = <T>(response: { data: ApiResponse<T> }): T => response.data.data;
const pageData = <T>(response: { data: PageResponse<T> }): PaginatedData<T> => response.data.data;

/** SRS 4.8 Classroom Practice API client */
export const practiceApi = {
  list: async (classroomId: string, page = 0): Promise<PaginatedData<ClassPracticeSummary>> =>
    pageData(
      await apiClient.get<PageResponse<ClassPracticeSummary>>(classBase(classroomId), {
        params: { page, size: 20 },
      }),
    ),

  detail: async (classroomId: string, practiceId: string): Promise<ClassPracticeDetail> =>
    unwrap(
      await apiClient.get<ApiResponse<ClassPracticeDetail>>(
        `${classBase(classroomId)}/${encodeURIComponent(practiceId)}`,
      ),
    ),

  run: async (
    classroomId: string,
    practiceId: string,
    input: { language: PracticeLanguage; sourceCode: string; customInput?: string },
  ): Promise<RunResult> =>
    unwrap(
      await apiClient.post<ApiResponse<RunResult>>(
        `${classBase(classroomId)}/${encodeURIComponent(practiceId)}/run`,
        input,
        { timeout: 45_000 },
      ),
    ),

  submit: async (
    classroomId: string,
    practiceId: string,
    input: { language: PracticeLanguage; sourceCode: string },
  ): Promise<PracticeSubmission> =>
    unwrap(
      await apiClient.post<ApiResponse<PracticeSubmission>>(
        `${classBase(classroomId)}/${encodeURIComponent(practiceId)}/submit`,
        input,
        { timeout: 45_000 },
      ),
    ),

  history: async (
    classroomId: string,
    practiceId: string,
    page = 0,
  ): Promise<PaginatedData<PracticeSubmission>> =>
    pageData(
      await apiClient.get<PageResponse<PracticeSubmission>>(
        `${classBase(classroomId)}/${encodeURIComponent(practiceId)}/submissions/me`,
        { params: { page, size: 20 } },
      ),
    ),

  submission: async (
    classroomId: string,
    practiceId: string,
    submissionId: string,
  ): Promise<PracticeSubmission> =>
    unwrap(
      await apiClient.get<ApiResponse<PracticeSubmission>>(
        `${classBase(classroomId)}/${encodeURIComponent(practiceId)}/submissions/${encodeURIComponent(submissionId)}`,
      ),
    ),
};

/** SRS 4.12 Public Practice API client */
export const publicPracticeApi = {
  list: async (params: PublicProblemListParams | number = 0): Promise<PaginatedData<PublicProblemSummary>> => {
    const queryParams: Record<string, string | number> =
      typeof params === 'number'
        ? { page: params, size: 20 }
        : {
            page: params.page ?? 0,
            size: params.size ?? 20,
            ...(params.q?.trim() ? { q: params.q.trim() } : {}),
            ...(params.difficulty ? { difficulty: params.difficulty } : {}),
            ...(params.tag?.trim() ? { tag: params.tag.trim() } : {}),
            ...(params.order ? { order: params.order } : {}),
          };
    return pageData(
      await apiClient.get<PageResponse<PublicProblemSummary>>(publicBase, {
        params: queryParams,
      }),
    );
  },

  saved: async (page = 0, size = 20): Promise<PaginatedData<PublicProblemSummary>> =>
    pageData(
      await apiClient.get<PageResponse<PublicProblemSummary>>(`${publicBase}/saved/me`, {
        params: { page, size },
      }),
    ),

  save: async (problemId: string): Promise<void> => {
    await apiClient.put<ApiResponse<null>>(`${publicBase}/${encodeURIComponent(problemId)}/saved`);
  },

  unsave: async (problemId: string): Promise<void> => {
    await apiClient.delete<ApiResponse<null>>(`${publicBase}/${encodeURIComponent(problemId)}/saved`);
  },

  detail: async (problemId: string): Promise<PublicProblemDetail> =>
    unwrap(
      await apiClient.get<ApiResponse<PublicProblemDetail>>(
        `${publicBase}/${encodeURIComponent(problemId)}`,
      ),
    ),

  editorial: async (problemId: string): Promise<string> =>
    unwrap(
      await apiClient.get<ApiResponse<string>>(
        `${publicBase}/${encodeURIComponent(problemId)}/editorial`,
      ),
    ),

  report: async (
    problemId: string,
    payload: ProblemReportRequest,
    image?: File | null,
  ): Promise<string> => {
    const normalizedPayload: ProblemReportRequest = {
      reason: payload.reason,
      description: payload.description.trim(),
    };
    const url = `${publicBase}/${encodeURIComponent(problemId)}/reports`;
    if (!image) {
      return unwrap(await apiClient.post<ApiResponse<string>>(url, normalizedPayload));
    }
    const formData = new FormData();
    formData.append(
      'report',
      new Blob([JSON.stringify(normalizedPayload)], { type: 'application/json' }),
    );
    formData.append('image', image);
    return unwrap(
      await apiClient.post<ApiResponse<string>>(url, formData, {
        headers: { 'Content-Type': undefined },
      }),
    );
  },

  run: async (
    problemId: string,
    input: { language: PracticeLanguage; source: string; requestKey: string; customInput?: string },
  ): Promise<string> =>
    unwrap(
      await apiClient.post<ApiResponse<string>>(
        `${publicBase}/${encodeURIComponent(problemId)}/run`,
        input,
        { timeout: 45_000 },
      ),
    ),

  submit: async (
    problemId: string,
    input: { language: PracticeLanguage; source: string; requestKey: string },
  ): Promise<string> =>
    unwrap(
      await apiClient.post<ApiResponse<string>>(
        `${publicBase}/${encodeURIComponent(problemId)}/submissions`,
        input,
        { timeout: 45_000 },
      ),
    ),

  jobResult: async (problemId: string, jobId: string): Promise<PublicEvaluationResult> =>
    unwrap(
      await apiClient.get<ApiResponse<PublicEvaluationResult>>(
        `${publicBase}/${encodeURIComponent(problemId)}/jobs/${encodeURIComponent(jobId)}`,
        { timeout: 45_000 },
      ),
    ),

  history: async (
    problemId: string,
    page = 0,
  ): Promise<PaginatedData<PublicSubmissionRecord>> =>
    pageData(
      await apiClient.get<PageResponse<PublicSubmissionRecord>>(
        `${publicBase}/${encodeURIComponent(problemId)}/submissions`,
        { params: { page, size: 20 } },
      ),
    ),

  submission: async (problemId: string, submissionId: string): Promise<PublicSubmissionDetail> =>
    unwrap(
      await apiClient.get<ApiResponse<PublicSubmissionDetail>>(
        `${publicBase}/${encodeURIComponent(problemId)}/submissions/${encodeURIComponent(submissionId)}`,
      ),
    ),

  statistics: async (): Promise<PublicPracticeStatistics> =>
    unwrap(await apiClient.get<ApiResponse<PublicPracticeStatistics>>(`${publicBase}/statistics/me`)),

  contributions: async (page = 0): Promise<PaginatedData<PublicProblemContributionSummary>> =>
    pageData(await apiClient.get<PageResponse<PublicProblemContributionSummary>>(`${publicBase}/contributions/me`, { params: { page, size: 20 } })),

  contribution: async (problemId: string): Promise<PublicProblemContribution> =>
    unwrap(await apiClient.get<ApiResponse<PublicProblemContribution>>(`${publicBase}/${encodeURIComponent(problemId)}/contribution`)),

  createContribution: async (content: PublicProblemContent): Promise<string> =>
    unwrap(await apiClient.post<ApiResponse<string>>(publicBase, content)),

  updateContribution: async (problemId: string, content: PublicProblemContent): Promise<void> => {
    await apiClient.put<ApiResponse<null>>(`${publicBase}/${encodeURIComponent(problemId)}`, content);
  },

  submitReview: async (problemId: string): Promise<void> => {
    await apiClient.post<ApiResponse<null>>(`${publicBase}/${encodeURIComponent(problemId)}/submit-review`);
  },

  createAdminProblem: async (content: PublicProblemContent): Promise<string> =>
    unwrap(await apiClient.post<ApiResponse<string>>('/admin/problems', content)),

  adminProblem: async (problemId: string): Promise<PublicProblemContribution> =>
    unwrap(await apiClient.get<ApiResponse<PublicProblemContribution>>(`/admin/problems/${encodeURIComponent(problemId)}`)),

  updateAdminProblem: async (problemId: string, content: PublicProblemContent): Promise<void> => {
    await apiClient.put<ApiResponse<null>>(`/admin/problems/${encodeURIComponent(problemId)}/content`, content);
  },
};

export const teacherProblemApi = {
  list: async (page: number, size: number, signal?: AbortSignal): Promise<PaginatedData<TeacherProblemSummary>> =>
    pageData(await apiClient.get<PageResponse<TeacherProblemSummary>>(`${publicBase}/contributions/me`, {
      params: { page, size },
      signal,
    })),

  detail: async (id: string, signal?: AbortSignal): Promise<TeacherProblemContribution> =>
    unwrap(await apiClient.get<ApiResponse<TeacherProblemContribution>>(
      `${publicBase}/${encodeURIComponent(id)}/contribution`,
      { signal },
    )),

  create: async (content: TeacherProblemContent): Promise<string> =>
    unwrap(await apiClient.post<ApiResponse<string>>(publicBase, content)),

  edit: async (id: string, content: TeacherProblemContent): Promise<null> =>
    unwrap(await apiClient.put<ApiResponse<null>>(`${publicBase}/${encodeURIComponent(id)}`, content)),

  submitReview: async (id: string): Promise<null> =>
    unwrap(await apiClient.post<ApiResponse<null>>(`${publicBase}/${encodeURIComponent(id)}/submit-review`)),
};

export interface ClassifiedPracticeError {
  kind: 'rate_limit' | 'infrastructure' | 'conflict' | 'forbidden' | 'unauthorized' | 'not_found' | 'validation' | 'network';
  heading: string;
  message: string;
}

export function classifyPracticeError(error: unknown): ClassifiedPracticeError {
  if (isAxiosError<ApiErrorResponse>(error)) {
    const status = error.response?.status;
    const apiMessage = error.response?.data?.message;
    const errorCode = error.response?.data?.errorCode;

    if (errorCode === 'REPORT_RATE_LIMIT') {
      return {
        kind: 'rate_limit',
        heading: 'Report limit reached',
        message:
          'You have submitted too many reports recently or already have the maximum number of open reports. Please try again later.',
      };
    }
    if (status === 429) {
      return {
        kind: 'rate_limit',
        heading: 'Execution rate limit reached',
        message: apiMessage || 'Trial runs are capped at 5 per minute. Wait a moment before running again.',
      };
    }
    if (status === 503 || errorCode === 'JUDGE_SERVICE_UNAVAILABLE') {
      return {
        kind: 'infrastructure',
        heading: 'Code Judge temporarily unavailable',
        message:
          apiMessage ||
          'The isolated execution worker could not complete this request. Your code was not marked incorrect and no failed submission was recorded.',
      };
    }
    if (errorCode === 'REPORT_ALREADY_OPEN') {
      return {
        kind: 'conflict',
        heading: 'Report already open',
        message:
          'You already have an open report for this problem. Wait for moderation review before submitting another.',
      };
    }
    if (errorCode === 'PRACTICE_TESTCASES_CHANGED') {
      return {
        kind: 'conflict',
        heading: 'Test suite updated during grading',
        message:
          apiMessage ||
          'The instructor updated the test cases while your submission was running. Submit again to evaluate against the latest version.',
      };
    }
    if (errorCode === 'CLASSROOM_ARCHIVED' || errorCode === 'PRACTICE_READ_ONLY') {
      return {
        kind: 'conflict',
        heading: 'Practice is read-only',
        message: apiMessage || 'This classroom or practice has been archived and no longer accepts runs or submissions.',
      };
    }
    if (errorCode === 'PRACTICE_NOT_READY') {
      return {
        kind: 'conflict',
        heading: 'Practice test suite incomplete',
        message: apiMessage || 'This practice problem does not have usable test cases configured yet.',
      };
    }
    if (status === 409) {
      return {
        kind: 'conflict',
        heading: 'Request conflict',
        message: apiMessage || 'A conflicting state prevented this action. Refresh and try again.',
      };
    }
    if (status === 401) {
      return {
        kind: 'unauthorized',
        heading: 'Session expired',
        message: 'Sign in again to continue coding practice.',
      };
    }
    if (status === 403) {
      return {
        kind: 'forbidden',
        heading: 'Access restricted',
        message: apiMessage || 'Your account does not have permission to access or submit to this practice.',
      };
    }
    if (errorCode === 'EDITORIAL_NOT_FOUND') {
      return {
        kind: 'not_found',
        heading: 'No official editorial yet',
        message: 'An official editorial has not been published for this problem yet.',
      };
    }
    if (status === 404) {
      return {
        kind: 'not_found',
        heading: 'Problem unavailable',
        message: apiMessage || 'This practice problem does not exist or is not published for your account.',
      };
    }
    if (errorCode === 'REPORT_IMAGE_TOO_LARGE' || status === 413) {
      return {
        kind: 'validation',
        heading: 'Screenshot too large',
        message: 'The attached screenshot exceeds the 5 MB upload limit.',
      };
    }
    if (errorCode === 'IMAGE_REQUIRED' || errorCode === 'IMAGE_NOT_ALLOWED') {
      return {
        kind: 'validation',
        heading: 'Invalid image attachment',
        message: 'Please attach a valid PNG or JPEG image file (up to 5 MB).',
      };
    }
    if (status && status >= 400 && status < 500) {
      return {
        kind: 'validation',
        heading: 'Invalid request',
        message: apiMessage || `Request rejected (HTTP ${status}).`,
      };
    }
    return {
      kind: status ? 'infrastructure' : 'network',
      heading: status ? 'Server error' : 'Connection interrupted',
      message:
        apiMessage ||
        (status
          ? `The server returned HTTP ${status}. Your code draft remains safe on this device.`
          : 'Cannot reach the practice service. Check your connection and try again.'),
    };
  }

  return {
    kind: 'network',
    heading: 'Request failed',
    message: error instanceof Error ? error.message : 'An unexpected error occurred.',
  };
}

export function practiceError(error: unknown): string {
  return classifyPracticeError(error).message;
}
