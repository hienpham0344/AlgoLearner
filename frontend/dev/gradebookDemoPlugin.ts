import { isOfflineRequest } from './backendFirstPlugin';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

const nowIso = '2026-12-01T02:30:00Z';

type GradeSourceType = 'ASSIGNMENT' | 'QUIZ';
type GradeStatus = 'GRADED' | 'UNGRADED' | 'PENDING' | 'NOT_SUBMITTED';
type GradeMode = 'RAW' | 'WEIGHTED';

interface DemoSchemeItem {
  sourceType: GradeSourceType;
  sourceId: string;
  weight: number | null;
  required: boolean;
}

interface DemoScheme {
  revisionId: string | null;
  revisionNumber: number | null;
  mode: GradeMode | null;
  version: number;
  items: DemoSchemeItem[];
  reason: string | null;
  createdBy: string | null;
  createdAt: string | null;
}

interface DemoSubmission {
  attemptId: string;
  studentId: string;
  submittedAt: string;
  late: boolean;
  status: string;
  answers: Array<{
    questionId: string;
    selectedOptionIds: string[] | null;
    essay: string | null;
    fileUrl: string | null;
    code: string | null;
  }>;
}

interface DemoCell {
  sourceType: GradeSourceType;
  sourceId: string;
  earnedPoints: number | null;
  possiblePoints: number | null;
  status: GradeStatus;
  published: boolean;
  rejudgePending: boolean;
  provenance: {
    attemptId: string | null;
    evaluationId: string | null;
    quizOverrideId: number | null;
    assignmentRevisionId: string | null;
    snapshotKind: 'ASSIGNMENT_ATTEMPT' | 'QUIZ_ATTEMPT' | 'LEGACY_MISSING' | null;
  } | null;
  progress: {
    completed: boolean;
    submissionCount: number;
    lateSubmissionCount: number;
  };
  attempts: DemoSubmission[];
}

interface DemoStudentRow {
  student: { studentId: string; username: string };
  grades: DemoCell[];
}

interface DemoClassRecord {
  id: string;
  name: string;
  description: string;
  status: 'ACTIVE' | 'ARCHIVED';
  assignments: Array<{
    id: string;
    title: string;
    type: 'GRADED' | 'UNGRADED';
    status: 'PUBLISHED' | 'DRAFT';
    maxAttempts: number;
    questions: Array<{ id: string; title: string }>;
  }>;
  quizzes: Array<{
    id: string;
    title: string;
    status: 'PUBLISHED' | 'CLOSED';
    graded: boolean;
    questions: Array<{
      id: string;
      prompt: string;
      type: 'SINGLE_CHOICE';
      scoring: 'ALL_OR_NOTHING';
      points: number;
      explanation: string | null;
      options: Array<{ id: string; text: string; correct: boolean; weight: null }>;
    }>;
  }>;
  scheme: DemoScheme;
  students: DemoStudentRow[];
}

const DEMO_CLASSROOM_META: Record<string, { name: string; description: string; status: 'ACTIVE' | 'ARCHIVED' }> = {
  'cls-algo-2026': {
    name: 'Data Structures & Advanced Algorithms',
    description: 'Graph traversal, dynamic programming, network flow, and balanced trees.',
    status: 'ACTIVE',
  },
  'cls-cp-lab': {
    name: 'Competitive Programming Laboratory',
    description: 'ICPC & IOI algorithmic problem solving.',
    status: 'ACTIVE',
  },
  'cls-web-eng': {
    name: 'Full-Stack Software Engineering',
    description: 'TypeScript, Spring Boot services, and automated verification.',
    status: 'ACTIVE',
  },
  'cls-locked-code': {
    name: 'Operating Systems & Concurrency',
    description: 'Threads, memory paging, and synchronization.',
    status: 'ACTIVE',
  },
  'cls-expired-code': {
    name: 'Foundations of Computer Vision',
    description: 'Edge filtering and photometric transforms.',
    status: 'ACTIVE',
  },
  'cls-archived-py': {
    name: 'Introduction to Python & Scripting (Spring 2025)',
    description: 'Archived cohort preserved in read-only mode.',
    status: 'ARCHIVED',
  },
};

