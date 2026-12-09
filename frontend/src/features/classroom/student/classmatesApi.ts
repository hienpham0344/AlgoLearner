import { apiClient } from '@/services/apiClient';
import type { ApiResponse, PaginatedData } from '@/types/api';

export interface ClassmateItem {
  accountId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: string;
  joinedAt: string;
  publicProfile: boolean;
  bio: string | null;
}

type ClassmatesResponse =
  | ApiResponse<PaginatedData<ClassmateItem>>
  | (ApiResponse<ClassmateItem[]> & { pagination: PaginatedData<ClassmateItem>['pagination'] });

export const classmatesKey = (classId: string, page: number, size: number, q: string) =>
  ['classroom', classId, 'classmates', { page, size, q }] as const;

export async function getClassmates(
  classId: string,
  page: number,
  size: number,
  q: string,
  signal: AbortSignal,
): Promise<PaginatedData<ClassmateItem>> {
  const { data: envelope } = await apiClient.get<ClassmatesResponse>(
    `/classrooms/${encodeURIComponent(classId)}/classmates`,
    { params: { page, size, ...(q ? { q } : {}) }, signal },
  );

  if (envelope.success) {
    if ('pagination' in envelope && Array.isArray(envelope.data) && envelope.pagination) {
      return { items: envelope.data, pagination: envelope.pagination };
    }
    if (envelope.data && 'items' in envelope.data && Array.isArray(envelope.data.items) && envelope.data.pagination) {
      return envelope.data;
    }
  }

  throw new Error('Could not read the classmates directory.');
}
