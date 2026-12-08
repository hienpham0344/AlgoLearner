import {
  isBackendFileKind,
  MAX_BACKEND_FILE_POLICY_BYTES,
  type BackendFileKind,
  type CodeLanguageView,
} from '../api/adminSettingsApi';
import type { SupportedCodeLanguageConfig } from '../types/admin';

export const DEMO_PRESET_FILE_KINDS = ['PDF', 'ZIP', 'JAVA', 'PY', 'PNG', 'JPG', 'DOCX', 'CSV'] as const;
export const BYTES_PER_MB = 1024 * 1024;
export const MIN_UPLOAD_MB = 1;
export const DEMO_MAX_UPLOAD_MB = 100;
export const LIVE_MAX_UPLOAD_MB = 20;
export const MAX_POLICY_REASON_LENGTH = 500;

export function bytesToMbInput(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '10';
  return String(Number((bytes / BYTES_PER_MB).toFixed(2)));
}

export function computeValidMaxBytes(
  maxSizeMbInput: string,
  isDemoMode: boolean,
): { parsedMb: number; maxUploadMb: number; computedBytes: number | null } {
  const maxUploadMb = isDemoMode ? DEMO_MAX_UPLOAD_MB : LIVE_MAX_UPLOAD_MB;
  const parsedMb = Number(maxSizeMbInput);
  const rawBytes =
    maxSizeMbInput.trim() !== '' && Number.isFinite(parsedMb)
      ? Math.round(parsedMb * BYTES_PER_MB)
      : null;

  const isValid =
    rawBytes !== null &&
    parsedMb >= MIN_UPLOAD_MB &&
    parsedMb <= maxUploadMb &&
    rawBytes >= 1 &&
    (isDemoMode || rawBytes <= MAX_BACKEND_FILE_POLICY_BYTES);

  return {
    parsedMb,
    maxUploadMb,
    computedBytes: isValid ? rawBytes : null,
  };
}

export function formatOutputBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function formatRuntimeVersionLabel(language: CodeLanguageView | SupportedCodeLanguageConfig): string {
  if ('readOnly' in language) {
    return `${language.id} · ${language.version}`;
  }
  return `Runtime ${language.version}`;
}

export function normalizeAllowedKindsKey(kinds: readonly string[]): string {
  return Array.from(new Set(kinds.map((kind) => kind.trim().toUpperCase()).filter(Boolean)))
    .sort()
    .join(',');
}

export function isPolicyDraftDirty(params: {
  savedMaxBytes: number | null;
  savedAllowedKinds: readonly string[] | null;
  draftMaxSizeMbInput: string;
  draftAllowedKinds: readonly string[];
  isDemoMode: boolean;
}): boolean {
  const { savedMaxBytes, savedAllowedKinds, draftMaxSizeMbInput, draftAllowedKinds, isDemoMode } = params;
  if (savedMaxBytes === null || savedAllowedKinds === null) return false;

  const { computedBytes } = computeValidMaxBytes(draftMaxSizeMbInput, isDemoMode);
  const sizeDirty =
    computedBytes !== null
      ? computedBytes !== savedMaxBytes
      : draftMaxSizeMbInput.trim() !== bytesToMbInput(savedMaxBytes);

  const kindsDirty = normalizeAllowedKindsKey(draftAllowedKinds) !== normalizeAllowedKindsKey(savedAllowedKinds);
  return sizeDirty || kindsDirty;
}

export interface PolicyValidationResult {
  sizeError: string | null;
  kindsError: string | null;
  reasonError: string | null;
  computedMaxBytes: number | null;
  validLiveKinds: BackendFileKind[];
  trimmedReason: string;
  isValid: boolean;
}

export function validatePolicyDraft(params: {
  maxSizeMbInput: string;
  selectedKinds: readonly string[];
  reason: string;
  isDemoMode: boolean;
}): PolicyValidationResult {
  const { maxSizeMbInput, selectedKinds, reason, isDemoMode } = params;
  const { maxUploadMb, computedBytes } = computeValidMaxBytes(maxSizeMbInput, isDemoMode);

  const sizeError =
    computedBytes === null || computedBytes <= 0
      ? isDemoMode
        ? `Enter a valid file size between ${MIN_UPLOAD_MB} and ${maxUploadMb} MB.`
        : `Enter a valid file size between ${MIN_UPLOAD_MB} and ${LIVE_MAX_UPLOAD_MB} MB (max ${MAX_BACKEND_FILE_POLICY_BYTES.toLocaleString('en-US')} bytes).`
      : null;

  const validLiveKinds = selectedKinds.filter(isBackendFileKind);
  const activeKindCount = isDemoMode ? selectedKinds.length : validLiveKinds.length;
  const kindsError = activeKindCount === 0 ? 'Select at least one allowed file kind.' : null;

  const trimmedReason = reason.trim();
  let reasonError: string | null = null;
  if (!trimmedReason) {
    reasonError = 'Change reason is required to record this update in the Security Audit Log.';
  } else if (!isDemoMode && trimmedReason.length > MAX_POLICY_REASON_LENGTH) {
    reasonError = `Change reason must be ${MAX_POLICY_REASON_LENGTH} characters or fewer.`;
  }

  return {
    sizeError,
    kindsError,
    reasonError,
    computedMaxBytes: computedBytes,
    validLiveKinds,
    trimmedReason,
    isValid: sizeError === null && kindsError === null && reasonError === null && computedBytes !== null,
  };
}

