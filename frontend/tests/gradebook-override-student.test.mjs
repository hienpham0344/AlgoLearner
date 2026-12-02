import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const mockStorage = {};
globalThis.window = {
  addEventListener: () => {},
  removeEventListener: () => {},
};
globalThis.localStorage = {
  getItem: k => mockStorage[k] || null,
  setItem: (k, v) => {
    mockStorage[k] = v;
  },
  removeItem: k => {
    delete mockStorage[k];
  },
};

const compiled = await build({
  stdin: {
    contents: `
      export * from './src/features/classroom/gradebook/gradebookUtils.ts';
      export * from './src/features/classroom/gradebook/api/gradebookKeys.ts';
      export * from './src/features/classroom/gradebook/api/gradebookApi.ts';
      export * from './src/features/classroom/gradebook/api/gradeOverrideApi.ts';
      export { apiClient } from './src/services/apiClient.ts';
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
  external: ['axios', 'react', 'react/jsx-runtime', '@tanstack/react-query'],
});

const module = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(
  module,
  module.exports,
  createRequire(import.meta.url),
);

const {
  formatGrade,
  formatNumber,
  formatPercentage,
  formatVietnamTime,
  gradeItemKey,
  createIdempotencyKey,
  validateOverrideInput,
  computeOverrideDelta,
  describeHistoryDiff,
  gradebookKeys,
  gradebookError,
  gradebookErrorCode,
  fetchOverrideAuditTrail,
  formatOverrideError,
  apiClient,
} = module.exports;

test('gradebookUtils: formats Vietnam UTC+7 time and numbers consistently', () => {
  const formatted = formatVietnamTime('2026-11-26T07:45:00Z');
  assert.match(formatted, /14:45/);
  assert.match(formatted, /26 Nov 2026/);

  assert.equal(formatVietnamTime(null), '—');
  assert.equal(formatVietnamTime('not-a-date'), '—');
  assert.equal(formatGrade(88.5, 100), '88.5 / 100');
  assert.equal(formatGrade(null, 100), '—');
  assert.equal(formatNumber(91.2345, 2), '91.23');
  assert.equal(formatPercentage(88.9), '88.9%');
  assert.equal(gradeItemKey('QUIZ', 'q-1'), 'QUIZ:q-1');
  assert.notEqual(createIdempotencyKey(), createIdempotencyKey());
});

test('validateOverrideInput enforces QUIZ 0..100% range and ASSIGNMENT non-negative bonus credit', () => {
  const empty = validateOverrideInput('', 'Partial credit', {
    sourceType: 'QUIZ',
    possiblePoints: 100,
  });
  assert.equal(empty.valid, false);

  const quizTooHigh = validateOverrideInput('105', 'Extra credit', {
    sourceType: 'QUIZ',
    possiblePoints: 100,
  });
  assert.equal(quizTooHigh.valid, false);
  assert.match(quizTooHigh.error ?? '', /0 and 100%/);

  const quizMissingReason = validateOverrideInput('87.5', '   ', {
    sourceType: 'QUIZ',
    possiblePoints: 100,
  });
  assert.equal(quizMissingReason.valid, false);
  assert.equal(quizMissingReason.numericValue, 87.5);
  assert.match(quizMissingReason.error ?? '', /reason/i);

  const assignmentBonus = validateOverrideInput('105.5', 'Olympiad bonus problem solved', {
    sourceType: 'ASSIGNMENT',
    possiblePoints: 100,
  });
  assert.equal(assignmentBonus.valid, true);
  assert.equal(assignmentBonus.error, null);
  assert.match(assignmentBonus.warning ?? '', /bonus credit/i);

  const assignmentTooLong = validateOverrideInput('90', 'x'.repeat(501), {
    sourceType: 'ASSIGNMENT',
    possiblePoints: 100,
  });
  assert.equal(assignmentTooLong.valid, false);
  assert.match(assignmentTooLong.error ?? '', /500 characters/);
});

test('computeOverrideDelta calculates deltas for assignments and quizzes', () => {
  const assignmentDelta = computeOverrideDelta(84, 90, 100, 'ASSIGNMENT');
  assert.equal(assignmentDelta.deltaPoints, 6);
  assert.equal(assignmentDelta.currentPercentage, 84);
  assert.equal(assignmentDelta.nextPercentage, 90);
  assert.equal(assignmentDelta.deltaPercentage, 6);

  const quizDelta = computeOverrideDelta(85, 92.5, 20, 'QUIZ');
  assert.equal(quizDelta.deltaPoints, 7.5);
  assert.equal(quizDelta.nextPercentage, 92.5);
});

test('describeHistoryDiff turns scheme & recalculation JSON diffs into readable comparisons', () => {
  const schemeLines = describeHistoryDiff({
    id: 1,
    studentId: null,
    actorId: 'teacher-1',
    schemeRevisionId: 'rev-3',
    action: 'SCHEME_APPLIED',
    reason: 'Midterm syllabus update',
    previousValue: { revisionNumber: 2, mode: 'RAW', items: [{}, {}] },
    currentValue: { revisionNumber: 3, mode: 'WEIGHTED', items: [{}, {}, {}] },
    occurredAt: '2026-11-26T08:00:00Z',
  });
  assert.equal(schemeLines[0].before, 'Rev 2');
  assert.equal(schemeLines[0].after, 'Rev 3');
  assert.equal(schemeLines[2].after, '3 items');

  const sourceLines = describeHistoryDiff({
    id: 2,
    studentId: 'student-1',
    actorId: 'teacher-1',
    schemeRevisionId: 'rev-3',
    action: 'SOURCE_RECALCULATED',
    reason: 'Override saved',
    previousValue: { current: { percentage: 84 }, finalGrade: null },
    currentValue: { current: { percentage: 89.5 }, finalGrade: { percentage: 89.5 } },
    occurredAt: '2026-11-26T09:00:00Z',
  });
  assert.equal(sourceLines[0].before, '84%');
  assert.equal(sourceLines[0].after, '89.5%');
  assert.equal(sourceLines[1].before, 'Pending');
  assert.equal(sourceLines[1].after, '89.5%');
});

test('gradebookKeys builds deterministic cache keys for all 4.10 endpoints', () => {
  assert.deepEqual(gradebookKeys.me('c1'), ['gradebook', 'c1', 'me']);
  assert.deepEqual(gradebookKeys.visibility('c1'), ['gradebook', 'c1', 'visibility']);
  assert.deepEqual(gradebookKeys.history('c1', 0, 50), ['gradebook', 'c1', 'history', 0, 50]);
  assert.deepEqual(gradebookKeys.overrideAudit('c1', 'QUIZ', 'q1', 's1'), [
    'gradebook',
    'c1',
    'override-audit',
    'QUIZ',
    'q1',
    's1',
  ]);
});

test('gradebookError & formatOverrideError translate 409/422 error codes accurately', () => {
  const axiosConflict = {
    isAxiosError: true,
    response: {
      status: 409,
      data: { errorCode: 'GRADEBOOK_IDEMPOTENCY_CONFLICT', message: 'Duplicate key' },
    },
  };
  assert.equal(gradebookErrorCode(axiosConflict), 'GRADEBOOK_IDEMPOTENCY_CONFLICT');
  assert.match(gradebookError(axiosConflict), /idempotency key/i);

  const notReady = {
    isAxiosError: true,
    response: {
      status: 422,
      data: { errorCode: 'GRADEBOOK_PUBLICATION_NOT_READY', message: '' },
    },
  };
  assert.match(gradebookError(notReady), /Apply a grade scheme/i);

  const quizNoResult = {
    isAxiosError: true,
    response: {
      status: 409,
      data: { errorCode: 'QUIZ_NO_GRADED_RESULT' },
    },
  };
  assert.match(formatOverrideError(quizNoResult, 'QUIZ'), /no submitted quiz attempt/i);
});

test('fetchOverrideAuditTrail orders assignment evaluations newest-first and computes previousScore', async () => {
  const originalGet = apiClient.get;
  apiClient.get = async () => ({
    data: {
      success: true,
      data: [
        {
          id: 'ev-1',
          kind: 'AUTO',
          autoScore: 80,
          manualScore: null,
          overriddenScore: null,
          finalScore: 80,
          complete: true,
          reason: 'Auto tests',
          parts: null,
          actorId: null,
          createdAt: '2026-11-26T05:00:00Z',
        },
        {
          id: 'ev-2',
          kind: 'OVERRIDE',
          autoScore: 80,
          manualScore: null,
          overriddenScore: 88,
          finalScore: 88,
          complete: true,
          reason: 'Bonus edge case',
          parts: null,
          actorId: 'teacher-1',
          createdAt: '2026-11-26T06:00:00Z',
        },
      ],
    },
  });

  try {
    const trail = await fetchOverrideAuditTrail({
      sourceType: 'ASSIGNMENT',
      classId: 'c1',
      sourceId: 'a1',
      title: 'Lab 1',
      studentId: 's1',
      studentName: 'learner',
      attemptId: 'att-1',
      currentEarned: 88,
      possiblePoints: 100,
    });
    assert.equal(trail.length, 2);
    assert.equal(trail[0].id, 'ev-2');
    assert.equal(trail[0].previousScore, 80);
    assert.equal(trail[0].newScore, 88);
    assert.equal(trail[1].id, 'ev-1');
    assert.equal(trail[1].previousScore, null);
  } finally {
    apiClient.get = originalGet;
  }
});

const gradeSheetCompiled = await build({
  stdin: {
    contents: `
      export { CourseResultSummary } from './src/features/classroom/gradebook/components/CourseResultSummary.tsx';
      export { AssessmentBreakdownSection } from './src/features/classroom/gradebook/components/AssessmentBreakdownSection.tsx';
    `,
    resolveDir: process.cwd(),
    loader: 'tsx',
  },
  alias: { '@': './src' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  jsx: 'automatic',
  loader: { '.css': 'empty' },
  external: ['react', 'react-dom', 'react-dom/server', 'react/jsx-runtime', 'react-router-dom'],
});

const gradeSheetModule = { exports: {} };
const requireFromTest = createRequire(import.meta.url);
new Function('module', 'exports', 'require', gradeSheetCompiled.outputFiles[0].text)(
  gradeSheetModule,
  gradeSheetModule.exports,
  requireFromTest,
);

const React = requireFromTest('react');
const { renderToStaticMarkup } = requireFromTest('react-dom/server');
const { MemoryRouter } = requireFromTest('react-router-dom');
const { CourseResultSummary, AssessmentBreakdownSection } = gradeSheetModule.exports;

const sampleItems = [
  {
    sourceType: 'ASSIGNMENT',
    sourceId: 'a-1',
    title: 'Sorting Lab — Merge & Quick',
    earnedPoints: 95.5,
    possiblePoints: 100,
    submissionId: 'sub-1',
    gradedAt: '2026-11-26T07:45:00Z',
  },
  {
    sourceType: 'QUIZ',
    sourceId: 'q-1',
    title: 'Complexity & Recurrences Quiz',
    earnedPoints: 87.5,
    possiblePoints: 100,
    submissionId: null,
    gradedAt: '2026-11-27T07:45:00Z',
  },
];

test('CourseResultSummary renders published, current-only, updating, and withheld states accurately without leaking hidden grades', () => {
  const publishedHtml = renderToStaticMarkup(
    React.createElement(CourseResultSummary, {
      overall: {
        current: { earnedPoints: 199, possiblePoints: 220, percentage: 88.1 },
        finalGrade: { earnedPoints: 195.58, possiblePoints: 220, percentage: 88.9 },
      },
      overallStatus: 'READY',
      items: sampleItems,
      isFetching: false,
      onRefresh: () => {},
    }),
  );
  assert.match(publishedHtml, /Course result/);
  assert.match(publishedHtml, /Published/);
  assert.match(publishedHtml, /88\.9/);
  assert.match(publishedHtml, /195\.58 \/ 220 points/);
  assert.match(publishedHtml, /Released assessments/);
  assert.doesNotMatch(publishedHtml, /Assessment Composition/i);

  const currentOnlyHtml = renderToStaticMarkup(
    React.createElement(CourseResultSummary, {
      overall: {
        current: { earnedPoints: 91.2, possiblePoints: 100, percentage: 91.2 },
        finalGrade: null,
      },
      overallStatus: 'READY',
      items: sampleItems,
      isFetching: false,
      onRefresh: () => {},
    }),
  );
  assert.match(currentOnlyHtml, /Current course result/);
  assert.match(currentOnlyHtml, /In progress/);
  assert.match(currentOnlyHtml, /91\.2/);
  assert.match(currentOnlyHtml, /91\.2 \/ 100 points/);

  const updatingHtml = renderToStaticMarkup(
    React.createElement(CourseResultSummary, {
      overall: null,
      overallStatus: 'UPDATING',
      items: sampleItems,
      isFetching: false,
      onRefresh: () => {},
    }),
  );
  assert.match(updatingHtml, /Updating/);
  assert.match(updatingHtml, /Check now/);

  const withheldHtml = renderToStaticMarkup(
    React.createElement(CourseResultSummary, {
      overall: null,
      overallStatus: 'READY',
      items: sampleItems,
      isFetching: false,
      onRefresh: () => {},
    }),
  );
  assert.match(withheldHtml, /Not released/);
  assert.match(withheldHtml, /Your instructor has not published the final grade yet\./);
  assert.doesNotMatch(withheldHtml, /88\.9|195\.58|91\.2/);
});

test('AssessmentBreakdownSection formats assignment fractions, quiz percentages, review links, and empty states', () => {
  const populatedHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(AssessmentBreakdownSection, {
        classId: 'demo-class-1',
        items: sampleItems,
        filteredItems: sampleItems,
        sourceFilter: 'ALL',
        onFilterChange: () => {},
      }),
    ),
  );
  assert.match(populatedHtml, /Sorting Lab — Merge &amp; Quick/);
  assert.match(populatedHtml, /95\.5/);
  assert.match(populatedHtml, /\/ 100/);
  assert.match(populatedHtml, /87\.5%/);
  assert.match(populatedHtml, /Percentage score/);
  assert.match(populatedHtml, /Review Sorting Lab — Merge &amp; Quick/);
  assert.match(populatedHtml, /Review Complexity &amp; Recurrences Quiz/);

  const filteredEmptyHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(AssessmentBreakdownSection, {
        classId: 'demo-class-1',
        items: [sampleItems[0]],
        filteredItems: [],
        sourceFilter: 'QUIZ',
        onFilterChange: () => {},
      }),
    ),
  );
  assert.match(filteredEmptyHtml, /gs-empty/);
});