function createDemoClass(classId: string): DemoClassRecord {
  const meta = DEMO_CLASSROOM_META[classId] ?? {
    name: `Demo Classroom (${classId})`,
    description: 'Offline auth-demo classroom workspace.',
    status: 'ACTIVE' as const,
  };

  const asg1 = 'demo-asg-1111';
  const asg2 = 'demo-asg-2222';
  const asgUngraded = 'demo-asg-3333';
  const quiz1 = 'demo-quiz-4444';

  const qA1 = 'demo-q-asg-1';
  const qA2 = 'demo-q-asg-2';
  const qQ1 = 'demo-q-quiz-1';
  const opt1 = 'demo-opt-1';
  const opt2 = 'demo-opt-2';

  return {
    id: classId,
    name: meta.name,
    description: meta.description,
    status: meta.status,
    assignments: [
      {
        id: asg1,
        title: 'Graph Traversal Lab',
        type: 'GRADED',
        status: 'PUBLISHED',
        maxAttempts: 3,
        questions: [{ id: qA1, title: 'Implement BFS shortest path with complexity notes' }],
      },
      {
        id: asg2,
        title: 'Dynamic Programming Contest',
        type: 'GRADED',
        status: 'PUBLISHED',
        maxAttempts: 5,
        questions: [{ id: qA2, title: 'Optimize 0/1 Knapsack state transitions' }],
      },
      {
        id: asgUngraded,
        title: 'Warmup Complexity Checklist',
        type: 'UNGRADED',
        status: 'PUBLISHED',
        maxAttempts: 0,
        questions: [],
      },
    ],
    quizzes: [
      {
        id: quiz1,
        title: 'Midterm Complexity Quiz',
        status: 'PUBLISHED',
        graded: true,
        questions: [
          {
            id: qQ1,
            prompt: 'Which time complexity guarantees amortized O(1) hash table lookup under uniform hashing?',
            type: 'SINGLE_CHOICE',
            scoring: 'ALL_OR_NOTHING',
            points: 10,
            explanation: 'Expected chain length stays O(1) when load factor alpha is bounded.',
            options: [
              { id: opt1, text: 'Bounded load factor alpha = n / m', correct: true, weight: null },
              { id: opt2, text: 'Unbalanced binary tree buckets without resizing', correct: false, weight: null },
            ],
          },
        ],
      },
    ],
    scheme: {
      revisionId: 'demo-rev-1',
      revisionNumber: 1,
      mode: 'WEIGHTED',
      version: 1,
      items: [
        { sourceType: 'ASSIGNMENT', sourceId: asg1, weight: 40, required: true },
        { sourceType: 'ASSIGNMENT', sourceId: asg2, weight: 35, required: true },
        { sourceType: 'QUIZ', sourceId: quiz1, weight: 25, required: false },
      ],
      reason: 'Initial balanced course weighting',
      createdBy: 'teacher',
      createdAt: '2026-11-28T09:00:00Z',
    },
    students: [
      {
        student: { studentId: 'student-1-aa11', username: 'alex_chen' },
        grades: [
          {
            sourceType: 'ASSIGNMENT',
            sourceId: asg1,
            earnedPoints: 9.5,
            possiblePoints: 10,
            status: 'GRADED',
            published: true,
            rejudgePending: false,
            provenance: { attemptId: 'att-alex-1', evaluationId: 'eval-1', quizOverrideId: null, assignmentRevisionId: 'rev-1', snapshotKind: 'ASSIGNMENT_ATTEMPT' },
            progress: { completed: true, submissionCount: 2, lateSubmissionCount: 0 },
            attempts: [
              {
                attemptId: 'att-alex-1',
                studentId: 'student-1-aa11',
                submittedAt: '2026-11-29T14:20:00Z',
                late: false,
                status: 'SUBMITTED',
                answers: [{ questionId: qA1, selectedOptionIds: null, essay: 'Used a FIFO queue with visited tracking for O(V + E).', fileUrl: null, code: 'def bfs(adj, start):\n    dist = {start: 0}\n    return dist' }],
              },
            ],
          },
          {
            sourceType: 'ASSIGNMENT',
            sourceId: asg2,
            earnedPoints: 8,
            possiblePoints: 10,
            status: 'GRADED',
            published: true,
            rejudgePending: false,
            provenance: { attemptId: 'att-alex-2', evaluationId: 'eval-2', quizOverrideId: null, assignmentRevisionId: 'rev-1', snapshotKind: 'ASSIGNMENT_ATTEMPT' },
            progress: { completed: true, submissionCount: 1, lateSubmissionCount: 0 },
            attempts: [
              {
                attemptId: 'att-alex-2',
                studentId: 'student-1-aa11',
                submittedAt: '2026-11-30T10:05:00Z',
                late: false,
                status: 'SUBMITTED',
                answers: [{ questionId: qA2, selectedOptionIds: null, essay: 'Rolling 1D DP array from W down to w[i].', fileUrl: null, code: 'for w in range(cap, weight - 1, -1):\n    dp[w] = max(dp[w], dp[w - weight] + val)' }],
              },
            ],
          },
          {
            sourceType: 'ASSIGNMENT',
            sourceId: asgUngraded,
            earnedPoints: null,
            possiblePoints: null,
            status: 'UNGRADED',
            published: false,
            rejudgePending: false,
            provenance: null,
            progress: { completed: true, submissionCount: 1, lateSubmissionCount: 0 },
            attempts: [],
          },
          {
            sourceType: 'QUIZ',
            sourceId: quiz1,
            earnedPoints: 10,
            possiblePoints: 10,
            status: 'GRADED',
            published: true,
            rejudgePending: false,
            provenance: { attemptId: 'att-alex-q1', evaluationId: null, quizOverrideId: null, assignmentRevisionId: null, snapshotKind: 'QUIZ_ATTEMPT' },
            progress: { completed: true, submissionCount: 1, lateSubmissionCount: 0 },
            attempts: [
              {
                attemptId: 'att-alex-q1',
                studentId: 'student-1-aa11',
                submittedAt: '2026-11-29T08:40:00Z',
                late: false,
                status: 'SUBMITTED',
                answers: [{ questionId: qQ1, selectedOptionIds: [opt1], essay: null, fileUrl: null, code: null }],
              },
            ],
          },
        ],
      },
      {
        student: { studentId: 'student-2-bb22', username: 'maria_garcia' },
        grades: [
          {
            sourceType: 'ASSIGNMENT',
            sourceId: asg1,
            earnedPoints: 7.5,
            possiblePoints: 10,
            status: 'GRADED',
            published: true,
            rejudgePending: true,
            provenance: { attemptId: 'att-maria-1', evaluationId: 'eval-3', quizOverrideId: null, assignmentRevisionId: 'rev-1', snapshotKind: 'ASSIGNMENT_ATTEMPT' },
            progress: { completed: true, submissionCount: 1, lateSubmissionCount: 1 },
            attempts: [
              {
                attemptId: 'att-maria-1',
                studentId: 'student-2-bb22',
                submittedAt: '2026-11-30T19:45:00Z',
                late: true,
                status: 'SUBMITTED',
                answers: [{ questionId: qA1, selectedOptionIds: null, essay: 'Handled disconnected components via outer loop.', fileUrl: null, code: 'from collections import deque\nq = deque([start])' }],
              },
            ],
          },
          {
            sourceType: 'ASSIGNMENT',
            sourceId: asg2,
            earnedPoints: null,
            possiblePoints: 10,
            status: 'PENDING',
            published: false,
            rejudgePending: false,
            provenance: { attemptId: 'att-maria-2', evaluationId: null, quizOverrideId: null, assignmentRevisionId: 'rev-1', snapshotKind: 'ASSIGNMENT_ATTEMPT' },
            progress: { completed: true, submissionCount: 1, lateSubmissionCount: 0 },
            attempts: [
              {
                attemptId: 'att-maria-2',
                studentId: 'student-2-bb22',
                submittedAt: '2026-12-01T01:15:00Z',
                late: false,
                status: 'SUBMITTED',
                answers: [{ questionId: qA2, selectedOptionIds: null, essay: 'Awaiting manual essay rubric check.', fileUrl: null, code: 'dp = [0] * (W + 1)' }],
              },
            ],
          },
          {
            sourceType: 'ASSIGNMENT',
            sourceId: asgUngraded,
            earnedPoints: null,
            possiblePoints: null,
            status: 'NOT_SUBMITTED',
            published: false,
            rejudgePending: false,
            provenance: null,
            progress: { completed: false, submissionCount: 0, lateSubmissionCount: 0 },
            attempts: [],
          },
          {
            sourceType: 'QUIZ',
            sourceId: quiz1,
            earnedPoints: 0,
            possiblePoints: 10,
            status: 'GRADED',
            published: true,
            rejudgePending: false,
            provenance: { attemptId: 'att-maria-q1', evaluationId: null, quizOverrideId: null, assignmentRevisionId: null, snapshotKind: 'QUIZ_ATTEMPT' },
            progress: { completed: true, submissionCount: 1, lateSubmissionCount: 0 },
            attempts: [
              {
                attemptId: 'att-maria-q1',
                studentId: 'student-2-bb22',
                submittedAt: '2026-11-29T09:10:00Z',
                late: false,
                status: 'SUBMITTED',
                answers: [{ questionId: qQ1, selectedOptionIds: [opt2], essay: null, fileUrl: null, code: null }],
              },
            ],
          },
        ],
      },
      {
        student: { studentId: 'student-3-cc33', username: 'david_kim' },
        grades: [
          {
            sourceType: 'ASSIGNMENT',
            sourceId: asg1,
            earnedPoints: 10,
            possiblePoints: 10,
            status: 'GRADED',
            published: true,
            rejudgePending: false,
            provenance: { attemptId: 'att-david-1', evaluationId: 'eval-4', quizOverrideId: null, assignmentRevisionId: 'rev-1', snapshotKind: 'ASSIGNMENT_ATTEMPT' },
            progress: { completed: true, submissionCount: 1, lateSubmissionCount: 0 },
            attempts: [
              {
                attemptId: 'att-david-1',
                studentId: 'student-3-cc33',
                submittedAt: '2026-11-28T16:00:00Z',
                late: false,
                status: 'SUBMITTED',
                answers: [{ questionId: qA1, selectedOptionIds: null, essay: 'Clean iterative BFS with parent reconstruction.', fileUrl: null, code: 'parent = {start: None}' }],
              },
            ],
          },
          {
            sourceType: 'ASSIGNMENT',
            sourceId: asg2,
            earnedPoints: null,
            possiblePoints: 10,
            status: 'NOT_SUBMITTED',
            published: false,
            rejudgePending: false,
            provenance: null,
            progress: { completed: false, submissionCount: 0, lateSubmissionCount: 0 },
            attempts: [],
          },
          {
            sourceType: 'ASSIGNMENT',
            sourceId: asgUngraded,
            earnedPoints: null,
            possiblePoints: null,
            status: 'UNGRADED',
            published: false,
            rejudgePending: false,
            provenance: null,
            progress: { completed: true, submissionCount: 1, lateSubmissionCount: 0 },
            attempts: [],
          },
          {
            sourceType: 'QUIZ',
            sourceId: quiz1,
            earnedPoints: 10,
            possiblePoints: 10,
            status: 'GRADED',
            published: true,
            rejudgePending: false,
            provenance: { attemptId: 'att-david-q1', evaluationId: null, quizOverrideId: null, assignmentRevisionId: null, snapshotKind: 'QUIZ_ATTEMPT' },
            progress: { completed: true, submissionCount: 1, lateSubmissionCount: 0 },
            attempts: [
              {
                attemptId: 'att-david-q1',
                studentId: 'student-3-cc33',
                submittedAt: '2026-11-29T08:25:00Z',
                late: false,
                status: 'SUBMITTED',
                answers: [{ questionId: qQ1, selectedOptionIds: [opt1], essay: null, fileUrl: null, code: null }],
              },
            ],
          },
        ],
      },
    ],
  };
}
function keyOf(sourceType: GradeSourceType, sourceId: string) {
  return `${sourceType}:${sourceId}`;
}

