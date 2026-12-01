import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { isOfflineRequest } from './backendFirstPlugin';
import type {
  CreatePracticeInput,
  PracticeDetail,
  PracticeStatus,
  ProgressView,
  SubmissionView,
  TeacherTestcase,
  TestcaseInput,
  UpdatePracticeInput,
} from '../src/features/classroom/practice/types';

interface PracticeStoreRecord {
  detail: PracticeDetail;
  testcasesByVersion: Record<number, TeacherTestcase[]>;
  progress: ProgressView[];
  submissions: SubmissionView[];
}

const nowIso = () => new Date().toISOString();

function sendJson(response: ServerResponse, status: number, body: object) {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.end(JSON.stringify(body));
}

function sendError(response: ServerResponse, status: number, errorCode: string, message: string, path: string) {
  sendJson(response, status, {
    success: false,
    errorCode,
    message,
    path,
    timestamp: nowIso(),
  });
}

function paginate<T>(items: T[], page = 0, size = 20) {
  const safePage = Math.max(0, page);
  const safeSize = Math.max(1, size);
  const start = safePage * safeSize;
  const sliced = items.slice(start, start + safeSize);
  const totalPages = Math.ceil(items.length / safeSize);
  return {
    items: sliced,
    pagination: {
      page: safePage,
      size: safeSize,
      totalElements: items.length,
      totalPages,
      isFirst: safePage === 0,
      isLast: safePage + 1 >= totalPages,
    },
  };
}

