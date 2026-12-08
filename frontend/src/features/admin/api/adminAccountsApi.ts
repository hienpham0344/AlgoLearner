import { apiClient } from '@/services/apiClient';
import type { ApiResponse, PageResponse, PaginatedData } from '@/types/api';
import type { UserRole } from '@/features/auth/types';

export interface AdminAccountView {
  id: string;
  username: string;
  fullName?: string | null;
  email: string;
  role: UserRole;
  status: string;
  loginLockedUntil: string | null;
  suspensionReason: string | null;
  suspensionEndsAt: string | null;
  activeViolationCount?: number;
  createdAt: string;
}

export type CreatableAdminAccountRole = 'STUDENT' | 'TEACHER';

export interface CreateAdminAccountRequest {
  fullName?: string | null;
  username: string;
  email: string;
  role: CreatableAdminAccountRole;
  password: string;
}

export async function createAdminAccount(payload: CreateAdminAccountRequest): Promise<AdminAccountView> {
  const response = await apiClient.post<ApiResponse<AdminAccountView>>('/admin/accounts', payload);
  return response.data.data;
}

export interface AccountViolationView {
  violationId: string;
  accountId: string;
  requestId: string | null;
  reason: string;
  confirmedAt: string;
  revokedAt: string | null;
  revokeReason: string | null;
}

export interface AdminAccountListParams {
  page?: number;
  size?: number;
  q?: string;
  role?: UserRole | 'ALL' | '';
  status?: string;
}

export interface NormalizedAdminAccountListParams {
  page: number;
  size: number;
  q?: string;
  role?: UserRole;
  status?: string;
}

function normalizeListParams(
  pageOrParams: number | AdminAccountListParams = 0,
  size = 20,
): NormalizedAdminAccountListParams {
  if (typeof pageOrParams === 'number') {
    return { page: pageOrParams, size };
  }

  const params: NormalizedAdminAccountListParams = {
    page: pageOrParams.page ?? 0,
    size: pageOrParams.size ?? size,
  };

  const trimmedQuery = pageOrParams.q?.trim();
  if (trimmedQuery) {
    params.q = trimmedQuery;
  }

  const trimmedRole = pageOrParams.role?.trim();
  if (trimmedRole && trimmedRole !== 'ALL') {
    params.role = trimmedRole as UserRole;
  }

  const trimmedStatus = pageOrParams.status?.trim();
  if (trimmedStatus && trimmedStatus !== 'ALL') {
    params.status = trimmedStatus;
  }

  return params;
}

export const adminAccountKeys = {
  all: ['admin', 'accounts'] as const,
  overview: () => [...adminAccountKeys.all, 'overview'] as const,
  list: (pageOrParams: number | AdminAccountListParams = 0, size = 20) =>
    [...adminAccountKeys.all, 'list', normalizeListParams(pageOrParams, size)] as const,
  violations: (accountId: string) =>
    [...adminAccountKeys.all, 'violations', accountId] as const,
};

export const adminAccountsApi = {
  list: async (
    pageOrParams: number | AdminAccountListParams = 0,
    size = 20,
  ): Promise<PaginatedData<AdminAccountView>> => {
    const params = normalizeListParams(pageOrParams, size);
    const response = await apiClient.get<PageResponse<AdminAccountView>>('/admin/accounts', {
      params,
    });
    return response.data.data;
  },

  suspend: async (
    id: string,
    input: { reason: string; endsAt: string | null },
  ): Promise<AdminAccountView> => {
    const response = await apiClient.post<ApiResponse<AdminAccountView>>(
      `/admin/accounts/${encodeURIComponent(id)}/suspend`,
      {
        reason: input.reason.trim(),
        endsAt: input.endsAt,
      },
    );
    return response.data.data;
  },

  unsuspend: async (id: string, reason?: string): Promise<AdminAccountView> => {
    const url = `/admin/accounts/${encodeURIComponent(id)}/unsuspend`;
    const trimmedReason = reason?.trim();
    const response = trimmedReason
      ? await apiClient.post<ApiResponse<AdminAccountView>>(url, { reason: trimmedReason })
      : await apiClient.post<ApiResponse<AdminAccountView>>(url);
    return response.data.data;
  },

  reactivate: async (id: string, reason?: string): Promise<AdminAccountView> => {
    const url = `/admin/accounts/${encodeURIComponent(id)}/reactivate`;
    const trimmedReason = reason?.trim();
    const response = trimmedReason
      ? await apiClient.post<ApiResponse<AdminAccountView>>(url, { reason: trimmedReason })
      : await apiClient.post<ApiResponse<AdminAccountView>>(url);
    return response.data.data;
  },

  listViolations: async (accountId: string): Promise<AccountViolationView[]> => {
    const response = await apiClient.get<ApiResponse<AccountViolationView[]>>(
      `/admin/accounts/${encodeURIComponent(accountId)}/violations`,
    );
    return response.data.data;
  },

  confirmViolation: async (
    accountId: string,
    input: { requestId: string; reason: string },
  ): Promise<AccountViolationView> => {
    const response = await apiClient.post<ApiResponse<AccountViolationView>>(
      `/admin/accounts/${encodeURIComponent(accountId)}/violations`,
      {
        requestId: input.requestId,
        reason: input.reason.trim(),
      },
    );
    return response.data.data;
  },

  revokeViolation: async (
    accountId: string,
    violationId: string,
    input: { reason: string },
  ): Promise<AccountViolationView> => {
    const response = await apiClient.post<ApiResponse<AccountViolationView>>(
      `/admin/accounts/${encodeURIComponent(accountId)}/violations/${encodeURIComponent(violationId)}/revoke`,
      {
        reason: input.reason.trim(),
      },
    );
    return response.data.data;
  },
};
