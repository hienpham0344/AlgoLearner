import { apiClient } from '@/services/apiClient';
import type { ApiResponse, PageResponse } from '@/types/api';

export interface AdminAssignmentQuestionSummary {
  questionId: string;
  questionType: string;
  title: string;
  prompt: string;
  orderIndex: number;
  points: number;
  questionWeight: number;
  codeCaseWeights: number[] | null;
  codeTestcaseCount: number | null;
  canEditCodeCaseWeights: boolean;
}

export interface AdminAssignmentSummary {
  assignmentId: string;
  classroomId: string;
  title: string;
  type: string;
  status: string;
  startTime: string | null;
  deadline: string | null;
  publishedRevisionId: string | null;
  createdAt: string;
  totalAttemptCount: number;
  submittedAttemptCount: number;
  gradedAttemptCount: number;
  questions: AdminAssignmentQuestionSummary[];
}

export interface AdminSubmissionSummary {
  attemptId: string;
  studentId: string;
  studentFullName: string | null;
  studentEmail: string;
  attemptNumber: number;
  status: string;
  score: number | null;
  maxScore: number | null;
  submittedAt: string;
  gradedAt: string | null;
  late: boolean;
  currentEvaluationId: string | null;
  publishedEvaluationId: string | null;
  gradeSource: string | null;
  evaluationCount: number;
  revisionId: string | null;
  snapshotProvenance: string;
}

export interface AdminEvaluationRecord {
  id: string;
  kind: string;
  autoScore: number | null;
  manualScore: number | null;
  overriddenScore: number | null;
  finalScore: number | null;
  complete: boolean;
  reason: string | null;
  parts: string | null;
}

export interface AdminClassroomPracticeSummary {
  id: string;
  classroomId: string;
  lessonId: string | null;
  title: string;
  problemType: string;
  status: string;
  available: boolean;
  allowedLanguages: string[];
  timeLimitMs: number;
  memoryLimitMb: number;
  completionStatus: string | null;
  createdAt: string;
  updatedAt: string;
}

export type RejudgeTarget = 'ORIGINAL' | 'LATEST_PUBLISHED';

export const adminClassroomInspectKeys = {
  all: ['admin', 'classroom-inspect'] as const,
  assignments: (classId: string) => [...adminClassroomInspectKeys.all, 'assignments', classId] as const,
  submissions: (classId: string, assignmentId: string) => [...adminClassroomInspectKeys.all, 'submissions', classId, assignmentId] as const,
  evaluations: (classId: string, assignmentId: string, attemptId: string) => [...adminClassroomInspectKeys.all, 'evaluations', classId, assignmentId, attemptId] as const,
  practices: (classId: string, page = 0, size = 20) => [...adminClassroomInspectKeys.all, 'practices', classId, page, size] as const,
};

const assignmentsPath = (classId: string) => `/admin/classrooms/${encodeURIComponent(classId)}/assignments`;
const assignmentPath = (classId: string, assignmentId: string) => `${assignmentsPath(classId)}/${encodeURIComponent(assignmentId)}`;

export const adminClassroomInspectApi = {
  async assignments(classId: string, signal?: AbortSignal) {
    return (await apiClient.get<ApiResponse<AdminAssignmentSummary[]>>(assignmentsPath(classId), { signal })).data.data;
  },

  async submissions(classId: string, assignmentId: string, signal?: AbortSignal) {
    return (await apiClient.get<ApiResponse<AdminSubmissionSummary[]>>(`${assignmentPath(classId, assignmentId)}/submissions`, { signal })).data.data;
  },

  async rejudge(classId: string, assignmentId: string, input: { reason: string; target?: RejudgeTarget }): Promise<void> {
    await apiClient.post(`${assignmentPath(classId, assignmentId)}/rejudge`, { ...input, reason: input.reason.trim() });
  },

  async evaluations(classId: string, assignmentId: string, attemptId: string, signal?: AbortSignal) {
    const path = `${assignmentPath(classId, assignmentId)}/submissions/${encodeURIComponent(attemptId)}/evaluations`;
    return (await apiClient.get<ApiResponse<AdminEvaluationRecord[]>>(path, { signal })).data.data;
  },

  async updateCodeCaseWeights(classId: string, assignmentId: string, questionId: string, input: { weights: number[]; reason: string }) {
    const path = `${assignmentPath(classId, assignmentId)}/questions/${encodeURIComponent(questionId)}/code-case-weights`;
    return (await apiClient.patch<ApiResponse<{ questionId: string; weights: number[] }>>(path, { ...input, reason: input.reason.trim() })).data.data;
  },

  async practices(classId: string, page = 0, size = 20, signal?: AbortSignal): Promise<PageResponse<AdminClassroomPracticeSummary>> {
    const response = await apiClient.get<PageResponse<AdminClassroomPracticeSummary> | ApiResponse<PageResponse<AdminClassroomPracticeSummary>>>(
      `/classrooms/${encodeURIComponent(classId)}/practices`, { params: { page, size }, signal },
    );
    const payload = response.data.data;
    return 'pagination' in payload ? { ...response.data, data: payload } : payload;
  },
};

