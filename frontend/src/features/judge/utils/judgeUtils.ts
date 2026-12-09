import type {
  JudgeCaseResult,
  JudgePipelineState,
  JudgeProviderError,
  JudgeStatus,
  JudgeStatusBadgeConfig,
} from '../types/judge';

export function isExecutingStatus(status: JudgeStatus | string | null | undefined): boolean {
  if (!status) return false;
  return status === 'QUEUED' || status === 'PENDING' || status === 'RUNNING' || status === 'JUDGING';
}

export function isTerminalStatus(status: JudgeStatus | string | null | undefined): boolean {
  if (!status) return false;
  return !isExecutingStatus(status);
}

export function getStatusBadgeConfig(status: JudgeStatus | string): JudgeStatusBadgeConfig {
  switch (status) {
    case 'ACCEPTED':
      return { label: 'Accepted', variant: 'success', isExecuting: false, isTerminal: true };
    case 'WRONG_ANSWER':
      return { label: 'Wrong Answer', variant: 'danger', isExecuting: false, isTerminal: true };
    case 'TIME_LIMIT_EXCEEDED':
      return { label: 'Time Limit Exceeded', variant: 'warning', isExecuting: false, isTerminal: true };
    case 'MEMORY_LIMIT_EXCEEDED':
      return { label: 'Memory Limit Exceeded', variant: 'warning', isExecuting: false, isTerminal: true };
    case 'COMPILATION_ERROR':
      return { label: 'Compilation Error', variant: 'purple', isExecuting: false, isTerminal: true };
    case 'RUNTIME_ERROR':
      return { label: 'Runtime Error', variant: 'danger', isExecuting: false, isTerminal: true };
    case 'JUDGE_ERROR':
    case 'SANDBOX_ERROR':
      return { label: 'Sandbox Unavailable', variant: 'danger', isExecuting: false, isTerminal: true };
    case 'CANCELLED':
      return { label: 'Cancelled', variant: 'neutral', isExecuting: false, isTerminal: true };
    case 'INTERNAL_ERROR':
      return { label: 'Internal Error', variant: 'danger', isExecuting: false, isTerminal: true };
    case 'RUNNING':
    case 'JUDGING':
      return { label: 'Running', variant: 'running', isExecuting: true, isTerminal: false };
    case 'QUEUED':
    case 'PENDING':
      return { label: 'Queued', variant: 'queued', isExecuting: true, isTerminal: false };
    default:
      return { label: status || 'Unknown', variant: 'neutral', isExecuting: false, isTerminal: false };
  }
}

export function mapStatusToPipelineState(status?: JudgeStatus | string | null): JudgePipelineState {
  if (!status) return 'idle';
  if (status === 'QUEUED' || status === 'PENDING') return 'queued';
  if (status === 'RUNNING' || status === 'JUDGING') return 'running';
  if (status === 'TIME_LIMIT_EXCEEDED') return 'timeout';
  if (status === 'SANDBOX_ERROR' || status === 'INTERNAL_ERROR' || status === 'JUDGE_ERROR') return 'error';
  return 'completed';
}

export function sanitizeDiagnosticText(rawText?: string | null): string {
  if (!rawText) return '';
  return rawText
    .replace(/(?:\/[a-zA-Z0-9._-]+)+/g, match => {
      if (
        match.startsWith('/home') ||
        match.startsWith('/root') ||
        match.startsWith('/tmp') ||
        match.startsWith('/var') ||
        match.startsWith('/app/sandbox')
      ) {
        const lastSlash = match.lastIndexOf('/');
        const fileName = match.substring(lastSlash + 1);
        return fileName || '[sandbox-path]';
      }
      return match;
    })
    .replace(/[a-zA-Z]:\\(?:[^\\/:*?"<>|\r\n]+\\)*([^\\/:*?"<>|\r\n]+)/g, '$1')
    .replace(/^\s*at\s+com\.algolearner\.[^\r\n]*/gm, '')
    .replace(/^\s*at\s+java\.base\/[^\r\n]*/gm, '')
    .trim();
}

/**
 * Strips confidential hidden testcase input, expectedOutput, and actualOutput.
 * Learners must never see or inspect hidden testcase data.
 */
export function sanitizeTestCaseForViewer(c: JudgeCaseResult, _canViewHidden = false): JudgeCaseResult {
  if (!c.isSample) {
    return {
      ...c,
      input: null,
      expectedOutput: null,
      actualOutput: null,
      errorMessage: c.errorMessage ? sanitizeDiagnosticText(c.errorMessage) : null,
    };
  }

  return {
    ...c,
    errorMessage: c.errorMessage ? sanitizeDiagnosticText(c.errorMessage) : null,
  };
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === 'object' && value !== null) {
    return value as Record<string, unknown>;
  }
  return undefined;
}

