import { isAxiosError } from 'axios';
import { apiClient } from '@/services/apiClient';
import type { ApiErrorResponse, ApiResponse, PageResponse, PaginatedData } from '@/types/api';
import type {
  GradebookHistoryEntry,
  GradebookSummary,
  GradeItemReference,
  GradePublicationRequest,
  GradePublicationResponse,
  GradeScheme,
  GradeSchemeApply,
  GradeSchemeItem,
  GradeSourceType,
  MyGradebookResponse,
  TeacherGradebookRow,
  TeacherSubmission,
  VisibilityRequest,
  VisibilityView,
} from '../types';

const base = (classId: string) => `/classrooms/${encodeURIComponent(classId)}/gradebook`;
const unwrap = <T>(response: { data: ApiResponse<T> }): T => response.data.data;
const page = <T>(response: { data: PageResponse<T> }): PaginatedData<T> => response.data.data;

export const gradebookApi = {
  roster: async (classId: string, pageNumber = 0, search = '', signal?: AbortSignal) =>
    page(
      await apiClient.get<PageResponse<TeacherGradebookRow>>(base(classId), {
        params: { page: pageNumber, size: 20, ...(search.trim() ? { search: search.trim() } : {}) },
        signal,
      }),
    ),

  summary: async (classId: string, signal?: AbortSignal) =>
    unwrap(await apiClient.get<ApiResponse<GradebookSummary>>(`${base(classId)}/summary`, { signal })),

  student: async (classId: string, studentId: string, signal?: AbortSignal) =>
    unwrap(
      await apiClient.get<ApiResponse<TeacherGradebookRow>>(
        `${base(classId)}/students/${encodeURIComponent(studentId)}`,
        { signal },
      ),
    ),

  submissions: async (
    classId: string,
    sourceType: GradeSourceType,
    sourceId: string,
    studentId: string,
    pageNumber = 0,
    signal?: AbortSignal,
  ) =>
    page(
      await apiClient.get<PageResponse<TeacherSubmission>>(
        `${base(classId)}/items/${encodeURIComponent(sourceId)}/submissions`,
        { params: { sourceType, studentId, page: pageNumber, size: 20 }, signal },
      ),
    ),

  scheme: async (classId: string, signal?: AbortSignal) =>
    unwrap(await apiClient.get<ApiResponse<GradeScheme>>(`${base(classId)}/scheme`, { signal })),

  preview: async (classId: string, items: GradeItemReference[]) =>
    unwrap(
      await apiClient.post<ApiResponse<GradeSchemeItem[]>>(`${base(classId)}/scheme-preview`, {
        items,
      }),
    ),

  apply: async (classId: string, input: GradeSchemeApply) =>
    unwrap(await apiClient.put<ApiResponse<GradeScheme>>(`${base(classId)}/scheme`, input)),

  me: async (classId: string, signal?: AbortSignal) =>
    unwrap(await apiClient.get<ApiResponse<MyGradebookResponse>>(`${base(classId)}/me`, { signal })),

  getVisibility: async (classId: string, signal?: AbortSignal) =>
    unwrap(
      await apiClient.get<ApiResponse<VisibilityView>>(`${base(classId)}/visibility`, { signal }),
    ),

  updateVisibility: async (classId: string, input: VisibilityRequest) =>
    unwrap(
      await apiClient.put<ApiResponse<VisibilityView>>(`${base(classId)}/visibility`, input),
    ),

  publish: async (
    classId: string,
    idempotencyKey: string,
    input: GradePublicationRequest,
  ) =>
    unwrap(
      await apiClient.post<ApiResponse<GradePublicationResponse>>(
        `${base(classId)}/publications`,
        input,
        { headers: { 'Idempotency-Key': idempotencyKey } },
      ),
    ),

  history: async (classId: string, pageNumber = 0, size = 20, signal?: AbortSignal) =>
    page(
      await apiClient.get<PageResponse<GradebookHistoryEntry>>(`${base(classId)}/history`, {
        params: { page: pageNumber, size },
        signal,
      }),
    ),

  exportFile: async (classId: string, format: 'csv' | 'xlsx'): Promise<Blob> => {
    try {
      const response = await apiClient.get<Blob>(`${base(classId)}/export`, {
        params: { format },
        responseType: 'blob',
        timeout: 60_000,
      });
      return response.data;
    } catch (error) {
      if (isAxiosError(error) && error.response?.data instanceof Blob) {
        try {
          const body = JSON.parse(await error.response.data.text()) as ApiErrorResponse;
          if (body.message) throw new Error(body.message);
        } catch (parsed) {
          if (parsed instanceof Error && !(parsed instanceof SyntaxError)) throw parsed;
        }
      }
      throw error;
    }
  },
};

export function gradebookErrorCode(error: unknown): string | null {
  if (!isAxiosError<ApiErrorResponse>(error)) return null;
  return error.response?.data?.errorCode ?? null;
}

export function gradebookError(error: unknown): string {
  if (isAxiosError<ApiErrorResponse>(error)) {
    const status = error.response?.status;
    const code = error.response?.data?.errorCode;
    const serverMessage = error.response?.data?.message;

    if (status === 401) return 'Your session has expired. Sign in again to view this gradebook.';
    if (status === 403) return 'You do not have access to this classroom gradebook.';
    if (status === 404) return 'The requested classroom or gradebook was not found.';
    if (code === 'GRADEBOOK_IDEMPOTENCY_CONFLICT') {
      return 'A different publication request already used this idempotency key. Start a fresh publish action.';
    }
    if (code === 'GRADEBOOK_VERSION_CONFLICT' || status === 409) {
      return 'The gradebook changed since you opened it. Reload the latest version before applying your changes.';
    }
    if (code === 'GRADEBOOK_PUBLICATION_NOT_READY') {
      return serverMessage || 'Apply a grade scheme and ensure at least one eligible graded score exists before publishing.';
    }
    if (status === 422) return serverMessage || 'The selected items or weights are not valid.';
    return serverMessage || 'Could not load the gradebook. Try again.';
  }
  return error instanceof Error ? error.message : 'Could not load the gradebook. Try again.';
}

