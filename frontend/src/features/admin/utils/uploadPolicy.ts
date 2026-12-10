const MIME_TYPES = {
  PDF: ['application/pdf'],
  DOCX: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  PPTX: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  ZIP: ['application/zip'],
  IMAGE: ['image/png', 'image/jpeg'],
} as const;

export type BackendFileKind = keyof typeof MIME_TYPES;
export const BACKEND_FILE_KINDS: readonly BackendFileKind[] = ['PDF', 'DOCX', 'PPTX', 'ZIP', 'IMAGE'];
export const MAX_BACKEND_FILE_POLICY_BYTES = 20 * 1024 * 1024;
export const MIN_POLICY_REASON_LENGTH = 6;
export const MAX_POLICY_REASON_LENGTH = 500;
const VAGUE_POLICY_REASONS = new Set(['update', 'change', 'na', 'none', 'default']);

export function isBackendFileKind(value: string): value is BackendFileKind {
  return Object.prototype.hasOwnProperty.call(MIME_TYPES, value);
}

export function uploadPolicyMimeTypes(kinds: readonly BackendFileKind[]): string[] {
  return BACKEND_FILE_KINDS.filter(kind => kinds.includes(kind)).flatMap(kind => [...MIME_TYPES[kind]]);
}

export function isUploadSizeValid(bytes: number): boolean {
  return Number.isInteger(bytes) && bytes >= 1 && bytes <= MAX_BACKEND_FILE_POLICY_BYTES;
}

export function uploadPolicyReasonError(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length < MIN_POLICY_REASON_LENGTH) return 'Enter an audit reason of at least 6 characters.';
  if (trimmed.length > MAX_POLICY_REASON_LENGTH) return 'Enter an audit reason of at most 500 characters.';
  const lettersAndDigits = trimmed.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  if (VAGUE_POLICY_REASONS.has(lettersAndDigits) || new Set(lettersAndDigits).size < 4) {
    return 'Describe why the upload policy needs to change.';
  }
  return null;
}
