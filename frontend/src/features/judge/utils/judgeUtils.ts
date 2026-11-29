import type {
  JudgeCaseResult,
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
    case 'SANDBOX_ERROR':
      return { label: 'Sandbox Unavailable', variant: 'danger', isExecuting: false, isTerminal: true };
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

export function sanitizeDiagnosticText(rawText?: string | null): string {
  if (!rawText) return '';
  return rawText
    .replace(/(?:\/[a-zA-Z0-9._-]+)+/g, match => {
      if (match.startsWith('/home') || match.startsWith('/root') || match.startsWith('/tmp') || match.startsWith('/var') || match.startsWith('/app/sandbox')) {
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

export function parseJudgeError(err: any): JudgeProviderError {
  const status = err?.status || err?.response?.status;
  const errorCode = err?.errorCode || err?.data?.errorCode || err?.response?.data?.errorCode || err?.code;
  const rawMessage = err?.message || err?.data?.message || err?.response?.data?.message || '';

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

  if (status === 408 || errorCode === 'EXECUTION_TIMEOUT' || errorCode === 'ECONNABORTED' || (typeof rawMessage === 'string' && rawMessage.includes('timeout'))) {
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
