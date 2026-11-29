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
      export * from './src/features/judge/components/JudgeStatusBadge.tsx';
      export * from './src/features/judge/components/JudgeExecutionSummary.tsx';
      export * from './src/features/judge/components/JudgeProviderErrorAlert.tsx';
      export * from './src/features/judge/components/JudgeCaseResultCard.tsx';
      export * from './src/features/judge/components/JudgeSandboxConsole.tsx';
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
  getStatusBadgeConfig,
  isExecutingStatus,
  isTerminalStatus,
  sanitizeDiagnosticText,
  parseJudgeError,
  sanitizeTestCaseForViewer,
  judgeKeys,
  JudgeStatusBadge,
  JudgeExecutionSummary,
  JudgeProviderErrorAlert,
  JudgeCaseResultCard,
  JudgeSandboxConsole,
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
// 1. EXECUTION STATUS TESTS
// -----------------------------------------------------------------------------
test('JDG-STATUS-01: getStatusBadgeConfig resolves all lifecycle statuses with accessible labels', () => {
  const queued = getStatusBadgeConfig('QUEUED');
  assert.equal(queued.label, 'Queued');
  assert.equal(queued.variant, 'queued');
  assert.equal(queued.isExecuting, true);
  assert.equal(queued.isTerminal, false);

  const running = getStatusBadgeConfig('RUNNING');
  assert.equal(running.label, 'Running');
  assert.equal(running.variant, 'running');
  assert.equal(running.isExecuting, true);

  const judging = getStatusBadgeConfig('JUDGING');
  assert.equal(judging.label, 'Running');
  assert.equal(judging.isExecuting, true);

  const accepted = getStatusBadgeConfig('ACCEPTED');
  assert.equal(accepted.label, 'Accepted');
  assert.equal(accepted.variant, 'success');
  assert.equal(accepted.isTerminal, true);
  assert.equal(accepted.isExecuting, false);

  const wrongAnswer = getStatusBadgeConfig('WRONG_ANSWER');
  assert.equal(wrongAnswer.label, 'Wrong Answer');
  assert.equal(wrongAnswer.variant, 'danger');
  assert.equal(wrongAnswer.isTerminal, true);

  const tle = getStatusBadgeConfig('TIME_LIMIT_EXCEEDED');
  assert.equal(tle.label, 'Time Limit Exceeded');
  assert.equal(tle.variant, 'warning');
  assert.equal(tle.isTerminal, true);

  const mle = getStatusBadgeConfig('MEMORY_LIMIT_EXCEEDED');
  assert.equal(mle.label, 'Memory Limit Exceeded');
  assert.equal(mle.variant, 'warning');
  assert.equal(mle.isTerminal, true);

  const ce = getStatusBadgeConfig('COMPILATION_ERROR');
  assert.equal(ce.label, 'Compilation Error');
  assert.equal(ce.variant, 'purple');
  assert.equal(ce.isTerminal, true);

  const re = getStatusBadgeConfig('RUNTIME_ERROR');
  assert.equal(re.label, 'Runtime Error');
  assert.equal(re.variant, 'danger');

  const sandboxError = getStatusBadgeConfig('SANDBOX_ERROR');
  assert.equal(sandboxError.label, 'Sandbox Unavailable');
  assert.equal(sandboxError.variant, 'danger');
});

test('JDG-STATUS-02: isExecutingStatus and isTerminalStatus predicates work accurately', () => {
  assert.equal(isExecutingStatus('QUEUED'), true);
  assert.equal(isExecutingStatus('PENDING'), true);
  assert.equal(isExecutingStatus('RUNNING'), true);
  assert.equal(isExecutingStatus('JUDGING'), true);
  assert.equal(isExecutingStatus('ACCEPTED'), false);
  assert.equal(isExecutingStatus('WRONG_ANSWER'), false);
  assert.equal(isExecutingStatus(null), false);

  assert.equal(isTerminalStatus('ACCEPTED'), true);
  assert.equal(isTerminalStatus('WRONG_ANSWER'), true);
  assert.equal(isTerminalStatus('COMPILATION_ERROR'), true);
  assert.equal(isTerminalStatus('RUNTIME_ERROR'), true);
  assert.equal(isTerminalStatus('TIME_LIMIT_EXCEEDED'), true);
  assert.equal(isTerminalStatus('MEMORY_LIMIT_EXCEEDED'), true);
  assert.equal(isTerminalStatus('SANDBOX_ERROR'), true);
  assert.equal(isTerminalStatus('RUNNING'), false);
  assert.equal(isTerminalStatus('QUEUED'), false);
});

