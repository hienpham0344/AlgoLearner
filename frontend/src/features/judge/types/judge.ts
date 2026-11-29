export type JudgeStatus =
  | 'QUEUED'
  | 'PENDING'
  | 'RUNNING'
  | 'JUDGING'
  | 'ACCEPTED'
  | 'WRONG_ANSWER'
  | 'TIME_LIMIT_EXCEEDED'
  | 'MEMORY_LIMIT_EXCEEDED'
  | 'COMPILATION_ERROR'
  | 'RUNTIME_ERROR'
  | 'SANDBOX_ERROR'
  | 'INTERNAL_ERROR';

export type RunInputMode = 'SAMPLE' | 'CUSTOM';

export interface SampleTestCase {
  ordinalNumber?: number;
  input: string;
  expectedOutput: string;
  explanation?: string;
}

export interface JudgeCaseResult {
  ordinalNumber: number;
  status: JudgeStatus;
  passed: boolean;
  isSample: boolean;
  input?: string | null;
  expectedOutput?: string | null;
  actualOutput?: string | null;
  executionTimeMs?: number;
  memoryUsedKb?: number;
  errorMessage?: string | null;
}

export interface JudgeRunRequest {
  problemId?: string;
  code: string;
  language: string;
  mode: RunInputMode;
  customInput?: string;
  sampleTestCases?: SampleTestCase[];
}

export interface JudgeRunResponse {
  submissionId?: string;
  status: JudgeStatus;
  executionTimeMs?: number;
  memoryUsedKb?: number;
  stdout?: string | null;
  stderr?: string | null;
  compilerOutput?: string | null;
  cases: JudgeCaseResult[];
  errorMessage?: string | null;
}

export interface JudgeStatusBadgeConfig {
  label: string;
  variant: 'success' | 'danger' | 'warning' | 'purple' | 'neutral' | 'running' | 'queued';
  isExecuting: boolean;
  isTerminal: boolean;
}

export interface JudgeProviderError {
  isProviderError: boolean;
  isTimeout: boolean;
  isRateLimit: boolean;
  isSandboxUnavailable: boolean;
  errorCode?: string;
  userMessage: string;
  status?: number;
  details?: string;
}
