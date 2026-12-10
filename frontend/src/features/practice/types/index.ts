export type PracticeScope = 'classroom' | 'public';

export type PracticeLanguage = 'JAVA' | 'PYTHON';

export type PracticeProblemType = 'STANDARD_IO' | 'FUNCTION_METHOD';

export type PracticePublicationStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export type PracticeCompletionStatus = 'COMPLETED' | 'NOT_COMPLETED';

export type PracticeVerdict =
  | 'QUEUED'
  | 'RUNNING'
  | 'ACCEPTED'
  | 'WRONG_ANSWER'
  | 'COMPILATION_ERROR'
  | 'COMPILE_ERROR'
  | 'RUNTIME_ERROR'
  | 'TIME_LIMIT_EXCEEDED'
  | 'MEMORY_LIMIT_EXCEEDED'
  | 'OUTPUT_LIMIT_EXCEEDED'
  | 'INTERNAL_ERROR'
  | 'INFRASTRUCTURE_ERROR';

/** SRS 4.8 Classroom Practice summary returned by GET /api/v1/classrooms/{classroomId}/practices */
export interface ClassPracticeSummary {
  id: string;
  classroomId: string;
  lessonId: string | null;
  title: string;
  problemType: PracticeProblemType;
  status: PracticePublicationStatus;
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

/** SRS 4.8 Classroom Practice detail returned by GET /api/v1/classrooms/{classroomId}/practices/{practiceId} */
export interface ClassPracticeDetail extends ClassPracticeSummary {
  description: string;
  starterCode: Partial<Record<PracticeLanguage, string>>;
  testcaseVersion: number;
  sampleTestcases: SampleTestcase[];
}

export interface RunCaseResult {
  index: number;
  input: string;
  expectedOutput: string;
  verdict: PracticeVerdict;
  stdout: string;
  stderr: string;
  runtimeMs: number | null;
}

export interface RunResult {
  verdict: PracticeVerdict;
  cases: RunCaseResult[];
  runtimeMs?: number | null;
  compilerOutput?: string | null;
}

/** SRS 4.8 Official submission returned by POST .../submit and GET .../submissions/me */
export interface PracticeSubmission {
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
  rejudgeStatus: string | null;
  submittedAt: string;
}

export type PublicProblemDifficulty = 'EASY' | 'MEDIUM' | 'HARD';

export type PublicProblemOrder = 'NEWEST' | 'DIFFICULTY' | 'POPULARITY';

export type ProblemReportReason =
  | 'WRONG_TEST_CASE'
  | 'INCORRECT_DESCRIPTION'
  | 'INCORRECT_EDITORIAL'
  | 'INAPPROPRIATE_CONTENT'
  | 'OTHER';

export interface ProblemReportRequest {
  reason: ProblemReportReason;
  description: string;
}

export interface PublicProblemListParams {
  q?: string;
  difficulty?: PublicProblemDifficulty;
  tag?: string;
  order?: PublicProblemOrder;
  page?: number;
  size?: number;
}

/** SRS 4.12 Public Problem summary returned by GET /api/v1/problems */
export interface PublicProblemSummary {
  id: string;
  title: string;
  status: string;
  createdAt: string;
  difficulty?: PublicProblemDifficulty;
  tags?: string[];
  solvedCount?: number;
  solved?: boolean;
}

/** SRS 4.12 Public Problem detail returned by GET /api/v1/problems/{id} */
export interface PublicProblemDetail {
  id: string;
  revisionId: string;
  title: string;
  statement: string;
  languages: PracticeLanguage[];
  samples: Array<{
    input: string;
    expectedOutput: string;
    sample: boolean;
    allowDetails: boolean;
  }>;
  limits: {
    compileSeconds: number;
    runtimeMillis: number;
    outputBytes: number;
  };
  status: string;
}

/** SRS 4.12 Public Judge Job result returned by GET /api/v1/problems/{id}/jobs/{job} */
export interface PublicEvaluationResult {
  jobId: string;
  generation: number;
  verdict: PracticeVerdict;
  passed: number;
  total: number;
  cases: Array<{
    index: number;
    verdict: PracticeVerdict;
    input: string | null;
    expectedOutput: string | null;
    actualOutput: string | null;
    stdout?: string | null;
    stderr?: string | null;
    runtimeMs?: number | null;
  }>;
  compilerOutput?: string | null;
  runtimeMs: number | null;
  memoryUsedKb: number | null;
}

/** SRS 4.12 Public Submission summary returned by GET /api/v1/problems/{id}/submissions */
export interface PublicSubmissionRecord {
  jobId: string;
  submissionId: string;
  status: PracticeVerdict;
  submittedAt: string;
}

export interface PublicSubmissionDetail {
  id: string;
  submittedAt: string;
  language: PracticeLanguage;
  source: string;
  revisionId: string;
  judgements: Array<{
    jobId: string;
    generation: number;
    status: PracticeVerdict;
    createdAt: string;
    testsPassed: number | null;
    totalTests: number | null;
    runtimeMs: number | null;
    memoryUsedKb: number | null;
  }>;
}

export interface PublicPracticeStatistics {
  solved: number;
  currentStreak: number;
  highestStreak: number;
  solvedByDifficulty: Record<PublicProblemDifficulty, number>;
  totalSubmissions: number;
  acceptanceRate: number;
}

export interface PublicProblemContent {
  title: string;
  statement: string;
  languages: PracticeLanguage[];
  testCases: Array<{ input: string; expectedOutput: string; sample: boolean; allowDetails: boolean }>;
  limits: { compileSeconds: number; runtimeMillis: number; outputBytes: number };
  feedback: 'PASS_FAIL' | 'TESTCASE_STATUS' | 'FULL_DETAILS';
  difficulty: PublicProblemDifficulty;
  tags: string[];
  editorial: string | null;
}

export interface PublicProblemContributionSummary {
  id: string;
  title: string;
  status: 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED';
  createdAt: string;
}

export interface PublicProblemContribution {
  id: string;
  status: PublicProblemContributionSummary['status'];
  reviewReason: string | null;
  publicationStatus: 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';
  content: PublicProblemContent & { revisionId: string };
}

/** Normalized item for the Practice Studio library table & Problem Inspector */
export interface PracticeLibraryItem {
  id: string;
  scope: PracticeScope;
  classroomId: string | null;
  classroomName: string | null;
  lessonId: string | null;
  title: string;
  problemType: PracticeProblemType | null;
  allowedLanguages: PracticeLanguage[];
  timeLimitMs: number | null;
  memoryLimitMb: number | null;
  available: boolean;
  completionStatus: 'COMPLETED' | 'IN_PROGRESS' | 'UNSOLVED';
  createdAt: string;
  updatedAt: string;
}

export interface SavedDraftMetadata {
  userId: string;
  scope: PracticeScope;
  classroomId: string | null;
  classroomName: string | null;
  problemId: string;
  title: string;
  problemType: PracticeProblemType | null;
  language: PracticeLanguage;
  updatedAt: string;
}



export type ProblemReviewStatus = 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED';
export type ProblemPublicationStatus = 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';
export type ProblemFeedbackMode = 'PASS_FAIL' | 'TESTCASE_STATUS' | 'FULL_DETAILS';

export type JudgeValueType =
  | 'INT' | 'LONG' | 'DOUBLE' | 'BOOLEAN' | 'STRING'
  | 'INT_ARRAY' | 'LONG_ARRAY' | 'DOUBLE_ARRAY' | 'BOOLEAN_ARRAY' | 'STRING_ARRAY';

export interface TeacherProblemTestCase {
  input: string;
  expectedOutput: string;
  sample: boolean;
  allowDetails: boolean;
}

export interface TeacherProblemLimits {
  compileSeconds: number;
  runtimeMillis: number;
  outputBytes: number;
  memoryLimitMb: number;
}

export interface TeacherProblemFunctionSpec {
  name: string;
  parameterTypes: JudgeValueType[];
  returnType: JudgeValueType;
}

export interface TeacherProblemContent {
  title: string;
  statement: string;
  languages: PracticeLanguage[];
  testCases: TeacherProblemTestCase[];
  limits: TeacherProblemLimits;
  feedback: ProblemFeedbackMode;
  difficulty: PublicProblemDifficulty;
  tags: string[];
  editorial: string | null;
  functionSpec?: TeacherProblemFunctionSpec | null;
}

export interface TeacherProblemSummary {
  id: string;
  title: string;
  status: ProblemReviewStatus;
  createdAt: string;
}

export interface TeacherProblemContribution {
  id: string;
  status: ProblemReviewStatus;
  reviewReason: string | null;
  publicationStatus: ProblemPublicationStatus;
  content: TeacherProblemContent & { revisionId?: string };
}
