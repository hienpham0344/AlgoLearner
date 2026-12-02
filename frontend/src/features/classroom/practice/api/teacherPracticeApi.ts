import { isAxiosError } from 'axios';
import { apiClient } from '@/services/apiClient';
import type { ApiErrorResponse, ApiResponse, PageResponse, PaginatedData } from '@/types/api';
import type {
  CreatePracticeInput,
  PracticeDetail,
  PracticeStatus,
  PracticeSummary,
  ProgressView,
  SubmissionView,
  TeacherTestcase,
  TestcaseInput,
  UpdatePracticeInput,
} from '../types';

const basePath = (classroomId: string) =>
  `/classrooms/${encodeURIComponent(classroomId)}/practices`;

const unwrap = <T>(response: { data: ApiResponse<T> }): T => {
  if (!response?.data || response.data.data === undefined || response.data.data === null) {
    throw new Error('Malformed API response payload.');
  }
  return response.data.data;
};

const unwrapPage = <T>(response: { data: PageResponse<T> }): PaginatedData<T> => {
  const payload = response?.data?.data as Partial<PaginatedData<T>> | undefined;
  if (
    !payload ||
    !Array.isArray(payload.items) ||
    !payload.pagination ||
    typeof payload.pagination.totalElements !== 'number'
  ) {
    throw new Error('Malformed paginated practice response.');
  }
  return payload as PaginatedData<T>;
};

export interface ClassifiedPracticeError {
  status?: number;
  code?: string;
  heading: string;
  message: string;
  canRetry: boolean;
}

/** Classify REST errors returned by PracticeController into concise actionable UI copy. */
export function classifyTeacherPracticeError(error: unknown): ClassifiedPracticeError {
  if (isAxiosError<ApiErrorResponse>(error)) {
    const status = error.response?.status;
    const code = error.response?.data?.errorCode;
    const serverMessage = error.response?.data?.message;

    if (status === 401) {
      return {
        status,
        code,
        heading: 'Authentication required',
        message: 'Your session expired. Sign in again to continue managing classroom practices.',
        canRetry: false,
      };
    }

    if (status === 403) {
      return {
        status,
        code,
        heading: 'Classroom ownership required',
        message: serverMessage || 'Only the owning Teacher of an active classroom can manage its practices.',
        canRetry: false,
      };
    }

    if (status === 404) {
      return {
        status,
        code,
        heading: 'Practice not found',
        message: serverMessage || 'The requested practice or testcase no longer exists.',
        canRetry: false,
      };
    }

    if (status === 409) {
      return {
        status,
        code,
        heading: 'Action conflicts with current state',
        message: serverMessage || 'This operation conflicts with the practice or classroom state. Refresh and retry.',
        canRetry: true,
      };
    }

    if (status === 400) {
      return {
        status,
        code,
        heading: 'Check practice configuration',
        message: serverMessage || 'Please review the fields and testcase requirements before submitting.',
        canRetry: false,
      };
    }

    return {
      status,
      code,
      heading: 'Unable to reach practice service',
      message: serverMessage || 'The server could not complete your request right now.',
      canRetry: true,
    };
  }

  return {
    heading: 'Unexpected error',
    message: error instanceof Error ? error.message : 'Something went wrong while contacting the server.',
    canRetry: true,
  };
}

