import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import type { Plugin } from 'vite';
import { isOfflineRequest } from './backendFirstPlugin';

type Role = 'STUDENT' | 'TEACHER' | 'ADMIN';

interface DemoActor {
  id: string;
  role: Role;
  username: string;
}

interface AssignmentEvalItem {
  id: string;
  kind: 'AUTO' | 'MANUAL' | 'OVERRIDE' | 'REJUDGE';
  autoScore: number | null;
  manualScore: number | null;
  overriddenScore: number | null;
  finalScore: number | null;
  complete: boolean;
  reason: string | null;
  parts: string | null;
  actorId: string | null;
  createdAt: string;
}

interface QuizOverrideItem {
  id: string;
  actorId: string;
  originalScore: number;
  finalScore: number;
  reason: string;
  createdAt: string;
}

interface DemoGradeItem {
  sourceType: 'ASSIGNMENT' | 'QUIZ';
  sourceId: string;
  title: string;
  weightUnits: number;
  possiblePoints: number;
  authoringDate: string;
}

interface DemoStudentState {
  studentId: string;
  username: string;
  // Earned points on item's possiblePoints scale
  assignmentScores: Record<string, { attemptId: string; submittedAt: string; autoScore: number; manualScore: number | null; overriddenScore: number | null; finalScore: number; evals: AssignmentEvalItem[] }>;
  // Percentage 0..100 for quizzes
  quizScores: Record<string, { attemptId: string; submittedAt: string; originalPct: number; finalPct: number; overrides: QuizOverrideItem[] }>;
  publishedFinalPct: number | null;
}

interface DemoHistoryItem {
  id: number;
  studentId: string | null;
  actorId: string | null;
  schemeRevisionId: string;
  action: 'SCHEME_APPLIED' | 'SCHEME_RECALCULATED' | 'SOURCE_RECALCULATED';
  reason: string | null;
  previousValue: unknown;
  currentValue: unknown;
  occurredAt: string;
}

interface DemoClassState {
  classId: string;
  name: string;
  visibility: { showOverall: boolean; version: number };
  schemeVersion: number;
  schemeRevisionId: string;
  items: DemoGradeItem[];
  students: DemoStudentState[];
  history: DemoHistoryItem[];
  idempotencyStore: Map<string, { fingerprint: string; response: unknown }>;
  nextHistoryId: number;
}

const isoAgo = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3_600_000).toISOString();

function parseActor(request: IncomingMessage): DemoActor | null {
  const token = request.headers.authorization;
  if (token === 'Bearer mock-student') {
    return { id: 'offline-student', role: 'STUDENT', username: 'learner' };
  }
  if (token === 'Bearer mock-teacher') {
    return { id: 'offline-teacher', role: 'TEACHER', username: 'teacher' };
  }
  if (token === 'Bearer mock-admin') {
    return { id: 'offline-admin', role: 'ADMIN', username: 'admin' };
  }
  return null;
}

function sendJson(response: ServerResponse, status: number, body: unknown) {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.end(JSON.stringify(body));
}