export interface AdminClassroomInspectDemo {
  assignments: AdminAssignmentSummary[];
  submissions: Record<string, AdminSubmissionSummary[]>;
  evaluations: Record<string, AdminEvaluationRecord[]>;
  practices: AdminClassroomPracticeSummary[];
}

export function createAdminClassroomInspectDemo(classroomId: string): AdminClassroomInspectDemo {
  const createdAt = '2026-10-19T02:00:00Z';
  const submittedAt = '2026-10-22T10:10:00Z';
  const gradedAt = '2026-10-22T10:11:00Z';
  const codeQuestion: AdminAssignmentQuestionSummary = {
    questionId: 'shortest-path-code', title: 'Shortest path on a grid', prompt: 'Find the minimum number of moves with BFS.',
    questionType: 'CODE', orderIndex: 0, points: 10, questionWeight: 1,
    codeCaseWeights: [1, 2, 2], codeTestcaseCount: 3, canEditCodeCaseWeights: true,
  };
  return {
    assignments: [
      {
        assignmentId: 'graph-traversal', classroomId, title: 'Graph Traversal Lab', type: 'CODE', status: 'PUBLISHED',
        startTime: createdAt, deadline: '2026-10-23T16:59:00Z', publishedRevisionId: 'graph-revision-1', createdAt,
        totalAttemptCount: 1, submittedAttemptCount: 1, gradedAttemptCount: 1, questions: [codeQuestion],
      },
      {
        assignmentId: 'dynamic-programming', classroomId, title: 'Dynamic Programming Notes', type: 'ESSAY', status: 'DRAFT',
        startTime: null, deadline: null, publishedRevisionId: null, createdAt,
        totalAttemptCount: 0, submittedAttemptCount: 0, gradedAttemptCount: 0,
        questions: [{ questionId: 'coin-change', questionType: 'ESSAY', title: 'Coin change recurrence', prompt: 'Explain the recurrence.',
          orderIndex: 0, points: 10, questionWeight: 1, codeCaseWeights: null, codeTestcaseCount: null, canEditCodeCaseWeights: false }],
      },
    ],
    submissions: {
      'graph-traversal': [{
        attemptId: 'graph-attempt-1', studentId: 'demo-student', studentFullName: 'Linh Nguyễn', studentEmail: 'linh@example.test',
        attemptNumber: 1, status: 'GRADED', score: 8, maxScore: 10, submittedAt, gradedAt, late: false,
        currentEvaluationId: 'graph-evaluation-1', publishedEvaluationId: 'graph-evaluation-1', gradeSource: 'AUTO',
        evaluationCount: 1, revisionId: 'graph-revision-1', snapshotProvenance: 'ORIGINAL',
      }],
    },
    evaluations: {
      'graph-attempt-1': [{
        id: 'graph-evaluation-1', kind: 'INITIAL', autoScore: 8, manualScore: null, overriddenScore: null,
        finalScore: 8, complete: true, reason: null, parts: JSON.stringify({ question: 'Shortest path on a grid', passed: 2, total: 3 }),
      }],
    },
    practices: [
      { id: 'balanced-brackets', classroomId, lessonId: null, title: 'Balanced Brackets', problemType: 'CODE',
        status: 'PUBLISHED', available: true, allowedLanguages: ['JAVA', 'PYTHON'], timeLimitMs: 1000, memoryLimitMb: 128,
        completionStatus: null, createdAt, updatedAt: gradedAt },
      { id: 'merge-intervals', classroomId, lessonId: null, title: 'Merge Intervals', problemType: 'CODE',
        status: 'DRAFT', available: false, allowedLanguages: ['PYTHON'], timeLimitMs: 2000, memoryLimitMb: 256,
        completionStatus: null, createdAt, updatedAt: createdAt },
    ],
  };
}
