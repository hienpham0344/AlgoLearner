export type JudgeLanguage = 'JAVA' | 'PYTHON';

export type JudgeContextType = 'PUBLIC_PROBLEM' | 'CLASS_ASSIGNMENT' | 'CLASS_PRACTICE';

export type JudgeProblemFormat = 'STANDARD_IO' | 'FUNCTION_METHOD';

export type JudgeFeedbackLevel = 'AGGREGATE' | 'TEST_STATUS' | 'DETAILED';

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
  | 'JUDGE_ERROR'
  | 'CANCELLED'
  | 'SANDBOX_ERROR'
  | 'INTERNAL_ERROR';

export type RunInputMode = 'SAMPLE' | 'CUSTOM';

export type JudgePipelineState = 'idle' | 'queued' | 'running' | 'completed' | 'error' | 'timeout';

export interface SampleTestCase {
  ordinalNumber?: number;
  input: string;
  expectedOutput: string;
  explanation?: string;
}

export type SampleTestCaseResponse = SampleTestCase;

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
  language: JudgeLanguage | string;
  sourceCode: string;
  code?: string;
  customInput?: string;
  mode?: RunInputMode;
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

export interface JudgeSubmitRequest {
  problemId: string;
  language: JudgeLanguage | string;
  sourceCode: string;
}

export interface JudgeSubmissionResponse {
  id: string;
  problemId: string;
  submitterId: string;
  testCaseVersionId?: string;
  language: JudgeLanguage;
  status: JudgeStatus;
  executionTimeMs?: number | null;
  memoryUsedKb?: number | null;
  compilerOutput?: string | null;
  errorMessage?: string | null;
  completedAt?: string | null;
  createdAt: string;
  cases?: JudgeCaseResult[];
}

export interface JudgeRejudgeRequest {
  reason?: string;
}

export interface JudgeRejudgeResponse {
  historyId: number;
  submissionId: string;
  previousStatus: JudgeStatus;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  requestedAt: string;
}

export interface JudgeProblemResponse {
  id: string;
  ownerId: string;
  contextType: JudgeContextType;
  contextId: string;
  classroomId?: string | null;
  title: string;
  format: JudgeProblemFormat;
  timeLimitMs: number;
  memoryLimitMb: number;
  feedbackLevel: JudgeFeedbackLevel;
  enabledLanguages: JudgeLanguage[] | string[];
  starterCodeJava?: string | null;
  starterCodePython?: string | null;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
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
