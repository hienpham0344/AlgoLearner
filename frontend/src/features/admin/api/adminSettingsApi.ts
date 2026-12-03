import { apiClient } from '@/services/apiClient';
import type { ApiResponse } from '@/types/api';

export type BackendFileKind = 'PDF' | 'DOCX' | 'PPTX' | 'ZIP' | 'IMAGE';

export const BACKEND_FILE_KINDS: readonly BackendFileKind[] = [
  'PDF',
  'DOCX',
  'PPTX',
  'ZIP',
  'IMAGE',
] as const;

export const MAX_BACKEND_FILE_POLICY_BYTES = 20 * 1024 * 1024; // 20,971,520 bytes (20 MiB)

export function isBackendFileKind(value: string): value is BackendFileKind {
  return (BACKEND_FILE_KINDS as readonly string[]).includes(value);
}

export interface FilePolicyView {
  maxBytes: number;
  allowedKinds: BackendFileKind[];
  updatedAt?: string | null;
}

export interface UpdateFilePolicyRequest {
  policy: {
    maxBytes: number;
    allowedKinds: BackendFileKind[];
  };
  reason: string;
}

export interface CodeLanguageView {
  id: string;
  name: string;
  version: string;
  runtimeImage: string | null;
  enabled: boolean;
  judgeSupported: boolean;
  readOnly: boolean;
  defaultCompileTimeoutSeconds: number;
  defaultTimeLimitMs: number;
  defaultMemoryLimitMb: number;
  maxOutputBytes: number;
  notes: string;
}

export const adminSettingsKeys = {
  all: ['admin', 'settings'] as const,
  filePolicy: () => [...adminSettingsKeys.all, 'file-policy'] as const,
  codeLanguages: () => [...adminSettingsKeys.all, 'code-languages'] as const,
};

export const adminSettingsApi = {
  getFilePolicy: async (): Promise<FilePolicyView> => {
    const response = await apiClient.get<ApiResponse<FilePolicyView>>('/admin/file-policy');
    return response.data.data;
  },

  updateFilePolicy: async (input: UpdateFilePolicyRequest): Promise<FilePolicyView> => {
    const response = await apiClient.put<ApiResponse<FilePolicyView>>('/admin/file-policy', {
      policy: {
        maxBytes: Math.trunc(input.policy.maxBytes),
        allowedKinds: [...input.policy.allowedKinds],
      },
      reason: input.reason.trim(),
    });
    return response.data.data;
  },

  listCodeLanguages: async (): Promise<CodeLanguageView[]> => {
    const response = await apiClient.get<ApiResponse<CodeLanguageView[]>>('/admin/code-languages');
    return response.data.data;
  },
};