function computeOverall(row: DemoStudentRow, scheme: DemoScheme) {
  const byKey = new Map(row.grades.map(cell => [keyOf(cell.sourceType, cell.sourceId), cell]));
  const items = scheme.items;
  if (items.length === 0) return { current: null, finalGrade: null };

  let currentEarned = 0;
  let currentPossible = 0;
  let finalPossible = 0;
  let allRequiredResolved = true;

  for (const item of items) {
    const cell = byKey.get(keyOf(item.sourceType, item.sourceId));
    const isResolved = cell?.status === 'GRADED' && cell.earnedPoints !== null && (cell.possiblePoints ?? 0) > 0;
    if (item.required && cell?.status === 'PENDING') {
      allRequiredResolved = false;
    }
    if (item.required && cell?.status === 'NOT_SUBMITTED') {
      allRequiredResolved = false;
    }
    if (scheme.mode === 'RAW') {
      const possible = cell?.possiblePoints ?? 10;
      finalPossible += possible;
      if (isResolved && cell && cell.earnedPoints !== null) {
        currentEarned += cell.earnedPoints;
        currentPossible += possible;
      }
    } else {
      const weight = item.weight ?? 0;
      finalPossible += weight;
      if (isResolved && cell && cell.earnedPoints !== null && cell.possiblePoints) {
        currentEarned += (cell.earnedPoints / cell.possiblePoints) * weight;
        currentPossible += weight;
      }
    }
  }

  const current = currentPossible > 0
    ? {
        earnedPoints: Number(currentEarned.toFixed(2)),
        possiblePoints: Number(currentPossible.toFixed(2)),
        percentage: Number(((currentEarned / currentPossible) * 100).toFixed(2)),
      }
    : null;

  const finalGrade = allRequiredResolved && finalPossible > 0
    ? {
        earnedPoints: Number(currentEarned.toFixed(2)),
        possiblePoints: Number(finalPossible.toFixed(2)),
        percentage: Number(((currentEarned / finalPossible) * 100).toFixed(2)),
      }
    : null;

  return { current, finalGrade };
}