async function parseJson<T>(request: IncomingMessage): Promise<T | null> {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  if (!raw.trim()) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function initialClassroomRecords(classroomId: string): PracticeStoreRecord[] {
  const t1 = '2026-11-28T09:00:00Z';
  const p1Id = 'demo-prac-subarray';
  const p2Id = 'demo-prac-parens';

  return [
    {
      detail: {
        id: p1Id,
        classroomId,
        lessonId: null,
        title: 'Longest Subarray Within Budget',
        description:
          'Given an array of $n$ positive integers and budget $B$, find the maximum contiguous window length with sum at most $B$.\n\n### Constraints\n- $1 \\le n \\le 2 \\cdot 10^5$\n- $0 \\le B \\le 10^9$',
        problemType: 'STANDARD_IO',
        allowedLanguages: ['JAVA', 'PYTHON'],
        starterCode: {
          JAVA: 'import java.io.*;\n\npublic class Main {\n    public static void main(String[] args) throws Exception {\n        // Sliding window template\n    }\n}\n',
          PYTHON: 'import sys\n\ndef main() -> None:\n    pass\n\nif __name__ == "__main__":\n    main()\n',
        },
        timeLimitMs: 1500,
        memoryLimitMb: 256,
        status: 'PUBLISHED',
        available: true,
        testcaseVersion: 1,
        completionStatus: null,
        sampleTestcases: [
          { id: 'tc-p1-s1', input: '5 8\n3 1 2 7 4', expectedOutput: '3', orderIndex: 0 },
        ],
        createdAt: t1,
        updatedAt: t1,
      },
      testcasesByVersion: {
        1: [
          { id: 'tc-p1-s1', version: 1, input: '5 8\n3 1 2 7 4', expectedOutput: '3', sample: true, orderIndex: 0 },
          { id: 'tc-p1-h1', version: 1, input: '6 5\n5 1 1 1 1 5', expectedOutput: '4', sample: false, orderIndex: 1 },
        ],
      },
      progress: [
        { studentId: 'backend-mock-student', username: 'learner', status: 'COMPLETED', completedAt: '2026-11-28T10:15:00Z' },
        { studentId: 'demo-student-2', username: 'minh_anh', status: 'NOT_COMPLETED', completedAt: null },
      ],
      submissions: [
        {
          id: 'sub-demo-1',
          practiceId: p1Id,
          studentId: 'backend-mock-student',
          studentUsername: 'learner',
          language: 'JAVA',
          code: 'public class Main {\n  public static void main(String[] args) {\n    System.out.println(3);\n  }\n}\n',
          testcaseVersion: 1,
          verdict: 'ACCEPTED',
          testsPassed: 2,
          totalTests: 2,
          runtimeMs: 44,
          memoryKb: 18400,
          rejudgeStatus: null,
          submittedAt: '2026-11-28T10:15:00Z',
        },
        {
          id: 'sub-demo-2',
          practiceId: p1Id,
          studentId: 'demo-student-2',
          studentUsername: 'minh_anh',
          language: 'PYTHON',
          code: 'print(2)\n',
          testcaseVersion: 1,
          verdict: 'WRONG_ANSWER',
          testsPassed: 1,
          totalTests: 2,
          runtimeMs: 28,
          memoryKb: 9200,
          rejudgeStatus: null,
          submittedAt: '2026-11-28T11:02:00Z',
        },
      ],
    },
    {
      detail: {
        id: p2Id,
        classroomId,
        lessonId: null,
        title: 'Balanced Delimiter Depth',
        description:
          'Compute the maximum nesting depth of balanced parentheses `()`, `[]`, and `{}` or return `-1` if unbalanced.',
        problemType: 'FUNCTION_METHOD',
        allowedLanguages: ['JAVA', 'PYTHON'],
        starterCode: {
          JAVA: 'class Solution {\n    public int maxDepth(String s) {\n        return 0;\n    }\n}\n',
          PYTHON: 'def max_depth(s: str) -> int:\n    return 0\n',
        },
        timeLimitMs: 1000,
        memoryLimitMb: 256,
        status: 'DRAFT',
        available: false,
        testcaseVersion: 1,
        completionStatus: null,
        sampleTestcases: [
          { id: 'tc-p2-s1', input: '{[()]}', expectedOutput: '3', orderIndex: 0 },
        ],
        createdAt: t1,
        updatedAt: t1,
      },
      testcasesByVersion: {
        1: [
          { id: 'tc-p2-s1', version: 1, input: '{[()]}', expectedOutput: '3', sample: true, orderIndex: 0 },
        ],
      },
      progress: [
        { studentId: 'backend-mock-student', username: 'learner', status: 'NOT_COMPLETED', completedAt: null },
        { studentId: 'demo-student-2', username: 'minh_anh', status: 'NOT_COMPLETED', completedAt: null },
      ],
      submissions: [],
    },
  ];
}

function syncSamplePreview(record: PracticeStoreRecord) {
  const versionCases = record.testcasesByVersion[record.detail.testcaseVersion] ?? [];
  record.detail.sampleTestcases = versionCases
    .filter(tc => tc.sample)
    .map(tc => ({ id: tc.id, input: tc.input, expectedOutput: tc.expectedOutput, orderIndex: tc.orderIndex }));
}

function ensureEditableVersion(record: PracticeStoreRecord, rejudge: boolean) {
  const currentVersion = record.detail.testcaseVersion;
  const hasSubs = record.submissions.some(s => s.testcaseVersion === currentVersion);
  if (hasSubs) {
    const nextVersion = currentVersion + 1;
    const oldRows = record.testcasesByVersion[currentVersion] ?? [];
    record.testcasesByVersion[nextVersion] = oldRows.map(tc => ({
      ...tc,
      id: randomUUID(),
      version: nextVersion,
    }));
    record.detail.testcaseVersion = nextVersion;
  }
  if (rejudge) {
    record.submissions = record.submissions.map(s =>
      s.testcaseVersion < record.detail.testcaseVersion ? { ...s, rejudgeStatus: 'PENDING_REJUDGE' } : s,
    );
  }
}

/**
 * Offline Vite dev middleware backing /api/v1/classrooms/:classroomId/practices* when backend is off.
 * Mirrors PracticeService validation rules, role enforcement, and versioned testcase snapshots.
 */
export function teacherPracticeDemoPlugin(): Plugin {
  const store = new Map<string, PracticeStoreRecord[]>();

  const getClassroomList = (classroomId: string) => {
    let list = store.get(classroomId);
    if (!list) {
      list = initialClassroomRecords(classroomId);
      store.set(classroomId, list);
    }
    return list;
  };

  return {
    name: 'algolearn-teacher-practice-demo',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        if (!isOfflineRequest(request)) {
          next();
          return;
        }

        const url = new URL(request.url || '/', 'http://localhost');
        const pathname = url.pathname;
        const match = pathname.match(
          /^\/api\/v1\/classrooms\/([^/]+)\/practices(?:\/([^/]+)(?:\/(status|testcases|progress|submissions)(?:\/([^/]+))?)?)?$/,
        );
        if (!match) {
          next();
          return;
        }

        const classroomId = decodeURIComponent(match[1]);
        const practiceId = match[2] ? decodeURIComponent(match[2]) : undefined;
        const subresource = match[3];
        const subId = match[4] ? decodeURIComponent(match[4]) : undefined;

        const auth = request.headers.authorization ?? '';
        if (!auth.startsWith('Bearer ')) {
          sendError(response, 401, 'UNAUTHORIZED', 'Authentication is required.', pathname);
          return;
        }
        const isTeacher = auth === 'Bearer mock-teacher';
        const isStudent = auth === 'Bearer mock-student';
        if (!isTeacher && !(isStudent && request.method === 'GET' && !subresource && !subId)) {
          sendError(response, 403, 'FORBIDDEN', 'Only the owning Teacher can access this resource.', pathname);
          return;
        }

        const records = getClassroomList(classroomId);
        const method = (request.method ?? 'GET').toUpperCase();

        // List practices
        if (!practiceId && method === 'GET') {
          const page = Number(url.searchParams.get('page') || '0') || 0;
          const size = Number(url.searchParams.get('size') || '20') || 20;
          const visible = isTeacher ? records : records.filter(r => r.detail.status === 'PUBLISHED');
          const summaries = visible.map(({ detail }) => ({
            id: detail.id,
            classroomId: detail.classroomId,
            lessonId: detail.lessonId,
            title: detail.title,
            problemType: detail.problemType,
            status: detail.status,
            available: detail.available,
            allowedLanguages: detail.allowedLanguages,
            timeLimitMs: detail.timeLimitMs,
            memoryLimitMb: detail.memoryLimitMb,
            completionStatus: detail.completionStatus,
            createdAt: detail.createdAt,
            updatedAt: detail.updatedAt,
          }));
          sendJson(response, 200, { success: true, data: paginate(summaries, page, size), timestamp: nowIso() });
          return;
        }

        // Create practice
        if (!practiceId && method === 'POST') {
          const body = await parseJson<CreatePracticeInput>(request);
          if (!body || !body.title?.trim() || !body.allowedLanguages?.length) {
            sendError(response, 400, 'VALIDATION_FAILED', 'Title and at least one language are required.', pathname);
            return;
          }
          const id = `prac-${randomUUID().slice(0, 8)}`;
          const ts = nowIso();
          const initialStatus: PracticeStatus = body.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT';
          const initialCases: TeacherTestcase[] = (body.testcases ?? []).map((tc, index) => ({
            id: randomUUID(),
            version: 1,
            input: tc.input ?? '',
            expectedOutput: tc.expectedOutput ?? '',
            sample: Boolean(tc.sample),
            orderIndex: tc.orderIndex ?? index,
          }));
          if (initialStatus === 'PUBLISHED') {
            const hasSample = initialCases.some(c => c.sample);
            const hasHidden = initialCases.some(c => !c.sample);
            if (!hasSample || !hasHidden) {
              sendError(
                response,
                400,
                'VALIDATION_FAILED',
                'Publishing needs at least one sample and one hidden testcase.',
                pathname,
              );
              return;
            }
          }
          const record: PracticeStoreRecord = {
            detail: {
              id,
              classroomId,
              lessonId: body.lessonId ?? null,
              title: body.title.trim(),
              description: body.description ?? '',
              problemType: body.problemType ?? 'STANDARD_IO',
              allowedLanguages: body.allowedLanguages,
              starterCode: body.starterCode ?? {},
              timeLimitMs: body.timeLimitMs ?? 2000,
              memoryLimitMb: body.memoryLimitMb ?? 256,
              status: initialStatus,
              available: initialStatus === 'PUBLISHED',
              testcaseVersion: 1,
              completionStatus: null,
              sampleTestcases: [],
              createdAt: ts,
              updatedAt: ts,
            },
            testcasesByVersion: { 1: initialCases },
            progress: [
              { studentId: 'backend-mock-student', username: 'learner', status: 'NOT_COMPLETED', completedAt: null },
            ],
            submissions: [],
          };
          syncSamplePreview(record);
          records.unshift(record);
          sendJson(response, 201, { success: true, data: record.detail, timestamp: nowIso() });
          return;
        }

        const record = records.find(r => r.detail.id === practiceId);
        if (!record) {
          sendError(response, 404, 'RESOURCE_NOT_FOUND', 'Practice not found.', pathname);
          return;
        }

        // Get detail
        if (practiceId && !subresource && method === 'GET') {
          sendJson(response, 200, { success: true, data: record.detail, timestamp: nowIso() });
          return;
        }

        // Update practice
        if (practiceId && !subresource && method === 'PATCH') {
          if (record.detail.status === 'ARCHIVED') {
            sendError(response, 409, 'PRACTICE_ARCHIVED', 'Archived practices cannot be modified.', pathname);
            return;
          }
          const body = await parseJson<UpdatePracticeInput>(request);
          if (!body) {
            sendError(response, 400, 'VALIDATION_FAILED', 'Invalid JSON body.', pathname);
            return;
          }
          if (body.lessonId && body.clearLessonId) {
            sendError(response, 400, 'VALIDATION_FAILED', 'lessonId and clearLessonId cannot be combined.', pathname);
            return;
          }
          if (body.title !== undefined) record.detail.title = body.title.trim();
          if (body.description !== undefined) record.detail.description = body.description;
          if (body.problemType !== undefined) record.detail.problemType = body.problemType;
          if (body.clearLessonId) record.detail.lessonId = null;
          else if (body.lessonId !== undefined) record.detail.lessonId = body.lessonId;
          if (body.allowedLanguages !== undefined) record.detail.allowedLanguages = body.allowedLanguages;
          if (body.starterCode !== undefined) record.detail.starterCode = body.starterCode;
          if (body.timeLimitMs !== undefined) record.detail.timeLimitMs = body.timeLimitMs;
          if (body.memoryLimitMb !== undefined) record.detail.memoryLimitMb = body.memoryLimitMb;
          record.detail.updatedAt = nowIso();
          sendJson(response, 200, { success: true, data: record.detail, timestamp: nowIso() });
          return;
        }

        // Delete DRAFT
        if (practiceId && !subresource && method === 'DELETE') {
          if (record.detail.status !== 'DRAFT') {
            sendError(response, 409, 'PRACTICE_NOT_DELETABLE', 'Only DRAFT practices can be deleted.', pathname);
            return;
          }
          const idx = records.findIndex(r => r.detail.id === practiceId);
          if (idx >= 0) records.splice(idx, 1);
          response.statusCode = 204;
          response.end();
          return;
        }

        // Status transition
        if (subresource === 'status' && method === 'POST') {
          const body = await parseJson<{ status: PracticeStatus }>(request);
          const nextStatus = body?.status;
          const valid =
            (record.detail.status === 'DRAFT' && nextStatus === 'PUBLISHED') ||
            (record.detail.status === 'PUBLISHED' && nextStatus === 'ARCHIVED');
          if (!valid || !nextStatus) {
            sendError(response, 409, 'PRACTICE_INVALID_STATUS_TRANSITION', 'Invalid status transition.', pathname);
            return;
          }
          if (nextStatus === 'PUBLISHED') {
            const currentCases = record.testcasesByVersion[record.detail.testcaseVersion] ?? [];
            if (!currentCases.some(c => c.sample) || !currentCases.some(c => !c.sample)) {
              sendError(response, 400, 'VALIDATION_FAILED', 'Publishing needs at least one sample and one hidden testcase.', pathname);
              return;
            }
          }
          record.detail.status = nextStatus;
          record.detail.available = nextStatus === 'PUBLISHED';
          record.detail.updatedAt = nowIso();
          sendJson(response, 200, { success: true, data: record.detail, timestamp: nowIso() });
          return;
        }

        // Testcases
        if (subresource === 'testcases') {
          const rejudge = url.searchParams.get('rejudge') === 'true';

          if (!subId && method === 'GET') {
            const list = record.testcasesByVersion[record.detail.testcaseVersion] ?? [];
            sendJson(response, 200, { success: true, data: list, timestamp: nowIso() });
            return;
          }

          if (record.detail.status === 'ARCHIVED') {
            sendError(response, 409, 'PRACTICE_ARCHIVED', 'Archived practices cannot edit testcases.', pathname);
            return;
          }

          if (!subId && method === 'POST') {
            const body = await parseJson<TestcaseInput>(request);
            if (!body) {
              sendError(response, 400, 'VALIDATION_FAILED', 'Testcase body required.', pathname);
              return;
            }
            ensureEditableVersion(record, rejudge);
            const version = record.detail.testcaseVersion;
            const list = (record.testcasesByVersion[version] ??= []);
            const created: TeacherTestcase = {
              id: randomUUID(),
              version,
              input: body.input ?? '',
              expectedOutput: body.expectedOutput ?? '',
              sample: Boolean(body.sample),
              orderIndex: body.orderIndex ?? list.length,
            };
            list.push(created);
            syncSamplePreview(record);
            record.detail.updatedAt = nowIso();
            sendJson(response, 201, { success: true, data: created, timestamp: nowIso() });
            return;
          }

          if (subId && method === 'PUT') {
            const body = await parseJson<TestcaseInput>(request);
            const oldVersion = record.detail.testcaseVersion;
            const oldIdx = (record.testcasesByVersion[oldVersion] ?? []).findIndex(tc => tc.id === subId);
            if (!body || oldIdx < 0) {
              sendError(response, 404, 'RESOURCE_NOT_FOUND', 'Testcase not found.', pathname);
              return;
            }
            ensureEditableVersion(record, rejudge);
            const version = record.detail.testcaseVersion;
            const targetList = record.testcasesByVersion[version] ?? [];
            const target = targetList[oldIdx];
            if (target) {
              target.input = body.input ?? '';
              target.expectedOutput = body.expectedOutput ?? '';
              target.sample = Boolean(body.sample);
              if (body.orderIndex !== undefined) target.orderIndex = body.orderIndex;
            }
            syncSamplePreview(record);
            record.detail.updatedAt = nowIso();
            sendJson(response, 200, { success: true, data: target, timestamp: nowIso() });
            return;
          }

          if (subId && method === 'DELETE') {
            const oldVersion = record.detail.testcaseVersion;
            const oldIdx = (record.testcasesByVersion[oldVersion] ?? []).findIndex(tc => tc.id === subId);
            if (oldIdx < 0) {
              sendError(response, 404, 'RESOURCE_NOT_FOUND', 'Testcase not found.', pathname);
              return;
            }
            ensureEditableVersion(record, rejudge);
            const version = record.detail.testcaseVersion;
            const list = record.testcasesByVersion[version] ?? [];
            const candidate = list[oldIdx];
            if (record.detail.status === 'PUBLISHED' && candidate) {
              const remaining = list.filter((_, i) => i !== oldIdx);
              if (!remaining.some(c => c.sample) || !remaining.some(c => !c.sample)) {
                sendError(response, 400, 'VALIDATION_FAILED', 'A published practice must keep at least 1 sample and 1 hidden testcase.', pathname);
                return;
              }
            }
            list.splice(oldIdx, 1);
            syncSamplePreview(record);
            record.detail.updatedAt = nowIso();
            response.statusCode = 204;
            response.end();
            return;
          }
        }

        // Progress
        if (subresource === 'progress' && method === 'GET') {
          const page = Number(url.searchParams.get('page') || '0') || 0;
          const size = Number(url.searchParams.get('size') || '20') || 20;
          sendJson(response, 200, { success: true, data: paginate(record.progress, page, size), timestamp: nowIso() });
          return;
        }

        // Class submissions
        if (subresource === 'submissions' && !subId && method === 'GET') {
          const page = Number(url.searchParams.get('page') || '0') || 0;
          const size = Number(url.searchParams.get('size') || '20') || 20;
          const studentFilter = url.searchParams.get('studentId');
          const rows = studentFilter
            ? record.submissions.filter(s => s.studentId === studentFilter)
            : record.submissions;
          sendJson(response, 200, { success: true, data: paginate(rows, page, size), timestamp: nowIso() });
          return;
        }

        // Single submission detail
        if (subresource === 'submissions' && subId && method === 'GET') {
          const item = record.submissions.find(s => s.id === subId);
          if (!item) {
            sendError(response, 404, 'RESOURCE_NOT_FOUND', 'Submission not found.', pathname);
            return;
          }
          sendJson(response, 200, { success: true, data: item, timestamp: nowIso() });
          return;
        }

        next();
      });
    },
  };
}