test('JDG-STATUS-03: JudgeStatusBadge renders accessible DOM elements and aria-labels', () => {
  const el = render(createElement(JudgeStatusBadge, { status: 'TIME_LIMIT_EXCEEDED' }));
  const badge = el.querySelector('[role="status"]');
  assert.ok(badge, 'Must have role="status"');
  assert.equal(badge.textContent?.trim(), 'Time Limit Exceeded');
  assert.match(badge.getAttribute('aria-label') || '', /CPU time limit/i);

  render(createElement(JudgeStatusBadge, { status: 'ACCEPTED' }));
  const acceptedBadge = el.querySelector('[role="status"]');
  assert.equal(acceptedBadge?.textContent?.trim(), 'Accepted');
  assert.match(acceptedBadge?.getAttribute('aria-label') || '', /passed/i);
});

test('JDG-STATUS-04: JudgeExecutionSummary renders counts, execution time, and memory metrics', () => {
  const el = render(
    createElement(JudgeExecutionSummary, {
      status: 'ACCEPTED',
      passedCount: 4,
      totalCount: 5,
      executionTimeMs: 125,
      memoryUsedKb: 20480, // 20 MB
    })
  );

  assert.match(el.textContent || '', /Passed 4 \/ 5 testcases/);
  assert.match(el.textContent || '', /125 ms/);
  assert.match(el.textContent || '', /20\.0 MB/);
});

// -----------------------------------------------------------------------------
// 2. PROVIDER ERROR HANDLING & DIAGNOSTIC SANITIZATION
// -----------------------------------------------------------------------------
test('JDG-ERROR-01: parseJudgeError distinguishes sandbox outage, rate limit, timeout, and permissions', () => {
  // 503 Provider Outage
  const err503 = parseJudgeError({ response: { status: 503, data: { errorCode: 'SANDBOX_ERROR' } } });
  assert.equal(err503.isSandboxUnavailable, true);
  assert.equal(err503.isProviderError, true);
  assert.match(err503.userMessage, /sandbox is currently unavailable/i);

  // 429 Rate Limit (5 runs/min)
  const err429 = parseJudgeError({ response: { status: 429, data: { errorCode: 'RATE_LIMIT_EXCEEDED' } } });
  assert.equal(err429.isRateLimit, true);
  assert.equal(err429.isProviderError, false);
  assert.match(err429.userMessage, /5 times per minute/i);

  // Timeout
  const errTimeout = parseJudgeError({ code: 'ECONNABORTED', message: 'timeout of 15000ms exceeded' });
  assert.equal(errTimeout.isTimeout, true);
  assert.equal(errTimeout.isProviderError, true);
  assert.match(errTimeout.userMessage, /Execution timed out/i);

  // 403 Forbidden
  const err403 = parseJudgeError({ response: { status: 403, data: { errorCode: 'FORBIDDEN_OPERATION', message: 'Problem outside classroom scope' } } });
  assert.equal(err403.status, 403);
  assert.match(err403.userMessage, /outside classroom scope/i);

  // 422 Missing sample testcases
  const err422 = parseJudgeError({ response: { status: 422, data: { errorCode: 'SAMPLE_TEST_CASES_REQUIRED' } } });
  assert.equal(err422.errorCode, 'SAMPLE_TEST_CASES_REQUIRED');
  assert.match(err422.userMessage, /sample test cases configured/i);
});

test('JDG-ERROR-02: sanitizeDiagnosticText strips host filesystem paths and JVM stack frames', () => {
  const rawCompilerOutput = `/app/sandbox/user_submission_123/Solution.java:14: error: cannot find symbol
  int x = foo();
          ^
  symbol:   method foo()
  location: class Solution
at com.algolearner.platform.judge.DockerJudgeExecutionPort.run(DockerJudgeExecutionPort.java:120)
at java.base/java.lang.Thread.run(Thread.java:840)`;

  const sanitized = sanitizeDiagnosticText(rawCompilerOutput);

  // Verify Solution.java is preserved without host directory prefix
  assert.match(sanitized, /Solution\.java:14: error: cannot find symbol/);
  assert.ok(!sanitized.includes('/app/sandbox/user_submission_123/'), 'Host path must be removed');
  assert.ok(!sanitized.includes('com.algolearner.platform'), 'Internal platform stack frame must be removed');
  assert.ok(!sanitized.includes('java.base/java.lang.Thread'), 'Internal JVM stack frame must be removed');
});

