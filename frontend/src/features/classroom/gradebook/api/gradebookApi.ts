import { isAxiosError } from 'axios';
import { apiClient } from '@/services/apiClient';
import type { ApiErrorResponse, ApiResponse, PageResponse, PaginatedData } from '@/types/api';
import type {
  GradebookSummary, GradeItemReference, GradeScheme, GradeSchemeApply,
  TeacherGradebookRow, TeacherSubmission, GradeSourceType, GradeSchemeItem,
} from '../types';

const base = (classId: string) => `/classrooms/${encodeURIComponent(classId)}/gradebook`;
const unwrap = <T>(response: { data: ApiResponse<T> }): T => response.data.data;
const page = <T>(response: { data: PageResponse<T> }): PaginatedData<T> => response.data.data;

export const gradebookApi = {
  roster: async (classId: string, pageNumber = 0, search = '', signal?: AbortSignal) =>
    page(await apiClient.get<PageResponse<TeacherGradebookRow>>(base(classId), {
      params: { page: pageNumber, size: 20, ...(search.trim() ? { search: search.trim() } : {}) }, signal,
    })),
  summary: async (classId: string, signal?: AbortSignal) =>
    unwrap(await apiClient.get<ApiResponse<GradebookSummary>>(`${base(classId)}/summary`, { signal })),
  student: async (classId: string, studentId: string, signal?: AbortSignal) =>
    unwrap(await apiClient.get<ApiResponse<TeacherGradebookRow>>(
      `${base(classId)}/students/${encodeURIComponent(studentId)}`, { signal },
    )),
  submissions: async (classId: string, sourceType: GradeSourceType, sourceId: string,
    studentId: string, pageNumber = 0, signal?: AbortSignal) =>
    page(await apiClient.get<PageResponse<TeacherSubmission>>(
      `${base(classId)}/items/${encodeURIComponent(sourceId)}/submissions`,
      { params: { sourceType, studentId, page: pageNumber, size: 20 }, signal },
    )),
  scheme: async (classId: string, signal?: AbortSignal) =>
    unwrap(await apiClient.get<ApiResponse<GradeScheme>>(`${base(classId)}/scheme`, { signal })),
  preview: async (classId: string, items: GradeItemReference[]) =>
    unwrap(await apiClient.post<ApiResponse<GradeSchemeItem[]>>(`${base(classId)}/scheme-preview`, { items })),
  apply: async (classId: string, input: GradeSchemeApply) =>
    unwrap(await apiClient.put<ApiResponse<GradeScheme>>(`${base(classId)}/scheme`, input)),
  exportFile: async (classId: string, format: 'csv' | 'xlsx'): Promise<Blob> => {
    try {
      const response = await apiClient.get<Blob>(`${base(classId)}/export`, {
        params: { format }, responseType: 'blob', timeout: 60_000,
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

export function gradebookError(error: unknown): string {
  if (isAxiosError<ApiErrorResponse>(error)) {
    if (error.response?.status === 401) return 'Your session has expired. Sign in again to view this gradebook.';
    if (error.response?.status === 403) return 'You do not have access to this classroom gradebook.';
    if (error.response?.status === 409) return 'The gradebook changed since you opened it. Reload the scheme before applying your changes.';
    if (error.response?.status === 422) return error.response.data?.message || 'The selected items or weights are not valid.';
    return error.response?.data?.message || 'Could not load the gradebook. Try again.';
  }
  return error instanceof Error ? error.message : 'Could not load the gradebook. Try again.';
}
