import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadTsModule(relativeUrl, replacements = []) {
  const fileUrl = new URL(relativeUrl, import.meta.url);
  let source = await readFile(fileUrl, 'utf8');
  for (const [target, replacement] of replacements) {
    source = source.replace(target, replacement);
  }
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const formatters = await loadTsModule('../src/features/practice/utils/practiceFormatters.ts');

test('practiceFormatters formats UTC timestamps in Asia/Ho_Chi_Minh and groups ledger days', () => {
  const formatted = formatters.formatVietnamDateTime('2026-11-25T16:30:00Z');
  // 16:30 UTC == 23:30 UTC+7 on 25 Nov 2026
  assert.match(formatted, /25 Nov 2026/);
  assert.match(formatted, /23:30/);

  const now = new Date('2026-11-25T12:00:00Z');
  assert.equal(formatters.getVietnamDayGroup('2026-11-25T05:00:00Z', now), 'TODAY');
  assert.equal(formatters.getVietnamDayGroup('2026-11-24T05:00:00Z', now), 'YESTERDAY');
  assert.match(formatters.getVietnamDayGroup('2026-11-10T05:00:00Z', now), /10 NOV 2026/);
});

test('practiceFormatters provides non-color symbols, memory units, 64 KB stdin validation, and return paths', () => {
  const accepted = formatters.getVerdictMeta('ACCEPTED');
  assert.equal(accepted.shortSymbol, '✓');
  assert.equal(accepted.tone, 'accepted');

  const infra = formatters.getVerdictMeta('INFRASTRUCTURE_ERROR');
  assert.equal(infra.shortSymbol, '⚠');
  assert.equal(infra.tone, 'system');

  assert.equal(formatters.formatMemoryUsage(null), '—');
  assert.equal(formatters.formatMemoryUsage(512), '512 KB');
  assert.equal(formatters.formatMemoryUsage(15360), '15.0 MB');

  assert.equal(formatters.validateCustomInputBytes('5 8\n3 1 2 7 4'), null);
  const overLimit = 'a'.repeat(65 * 1024);
  assert.match(formatters.validateCustomInputBytes(overLimit), /maximum allowed is 64 KB/);

  assert.equal(
    formatters.buildProblemWorkspacePath('classroom', 'cls-1', 'p-1', '/student/classrooms/cls-1/practice?status=unsolved'),
    '/student/classrooms/cls-1/practice/p-1?from=%2Fstudent%2Fclassrooms%2Fcls-1%2Fpractice%3Fstatus%3Dunsolved',
  );
  assert.equal(
    formatters.buildProblemWorkspacePath('public', null, 'pub-1'),
    '/practice/problems/pub-1',
  );
});

test('practiceStorage isolates drafts by user and language and purges drafts on logout', async () => {
  const store = new Map();
  globalThis.localStorage = {
    get length() {
      return store.size;
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
    clear() {
      store.clear();
    },
  };

  const storage = await loadTsModule('../src/features/practice/utils/practiceStorage.ts', [
    ["import { UNAUTHORIZED_EVENT } from '@/services/apiClient';", "const UNAUTHORIZED_EVENT = 'algolearn:unauthorized';"],
  ]);

  storage.writePracticeDraft({
    userId: 'student-1',
    scope: 'classroom',
    classroomId: 'c1',
    classroomName: 'Algorithms 101',
    problemId: 'p1',
    title: 'Two Sum',
    problemType: 'STANDARD_IO',
    language: 'JAVA',
    code: 'public class Main { /* custom java */ }',
    starterCode: 'public class Main {}',
  });

  storage.writePracticeDraft({
    userId: 'student-1',
    scope: 'classroom',
    classroomId: 'c1',
    problemId: 'p1',
    title: 'Two Sum',
    problemType: 'STANDARD_IO',
    language: 'PYTHON',
    code: 'print("python draft")',
    starterCode: 'print(0)',
  });

  assert.equal(
    storage.readPracticeDraft('student-1', 'classroom', 'c1', 'p1', 'JAVA'),
    'public class Main { /* custom java */ }',
  );
  assert.equal(
    storage.readPracticeDraft('student-1', 'classroom', 'c1', 'p1', 'PYTHON'),
    'print("python draft")',
  );
  // Another user must never see student-1's drafts
  assert.equal(storage.readPracticeDraft('student-2', 'classroom', 'c1', 'p1', 'JAVA'), null);
  assert.equal(storage.readRecentDrafts('student-1').length, 1);

  // Resetting back to starter template removes the draft entry cleanly
  storage.writePracticeDraft({
    userId: 'student-1',
    scope: 'classroom',
    classroomId: 'c1',
    problemId: 'p1',
    title: 'Two Sum',
    problemType: 'STANDARD_IO',
    language: 'JAVA',
    code: 'public class Main {}',
    starterCode: 'public class Main {}',
  });
  assert.equal(storage.readPracticeDraft('student-1', 'classroom', 'c1', 'p1', 'JAVA'), null);

  // Purging on logout clears all user draft and recent keys
  storage.purgeOtherUserDrafts(null);
  assert.equal(storage.readPracticeDraft('student-1', 'classroom', 'c1', 'p1', 'PYTHON'), null);
  assert.equal(storage.readRecentDrafts('student-1').length, 0);
});

test('practiceApi classifyPracticeError distinguishes 429 rate limits, 503 Judge outages, and 409 conflicts', async () => {
  const apiModule = await loadTsModule('../src/features/practice/api/practiceApi.ts', [
    ["import { isAxiosError } from 'axios';", 'const isAxiosError = e => Boolean(e && e.isAxiosError);'],
    ["import { apiClient } from '@/services/apiClient';", 'const apiClient = {};'],
  ]);

  const makeAxiosErr = (status, errorCode, message) => ({
    isAxiosError: true,
    response: { status, data: { success: false, errorCode, message } },
  });

  const rateLimit = apiModule.classifyPracticeError(makeAxiosErr(429, 'RATE_LIMIT', 'Too many runs'));
  assert.equal(rateLimit.kind, 'rate_limit');
  assert.equal(rateLimit.message, 'Too many runs');

  const judgeOutage = apiModule.classifyPracticeError(makeAxiosErr(503, 'JUDGE_SERVICE_UNAVAILABLE', ''));
  assert.equal(judgeOutage.kind, 'infrastructure');
  assert.match(judgeOutage.message, /not marked incorrect/);

  const conflict = apiModule.classifyPracticeError(makeAxiosErr(409, 'PRACTICE_TESTCASES_CHANGED', ''));
  assert.equal(conflict.kind, 'conflict');
  assert.match(conflict.heading, /Test suite updated/);

  const archived = apiModule.classifyPracticeError(makeAxiosErr(409, 'CLASSROOM_ARCHIVED', ''));
  assert.equal(archived.kind, 'conflict');
  assert.match(archived.heading, /read-only/i);

  const notReady = apiModule.classifyPracticeError(makeAxiosErr(409, 'PRACTICE_NOT_READY', ''));
  assert.equal(notReady.kind, 'conflict');
  assert.match(notReady.heading, /incomplete/i);

  assert.deepEqual(apiModule.practiceKeys.classList('cls-1', 0), ['practice', 'class-list', 'cls-1', 0]);
  assert.deepEqual(apiModule.practiceKeys.publicDetail('pub-1'), ['practice', 'public-detail', 'pub-1']);
  assert.deepEqual(apiModule.practiceKeys.publicSaved(0), ['practice', 'public-saved', 0]);
  assert.deepEqual(apiModule.practiceKeys.publicEditorial('pub-1'), ['practice', 'public-editorial', 'pub-1']);

  const reportOpen = apiModule.classifyPracticeError(makeAxiosErr(409, 'REPORT_ALREADY_OPEN', 'Problem request rejected'));
  assert.equal(reportOpen.kind, 'conflict');
  assert.match(reportOpen.message, /already have an open report/i);

  const reportRate = apiModule.classifyPracticeError(makeAxiosErr(429, 'REPORT_RATE_LIMIT', 'Problem request rejected'));
  assert.equal(reportRate.kind, 'rate_limit');
  assert.match(reportRate.heading, /Report limit/i);

  const editorialMissing = apiModule.classifyPracticeError(makeAxiosErr(404, 'EDITORIAL_NOT_FOUND', 'Problem request rejected'));
  assert.equal(editorialMissing.kind, 'not_found');
  assert.match(editorialMissing.heading, /editorial/i);
});

test('publicPracticeApi supports catalog filters, saved/bookmark, editorial, and JSON/multipart report payloads', async () => {
  const requests = [];
  const apiModule = await loadTsModule('../src/features/practice/api/practiceApi.ts', [
    ["import { isAxiosError } from 'axios';", 'const isAxiosError = e => Boolean(e && e.isAxiosError);'],
    [
      "import { apiClient } from '@/services/apiClient';",
      `const apiClient = {
        get: async (url, config) => {
          globalThis.__practiceApiCalls.push({ method: 'GET', url, config });
          if (url.endsWith('/editorial')) return { data: { success: true, data: '# Editorial' } };
          if (url.endsWith('/submissions/sub-1')) return { data: { success: true, data: { id: 'sub-1', source: 'print(1)', judgements: [] } } };
          return { data: { success: true, data: { items: [], pagination: { page: 0, size: 20, totalElements: 0, totalPages: 0, isFirst: true, isLast: true } } } };
        },
        put: async (url) => {
          globalThis.__practiceApiCalls.push({ method: 'PUT', url });
          return { data: { success: true, data: null } };
        },
        delete: async (url) => {
          globalThis.__practiceApiCalls.push({ method: 'DELETE', url });
          return { data: { success: true, data: null } };
        },
        post: async (url, body, config) => {
          globalThis.__practiceApiCalls.push({ method: 'POST', url, body, config });
          return { data: { success: true, data: 'rep-123' } };
        },
      };`,
    ],
  ]);

  globalThis.__practiceApiCalls = requests;
  try {
    // Backward compatibility: numeric page argument
    await apiModule.publicPracticeApi.list(2);
    assert.deepEqual(requests.at(-1), {
      method: 'GET',
      url: '/problems',
      config: { params: { page: 2, size: 20 } },
    });

    // Structured filter params (trimming whitespace and omitting blank fields)
    await apiModule.publicPracticeApi.list({
      q: '  grid  ',
      difficulty: 'HARD',
      tag: '  bfs ',
      order: 'POPULARITY',
      page: 1,
      size: 50,
    });
    assert.deepEqual(requests.at(-1), {
      method: 'GET',
      url: '/problems',
      config: {
        params: {
          page: 1,
          size: 50,
          q: 'grid',
          difficulty: 'HARD',
          tag: 'bfs',
          order: 'POPULARITY',
        },
      },
    });

    await apiModule.publicPracticeApi.saved(1);
    assert.deepEqual(requests.at(-1), {
      method: 'GET',
      url: '/problems/saved/me',
      config: { params: { page: 1, size: 20 } },
    });

    await apiModule.publicPracticeApi.save('pub-1');
    assert.deepEqual(requests.at(-1), { method: 'PUT', url: '/problems/pub-1/saved' });

    await apiModule.publicPracticeApi.unsave('pub-1');
    assert.deepEqual(requests.at(-1), { method: 'DELETE', url: '/problems/pub-1/saved' });

    const editorial = await apiModule.publicPracticeApi.editorial('pub-1');
    assert.equal(editorial, '# Editorial');
    assert.equal(requests.at(-1).url, '/problems/pub-1/editorial');

    const submission = await apiModule.publicPracticeApi.submission('pub-1', 'sub-1');
    assert.equal(submission.source, 'print(1)');
    assert.equal(requests.at(-1).url, '/problems/pub-1/submissions/sub-1');

    await apiModule.publicPracticeApi.contributions(1);
    assert.deepEqual(requests.at(-1), { method: 'GET', url: '/problems/contributions/me', config: { params: { page: 1, size: 20 } } });

    await apiModule.publicPracticeApi.contribution('pub-1');
    assert.equal(requests.at(-1).url, '/problems/pub-1/contribution');

    await apiModule.publicPracticeApi.createContribution({ title: 'New problem' });
    assert.equal(requests.at(-1).url, '/problems');
    assert.equal(requests.at(-1).body.title, 'New problem');

    await apiModule.publicPracticeApi.submitReview('pub-1');
    assert.equal(requests.at(-1).url, '/problems/pub-1/submit-review');

    await apiModule.publicPracticeApi.updateContribution('pub-1', { title: 'Revision' });
    assert.deepEqual(requests.at(-1), { method: 'PUT', url: '/problems/pub-1' });

    await apiModule.publicPracticeApi.createAdminProblem({ title: 'Admin draft' });
    assert.equal(requests.at(-1).url, '/admin/problems');
    await apiModule.publicPracticeApi.adminProblem('pub-1');
    assert.equal(requests.at(-1).url, '/admin/problems/pub-1');
    await apiModule.publicPracticeApi.updateAdminProblem('pub-1', { title: 'Admin revision' });
    assert.deepEqual(requests.at(-1), { method: 'PUT', url: '/admin/problems/pub-1/content' });

    // Report without image sends JSON payload
    const jsonReportId = await apiModule.publicPracticeApi.report('pub-1', {
      reason: 'WRONG_TEST_CASE',
      description: '  Sample output disagrees with statement.  ',
    });
    assert.equal(jsonReportId, 'rep-123');
    assert.deepEqual(requests.at(-1), {
      method: 'POST',
      url: '/problems/pub-1/reports',
      body: {
        reason: 'WRONG_TEST_CASE',
        description: 'Sample output disagrees with statement.',
      },
      config: undefined,
    });

    // Report with image sends FormData ('report' JSON Blob + 'image') and clears JSON Content-Type
    const fakeImage = new File([new Uint8Array([137, 80, 78, 71])], 'bug.png', { type: 'image/png' });
    const multipartReportId = await apiModule.publicPracticeApi.report(
      'pub-1',
      { reason: 'INCORRECT_EDITORIAL', description: 'Typo in proof' },
      fakeImage,
    );
    assert.equal(multipartReportId, 'rep-123');
    const multipartCall = requests.at(-1);
    assert.equal(multipartCall.method, 'POST');
    assert.equal(multipartCall.url, '/problems/pub-1/reports');
    assert.ok(multipartCall.body instanceof FormData, 'Expected FormData body for image upload');
    assert.equal(multipartCall.config?.headers?.['Content-Type'], undefined);
    assert.equal(Object.prototype.hasOwnProperty.call(multipartCall.config?.headers ?? {}, 'Content-Type'), true);

    const reportPart = multipartCall.body.get('report');
    assert.ok(reportPart instanceof Blob, 'report part must be a Blob');
    assert.equal(reportPart.type, 'application/json');
    assert.deepEqual(JSON.parse(await reportPart.text()), {
      reason: 'INCORRECT_EDITORIAL',
      description: 'Typo in proof',
    });
    const imagePart = multipartCall.body.get('image');
    assert.ok(imagePart instanceof File, 'image part must be a File');
    assert.equal(imagePart.name, 'bug.png');
  } finally {
    delete globalThis.__practiceApiCalls;
  }
});

test('practiceFormatters parses Java and Python diagnostic line numbers accurately', () => {
  assert.equal(
    formatters.parseDiagnosticLine("Main.java:14: error: ';' expected\n        return\n              ^", 'JAVA'),
    14,
  );
  assert.equal(
    formatters.parseDiagnosticLine('  File "/sandbox/solution.py", line 7, in solve\n    print(x)\nNameError: name \'x\' is not defined', 'PYTHON'),
    7,
  );
  assert.equal(formatters.parseDiagnosticLine('Runtime failed without line info', 'JAVA'), null);
  assert.equal(formatters.parseDiagnosticLine('', 'PYTHON'), null);
});

test('practiceStorage returns Editorial IDE defaults and clamps saved workspace layout preferences', async () => {
  const store = new Map();
  globalThis.localStorage = {
    get length() { return store.size; },
    key(index) { return Array.from(store.keys())[index] ?? null; },
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); },
    clear() { store.clear(); },
  };

  const storage = await loadTsModule('../src/features/practice/utils/practiceStorage.ts', [
    ["import { UNAUTHORIZED_EVENT } from '@/services/apiClient';", "const UNAUTHORIZED_EVENT = 'algolearn:unauthorized';"],
  ]);

  assert.deepEqual(storage.readWorkspaceLayout(), {
    mode: 'split',
    leftWidthPercent: 36,
    editorHeightPercent: 64,
    consoleState: 'compact',
  });

  store.set(
    'algolearner:practice-layout:v1',
    JSON.stringify({ mode: 'invalid', leftWidthPercent: 10, editorHeightPercent: 95, consoleState: 'expanded' }),
  );
  assert.deepEqual(storage.readWorkspaceLayout(), {
    mode: 'split',
    leftWidthPercent: 26,
    editorHeightPercent: 76,
    consoleState: 'expanded',
  });

  storage.writeWorkspaceLayout({
    mode: 'focus',
    leftWidthPercent: 42,
    editorHeightPercent: 55,
    consoleState: 'collapsed',
  });
  assert.deepEqual(storage.readWorkspaceLayout(), {
    mode: 'focus',
    leftWidthPercent: 42,
    editorHeightPercent: 55,
    consoleState: 'collapsed',
  });
});

