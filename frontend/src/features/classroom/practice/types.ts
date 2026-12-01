export type PracticeLanguage = 'JAVA' | 'PYTHON';

export type PracticeProblemType = 'STANDARD_IO' | 'FUNCTION_METHOD';

export type PracticeStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export type PracticeCompletionStatus = 'COMPLETED' | 'NOT_COMPLETED';

export type PracticeVerdict =
  | 'ACCEPTED'
  | 'WRONG_ANSWER'
  | 'COMPILATION_ERROR'
  | 'RUNTIME_ERROR'
  | 'TIME_LIMIT_EXCEEDED'
  | 'MEMORY_LIMIT_EXCEEDED'
  | 'INTERNAL_ERROR';

export type RejudgeStatus = 'PENDING_REJUDGE';

/** Summary returned by GET /api/v1/classrooms/{classroomId}/practices */
export interface PracticeSummary {
  id: string;
  classroomId: string;
  lessonId: string | null;
  title: string;
  problemType: PracticeProblemType;
  status: PracticeStatus;
  available: boolean;
  allowedLanguages: PracticeLanguage[];
  timeLimitMs: number;
  memoryLimitMb: number;
  completionStatus: PracticeCompletionStatus | null;
  createdAt: string;
  updatedAt: string;
}

export interface SampleTestcase {
  id: string;
  input: string;
  expectedOutput: string;
  orderIndex: number;
}

/** Detail returned by GET/POST/PATCH /api/v1/classrooms/{classroomId}/practices/... */
export interface PracticeDetail extends PracticeSummary {
  description: string;
  starterCode: Partial<Record<PracticeLanguage, string>>;
  testcaseVersion: number;
  sampleTestcases: SampleTestcase[];
}

/** Teacher-only testcase item (includes hidden cases) */
export interface TeacherTestcase {
  id: string;
  version: number;
  input: string;
  expectedOutput: string;
  sample: boolean;
  orderIndex: number;
}

export interface ProgressView {
  studentId: string;
  username: string;
  status: PracticeCompletionStatus;
  completedAt: string | null;
}

export interface SubmissionView {
  id: string;
  practiceId: string;
  studentId: string;
  studentUsername: string;
  language: PracticeLanguage;
  code: string;
  testcaseVersion: number;
  verdict: PracticeVerdict;
  testsPassed: number;
  totalTests: number;
  runtimeMs: number | null;
  memoryKb: number | null;
  rejudgeStatus: RejudgeStatus | null;
  submittedAt: string;
}

export interface TestcaseInput {
  input: string;
  expectedOutput: string;
  sample: boolean;
  orderIndex?: number;
}

export interface CreatePracticeInput {
  title: string;
  description?: string;
  problemType: PracticeProblemType;
  lessonId?: string | null;
  allowedLanguages: PracticeLanguage[];
  starterCode?: Partial<Record<PracticeLanguage, string>>;
  timeLimitMs?: number;
  memoryLimitMb?: number;
  status?: Extract<PracticeStatus, 'DRAFT' | 'PUBLISHED'>;
  testcases?: TestcaseInput[];
}

export interface UpdatePracticeInput {
  title?: string;
  description?: string;
  problemType?: PracticeProblemType;
  lessonId?: string | null;
  clearLessonId?: boolean;
  allowedLanguages?: PracticeLanguage[];
  starterCode?: Partial<Record<PracticeLanguage, string>>;
  timeLimitMs?: number;
  memoryLimitMb?: number;
}

