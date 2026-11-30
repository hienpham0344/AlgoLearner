import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const compiled = await build({
  stdin: {
    contents: `
      export * from './src/features/classroom/practice/utils/practiceValidation.ts';
      export * from './src/features/classroom/practice/utils/practiceFormatters.ts';
      export * from './src/features/classroom/practice/api/teacherPracticeKeys.ts';
      export * from './src/features/classroom/practice/api/teacherPracticeApi.ts';
      export * from './src/features/classroom/practice/components/focus/focusWorkspaceTypes.ts';
      export { apiClient } from './src/services/apiClient.ts';
      export { StatementMarkdown, extractStatementHeadings } from './src/features/classroom/practice/components/StatementMarkdown.tsx';
    `,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  alias: { '@': './src' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  jsx: 'automatic',
  external: ['axios', 'react', 'react/jsx-runtime', 'dompurify', 'marked', 'katex'],
});

const mod = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(
  mod,
  mod.exports,
  createRequire(import.meta.url),
);

const {
  validatePracticeForm,
  validateTestcaseInput,
  evaluatePublishReadiness,
  pruneStarterCode,
  isPracticeEditable,
  buildCreatePracticePayload,
  buildUpdatePracticePayload,
  defaultStarterTemplate,
  formatVietnamDateTime,
  formatCompactDateUtc7,
  formatCompactDateTimeUtc7,
  formatCompactTimeUtc7,
  teacherPracticeKeys,
  teacherPracticeApi,
  classifyTeacherPracticeError,
  apiClient,
  StatementMarkdown,
  extractStatementHeadings,
  computeFocusValidationSummary,
  resolveFirstInvalidSection,
  computeFocusSaveStatus,
} = mod.exports;

const { AxiosError } = createRequire(import.meta.url)('axios');

const baseValues = {
  title: 'Prefix Sum Range Queries',
  description: 'Compute sum on `[l, r]` for $1 \\le n \\le 10^5$.',
  problemType: 'STANDARD_IO',
  lessonId: '',
  allowedLanguages: ['JAVA', 'PYTHON'],
  starterCode: {
    JAVA: defaultStarterTemplate('JAVA', 'STANDARD_IO'),
    PYTHON: defaultStarterTemplate('PYTHON', 'STANDARD_IO'),
  },
  timeLimitMs: 2000,
  memoryLimitMb: 256,
};

test('PRC-UNIT-01: validates title, languages, and sandbox bounds strictly', () => {
  assert.deepEqual(validatePracticeForm(baseValues), {});
  assert.match(validatePracticeForm({ ...baseValues, title: '   ' }).title, /required/i);
  assert.match(validatePracticeForm({ ...baseValues, title: 'x'.repeat(256) }).title, /255/);
  assert.match(validatePracticeForm({ ...baseValues, allowedLanguages: [] }).allowedLanguages, /at least one/i);
  assert.match(validatePracticeForm({ ...baseValues, timeLimitMs: 99 }).timeLimitMs, /100 and 5000/);
  assert.match(validatePracticeForm({ ...baseValues, timeLimitMs: 5001 }).timeLimitMs, /100 and 5000/);
  assert.match(validatePracticeForm({ ...baseValues, memoryLimitMb: 15 }).memoryLimitMb, /16 and 512/);
  assert.match(validatePracticeForm({ ...baseValues, memoryLimitMb: 513 }).memoryLimitMb, /16 and 512/);
  assert.deepEqual(validateTestcaseInput({ input: '1 2', expectedOutput: '3', sample: true }), {});
});

test('PRC-UNIT-02: publish readiness requires at least one sample and one hidden testcase', () => {
  const missingHidden = evaluatePublishReadiness([{ sample: true }]);
  assert.equal(missingHidden.ready, false);
  assert.equal(missingHidden.sampleCount, 1);
  assert.equal(missingHidden.hiddenCount, 0);

  const missingSample = evaluatePublishReadiness([{ sample: false }]);
  assert.equal(missingSample.ready, false);

  const ready = evaluatePublishReadiness([{ sample: true }, { sample: false }]);
  assert.equal(ready.ready, true);
  assert.deepEqual(ready.missingReasons, []);
});

test('PRC-UNIT-03: payloads enforce ungraded/no-deadline, lessonId vs clearLessonId exclusion, and starter pruning', () => {
  const createPayload = buildCreatePracticePayload(baseValues, true, [
    { input: '1', expectedOutput: '1', sample: true },
    { input: '2', expectedOutput: '2', sample: false },
  ]);
  assert.equal('deadline' in createPayload, false);
  assert.equal('maxScore' in createPayload, false);
  assert.equal(createPayload.status, 'PUBLISHED');

  const pruned = pruneStarterCode(baseValues.starterCode, ['JAVA']);
  assert.deepEqual(Object.keys(pruned), ['JAVA']);

  const detachPayload = buildUpdatePracticePayload(
    { ...baseValues, lessonId: '' },
    'lesson-123',
  );
  assert.equal(detachPayload.clearLessonId, true);
  assert.equal('lessonId' in detachPayload, false);

  const attachPayload = buildUpdatePracticePayload(
    { ...baseValues, lessonId: 'lesson-456' },
    null,
  );
  assert.equal(attachPayload.lessonId, 'lesson-456');
  assert.equal('clearLessonId' in attachPayload, false);
});

test('PRC-UNIT-04: editable check locks ARCHIVED practice or archived classroom', () => {
  assert.equal(isPracticeEditable('DRAFT', false), true);
  assert.equal(isPracticeEditable('PUBLISHED', false), true);
  assert.equal(isPracticeEditable('ARCHIVED', false), false);
  assert.equal(isPracticeEditable('PUBLISHED', true), false);
});

test('PRC-UNIT-05: teacherPracticeKeys and teacherPracticeApi match PracticeController contract', async () => {
  assert.deepEqual(teacherPracticeKeys.detail('c1', 'p1'), ['teacher-practice', 'detail', 'c1', 'p1']);
  assert.deepEqual(teacherPracticeKeys.submissions('c1', 'p1', 's1', 2), [
    'teacher-practice',
    'submissions',
    'c1',
    'p1',
    's1',
    2,
  ]);

  const origGet = apiClient.get;
  const origPost = apiClient.post;
  const origPut = apiClient.put;
  const origDelete = apiClient.delete;
  const calls = [];

  try {
    apiClient.get = async (url, cfg) => {
      calls.push(['GET', url, cfg?.params]);
      if (url.endsWith('/testcases')) return { data: { success: true, data: [] } };
      return {
        data: {
          success: true,
          data: {
            items: [],
            pagination: { page: 0, size: 20, totalElements: 0, totalPages: 0, isFirst: true, isLast: true },
          },
        },
      };
    };
    apiClient.post = async (url, body, cfg) => {
      calls.push(['POST', url, body, cfg?.params]);
      return { data: { success: true, data: { id: 'tc-1' } } };
    };
    apiClient.put = async (url, body, cfg) => {
      calls.push(['PUT', url, body, cfg?.params]);
      return { data: { success: true, data: { id: 'tc-1' } } };
    };
    apiClient.delete = async (url, cfg) => {
      calls.push(['DELETE', url, cfg?.params]);
      return { status: 204 };
    };

    await teacherPracticeApi.list('c/1', 1, 20);
    await teacherPracticeApi.changeStatus('c/1', 'p1', 'PUBLISHED');
    await teacherPracticeApi.addTestcase('c/1', 'p1', { input: '1', expectedOutput: '2', sample: false }, true);
    await teacherPracticeApi.updateTestcase('c/1', 'p1', 'tc1', { input: '3', expectedOutput: '4', sample: true }, false);
    await teacherPracticeApi.deleteTestcase('c/1', 'p1', 'tc1', true);
    await teacherPracticeApi.classSubmissions('c/1', 'p1', { studentId: 'stu-1', page: 0 });

    assert.equal(calls[0][1], '/classrooms/c%2F1/practices');
    assert.deepEqual(calls[0][2], { page: 1, size: 20 });
    assert.equal(calls[1][1], '/classrooms/c%2F1/practices/p1/status');
    assert.deepEqual(calls[1][2], { status: 'PUBLISHED' });
    assert.equal(calls[2][1], '/classrooms/c%2F1/practices/p1/testcases');
    assert.deepEqual(calls[2][3], { rejudge: true });
    assert.equal(calls[3][1], '/classrooms/c%2F1/practices/p1/testcases/tc1');
    assert.deepEqual(calls[4][2], { rejudge: true });
    assert.deepEqual(calls[5][2], { page: 0, size: 20, studentId: 'stu-1' });

    apiClient.get = async () => ({ data: { success: true, data: { id: 'not-a-page' } } });
    await assert.rejects(() => teacherPracticeApi.list('c1'), /Malformed paginated practice response/);
  } finally {
    apiClient.get = origGet;
    apiClient.post = origPost;
    apiClient.put = origPut;
    apiClient.delete = origDelete;
  }
});

test('PRC-UNIT-06: error classifier and UTC+7 formatter work cleanly', () => {
  const err403 = new AxiosError('Forbidden', '403', undefined, undefined, {
    status: 403,
    data: { errorCode: 'FORBIDDEN', message: 'Not classroom owner' },
  });
  assert.equal(classifyTeacherPracticeError(err403).status, 403);
  assert.equal(classifyTeacherPracticeError(err403).canRetry, false);

  const err503 = new AxiosError('Unavailable', '503', undefined, undefined, {
    status: 503,
    data: { errorCode: 'SERVICE_UNAVAILABLE', message: 'Busy' },
  });
  assert.equal(classifyTeacherPracticeError(err503).canRetry, true);
  assert.match(formatVietnamDateTime('2026-11-28T09:00:00Z'), /16:00/);
});

test('PRC-UNIT-07: StatementMarkdown renders KaTeX math cleanly and sanitizes XSS scripts', () => {
  const markup = renderToStaticMarkup(
    createElement(StatementMarkdown, {
      content: '### Constraints\nGiven $1 \\le n \\le 10^5$.\n\n<script>alert(1)</script>',
    }),
  );
  assert.equal(markup.includes('katex'), true);
  assert.equal(markup.includes('<script>'), false);
  assert.equal(markup.includes('id="stmt-constraints"'), true);
});

test('PRC-UNIT-08: statement heading extractor & compact UTC+7 formatters work cleanly', () => {
  const md = '# Overview\n```md\n# Ignore fenced\n```\n### Constraints\n### Constraints';
  const headings = extractStatementHeadings(md);
  assert.deepEqual(
    headings.map(h => h.id),
    ['stmt-overview', 'stmt-constraints', 'stmt-constraints-2'],
  );
  assert.equal(formatCompactDateUtc7('2026-11-28T09:00:00Z').includes('Nov 28'), true);
  assert.equal(formatCompactDateTimeUtc7('2026-11-28T09:00:00Z'), 'Nov 28, 16:00');
  assert.equal(formatCompactTimeUtc7('2026-11-28T09:00:00Z'), '16:00');
});

test('PRC-UNIT-09: Focus Workspace validation states and save-status machine are truthful', () => {
  const emptyTitleSummary = computeFocusValidationSummary(
    { ...baseValues, title: '', description: '' },
    {},
    evaluatePublishReadiness([{ sample: true }, { sample: false }]),
    2,
    false,
  );
  assert.equal(emptyTitleSummary.statuses.overview, 'not-started');
  assert.equal(emptyTitleSummary.statuses.statement, 'not-started');
  assert.equal(emptyTitleSummary.statuses.configuration, 'valid');
  assert.equal(emptyTitleSummary.statuses.testcases, 'valid');
  assert.equal(emptyTitleSummary.readyToPublish, false);

  assert.equal(resolveFirstInvalidSection({ timeLimitMs: 'Invalid' }), 'configuration');
  assert.equal(resolveFirstInvalidSection({ title: 'Required', testcases: 'Missing' }), 'overview');

  const unsavedNew = computeFocusSaveStatus({
    isEditing: false,
    isDirty: false,
    isSaving: false,
    hasSaveError: false,
    isArchivedLocked: false,
    isDemoMode: true,
  });
  assert.equal(unsavedNew.label, 'Unsaved draft');
  assert.equal(unsavedNew.demoNote, 'Demo mode (local session)');

  const savedPublished = computeFocusSaveStatus({
    isEditing: true,
    isDirty: false,
    isSaving: false,
    hasSaveError: false,
    isArchivedLocked: false,
    persistedStatus: 'PUBLISHED',
    isDemoMode: false,
  });
  assert.equal(savedPublished.label, 'Published');
  assert.equal(savedPublished.demoNote, null);
});

