import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);

function setupDom() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost/',
  });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.Event = dom.window.Event;
  globalThis.KeyboardEvent = dom.window.KeyboardEvent;
  globalThis.Node = dom.window.Node;
  if (!dom.window.HTMLElement.prototype.scrollIntoView) {
    dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  }
  return { dom, container: dom.window.document.getElementById('root') };
}

const { container } = setupDom();

const React = require('react');
const { act, createElement } = React;
const { createRoot } = require('react-dom/client');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const compiled = await build({
  stdin: {
    contents: `
      export * from './src/features/judge/types/judge.ts';
      export * from './src/features/judge/utils/judgeUtils.ts';
      export * from './src/features/judge/api/judgeKeys.ts';
      export * from './src/features/judge/api/judgeApi.ts';
      export { apiClient } from './src/services/apiClient.ts';
      export * from './src/features/judge/components/DifficultyIndicator.tsx';
      export * from './src/features/judge/components/JudgeStatusBadge.tsx';
      export * from './src/features/judge/components/JudgeExecutionSummary.tsx';
      export * from './src/features/judge/components/JudgeProviderErrorAlert.tsx';
      export * from './src/features/judge/components/JudgeCaseResultCard.tsx';
      export * from './src/features/judge/components/JudgeSandboxConsole.tsx';
      export * from './src/features/judge/components/JudgeSubmissionResultCard.tsx';
      export * from './src/features/judge/components/JudgeSubmissionHistoryList.tsx';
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
  external: ['axios', 'react', 'react-dom', 'react-dom/client', 'react/jsx-runtime'],
});

const judgeModule = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(
  judgeModule,
  judgeModule.exports,
  createRequire(import.meta.url)
);

const {
  formatUtcToVnTime,
  mapStatusToPipelineState,
  sanitizeTestCaseForViewer,
  parseJudgeError,
  judgeKeys,
  judgeApi,
  apiClient,
  DifficultyIndicator,
  JudgeStatusBadge,
  JudgeCaseResultCard,
  JudgeSubmissionResultCard,
  JudgeSubmissionHistoryList,
} = judgeModule.exports;

let root = null;
function render(component) {
  if (root) {
    act(() => {
      root.unmount();
    });
    root = null;
    container.innerHTML = '';
  }
  root = createRoot(container);
  act(() => {
    root.render(component);
  });
  return container;
}

// -----------------------------------------------------------------------------
// 1. UTC TO VIETNAM TIME (UTC+7) INVARIANT TESTS
// -----------------------------------------------------------------------------
test('JDG-TIME-01: formatUtcToVnTime formats UTC ISO string to Vietnam UTC+7', () => {
  // 2026-11-29T14:30:00Z + 7 hours = 2026-11-29 21:30:00
  const utcString = '2026-11-29T14:30:00Z';
  const vnTime = formatUtcToVnTime(utcString);
  assert.ok(vnTime.includes('21:30') || vnTime.includes('21:30:00'), `Expected 21:30 in VN time, got ${vnTime}`);
  assert.ok(vnTime.includes('29'), 'Expected day 29');
});

test('JDG-TIME-02: formatUtcToVnTime safely handles null, undefined, or invalid dates', () => {
  assert.equal(formatUtcToVnTime(null), '—');
  assert.equal(formatUtcToVnTime(undefined), '—');
  assert.equal(formatUtcToVnTime(''), '—');
  assert.equal(formatUtcToVnTime('not-a-date'), 'not-a-date');
});

// -----------------------------------------------------------------------------
// 2. PIPELINE STATE MACHINE & ENUM MAPPING TESTS
// -----------------------------------------------------------------------------
test('JDG-STATE-01: mapStatusToPipelineState maps backend JudgeStatus to pipeline lifecycle states', () => {
  assert.equal(mapStatusToPipelineState(null), 'idle');
  assert.equal(mapStatusToPipelineState('QUEUED'), 'queued');
  assert.equal(mapStatusToPipelineState('PENDING'), 'queued');
  assert.equal(mapStatusToPipelineState('RUNNING'), 'running');
  assert.equal(mapStatusToPipelineState('JUDGING'), 'running');
  assert.equal(mapStatusToPipelineState('ACCEPTED'), 'completed');
  assert.equal(mapStatusToPipelineState('WRONG_ANSWER'), 'completed');
  assert.equal(mapStatusToPipelineState('COMPILATION_ERROR'), 'completed');
  assert.equal(mapStatusToPipelineState('TIME_LIMIT_EXCEEDED'), 'timeout');
  assert.equal(mapStatusToPipelineState('SANDBOX_ERROR'), 'error');
  assert.equal(mapStatusToPipelineState('INTERNAL_ERROR'), 'error');
  assert.equal(mapStatusToPipelineState('JUDGE_ERROR'), 'error');
});

// -----------------------------------------------------------------------------
// 3. HIDDEN TESTCASE PROTECTION TESTS
// -----------------------------------------------------------------------------
test('JDG-SEC-PIPE-01: sanitizeTestCaseForViewer strictly redacts hidden test case input/output', () => {
  const sampleCase = {
    ordinalNumber: 1,
    status: 'ACCEPTED',
    passed: true,
    isSample: true,
    input: '1 2',
    expectedOutput: '3',
    actualOutput: '3',
  };

  const hiddenCase = {
    ordinalNumber: 2,
    status: 'WRONG_ANSWER',
    passed: false,
    isSample: false,
    input: 'secret_hidden_input_9999',
    expectedOutput: 'secret_hidden_expected_42',
    actualOutput: 'wrong_hidden_output_0',
    errorMessage: 'Internal path /app/sandbox/user/Solution.java:15 error',
  };

  const sanitizedSample = sanitizeTestCaseForViewer(sampleCase);
  assert.equal(sanitizedSample.input, '1 2');
  assert.equal(sanitizedSample.expectedOutput, '3');
  assert.equal(sanitizedSample.actualOutput, '3');

  const sanitizedHidden = sanitizeTestCaseForViewer(hiddenCase);
  assert.equal(sanitizedHidden.input, null, 'Hidden input must be null');
  assert.equal(sanitizedHidden.expectedOutput, null, 'Hidden expectedOutput must be null');
  assert.equal(sanitizedHidden.actualOutput, null, 'Hidden actualOutput must be null');
  assert.ok(!sanitizedHidden.errorMessage.includes('/app/sandbox/user/'), 'Paths must be sanitized');
});

// -----------------------------------------------------------------------------
// 4. SUBMISSION RESULT CARD TESTS
// -----------------------------------------------------------------------------
test('JDG-CARD-01: JudgeSubmissionResultCard renders submission details with protected testcases', () => {
  const submission = {
    id: 'sub-test-uuid-1',
    problemId: 'prob-uuid-1',
    submitterId: 'user-uuid-1',
    language: 'JAVA',
    status: 'ACCEPTED',
    executionTimeMs: 45,
    memoryUsedKb: 28400,
    compilerOutput: null,
    errorMessage: null,
    completedAt: '2026-11-29T14:30:00Z',
    createdAt: '2026-11-29T14:29:55Z',
    cases: [
      {
        ordinalNumber: 1,
        status: 'ACCEPTED',
        passed: true,
        isSample: true,
        input: '5 10',
        expectedOutput: '15',
        actualOutput: '15',
      },
      {
        ordinalNumber: 2,
        status: 'ACCEPTED',
        passed: true,
        isSample: false,
        input: 'super_secret_testcase_hidden',
        expectedOutput: 'super_secret_output',
        actualOutput: 'super_secret_output',
      },
    ],
  };

  const el = render(
    createElement(JudgeSubmissionResultCard, {
      submission,
      canRejudge: true,
    })
  );

  const text = el.textContent || '';
  const html = el.innerHTML || '';

  assert.match(text, /Accepted/);
  assert.match(text, /45 ms/);
  assert.match(text, /28400 KB/);
  assert.match(text, /2 \/ 2/);
  assert.match(text, /JAVA/);

  // Rejudge button should be present for authorized user
  assert.ok(el.querySelector('button[aria-label="Rejudge submission"]'), 'Rejudge CTA should be present');

  // Verify hidden testcase data is NOT present anywhere in DOM
  assert.ok(!text.includes('super_secret_testcase_hidden'), 'Hidden input must not be leaked into text');
  assert.ok(!html.includes('super_secret_testcase_hidden'), 'Hidden input must not be leaked into HTML');
});

test('JDG-CARD-02: JudgeSubmissionResultCard hides Rejudge button when canRejudge is false', () => {
  const submission = {
    id: 'sub-test-uuid-2',
    problemId: 'prob-uuid-1',
    submitterId: 'user-uuid-1',
    language: 'PYTHON',
    status: 'WRONG_ANSWER',
    executionTimeMs: 120,
    memoryUsedKb: 15200,
    completedAt: '2026-11-29T14:30:00Z',
    createdAt: '2026-11-29T14:29:55Z',
    cases: [],
  };

  const el = render(
    createElement(JudgeSubmissionResultCard, {
      submission,
      canRejudge: false,
    })
  );

  assert.equal(el.querySelector('button[aria-label="Rejudge submission"]'), null, 'Rejudge button must not render for learners');
});

// -----------------------------------------------------------------------------
// 5. SUBMISSION HISTORY LIST TESTS
// -----------------------------------------------------------------------------
test('JDG-HIST-01: JudgeSubmissionHistoryList renders empty state when no submissions', () => {
  const el = render(
    createElement(JudgeSubmissionHistoryList, {
      submissions: [],
    })
  );

  assert.ok(el.querySelector('[data-testid="judge-history-empty"]'), 'Empty state should render');
  assert.match(el.textContent || '', /No Submissions Yet/);
});

test('JDG-HIST-02: JudgeSubmissionHistoryList renders rows with UTC+7 timestamps and status badges', () => {
  const submissions = [
    {
      id: 'sub-1',
      problemId: 'prob-1',
      submitterId: 'u-1',
      language: 'JAVA',
      status: 'ACCEPTED',
      executionTimeMs: 35,
      memoryUsedKb: 24000,
      createdAt: '2026-11-29T14:00:00Z',
      completedAt: '2026-11-29T14:00:05Z',
    },
    {
      id: 'sub-2',
      problemId: 'prob-1',
      submitterId: 'u-1',
      language: 'PYTHON',
      status: 'TIME_LIMIT_EXCEEDED',
      executionTimeMs: 2000,
      memoryUsedKb: 32000,
      createdAt: '2026-11-29T14:05:00Z',
      completedAt: '2026-11-29T14:05:07Z',
    },
  ];

  let selectedSub = null;
  const el = render(
    createElement(JudgeSubmissionHistoryList, {
      submissions,
      onSelectSubmission: sub => {
        selectedSub = sub;
      },
    })
  );

  const rows = el.querySelectorAll('tbody tr');
  assert.equal(rows.length, 2, 'Should render 2 rows');

  assert.match(rows[0].textContent || '', /Accepted/);
  assert.match(rows[0].textContent || '', /35 ms/);
  assert.match(rows[1].textContent || '', /Time Limit Exceeded/);
  assert.match(rows[1].textContent || '', /2000 ms/);

  // Click on row triggers onSelectSubmission
  act(() => {
    rows[0].dispatchEvent(new Event('click', { bubbles: true }));
  });
  assert.equal(selectedSub?.id, 'sub-1');
});

// -----------------------------------------------------------------------------
// 6. ERROR PARSER TESTS (401, 403, 429, 503)
// -----------------------------------------------------------------------------
test('JDG-ERR-01: parseJudgeError categorizes 401 Unauthorized correctly', () => {
  const err401 = parseJudgeError({ status: 401 });
  assert.equal(err401.status, 401);
  assert.equal(err401.errorCode, 'UNAUTHORIZED');
  assert.match(err401.userMessage, /session has expired/i);
});

test('JDG-ERR-02: parseJudgeError categorizes 403 Forbidden correctly', () => {
  const err403 = parseJudgeError({ status: 403, data: { errorCode: 'FORBIDDEN_OPERATION' } });
  assert.equal(err403.status, 403);
  assert.equal(err403.errorCode, 'FORBIDDEN_OPERATION');
  assert.match(err403.userMessage, /forbidden operation/i);
});

test('JDG-ERR-03: parseJudgeError categorizes 429 Rate Limit correctly', () => {
  const err429 = parseJudgeError({ status: 429, data: { errorCode: 'RATE_LIMIT_EXCEEDED' } });
  assert.equal(err429.status, 429);
  assert.equal(err429.isRateLimit, true);
  assert.match(err429.userMessage, /5 times per minute/);
});

test('JDG-ERR-04: parseJudgeError categorizes 503 Sandbox Unavailable correctly', () => {
  const err503 = parseJudgeError({ status: 503, data: { errorCode: 'SANDBOX_ERROR' } });
  assert.equal(err503.status, 503);
  assert.equal(err503.isSandboxUnavailable, true);
  assert.match(err503.userMessage, /sandbox is currently unavailable/i);
});

// -----------------------------------------------------------------------------
// 7. DIFFICULTY INDICATOR & VERDICT BADGE VISUAL REFINEMENT TESTS
// -----------------------------------------------------------------------------
test('JDG-DIFF-01: DifficultyIndicator renders dot + text correctly for Easy, Medium, Hard', () => {
  const elEasy = render(createElement(DifficultyIndicator, { difficulty: 'Easy' }));
  assert.equal(elEasy.textContent?.trim(), 'Easy');
  const dotEasy = elEasy.querySelector('span[aria-hidden="true"]');
  assert.ok(dotEasy?.className.includes('bg-emerald-500'), 'Easy should have emerald dot');
  assert.ok(!elEasy.className.includes('bg-emerald-100'), 'Should NOT have pill background');

  const elMedium = render(createElement(DifficultyIndicator, { difficulty: 'MEDIUM' }));
  assert.equal(elMedium.textContent?.trim(), 'Medium');
  const dotMedium = elMedium.querySelector('span[aria-hidden="true"]');
  assert.ok(dotMedium?.className.includes('bg-amber-500'), 'Medium should have amber dot');

  const elHard = render(createElement(DifficultyIndicator, { difficulty: 'HARD' }));
  assert.equal(elHard.textContent?.trim(), 'Hard');
  const dotHard = elHard.querySelector('span[aria-hidden="true"]');
  assert.ok(dotHard?.className.includes('bg-rose-500'), 'Hard should have rose dot');
});

test('JDG-BADGE-01: JudgeStatusBadge renders outlined semantic style without heavy pill backgrounds', () => {
  const elAccepted = render(createElement(JudgeStatusBadge, { status: 'ACCEPTED' }));
  const badge = elAccepted.querySelector('[data-testid="judge-status-badge"]') || elAccepted.firstElementChild || elAccepted;
  assert.match(badge.textContent || '', /Accepted/);
  assert.ok(badge.className.includes('border-emerald'), `Should have subtle emerald border, got: ${badge.className}`);
  assert.ok(badge.className.includes('bg-transparent'), 'Should have transparent background (no filled background)');
  assert.ok(!badge.className.includes('bg-emerald-100'), 'Should not use heavy filled pill background');

  const elTle = render(createElement(JudgeStatusBadge, { status: 'TIME_LIMIT_EXCEEDED' }));
  const badgeTle = elTle.querySelector('[data-testid="judge-status-badge"]') || elTle.firstElementChild || elTle;
  assert.match(badgeTle.textContent || '', /Time Limit Exceeded/);
  assert.ok(badgeTle.className.includes('border-amber'), 'Should have subtle amber border');
  assert.ok(badgeTle.className.includes('bg-transparent'), 'Should have transparent background');

  // Test compact mode
  const elTleCompact = render(createElement(JudgeStatusBadge, { status: 'TIME_LIMIT_EXCEEDED', compact: true }));
  const badgeTleCompact = elTleCompact.querySelector('[data-testid="judge-status-badge"]') || elTleCompact.firstElementChild || elTleCompact;
  assert.equal(badgeTleCompact.textContent?.trim(), 'TLE');
});

// -----------------------------------------------------------------------------
// 8. JUDGE API RELATIVE ENDPOINT PATH TESTS (NO DOUBLE /api/v1 PREFIX)
// -----------------------------------------------------------------------------
test('JDG-API-01: judgeApi calls all 7 endpoints with /judge/... relative to apiClient baseURL', async () => {
  const calls = [];
  const origGet = apiClient.get;
  const origPost = apiClient.post;
  apiClient.get = async (url, config) => {
    calls.push({ method: 'GET', url, config });
    return { data: { success: true, data: {} } };
  };
  apiClient.post = async (url, body, config) => {
    calls.push({ method: 'POST', url, body, config });
    return { data: { success: true, data: {} } };
  };

  try {
    assert.equal(apiClient.defaults.baseURL, '/api/v1');
    await judgeApi.runCode({ problemId: 'prob-1', language: 'java', sourceCode: 'class Main {}' });
    await judgeApi.submitCode({ problemId: 'prob-1', language: 'python', sourceCode: 'print(1)' });
    await judgeApi.getSubmission('sub-42');
    await judgeApi.rejudgeSubmission('sub-42', { reason: 'Updated tests' });
    await judgeApi.getProblemByContext('PUBLIC_PROBLEM', 'prob-1');
    await judgeApi.getProblem('prob-1');
    await judgeApi.getSampleTestCases('prob-1');

    assert.deepEqual(
      calls.map(c => `${c.method} ${c.url}`),
      [
        'POST /judge/run',
        'POST /judge/submit',
        'GET /judge/submissions/sub-42',
        'POST /judge/submissions/sub-42/rejudge',
        'GET /judge/problems/context/PUBLIC_PROBLEM/prob-1',
        'GET /judge/problems/prob-1',
        'GET /judge/problems/prob-1/sample-test-cases',
      ],
    );

    for (const call of calls) {
      assert.ok(!call.url.startsWith('/api/v1/'), `Unexpected double prefix in ${call.url}`);
    }
  } finally {
    apiClient.get = origGet;
    apiClient.post = origPost;
  }
});