function firstNonemptyString(...values: unknown[]): string | undefined {
  return values.find((value): value is string => typeof value === 'string' && value.length > 0);
}

export function getJudgeErrorStatus(error: unknown): number | undefined {
  const record = asRecord(error);
  const status = record?.status;
  if (typeof status === 'number' && status !== 0) return status;
  const responseStatus = asRecord(record?.response)?.status;
  return typeof responseStatus === 'number' ? responseStatus : undefined;
}

export function parseJudgeError(error: unknown): JudgeProviderError {
  const record = asRecord(error);
  const data = asRecord(record?.data);
  const responseData = asRecord(asRecord(record?.response)?.data);
  const status = getJudgeErrorStatus(error);
  const errorCode = firstNonemptyString(record?.errorCode, data?.errorCode, responseData?.errorCode, record?.code);
  const rawMessage = firstNonemptyString(record?.message, data?.message, responseData?.message);

  if (status === 503 || errorCode === 'SANDBOX_ERROR' || errorCode === 'PROVIDER_UNAVAILABLE') {
    return {
      isProviderError: true,
      isTimeout: false,
      isRateLimit: false,
      isSandboxUnavailable: true,
      errorCode: 'SANDBOX_ERROR',
      userMessage: 'The isolated code execution sandbox is currently unavailable. Please try again later.',
      status: 503,
    };
  }

  if (status === 429 || errorCode === 'RATE_LIMIT_EXCEEDED') {
    return {
      isProviderError: false,
      isTimeout: false,
      isRateLimit: true,
      isSandboxUnavailable: false,
      errorCode: 'RATE_LIMIT_EXCEEDED',
      userMessage: 'Rate limit exceeded: You can run code at most 5 times per minute. Please wait a moment.',
      status: 429,
    };
  }

  if (
    status === 408 ||
    errorCode === 'EXECUTION_TIMEOUT' ||
    errorCode === 'ECONNABORTED' ||
    rawMessage?.includes('timeout')
  ) {
    return {
      isProviderError: true,
      isTimeout: true,
      isRateLimit: false,
      isSandboxUnavailable: false,
      errorCode: 'EXECUTION_TIMEOUT',
      userMessage: 'Execution timed out while communicating with the Judge sandbox.',
      status: 408,
    };
  }

  if (status === 403 || errorCode === 'FORBIDDEN_OPERATION') {
    return {
      isProviderError: false,
      isTimeout: false,
      isRateLimit: false,
      isSandboxUnavailable: false,
      errorCode: 'FORBIDDEN_OPERATION',
      userMessage: rawMessage || 'Problem outside classroom scope or forbidden operation.',
      status: 403,
    };
  }

  if (status === 401 || errorCode === 'UNAUTHORIZED') {
    return {
      isProviderError: false,
      isTimeout: false,
      isRateLimit: false,
      isSandboxUnavailable: false,
      errorCode: 'UNAUTHORIZED',
      userMessage: 'Your session has expired. Please log in again to continue.',
      status: 401,
    };
  }

  if (status === 422 || errorCode === 'SAMPLE_TEST_CASES_REQUIRED' || errorCode === 'NO_SAMPLE_CASES') {
    return {
      isProviderError: false,
      isTimeout: false,
      isRateLimit: false,
      isSandboxUnavailable: false,
      errorCode: 'SAMPLE_TEST_CASES_REQUIRED',
      userMessage: 'This problem does not have any public sample test cases configured. Please provide custom input.',
      status: 422,
    };
  }

  return {
    isProviderError: false,
    isTimeout: false,
    isRateLimit: false,
    isSandboxUnavailable: false,
    errorCode: errorCode || 'UNKNOWN_ERROR',
    userMessage: rawMessage ? sanitizeDiagnosticText(rawMessage) : 'An unexpected error occurred during execution.',
    status,
  };
}

/**
 * Format ISO-8601 UTC timestamp to Vietnam Standard Time (UTC+7)
 * Invariant: Storage and APIs use UTC ending with Z, display in Vietnam is UTC+7
 */
export function formatUtcToVnTime(utcDateStr?: string | null): string {
  if (!utcDateStr) return '—';
  try {
    const date = new Date(utcDateStr);
    if (isNaN(date.getTime())) return utcDateStr;
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return utcDateStr;
  }
}