function ok(response: ServerResponse, data: unknown, status = 200) {
  sendJson(response, status, {
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
}

function fail(response: ServerResponse, status: number, errorCode: string, message: string, path: string) {
  sendJson(response, status, {
    success: false,
    errorCode,
    message,
    path,
    timestamp: new Date().toISOString(),
  });
}

async function readBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = '';
  for await (const chunk of request) {
    raw += chunk.toString();
    if (raw.length > 65_536) throw new Error('Payload too large');
  }
  if (!raw.trim()) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

const DEMO_CLASS_TITLES: Record<string, string> = {
  'demo-class-1': 'Algorithms & Data Structures',
  'demo-class-2': 'Programming Fundamentals',
  'cls-algo-2026': 'Algorithms & Data Structures',
  'cls-cp-lab': 'Competitive Programming Lab',
  'cls-web-eng': 'Web Engineering',
  'cls-archived-py': 'Python Fundamentals (Archived)',
};

function createInitialClassState(classId: string): DemoClassState {
  return {
    classId,
    name: DEMO_CLASS_TITLES[classId] ?? 'Algorithms & Data Structures',
    visibility: { showOverall: true, version: 1 },
    schemeVersion: 3,
    schemeRevisionId: 'rev-demo-003',
    items: [
      {
        sourceType: 'ASSIGNMENT',
        sourceId: 'asgn-1',
        title: 'Sorting Lab — Merge & Quick',
        weightUnits: 400_000,
        possiblePoints: 100,
        authoringDate: isoAgo(120),
      },
      {
        sourceType: 'QUIZ',
        sourceId: 'quiz-1',
        title: 'Complexity & Recurrences Quiz',
        weightUnits: 300_000,
        possiblePoints: 20,
        authoringDate: isoAgo(96),
      },
      {
        sourceType: 'ASSIGNMENT',
        sourceId: 'asgn-2',
        title: 'Binary Heap Priority Queue',
        weightUnits: 300_000,
        possiblePoints: 100,
        authoringDate: isoAgo(48),
      },
    ],
    students: [
      {
        studentId: 'offline-student',
        username: 'learner',
        assignmentScores: {
          'asgn-1': {
            attemptId: 'att-asgn-1-learner',
            submittedAt: isoAgo(72),
            autoScore: 84,
            manualScore: null,
            overriddenScore: 88,
            finalScore: 88,
            evals: [
              {
                id: 'ev-1',
                kind: 'AUTO',
                autoScore: 84,
                manualScore: null,
                overriddenScore: null,
                finalScore: 84,
                complete: true,
                reason: 'Passed 16 / 18 sandbox testcases',
                parts: null,
                actorId: null,
                createdAt: isoAgo(71),
              },
              {
                id: 'ev-2',
                kind: 'OVERRIDE',
                autoScore: 84,
                manualScore: null,
                overriddenScore: 88,
                finalScore: 88,
                complete: true,
                reason: 'Partial credit for logic',
                parts: null,
                actorId: 'offline-teacher',
                createdAt: isoAgo(40),
              },
            ],
          },
          'asgn-2': {
            attemptId: 'att-asgn-2-learner',
            submittedAt: isoAgo(20),
            autoScore: 94,
            manualScore: null,
            overriddenScore: null,
            finalScore: 94,
            evals: [
              {
                id: 'ev-3',
                kind: 'AUTO',
                autoScore: 94,
                manualScore: null,
                overriddenScore: null,
                finalScore: 94,
                complete: true,
                reason: 'Passed all stress tests cleanly',
                parts: null,
                actorId: null,
                createdAt: isoAgo(19),
              },
            ],
          },
        },
        quizScores: {
          'quiz-1': {
            attemptId: 'att-quiz-1-learner',
            submittedAt: isoAgo(64),
            originalPct: 85,
            finalPct: 85,
            overrides: [],
          },
        },
        publishedFinalPct: 88.9,
      },
      {
        studentId: 'demo-student-2',
        username: 'minh.tran',
        assignmentScores: {
          'asgn-1': {
            attemptId: 'att-asgn-1-minh',
            submittedAt: isoAgo(70),
            autoScore: 76,
            manualScore: null,
            overriddenScore: null,
            finalScore: 76,
            evals: [
              {
                id: 'ev-minh-1',
                kind: 'AUTO',
                autoScore: 76,
                manualScore: null,
                overriddenScore: null,
                finalScore: 76,
                complete: true,
                reason: 'Automated test suite',
                parts: null,
                actorId: null,
                createdAt: isoAgo(69),
              },
            ],
          },
          'asgn-2': {
            attemptId: 'att-asgn-2-minh',
            submittedAt: isoAgo(18),
            autoScore: 82,
            manualScore: null,
            overriddenScore: null,
            finalScore: 82,
            evals: [
              {
                id: 'ev-minh-2',
                kind: 'AUTO',
                autoScore: 82,
                manualScore: null,
                overriddenScore: null,
                finalScore: 82,
                complete: true,
                reason: 'Automated test suite',
                parts: null,
                actorId: null,
                createdAt: isoAgo(17),
              },
            ],
          },
        },
        quizScores: {
          'quiz-1': {
            attemptId: 'att-quiz-1-minh',
            submittedAt: isoAgo(60),
            originalPct: 90,
            finalPct: 90,
            overrides: [],
          },
        },
        publishedFinalPct: null,
      },
    ],
    history: [
      {
        id: 1,
        studentId: null,
        actorId: 'offline-teacher',
        schemeRevisionId: 'rev-demo-003',
        action: 'SCHEME_APPLIED',
        reason: 'Standard weighted syllabus (40% Sorting, 30% Quiz, 30% Heap)',
        previousValue: { revisionNumber: 2, mode: 'RAW', items: [{}, {}] },
        currentValue: { revisionNumber: 3, mode: 'WEIGHTED', items: [{}, {}, {}] },
        occurredAt: isoAgo(48),
      },
      {
        id: 2,
        studentId: 'offline-student',
        actorId: 'offline-teacher',
        schemeRevisionId: 'rev-demo-003',
        action: 'SOURCE_RECALCULATED',
        reason: 'Partial credit for logic on Sorting Lab',
        previousValue: { current: { percentage: 87.3 }, finalGrade: null },
        currentValue: { current: { percentage: 88.9 }, finalGrade: { percentage: 88.9 } },
        occurredAt: isoAgo(40),
      },
    ],
    idempotencyStore: new Map(),
    nextHistoryId: 3,
  };
}

function computeStudentTotals(state: DemoClassState, student: DemoStudentState) {
  let earnedPoints = 0;
  let possiblePoints = 0;
  let weightedPct = 0;

  for (const item of state.items) {
    possiblePoints += item.possiblePoints;
    if (item.sourceType === 'ASSIGNMENT') {
      const rec = student.assignmentScores[item.sourceId];
      const earned = rec ? rec.finalScore : 0;
      earnedPoints += earned;
      weightedPct += (earned / item.possiblePoints) * (item.weightUnits / 10_000);
    } else {
      const rec = student.quizScores[item.sourceId];
      const pct = rec ? rec.finalPct : 0;
      const earned = (pct / 100) * item.possiblePoints;
      earnedPoints += earned;
      weightedPct += pct * (item.weightUnits / 1_000_000);
    }
  }

  const roundedPct = Number(weightedPct.toFixed(2));
  const roundedEarned = Number(earnedPoints.toFixed(2));
  return {
    current: { earnedPoints: roundedEarned, possiblePoints, percentage: roundedPct },
    finalGrade:
      student.publishedFinalPct !== null
        ? {
            earnedPoints: Number(((student.publishedFinalPct / 100) * possiblePoints).toFixed(2)),
            possiblePoints,
            percentage: student.publishedFinalPct,
          }
        : null,
  };
}

export function gradebookOverrideStudentDemoPlugin(): Plugin {
  const classrooms = new Map<string, DemoClassState>();

  const getState = (classId: string) => {
    let state = classrooms.get(classId);
    if (!state) {
      state = createInitialClassState(classId);
      classrooms.set(classId, state);
    }
    return state;
  };

  return {
    name: 'algolearn-gradebook-override-student-demo',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        if (!isOfflineRequest(request)) {
          next();
          return;
        }
        const url = new URL(request.url ?? '/', 'http://127.0.0.1');
        const pathname = url.pathname;
        const classMatch = pathname.match(/^\/api\/v1\/classrooms\/([^/]+)(\/.*)?$/);
        if (!classMatch) {
          next();
          return;
        }

        const classId = decodeURIComponent(classMatch[1]);
        const subpath = classMatch[2] ?? '';
        const method = request.method ?? 'GET';
        const isOverrideOrGovEndpoint =
          subpath === '/gradebook/me' ||
          subpath === '/gradebook/visibility' ||
          subpath === '/gradebook/publications' ||
          subpath === '/gradebook/history' ||
          subpath.includes('/override-grade') ||
          subpath.includes('/evaluations') ||
          subpath.includes('/grade-overrides');

        const isMainE2eDemoClass =
          classId === 'class-1' || classId === 'class-2' || classId === 'class-3';

        if (isMainE2eDemoClass && !isOverrideOrGovEndpoint) {
          next();
          return;
        }

        const actor = parseActor(request);

        const isTeacherOnly =
          (subpath === '/gradebook' && method === 'GET') ||
          subpath === '/gradebook/summary' ||
          subpath === '/gradebook/scheme' ||
          subpath === '/gradebook/scheme-preview' ||
          subpath === '/gradebook/visibility' ||
          subpath === '/gradebook/publications' ||
          subpath === '/gradebook/history' ||
          subpath === '/gradebook/export' ||
          subpath.startsWith('/gradebook/students/') ||
          subpath.startsWith('/gradebook/items/') ||
          subpath.includes('/override-grade') ||
          subpath.includes('/evaluations') ||
          subpath.includes('/submissions') ||
          subpath.includes('/grade-overrides') ||
          subpath.includes('/attempts') ||
          subpath.includes('/authoring');

        if (!actor) {
          fail(response, 401, 'UNAUTHORIZED', 'Sign in to access classroom data.', pathname);
          return;
        }

        const state = getState(classId);

        if (isTeacherOnly && actor.role !== 'TEACHER') {
          fail(response, 403, 'FORBIDDEN', 'Teacher permissions are required for this action.', pathname);
          return;
        }

        // Classroom detail GET /api/v1/classrooms/:id
        if (subpath === '' && method === 'GET') {
          ok(response, {
            id: state.classId,
            name: state.name,
            description: 'Interactive demo classroom for Gradebook 4.10 verification',
            status: 'ACTIVE',
            classCode: 'ALGO42',
            codeExpiresAt: null,
            codeLocked: false,
            joiningOpen: true,
            joinMode: 'OPEN',
            ownerId: 'offline-teacher',
            createdAt: isoAgo(300),
            updatedAt: isoAgo(1),
          });
          return;
        }

        // Student Gradebook GET /api/v1/classrooms/:id/gradebook/me
        if (subpath === '/gradebook/me' && method === 'GET') {
          if (actor.role !== 'STUDENT') {
            fail(response, 403, 'FORBIDDEN', 'Only enrolled students can view /gradebook/me.', pathname);
            return;
          }
          const student = state.students[0];
          const overallTotals = computeStudentTotals(state, student);
          const items = state.items.map(item => {
            if (item.sourceType === 'ASSIGNMENT') {
              const rec = student.assignmentScores[item.sourceId];
              return {
                sourceType: 'ASSIGNMENT',
                sourceId: item.sourceId,
                title: item.title,
                earnedPoints: rec ? rec.finalScore : null,
                possiblePoints: item.possiblePoints,
              };
            }
            const rec = student.quizScores[item.sourceId];
            return {
              sourceType: 'QUIZ',
              sourceId: item.sourceId,
              title: item.title,
              earnedPoints: rec ? Number(((rec.finalPct / 100) * item.possiblePoints).toFixed(2)) : null,
              possiblePoints: item.possiblePoints,
            };
          });

          ok(response, {
            items,
            overall: state.visibility.showOverall ? overallTotals : null,
            overallStatus: null,
          });
          return;
        }

        // Visibility GET / PUT
        if (subpath === '/gradebook/visibility' && method === 'GET') {
          ok(response, state.visibility);
          return;
        }
        if (subpath === '/gradebook/visibility' && method === 'PUT') {
          const body = await readBody(request);
          const expectedVersion = Number(body.expectedVersion);
          const showOverall = Boolean(body.showOverall);
          if (expectedVersion !== state.visibility.version) {
            fail(
              response,
              409,
              'GRADEBOOK_VERSION_CONFLICT',
              'Visibility version conflicted with concurrent changes.',
              pathname,
            );
            return;
          }
          state.visibility = { showOverall, version: state.visibility.version + 1 };
          ok(response, state.visibility);
          return;
        }

        // Publication POST /gradebook/publications
        if (subpath === '/gradebook/publications' && method === 'POST') {
          const idemKey = String(request.headers['idempotency-key'] ?? '').trim();
          if (!idemKey) {
            fail(response, 400, 'VALIDATION_ERROR', 'Idempotency-Key header is required.', pathname);
            return;
          }
          const body = await readBody(request);
          const scope = String(body.scope ?? 'CLASS');
          const studentId = body.studentId ? String(body.studentId) : null;
          const expectedVersion = Number(body.expectedVersion);
          const fingerprint = `${scope}:${studentId ?? ''}:${expectedVersion}`;

          const existing = state.idempotencyStore.get(idemKey);
          if (existing) {
            if (existing.fingerprint !== fingerprint) {
              fail(
                response,
                409,
                'GRADEBOOK_IDEMPOTENCY_CONFLICT',
                'Idempotency-Key reused with different publication parameters.',
                pathname,
              );
              return;
            }
            ok(response, existing.response, 200);
            return;
          }

          if (expectedVersion !== state.schemeVersion) {
            fail(
              response,
              409,
              'GRADEBOOK_VERSION_CONFLICT',
              'Gradebook scheme version changed. Reload before publishing.',
              pathname,
            );
            return;
          }

          const targets =
            scope === 'STUDENT' && studentId
              ? state.students.filter(s => s.studentId === studentId)
              : state.students;

          let publishedCount = 0;
          for (const st of targets) {
            const totals = computeStudentTotals(state, st);
            st.publishedFinalPct = totals.current.percentage;
            publishedCount += 1;
          }

          const result = {
            publicationId: randomUUID(),
            schemeRevisionId: state.schemeRevisionId,
            version: state.schemeVersion,
            publishedCount,
            ineligibleCount: Math.max(0, targets.length - publishedCount),
            publishedAt: new Date().toISOString(),
          };
          state.idempotencyStore.set(idemKey, { fingerprint, response: result });
          ok(response, result, 200);
          return;
        }

        // History GET /gradebook/history
        if (subpath === '/gradebook/history' && method === 'GET') {
          ok(response, {
            items: state.history,
            pagination: {
              page: 0,
              size: 50,
              totalElements: state.history.length,
              totalPages: 1,
              isFirst: true,
              isLast: true,
            },
          });
          return;
        }

        const buildTeacherRow = (st: DemoStudentState) => ({
          student: { studentId: st.studentId, username: st.username },
          grades: state.items.map(item => {
            if (item.sourceType === 'ASSIGNMENT') {
              const rec = st.assignmentScores[item.sourceId];
              return {
                sourceType: 'ASSIGNMENT',
                sourceId: item.sourceId,
                earnedPoints: rec ? rec.finalScore : null,
                possiblePoints: item.possiblePoints,
                status: rec ? 'GRADED' : 'NOT_SUBMITTED',
                published: st.publishedFinalPct !== null,
                rejudgePending: false,
                provenance: rec
                  ? {
                      attemptId: rec.attemptId,
                      evaluationId: rec.evals[rec.evals.length - 1]?.id ?? null,
                      quizOverrideId: null,
                      assignmentRevisionId: 'rev-1',
                      snapshotKind: 'ASSIGNMENT_ATTEMPT',
                    }
                  : null,
                progress: { completed: Boolean(rec), submissionCount: rec ? 1 : 0, lateSubmissionCount: 0 },
              };
            }
            const rec = st.quizScores[item.sourceId];
            return {
              sourceType: 'QUIZ',
              sourceId: item.sourceId,
              earnedPoints: rec ? Number(((rec.finalPct / 100) * item.possiblePoints).toFixed(2)) : null,
              possiblePoints: item.possiblePoints,
              status: rec ? 'GRADED' : 'NOT_SUBMITTED',
              published: st.publishedFinalPct !== null,
              rejudgePending: false,
              provenance: rec
                ? {
                    attemptId: rec.attemptId,
                    evaluationId: null,
                    quizOverrideId: rec.overrides.length || null,
                    assignmentRevisionId: null,
                    snapshotKind: 'QUIZ_ATTEMPT',
                  }
                : null,
              progress: { completed: Boolean(rec), submissionCount: rec ? 1 : 0, lateSubmissionCount: 0 },
            };
          }),
          overall: computeStudentTotals(state, st),
        });

        // Teacher Roster GET /gradebook
        if (subpath === '/gradebook' && method === 'GET') {
          const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
          const filtered = state.students.filter(
            st => !search || st.username.toLowerCase().includes(search),
          );
          const rows = filtered.map(buildTeacherRow);

          ok(response, {
            items: rows,
            pagination: {
              page: 0,
              size: 20,
              totalElements: rows.length,
              totalPages: 1,
              isFirst: true,
              isLast: true,
            },
          });
          return;
        }

        const studentDetailMatch = subpath.match(/^\/gradebook\/students\/([^/]+)$/);
        if (studentDetailMatch && method === 'GET') {
          const studentId = decodeURIComponent(studentDetailMatch[1]);
          const st = state.students.find(s => s.studentId === studentId);
          if (!st) {
            fail(response, 404, 'RESOURCE_NOT_FOUND', 'Student not found in this classroom.', pathname);
            return;
          }
          ok(response, buildTeacherRow(st));
          return;
        }

        if (subpath === '/gradebook/summary' && method === 'GET') {
          const allTotals = state.students.map(s => computeStudentTotals(state, s).current.percentage);
          const avg = Number(
            (allTotals.reduce((acc, v) => acc + v, 0) / Math.max(1, allTotals.length)).toFixed(2),
          );
          ok(response, {
            students: state.students.length,
            items: state.items.length,
            gradedCells: state.students.length * state.items.length,
            completedCells: state.students.length * state.items.length,
            submissions: state.students.length * state.items.length,
            lateSubmissions: 0,
            averageCurrentPercentage: avg,
          });
          return;
        }

        if (subpath === '/gradebook/scheme' && method === 'GET') {
          ok(response, {
            revisionId: state.schemeRevisionId,
            revisionNumber: 3,
            mode: 'WEIGHTED',
            version: state.schemeVersion,
            items: state.items.map(it => ({
              sourceType: it.sourceType,
              sourceId: it.sourceId,
              weight: it.weightUnits,
              required: true,
            })),
            reason: 'Active syllabus weighting',
            createdBy: 'offline-teacher',
            createdAt: isoAgo(48),
          });
          return;
        }

        if (subpath === '/gradebook/scheme-preview' && method === 'POST') {
          const body = await readBody(request);
          const incoming = Array.isArray(body.items) ? body.items : [];
          const evenWeight = incoming.length ? Math.floor(1_000_000 / incoming.length) : 0;
          ok(
            response,
            incoming.map((item, idx) => {
              const ref = item as { sourceType?: string; sourceId?: string };
              return {
                sourceType: ref.sourceType ?? 'ASSIGNMENT',
                sourceId: ref.sourceId ?? '',
                weight: idx === 0 ? 1_000_000 - evenWeight * Math.max(0, incoming.length - 1) : evenWeight,
                required: true,
              };
            }),
          );
          return;
        }

        if (subpath === '/gradebook/scheme' && method === 'PUT') {
          const body = await readBody(request);
          const expectedVersion = Number(body.expectedVersion);
          if (expectedVersion !== state.schemeVersion) {
            fail(response, 409, 'GRADEBOOK_VERSION_CONFLICT', 'Scheme version conflicted.', pathname);
            return;
          }
          state.schemeVersion += 1;
          ok(response, {
            revisionId: state.schemeRevisionId,
            revisionNumber: state.schemeVersion,
            mode: String(body.mode ?? 'WEIGHTED'),
            version: state.schemeVersion,
            items: Array.isArray(body.items) ? body.items : [],
            reason: body.reason ? String(body.reason) : 'Updated grade scheme',
            createdBy: actor.id,
            createdAt: new Date().toISOString(),
          });
          return;
        }

        const itemSubMatch = subpath.match(/^\/gradebook\/items\/([^/]+)\/submissions$/);
        if (itemSubMatch && method === 'GET') {
          const sourceId = decodeURIComponent(itemSubMatch[1]);
          const sourceType = url.searchParams.get('sourceType') ?? 'ASSIGNMENT';
          const studentId = url.searchParams.get('studentId') ?? '';
          const st = state.students.find(s => s.studentId === studentId);
          if (sourceType === 'QUIZ') {
            const quizRec = st?.quizScores[sourceId];
            ok(response, {
              items: quizRec
                ? [
                    {
                      attemptId: quizRec.attemptId,
                      studentId: st!.studentId,
                      submittedAt: quizRec.submittedAt,
                      late: false,
                      status: 'SUBMITTED',
                      answers: [],
                    },
                  ]
                : [],
              pagination: {
                page: 0,
                size: 20,
                totalElements: quizRec ? 1 : 0,
                totalPages: quizRec ? 1 : 0,
                isFirst: true,
                isLast: true,
              },
            });
            return;
          }
          const rec = st?.assignmentScores[sourceId];
          ok(response, {
            items: rec
              ? [
                  {
                    attemptId: rec.attemptId,
                    studentId: st!.studentId,
                    submittedAt: rec.submittedAt,
                    late: false,
                    status: 'GRADED',
                    answers: [],
                  },
                ]
              : [],
            pagination: {
              page: 0,
              size: 20,
              totalElements: rec ? 1 : 0,
              totalPages: rec ? 1 : 0,
              isFirst: true,
              isLast: true,
            },
          });
          return;
        }

        if (subpath === '/gradebook/export' && method === 'GET') {
          response.statusCode = 200;
          response.setHeader('Content-Type', 'text/csv; charset=utf-8');
          response.end('username,current_percentage\nlearner,88.90\nminh.tran,82.40\n');
          return;
        }

        // Assignments list & detail
        if (subpath === '/assignments' && method === 'GET') {
          ok(
            response,
            state.items
              .filter(it => it.sourceType === 'ASSIGNMENT')
              .map(it => ({
                id: it.sourceId,
                classroomId: state.classId,
                title: it.title,
                type: 'GRADED',
                status: 'PUBLISHED',
                maxAttempts: 3,
                createdAt: it.authoringDate,
              })),
          );
          return;
        }

        const asgnDetailMatch = subpath.match(/^\/assignments\/([^/]+)$/);
        if (asgnDetailMatch && method === 'GET') {
          const aid = decodeURIComponent(asgnDetailMatch[1]);
          const item = state.items.find(it => it.sourceType === 'ASSIGNMENT' && it.sourceId === aid);
          ok(response, {
            id: aid,
            classroomId: state.classId,
            title: item?.title ?? 'Sorting Lab',
            description: 'Demo assignment',
            type: 'CODING',
            status: 'PUBLISHED',
            allowLateSubmission: true,
            timeExpiredAction: 'AUTO_SUBMIT',
            maxAttempts: 3,
            scoringPolicy: 'BEST',
            shuffleQuestions: false,
            shuffleAnswers: false,
            gradePublishMode: 'IMMEDIATE',
            isGradePublished: true,
            viewAnswersMode: 'AFTER_SUBMIT',
            codeFeedbackLevel: 'FULL',
            questions: [{ id: 'q-1', type: 'CODING', prompt: 'Implement sort', points: item?.possiblePoints ?? 100 }],
            createdAt: isoAgo(120),
            updatedAt: isoAgo(1),
          });
          return;
        }

        const asgnSubsMatch = subpath.match(/^\/assignments\/([^/]+)\/submissions$/);
        if (asgnSubsMatch && method === 'GET') {
          const aid = decodeURIComponent(asgnSubsMatch[1]);
          const rows = state.students
            .filter(s => Boolean(s.assignmentScores[aid]))
            .map(s => {
              const rec = s.assignmentScores[aid];
              return {
                id: rec.attemptId,
                assignmentId: aid,
                studentId: s.studentId,
                studentName: s.username,
                attemptNumber: 1,
                status: 'GRADED',
                submittedAt: rec.submittedAt,
                isLate: false,
                autoScore: rec.autoScore,
                manualScore: rec.manualScore,
                overriddenScore: rec.overriddenScore,
                finalScore: rec.finalScore,
                answers: [],
              };
            });
          ok(response, rows);
          return;
        }

        const asgnEvalMatch = subpath.match(
          /^\/assignments\/([^/]+)\/submissions\/([^/]+)\/evaluations$/,
        );
        if (asgnEvalMatch && method === 'GET') {
          const aid = decodeURIComponent(asgnEvalMatch[1]);
          const attemptId = decodeURIComponent(asgnEvalMatch[2]);
          const st = state.students.find(s => s.assignmentScores[aid]?.attemptId === attemptId);
          ok(response, st?.assignmentScores[aid]?.evals ?? []);
          return;
        }

        const asgnOverrideMatch = subpath.match(
          /^\/assignments\/([^/]+)\/submissions\/([^/]+)\/override-grade$/,
        );
        if (asgnOverrideMatch && method === 'POST') {
          const aid = decodeURIComponent(asgnOverrideMatch[1]);
          const attemptId = decodeURIComponent(asgnOverrideMatch[2]);
          const body = await readBody(request);
          const overriddenScore = Number(body.overriddenScore);
          const reason = String(body.reason ?? '').trim();
          const st = state.students.find(s => s.assignmentScores[aid]?.attemptId === attemptId);
          if (!st || !st.assignmentScores[aid]) {
            fail(response, 404, 'ATTEMPT_NOT_FOUND', 'Attempt not found.', pathname);
            return;
          }
          const prevOverall = computeStudentTotals(state, st);
          const rec = st.assignmentScores[aid];
          rec.overriddenScore = overriddenScore;
          rec.finalScore = overriddenScore;
          const now = new Date().toISOString();
          rec.evals.push({
            id: randomUUID(),
            kind: 'OVERRIDE',
            autoScore: rec.autoScore,
            manualScore: rec.manualScore,
            overriddenScore,
            finalScore: overriddenScore,
            complete: true,
            reason,
            parts: null,
            actorId: actor.id,
            createdAt: now,
          });
          const nextOverall = computeStudentTotals(state, st);
          state.history.unshift({
            id: state.nextHistoryId++,
            studentId: st.studentId,
            actorId: actor.id,
            schemeRevisionId: state.schemeRevisionId,
            action: 'SOURCE_RECALCULATED',
            reason,
            previousValue: prevOverall,
            currentValue: nextOverall,
            occurredAt: now,
          });
          ok(response, { attemptId, finalScore: overriddenScore, overriddenScore });
          return;
        }

        // Quizzes list & detail & attempts & overrides
        if (subpath === '/quizzes' && method === 'GET') {
          ok(
            response,
            state.items
              .filter(it => it.sourceType === 'QUIZ')
              .map(it => ({
                id: it.sourceId,
                classroomId: state.classId,
                title: it.title,
                status: 'PUBLISHED',
                graded: true,
                opensAt: it.authoringDate,
                closesAt: null,
                durationSeconds: 1800,
                maxAttempts: 2,
                allowLate: false,
                releasePolicy: 'MANUAL',
              })),
          );
          return;
        }

        const quizMatch = subpath.match(/^\/quizzes\/([^/]+)$/);
        if (quizMatch && method === 'GET') {
          const qid = decodeURIComponent(quizMatch[1]);
          const item = state.items.find(it => it.sourceType === 'QUIZ' && it.sourceId === qid);
          ok(response, {
            id: qid,
            classroomId: state.classId,
            title: item?.title ?? 'Complexity Quiz',
            status: 'PUBLISHED',
            graded: true,
            opensAt: isoAgo(96),
            closesAt: null,
            durationSeconds: 1800,
            maxAttempts: 2,
            allowLate: false,
            releasePolicy: 'MANUAL',
          });
          return;
        }

        const quizAuthMatch = subpath.match(/^\/quizzes\/([^/]+)\/authoring$/);
        if (quizAuthMatch && method === 'GET') {
          const qid = decodeURIComponent(quizAuthMatch[1]);
          const item = state.items.find(it => it.sourceType === 'QUIZ' && it.sourceId === qid);
          ok(response, {
            title: item?.title ?? 'Complexity Quiz',
            graded: true,
            opensAt: isoAgo(96),
            closesAt: null,
            durationSeconds: 1800,
            maxAttempts: 2,
            allowLate: false,
            shuffleQuestions: false,
            shuffleAnswers: false,
            releasePolicy: 'MANUAL',
            timeoutMode: 'AUTO_SUBMIT',
            questions: [],
            showCorrectAnswers: true,
            showExplanations: true,
            passingScore: 50,
          });
          return;
        }

        const quizAttemptsMatch = subpath.match(/^\/quizzes\/([^/]+)\/attempts$/);
        if (quizAttemptsMatch && method === 'GET') {
          const qid = decodeURIComponent(quizAttemptsMatch[1]);
          const list = state.students
            .filter(s => Boolean(s.quizScores[qid]))
            .map(s => {
              const rec = s.quizScores[qid];
              return {
                id: rec.attemptId,
                studentId: s.studentId,
                status: 'SUBMITTED',
                serverTime: new Date().toISOString(),
                startedAt: isoAgo(65),
                cutoffAt: null,
                submittedAt: rec.submittedAt,
                late: false,
                score: rec.finalPct,
                questions: [],
                answers: [],
              };
            });
          ok(response, {
            items: list,
            pagination: {
              page: 0,
              size: 50,
              totalElements: list.length,
              totalPages: 1,
              isFirst: true,
              isLast: true,
            },
          });
          return;
        }

        const quizOverrideMatch = subpath.match(
          /^\/quizzes\/([^/]+)\/students\/([^/]+)\/grade-overrides$/,
        );
        if (quizOverrideMatch) {
          const qid = decodeURIComponent(quizOverrideMatch[1]);
          const studentId = decodeURIComponent(quizOverrideMatch[2]);
          const st = state.students.find(s => s.studentId === studentId);
          const rec = st?.quizScores[qid];

          if (method === 'GET') {
            ok(response, rec?.overrides ?? []);
            return;
          }

          if (method === 'POST') {
            if (!st || !rec) {
              fail(
                response,
                409,
                'QUIZ_NO_GRADED_RESULT',
                'This student has no submitted quiz attempt to override yet.',
                pathname,
              );
              return;
            }
            const body = await readBody(request);
            const score = Number(body.score);
            const reason = String(body.reason ?? '').trim();
            const prevOverall = computeStudentTotals(state, st);
            const previousScore = rec.finalPct;
            const now = new Date().toISOString();
            const change: QuizOverrideItem = {
              id: String(Date.now()),
              actorId: actor.id,
              originalScore: previousScore,
              finalScore: score,
              reason,
              createdAt: now,
            };
            rec.finalPct = score;
            rec.overrides.unshift(change);

            const nextOverall = computeStudentTotals(state, st);
            state.history.unshift({
              id: state.nextHistoryId++,
              studentId: st.studentId,
              actorId: actor.id,
              schemeRevisionId: state.schemeRevisionId,
              action: 'SOURCE_RECALCULATED',
              reason,
              previousValue: prevOverall,
              currentValue: nextOverall,
              occurredAt: now,
            });
            ok(response, change);
            return;
          }
        }

        next();
      });
    },
  };
}