/** SRS 4.8 Teacher Practice API client bound to /api/v1/classrooms/{classroomId}/practices */
export const teacherPracticeApi = {
  list: async (
    classroomId: string,
    page = 0,
    size = 20,
    signal?: AbortSignal,
  ): Promise<PaginatedData<PracticeSummary>> =>
    unwrapPage(
      await apiClient.get<PageResponse<PracticeSummary>>(basePath(classroomId), {
        params: { page, size },
        signal,
      }),
    ),

  get: async (
    classroomId: string,
    practiceId: string,
    signal?: AbortSignal,
  ): Promise<PracticeDetail> =>
    unwrap(
      await apiClient.get<ApiResponse<PracticeDetail>>(
        `${basePath(classroomId)}/${encodeURIComponent(practiceId)}`,
        { signal },
      ),
    ),

  create: async (
    classroomId: string,
    input: CreatePracticeInput,
  ): Promise<PracticeDetail> =>
    unwrap(await apiClient.post<ApiResponse<PracticeDetail>>(basePath(classroomId), input)),

  update: async (
    classroomId: string,
    practiceId: string,
    input: UpdatePracticeInput,
  ): Promise<PracticeDetail> =>
    unwrap(
      await apiClient.patch<ApiResponse<PracticeDetail>>(
        `${basePath(classroomId)}/${encodeURIComponent(practiceId)}`,
        input,
      ),
    ),

  changeStatus: async (
    classroomId: string,
    practiceId: string,
    status: Exclude<PracticeStatus, 'DRAFT'>,
  ): Promise<PracticeDetail> =>
    unwrap(
      await apiClient.post<ApiResponse<PracticeDetail>>(
        `${basePath(classroomId)}/${encodeURIComponent(practiceId)}/status`,
        { status },
      ),
    ),

  deleteDraft: async (classroomId: string, practiceId: string): Promise<void> => {
    await apiClient.delete(`${basePath(classroomId)}/${encodeURIComponent(practiceId)}`);
  },

  listTestcases: async (
    classroomId: string,
    practiceId: string,
    signal?: AbortSignal,
  ): Promise<TeacherTestcase[]> =>
    unwrap(
      await apiClient.get<ApiResponse<TeacherTestcase[]>>(
        `${basePath(classroomId)}/${encodeURIComponent(practiceId)}/testcases`,
        { signal },
      ),
    ),

  addTestcase: async (
    classroomId: string,
    practiceId: string,
    input: TestcaseInput,
    rejudge = false,
  ): Promise<TeacherTestcase> =>
    unwrap(
      await apiClient.post<ApiResponse<TeacherTestcase>>(
        `${basePath(classroomId)}/${encodeURIComponent(practiceId)}/testcases`,
        input,
        { params: { rejudge } },
      ),
    ),

  updateTestcase: async (
    classroomId: string,
    practiceId: string,
    testcaseId: string,
    input: TestcaseInput,
    rejudge = false,
  ): Promise<TeacherTestcase> =>
    unwrap(
      await apiClient.put<ApiResponse<TeacherTestcase>>(
        `${basePath(classroomId)}/${encodeURIComponent(practiceId)}/testcases/${encodeURIComponent(testcaseId)}`,
        input,
        { params: { rejudge } },
      ),
    ),

  deleteTestcase: async (
    classroomId: string,
    practiceId: string,
    testcaseId: string,
    rejudge = false,
  ): Promise<void> => {
    await apiClient.delete(
      `${basePath(classroomId)}/${encodeURIComponent(practiceId)}/testcases/${encodeURIComponent(testcaseId)}`,
      { params: { rejudge } },
    );
  },

  progress: async (
    classroomId: string,
    practiceId: string,
    page = 0,
    size = 20,
    signal?: AbortSignal,
  ): Promise<PaginatedData<ProgressView>> =>
    unwrapPage(
      await apiClient.get<PageResponse<ProgressView>>(
        `${basePath(classroomId)}/${encodeURIComponent(practiceId)}/progress`,
        { params: { page, size }, signal },
      ),
    ),

  classSubmissions: async (
    classroomId: string,
    practiceId: string,
    options: { studentId?: string | null; page?: number; size?: number } = {},
    signal?: AbortSignal,
  ): Promise<PaginatedData<SubmissionView>> => {
    const { studentId, page = 0, size = 20 } = options;
    return unwrapPage(
      await apiClient.get<PageResponse<SubmissionView>>(
        `${basePath(classroomId)}/${encodeURIComponent(practiceId)}/submissions`,
        {
          params: {
            page,
            size,
            ...(studentId ? { studentId } : {}),
          },
          signal,
        },
      ),
    );
  },

  submission: async (
    classroomId: string,
    practiceId: string,
    submissionId: string,
    signal?: AbortSignal,
  ): Promise<SubmissionView> =>
    unwrap(
      await apiClient.get<ApiResponse<SubmissionView>>(
        `${basePath(classroomId)}/${encodeURIComponent(practiceId)}/submissions/${encodeURIComponent(submissionId)}`,
        { signal },
      ),
    ),

  rejudgeSubmission: async (
    classroomId: string,
    practiceId: string,
    submissionId: string,
  ): Promise<SubmissionView> =>
    unwrap(
      await apiClient.post<ApiResponse<SubmissionView>>(
        `${basePath(classroomId)}/${encodeURIComponent(practiceId)}/submissions/${encodeURIComponent(submissionId)}/rejudge`,
      ),
    ),
};