test('JDG-ERROR-03: JudgeProviderErrorAlert renders accessible alert role and handles retry callback', () => {
  let retryCount = 0;
  const structuredError = {
    isProviderError: true,
    isTimeout: false,
    isRateLimit: false,
    isSandboxUnavailable: true,
    errorCode: 'SANDBOX_ERROR',
    userMessage: 'The isolated sandbox runner is currently unavailable.',
    status: 503,
  };

  const el = render(
    createElement(JudgeProviderErrorAlert, {
      error: structuredError,
      onRetry: () => { retryCount++; },
    })
  );

  const alert = el.querySelector('[role="alert"]');
  assert.ok(alert, 'Must have role="alert"');
  assert.equal(alert.getAttribute('aria-live'), 'assertive');
  assert.match(el.textContent || '', /SANDBOX_ERROR/);
  assert.match(el.textContent || '', /Sandbox Service Unavailable/);

  // Trigger retry button
  const retryBtn = el.querySelector('button');
  assert.ok(retryBtn, 'Retry button should be rendered');
  act(() => {
    retryBtn.click();
  });
  assert.equal(retryCount, 1);
});

// -----------------------------------------------------------------------------
// 3. SECURITY & HIDDEN TESTCASE PROTECTION TESTS
// -----------------------------------------------------------------------------
test('JDG-SEC-01: sanitizeTestCaseForViewer strips input, expectedOutput, and actualOutput for hidden testcases', () => {
  const hiddenCase = {
    ordinalNumber: 3,
    status: 'WRONG_ANSWER',
    passed: false,
    isSample: false,
    input: 'SECRET_INPUT_42',
    expectedOutput: 'SECRET_EXPECTED_RESULT',
    actualOutput: 'WRONG_ACTUAL',
    executionTimeMs: 45,
  };

  const sanitized = sanitizeTestCaseForViewer(hiddenCase, false);

  assert.equal(sanitized.ordinalNumber, 3);
  assert.equal(sanitized.passed, false);
  assert.equal(sanitized.input, null, 'Hidden input must be stripped');
  assert.equal(sanitized.expectedOutput, null, 'Hidden expected output must be stripped');
  assert.equal(sanitized.actualOutput, null, 'Hidden actual output must be stripped');
});