function jsonOk(response: ServerResponse, status: number, data: unknown) {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.end(JSON.stringify({ success: true, message: 'OK', data, timestamp: new Date().toISOString() }));
}

function jsonErr(response: ServerResponse, status: number, errorCode: string, message: string) {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.end(JSON.stringify({ success: false, errorCode, message, timestamp: new Date().toISOString() }));
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  let raw = '';
  for await (const chunk of request) {
    raw += chunk.toString();
    if (raw.length > 65_536) throw new Error('Payload too large');
  }
  return raw ? JSON.parse(raw) : {};
}

function paginate<T>(items: T[], page: number, size: number) {
  const safePage = Math.max(0, page);
  const safeSize = Math.max(1, size);
  const slice = items.slice(safePage * safeSize, (safePage + 1) * safeSize);
  const totalPages = items.length === 0 ? 0 : Math.ceil(items.length / safeSize);
  return {
    items: slice,
    pagination: {
      page: safePage,
      size: safeSize,
      totalElements: items.length,
      totalPages,
      isFirst: safePage === 0,
      isLast: totalPages === 0 || safePage >= totalPages - 1,
    },
  };
}

/**
 * Offline Vite dev middleware backing Teacher Gradebook exploration under `auth-demo`.
 * Never handles `/api/v1/classrooms` list so ClassroomSourceRoute mock/backend selection stays unchanged.
 */
