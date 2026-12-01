import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

test('gradebook client uses scoped, paginated backend contracts and binary export', async () => {
  globalThis.localStorage = { getItem: () => null };
  const compiled = await build({
    stdin: {
      contents: "export { apiClient } from './src/services/apiClient.ts'; export { gradebookApi } from './src/features/classroom/gradebook/api/gradebookApi.ts'; export { gradebookKeys } from './src/features/classroom/gradebook/api/gradebookKeys.ts';",
      resolveDir: process.cwd(), loader: 'ts',
    },
    alias: { '@': './src' }, bundle: true, platform: 'node', format: 'cjs', write: false,
    external: ['axios'], define: { 'import.meta.env.DEV': 'true' },
  });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(
    module, module.exports, createRequire(import.meta.url),
  );
  const { apiClient, gradebookApi, gradebookKeys } = module.exports;
  const calls = [];
  apiClient.defaults.adapter = async config => {
    calls.push({ method: config.method, url: config.url, params: config.params,
      body: config.data ? JSON.parse(config.data) : null, responseType: config.responseType });
    const data = config.url?.endsWith('/export')
      ? new Blob(['student,grade\nalpha,80\n'], { type: 'text/csv' })
      : config.url?.endsWith('/scheme-preview') ? [{ sourceType: 'QUIZ', sourceId: 'quiz-1', weight: 100, required: true }]
        : config.url?.endsWith('/scheme') ? { mode: 'WEIGHTED', version: 2, items: [] }
          : config.url?.endsWith('/summary') ? { students: 1, items: 1 }
            : { items: [], pagination: { page: 0, size: 20, totalElements: 0, totalPages: 0, isFirst: true, isLast: true } };
    return { config, status: 200, statusText: 'OK', headers: {}, data: config.url?.endsWith('/export')
      ? data : { success: true, data, timestamp: '2026-12-01T00:00:00Z' } };
  };

  await gradebookApi.roster('class-1', 2, 'alpha');
  await gradebookApi.summary('class-1');
  await gradebookApi.submissions('class-1', 'QUIZ', 'quiz-1', 'student-1', 1);
  await gradebookApi.scheme('class-1');
  await gradebookApi.preview('class-1', [{ sourceType: 'QUIZ', sourceId: 'quiz-1' }]);
  await gradebookApi.apply('class-1', { mode: 'WEIGHTED', expectedVersion: 1,
    items: [{ sourceType: 'QUIZ', sourceId: 'quiz-1', weight: 100, required: true }], reason: 'Initial scheme' });
  const blob = await gradebookApi.exportFile('class-1', 'csv');

  assert.deepEqual(calls[0].params, { page: 2, size: 20, search: 'alpha' });
  assert.equal(calls[0].url, '/classrooms/class-1/gradebook');
  assert.deepEqual(calls[2].params, { sourceType: 'QUIZ', studentId: 'student-1', page: 1, size: 20 });
  assert.deepEqual(calls[4].body, { items: [{ sourceType: 'QUIZ', sourceId: 'quiz-1' }] });
  assert.equal(calls[5].body.expectedVersion, 1);
  assert.deepEqual(calls[6].params, { format: 'csv' });
  assert.equal(calls[6].responseType, 'blob');
  assert.equal(await blob.text(), 'student,grade\nalpha,80\n');
  assert.deepEqual(gradebookKeys.roster('class-1', 2, 'alpha'), ['gradebook', 'class-1', 'roster', 2, 'alpha']);
});

test('workspaceModel helpers format inspector scores, weights, and statuses accurately', async () => {
  const compiled = await build({
    entryPoints: ['./src/features/classroom/gradebook/workspaceModel.ts'],
    bundle: true, platform: 'node', format: 'esm', write: false,
  });
  const model = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

  assert.deepEqual(model.splitFormattedGrade(7.5, 10), { earned: '7.5', possible: '10' });
  assert.deepEqual(model.splitFormattedGrade(0, 10), { earned: '0', possible: '10' });
  assert.deepEqual(model.splitFormattedGrade(null, 10), { earned: '—', possible: null });
  assert.deepEqual(model.splitFormattedGrade(8, null), { earned: '8', possible: '—' });

  assert.equal(model.formatWeightPercent(40), '40%');
  assert.equal(model.formatWeightPercent(33.3333), '33.3333%');
  assert.equal(model.formatWeightPercent(null), null);

  assert.equal(model.formatGradeStatusLabel('GRADED'), 'Graded');
  assert.equal(model.formatGradeStatusLabel('PENDING'), 'Pending');
  assert.equal(model.formatGradeStatusLabel('NOT_SUBMITTED'), 'Not submitted');
  assert.equal(model.formatGradeStatusLabel('UNGRADED'), 'Ungraded');
  assert.equal(model.formatGradeStatusLabel(null), 'Not available');

  assert.equal(model.formatAttemptStatusLabel('SUBMITTED'), 'Submitted');
  assert.equal(model.formatAttemptStatusLabel('TIMED_OUT'), 'Timed out');
});
