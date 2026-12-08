import { apiClient } from '@/services/apiClient';
import type { ApiResponse } from '@/types/api';

import {
  BACKEND_FILE_KINDS, isUploadSizeValid, uploadPolicyMimeTypes, uploadPolicyReasonError, type BackendFileKind,
} from '../utils/uploadPolicy';
export { BACKEND_FILE_KINDS, isBackendFileKind, MAX_BACKEND_FILE_POLICY_BYTES, type BackendFileKind } from '../utils/uploadPolicy';

export interface FilePolicyView {
  maxUploadBytes: number;
  maxBytes: number;
  allowedKinds: BackendFileKind[];
  allowedMimeTypes: string[];
  updatedAt: string | null;
  updatedBy: string | null;
  reason: string | null;
}

export interface UpdateUploadPolicyRequest {
  maxBytes: number;
  allowedKinds: BackendFileKind[];
  reason: string;
}

export interface UpdateFilePolicyRequest {
  policy: Omit<UpdateUploadPolicyRequest, 'reason'>;
  reason: string;
}

function normalizeUploadPolicy(raw: Partial<FilePolicyView>): FilePolicyView {
  const maxBytes = raw.maxUploadBytes ?? raw.maxBytes;
  if (maxBytes === undefined || !isUploadSizeValid(maxBytes)) throw new Error('Invalid upload policy size.');
  const allowedKinds = BACKEND_FILE_KINDS.filter(kind => raw.allowedKinds?.includes(kind));
  return {
    maxBytes, maxUploadBytes: maxBytes, allowedKinds,
    allowedMimeTypes: raw.allowedMimeTypes ?? uploadPolicyMimeTypes(allowedKinds),
    updatedAt: raw.updatedAt ?? null,
    updatedBy: raw.updatedBy ?? null,
    reason: raw.reason ?? null,
  };
}

const UPLOAD_POLICY_URL = '/admin/settings/upload-policy';

async function getUploadPolicy(): Promise<FilePolicyView> {
  const response = await apiClient.get<ApiResponse<Partial<FilePolicyView>>>(UPLOAD_POLICY_URL);
  return normalizeUploadPolicy(response.data.data);
}

async function updateUploadPolicy(input: UpdateUploadPolicyRequest): Promise<FilePolicyView> {
  const { maxBytes } = input;
  if (!isUploadSizeValid(maxBytes)) throw new Error('Enter an upload size from 1 byte to 20 MiB.');
  const allowedKinds = BACKEND_FILE_KINDS.filter(kind => input.allowedKinds.includes(kind));
  if (!allowedKinds.length) throw new Error('Select at least one allowed file kind.');
  const reason = input.reason.trim();
  const reasonError = uploadPolicyReasonError(reason);
  if (reasonError) throw new Error(reasonError);
  const response = await apiClient.put<ApiResponse<Partial<FilePolicyView>>>(UPLOAD_POLICY_URL, {
    maxUploadBytes: maxBytes, maxBytes, allowedKinds, allowedMimeTypes: uploadPolicyMimeTypes(allowedKinds), reason,
  });
  return normalizeUploadPolicy(response.data.data);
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
  getUploadPolicy,
  updateUploadPolicy,
  getFilePolicy: getUploadPolicy,
  updateFilePolicy: ({ policy, reason }: UpdateFilePolicyRequest) => updateUploadPolicy({ ...policy, reason }),

  listCodeLanguages: async (): Promise<CodeLanguageView[]> => {
    const response = await apiClient.get<ApiResponse<CodeLanguageView[]>>('/admin/code-languages');
    return response.data.data;
  },

  updateCodeLanguage: async (
    id: string,
    input: { enabled: boolean },
  ): Promise<CodeLanguageView> => {
    const response = await apiClient.patch<ApiResponse<CodeLanguageView>>(
      `/admin/code-languages/${encodeURIComponent(id)}`,
      { enabled: Boolean(input.enabled) },
    );
    return response.data.data;
  },
};