export function gradebookDemoPlugin(): Plugin {
  const stores = new Map<string, DemoClassRecord>();
  const getClass = (classId: string): DemoClassRecord => {
    let entry = stores.get(classId);
    if (!entry) {
      entry = createDemoClass(classId);
      stores.set(classId, entry);
    }
    return entry;
  };

  return {
    name: 'algolearner-gradebook-demo',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        if (!isOfflineRequest(request)) { next(); return; }
        const url = new URL(request.url || '/', 'http://localhost');
        const path = url.pathname;
        if (!path.startsWith('/api/v1/classrooms/')) { next(); return; }

        const token = request.headers.authorization;
        const suffix = path.slice('/api/v1/classrooms/'.length);
        const parts = suffix.split('/').filter(Boolean).map(decodeURIComponent);
        if (parts.length === 0) { next(); return; }

        const [classId, section, subId, subAction] = parts;
        const isTeacherOnly = section === 'gradebook';

        if (token !== 'Bearer mock-teacher') {
          if (isTeacherOnly) {
            jsonErr(response, token ? 403 : 401, token ? 'FORBIDDEN' : 'UNAUTHORIZED', 'Sign in as a teacher to view the demo gradebook.');
            return;
          }
          next();
          return;
        }

        const method = request.method || 'GET';
        const record = getClass(classId);

        if (parts.length === 1 && method === 'GET') {
          jsonOk(response, 200, {
            id: record.id,
            name: record.name,
            description: record.description,
            status: record.status,
            classCode: 'DEMO26',
            codeExpiresAt: null,
            codeLocked: false,
            joiningOpen: record.status === 'ACTIVE',
            joinMode: 'AUTO_JOIN',
            ownerId: 'backend-mock-teacher',
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          return;
        }

        if (section === 'assignments' && method === 'GET') {
          if (!subId) {
            jsonOk(response, 200, record.assignments.map(a => ({
              id: a.id,
              classroomId: record.id,
              title: a.title,
              type: a.type,
              status: a.status,
              maxAttempts: a.maxAttempts,
              createdAt: nowIso,
            })));
            return;
          }
          const assignment = record.assignments.find(a => a.id === subId);
          if (!assignment) {
            jsonErr(response, 404, 'RESOURCE_NOT_FOUND', 'Assignment not found.');
            return;
          }
          jsonOk(response, 200, {
            id: assignment.id,
            classroomId: record.id,
            title: assignment.title,
            description: 'Demo assignment overview',
            type: assignment.type,
            status: assignment.status,
            maxAttempts: assignment.maxAttempts,
            questions: assignment.questions,
            createdAt: nowIso,
          });
          return;
        }

        if (section === 'quizzes' && method === 'GET') {
          if (!subId) {
            jsonOk(response, 200, record.quizzes.map(q => ({
              id: q.id,
              classroomId: record.id,
              title: q.title,
              status: q.status,
              graded: q.graded,
              maxAttempts: 1,
              allowLate: false,
              opensAt: null,
              closesAt: null,
              durationSeconds: 1800,
            })));
            return;
          }
          const quiz = record.quizzes.find(q => q.id === subId);
          if (!quiz) {
            jsonErr(response, 404, 'RESOURCE_NOT_FOUND', 'Quiz not found.');
            return;
          }
          if (subAction === 'authoring') {
            jsonOk(response, 200, {
              title: quiz.title,
              graded: quiz.graded,
              opensAt: null,
              closesAt: null,
              durationSeconds: 1800,
              maxAttempts: 1,
              allowLate: false,
              shuffleQuestions: false,
              shuffleAnswers: false,
              releasePolicy: 'IMMEDIATE',
              timeoutMode: 'AUTO_SUBMIT',
              showCorrectAnswers: true,
              showExplanations: true,
              passingScore: 5,
              questions: quiz.questions,
            });
            return;
          }
          jsonOk(response, 200, {
            id: quiz.id,
            classroomId: record.id,
            title: quiz.title,
            status: quiz.status,
            graded: quiz.graded,
            maxAttempts: 1,
            allowLate: false,
            opensAt: null,
            closesAt: null,
            durationSeconds: 1800,
          });
          return;
        }

        if (section !== 'gradebook') {
          next();
          return;
        }

        if (parts.length === 2 && method === 'GET') {
          const search = (url.searchParams.get('search') || '').trim().toLowerCase();
          const page = Number(url.searchParams.get('page')) || 0;
          const size = Number(url.searchParams.get('size')) || 20;
          const filtered = record.students
            .filter(row => !search || row.student.username.toLowerCase().includes(search))
            .map(row => ({
              student: row.student,
              grades: row.grades.map(({ attempts: _attempts, ...cell }) => cell),
              overall: computeOverall(row, record.scheme),
            }));
          jsonOk(response, 200, paginate(filtered, page, size));
          return;
        }

        if (subId === 'students' && subAction && method === 'GET') {
          const row = record.students.find(entry => entry.student.studentId === subAction);
          if (!row) {
            jsonErr(response, 404, 'RESOURCE_NOT_FOUND', 'Student not found in this class.');
            return;
          }
          jsonOk(response, 200, {
            student: row.student,
            grades: row.grades.map(({ attempts: _attempts, ...cell }) => cell),
            overall: computeOverall(row, record.scheme),
          });
          return;
        }

        if (subId === 'summary' && method === 'GET') {
          const allCells = record.students.flatMap(row => row.grades);
          const gradedCells = allCells.filter(cell => cell.status === 'GRADED').length;
          const completedCells = allCells.filter(cell => cell.progress.completed).length;
          const submissions = allCells.reduce((sum, cell) => sum + cell.progress.submissionCount, 0);
          const lateSubmissions = allCells.reduce((sum, cell) => sum + cell.progress.lateSubmissionCount, 0);
          const currents = record.students
            .map(row => computeOverall(row, record.scheme).current?.percentage)
            .filter((value): value is number => typeof value === 'number');
          const averageCurrentPercentage = currents.length > 0
            ? Number((currents.reduce((sum, v) => sum + v, 0) / currents.length).toFixed(2))
            : null;
          jsonOk(response, 200, {
            students: record.students.length,
            items: record.assignments.length + record.quizzes.length,
            gradedCells,
            completedCells,
            submissions,
            lateSubmissions,
            averageCurrentPercentage,
          });
          return;
        }

        if (subId === 'scheme' && method === 'GET') {
          jsonOk(response, 200, record.scheme);
          return;
        }

        if (subId === 'scheme-preview' && method === 'POST') {
          const payload = await readJsonBody(request) as { items?: Array<{ sourceType: GradeSourceType; sourceId: string }> };
          const items = Array.isArray(payload.items) ? payload.items : [];
          const count = items.length;
          const baseUnits = count > 0 ? Math.floor(1_000_000 / count) : 0;
          const remUnits = count > 0 ? 1_000_000 % count : 0;
          jsonOk(response, 200, items.map((item, idx) => ({
            sourceType: item.sourceType,
            sourceId: item.sourceId,
            weight: Number(((baseUnits + (idx < remUnits ? 1 : 0)) / 10_000).toFixed(4)),
            required: true,
          })));
          return;
        }

        if (subId === 'scheme' && method === 'PUT') {
          if (record.status === 'ARCHIVED') {
            jsonErr(response, 422, 'CLASSROOM_ARCHIVED', 'Archived classes cannot change grade schemes.');
            return;
          }
          const payload = await readJsonBody(request) as {
            mode?: GradeMode;
            expectedVersion?: number;
            items?: DemoSchemeItem[];
            reason?: string;
          };
          if (payload.expectedVersion !== record.scheme.version) {
            jsonErr(response, 409, 'VERSION_CONFLICT', 'Scheme version mismatch.');
            return;
          }
          record.scheme = {
            revisionId: `demo-rev-${record.scheme.version + 1}`,
            revisionNumber: (record.scheme.revisionNumber ?? 0) + 1,
            mode: payload.mode ?? 'WEIGHTED',
            version: record.scheme.version + 1,
            items: payload.items ?? [],
            reason: payload.reason ?? null,
            createdBy: 'teacher',
            createdAt: new Date().toISOString(),
          };
          jsonOk(response, 200, record.scheme);
          return;
        }

        if (subId === 'items' && parts.length === 5 && subAction && parts[4] === 'submissions' && method === 'GET') {
          const sourceType = (url.searchParams.get('sourceType') || 'ASSIGNMENT') as GradeSourceType;
          const studentId = url.searchParams.get('studentId') || '';
          const page = Number(url.searchParams.get('page')) || 0;
          const row = record.students.find(s => s.student.studentId === studentId);
          const cell = row?.grades.find(g => g.sourceType === sourceType && g.sourceId === subAction);
          jsonOk(response, 200, paginate(cell?.attempts ?? [], page, 20));
          return;
        }

        if (subId === 'export' && method === 'GET') {
          const format = url.searchParams.get('format') === 'xlsx' ? 'xlsx' : 'csv';
          const lines = ['username,current_percentage,final_percentage'];
          for (const row of record.students) {
            const overall = computeOverall(row, record.scheme);
            lines.push(`${row.student.username},${overall.current?.percentage ?? ''},${overall.finalGrade?.percentage ?? ''}`);
          }
          response.statusCode = 200;
          response.setHeader('Content-Type', format === 'xlsx' ? 'text/csv; charset=utf-8' : 'text/csv; charset=utf-8');
          response.setHeader('Content-Disposition', `attachment; filename="gradebook-${record.id}.${format}"`);
          response.setHeader('Cache-Control', 'no-store');
          response.end(`${lines.join('\n')}\n`);
          return;
        }

        next();
      });
    },
  };
}