test('JDG-SEC-02: JudgeCaseResultCard NEVER renders hidden testcase inputs in DOM or accessible text', () => {
  const hiddenCase = {
    ordinalNumber: 2,
    status: 'ACCEPTED',
    passed: true,
    isSample: false,
    input: 'SECRET_FLAG_NEVER_SHOW_THIS',
    expectedOutput: 'SECRET_EXPECTED_NEVER_SHOW_THIS',
    executionTimeMs: 15,
  };

  const el = render(createElement(JudgeCaseResultCard, { caseResult: hiddenCase }));

  const renderedHtml = el.innerHTML;
  assert.ok(
    !renderedHtml.includes('SECRET_FLAG_NEVER_SHOW_THIS'),
    'CRITICAL: Secret hidden input must NEVER exist anywhere in DOM'
  );
  assert.ok(
    !renderedHtml.includes('SECRET_EXPECTED_NEVER_SHOW_THIS'),
    'CRITICAL: Secret hidden expected output must NEVER exist anywhere in DOM'
  );

  // Check header text: should label as Hidden
  assert.match(el.textContent || '', /Test Case #2/);
  assert.match(el.textContent || '', /\(Hidden\)/);
  assert.match(el.textContent || '', /PASSED/);
});

test('JDG-SEC-03: JudgeCaseResultCard renders full I/O details for visible sample testcases', () => {
  const sampleCase = {
    ordinalNumber: 1,
    status: 'ACCEPTED',
    passed: true,
    isSample: true,
    input: '1 2 3',
    expectedOutput: '6',
    actualOutput: '6',
    executionTimeMs: 10,
  };

  const el = render(createElement(JudgeCaseResultCard, { caseResult: sampleCase }));

  assert.match(el.textContent || '', /Sample Case #1/);
  assert.match(el.textContent || '', /1 2 3/);
  assert.match(el.textContent || '', /Expected Output:/);
  assert.match(el.textContent || '', /Actual Output:/);
  assert.match(el.textContent || '', /PASSED/);
});

// -----------------------------------------------------------------------------
// 4. RUN SAMPLE VS CUSTOM INPUT CONSOLE INTEGRATION
// -----------------------------------------------------------------------------
test('JDG-RUN-01: JudgeSandboxConsole switches between Sample Cases and Custom Input tabs', () => {
  let executedMode = null;
  let executedInput = null;

  const sampleCases = [
    { ordinalNumber: 1, input: '10 20', expectedOutput: '30' },
    { ordinalNumber: 2, input: '5 7', expectedOutput: '12' },
  ];

  const el = render(
    createElement(JudgeSandboxConsole, {
      sampleTestCases: sampleCases,
      onRun: (mode, custom) => {
        executedMode = mode;
        executedInput = custom;
      },
    })
  );

  // Default is Sample tab
  assert.match(el.textContent || '', /Sample Cases/);
  assert.match(el.textContent || '', /10 20/);
  assert.match(el.textContent || '', /Max 5 runs\/min/);

  // Run in Sample mode
  const runBtn = el.querySelector('button[type="button"][aria-label="Run Code"]');
  assert.ok(runBtn, 'Run button should exist');
  act(() => {
    runBtn.click();
  });
  assert.equal(executedMode, 'SAMPLE');
  assert.equal(executedInput, undefined);

  // Switch to Custom Input tab
  const customTabBtn = el.querySelector('#tab-custom');
  assert.ok(customTabBtn, 'Custom tab button should exist');
  act(() => {
    customTabBtn.click();
  });

  // Verify textarea appears
  const textarea = el.querySelector('#custom-input-textarea');
  assert.ok(textarea, 'Custom input textarea must be rendered in Custom tab');

  // Input custom text and run
  act(() => {
    textarea.value = '99 1';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    textarea.dispatchEvent(new Event('change', { bubbles: true }));
  });

  // Click run in Custom mode
  act(() => {
    runBtn.click();
  });
  assert.equal(executedMode, 'CUSTOM');
});

test('JDG-RUN-02: JudgeSandboxConsole disables button and shows spinner when status is QUEUED or RUNNING', () => {
  const el = render(
    createElement(JudgeSandboxConsole, {
      status: 'RUNNING',
      onRun: () => {},
    })
  );

  const runBtn = el.querySelector('button[type="button"][aria-label="Running code in sandbox..."]');
  assert.ok(runBtn, 'Run button should have running aria-label');
  assert.equal(runBtn.disabled, true, 'Run button must be disabled during execution');
  assert.match(el.textContent || '', /Evaluating\.\.\./);
  assert.match(el.textContent || '', /Executing solution against testcases in secure sandbox\.\.\./);
});

test('JDG-RUN-03: JudgeSandboxConsole renders compiler output and case results correctly', () => {
  const result = {
    status: 'ACCEPTED',
    executionTimeMs: 42,
    memoryUsedKb: 15360,
    compilerOutput: 'Note: Solution.java uses unchecked or unsafe operations.',
    stdout: 'Hello Sandbox World',
    cases: [
      { ordinalNumber: 1, status: 'ACCEPTED', passed: true, isSample: true, input: '3', expectedOutput: '9', actualOutput: '9' },
      { ordinalNumber: 2, status: 'ACCEPTED', passed: true, isSample: false, input: null, expectedOutput: null },
    ],
  };

  const el = render(
    createElement(JudgeSandboxConsole, {
      status: 'ACCEPTED',
      result,
      onRun: () => {},
    })
  );

  // Check summary
  assert.match(el.textContent || '', /Passed 2 \/ 2 testcases/);
  assert.match(el.textContent || '', /42 ms/);

  // Check compiler output section
  assert.match(el.textContent || '', /Compiler Output:/);
  assert.match(el.textContent || '', /Solution\.java uses unchecked/);

  // Check stdout
  assert.match(el.textContent || '', /Standard Output:/);
  assert.match(el.textContent || '', /Hello Sandbox World/);

  // Check case 1 is sample with I/O and case 2 is hidden without I/O
  assert.match(el.textContent || '', /Sample Case #1/);
  assert.match(el.textContent || '', /Test Case #2/);
  assert.match(el.textContent || '', /\(Hidden\)/);
});

// -----------------------------------------------------------------------------
// 5. QUERY KEY FACTORY TESTS
// -----------------------------------------------------------------------------
test('JDG-KEYS-01: judgeKeys produces consistent hierarchical query keys', () => {
  assert.deepEqual(judgeKeys.all, ['judge']);
  assert.deepEqual(judgeKeys.submissions(), ['judge', 'submissions']);
  assert.deepEqual(judgeKeys.submission('sub-123'), ['judge', 'submissions', 'sub-123']);
  assert.deepEqual(judgeKeys.problems(), ['judge', 'problems']);
  assert.deepEqual(judgeKeys.problem('prob-456'), ['judge', 'problems', 'prob-456']);
  assert.deepEqual(judgeKeys.problemByContext('CLASS_ASSIGNMENT', 'asg-789'), [
    'judge',
    'problems',
    'context',
    'CLASS_ASSIGNMENT',
    'asg-789',
  ]);
  assert.deepEqual(judgeKeys.sampleTestCases('prob-456'), [
    'judge',
    'problems',
    'prob-456',
    'sample-test-cases',
  ]);
});

// -----------------------------------------------------------------------------
// 6. UI AUDIT, ACCENT COLOR #d64527 & NO INTERNAL LABELS TESTS
// -----------------------------------------------------------------------------
test('JDG-UI-01: JudgeSandboxConsole does not render internal module classification labels', () => {
  const el = render(
    createElement(JudgeSandboxConsole, {
      sampleTestCases: [{ ordinalNumber: 1, input: '1', expectedOutput: '2' }],
      onRun: () => {},
    })
  );

  const fullText = el.textContent || '';
  const fullHtml = el.innerHTML || '';

  // Ensure no internal module 4.9 / 4.9 labels exist on UI
  assert.ok(!fullText.includes('Module 4.9'), 'Must not render "Module 4.9" on user-facing UI');
  assert.ok(!fullText.includes('SRS 4.9'), 'Must not render "SRS 4.9" on user-facing UI');
  assert.ok(!fullText.includes('FE 4.9'), 'Must not render "FE 4.9" on user-facing UI');
  assert.ok(!fullHtml.includes('Module 4.9'), 'HTML must not have Module 4.9');
});

test('JDG-UI-02: JudgeSandboxConsole applies accent color #d64527 strictly to Primary CTA and neutral dark to tabs/cases', () => {
  const el = render(
    createElement(JudgeSandboxConsole, {
      sampleTestCases: [
        { ordinalNumber: 1, input: '1', expectedOutput: '2' },
        { ordinalNumber: 2, input: '3', expectedOutput: '4' },
      ],
      onRun: () => {},
    })
  );

  // 1. Primary CTA button has #d64527 background and focus ring
  const runBtn = el.querySelector('button[aria-label="Run Code"]');
  assert.ok(runBtn, 'Run button should be present');
  const btnClasses = runBtn.className || '';
  assert.match(btnClasses, /#d64527/, 'Primary CTA must use accent color #d64527');

  // 2. Active tab indicator uses dark theme (slate-900) to keep UI clean and consistent
  const activeTab = el.querySelector('#tab-sample');
  assert.ok(activeTab, 'Sample tab should exist');
  assert.equal(activeTab.getAttribute('aria-selected'), 'true');
  const tabClasses = activeTab.className || '';
  assert.match(tabClasses, /text-slate-900/, 'Active tab must use text-slate-900');
  assert.match(tabClasses, /border-slate-900/, 'Active tab must have slate-900 border/underline indicator');

  // 3. Sample Case #1 selector uses slate-900 when selected
  const caseButtons = el.querySelectorAll('button');
  const case1Btn = Array.from(caseButtons).find(b => b.textContent?.includes('Case #1'));
  assert.ok(case1Btn, 'Case #1 button should be present');
  assert.match(case1Btn.className || '', /bg-slate-900/, 'Selected case selector must use dark bg-slate-900');
});

test('JDG-UI-03: JudgeProviderErrorAlert retry CTA uses accent color #d64527', () => {
  const el = render(
    createElement(JudgeProviderErrorAlert, {
      error: {
        isProviderError: true,
        isTimeout: false,
        isRateLimit: false,
        isSandboxUnavailable: true,
        errorCode: 'SANDBOX_ERROR',
        userMessage: 'Sandbox unavailable',
        status: 503,
      },
      onRetry: () => {},
    })
  );

  const retryBtn = el.querySelector('button');
  assert.ok(retryBtn, 'Retry button should be present');
  assert.match(retryBtn.className || '', /#d64527/, 'Retry CTA must use accent color #d64527');
});
