import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Node = dom.window.Node;
globalThis.Event = dom.window.Event;
globalThis.localStorage = dom.window.localStorage;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = require('react');
const { act, createElement: h } = React;
const { createRoot } = require('react-dom/client');
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query');
const { MemoryRouter, Routes, Route } = require('react-router-dom');

// Keep the page, autosave hook/queue, API mapping, query hooks and components real.
// Only authentication and the HTTP transport are supplied by this test fixture.
const compiled = await build({
  stdin: {
    contents: `
      export { StudentQuizAttemptPage } from './src/features/classroom/quizzes/pages/StudentQuizAttemptPage';
      export { apiClient } from './src/services/apiClient';
    `,
    resolveDir: process.cwd(),
    loader: 'tsx',
  },
  plugins: [{
    name: 'student-auth-fixture',
    setup(builder) {
      builder.onResolve({ filter: /^@\/hooks\/useAuth$/ }, () => ({ path: 'auth', namespace: 'fixture' }));
      builder.onLoad({ filter: /^auth$/, namespace: 'fixture' }, () => ({
        contents: 'const user = { id: "student-1", role: "STUDENT" }; export const useAuth = () => ({ user });',
        loader: 'js',
      }));
    },
  }],
  alias: { '@': './src' },
  bundle: true,
  platform: 'node',
  mainFields: ['module', 'main'],
  format: 'cjs',
  write: false,
  jsx: 'automatic',
  external: ['axios', 'react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', '@tanstack/react-query', 'react-router-dom'],
});
const pageModule = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(pageModule, pageModule.exports, require);
const { StudentQuizAttemptPage, apiClient } = pageModule.exports;
const container = document.getElementById('root');
let attemptSequence = 0;

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

async function waitFor(check, message) {
  for (let tries = 0; tries < 100; tries++) {
    if (check()) return;
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
  }
  assert.ok(check(), message);
}

function button(text) {
  return [...container.querySelectorAll('button')].find(node => node.textContent.trim() === text);
}

async function click(node) {
  assert.ok(node, 'Expected an interactive element');
  await act(async () => { node.click(); });
}

async function mountFixture(t, save) {
  const id = `autosave-attempt-${++attemptSequence}`;
  const calls = [];
  const savedAnswers = [];
  const question = {
    id: 'q1', prompt: 'Select the correct answer', type: 'SINGLE_CHOICE', points: 1,
    options: [{ id: 'a', text: 'Answer A' }, { id: 'b', text: 'Answer B' }],
  };
  const attempt = {
    id, quizId: 'quiz-1', studentId: 'student-1', status: 'IN_PROGRESS',
    startedAt: '2026-12-04T00:00:00Z', cutoffAt: null, submittedAt: null,
    score: null, gradePublished: false, questions: [question], answers: [],
    serverTime: '2026-12-04T00:00:00Z', late: false,
  };
  const oldAdapter = apiClient.defaults.adapter;
  apiClient.defaults.adapter = async config => {
    const body = config.data ? JSON.parse(config.data) : null;
    calls.push({ method: config.method, url: config.url, body });
    let data;
    if (config.method === 'put' && config.url.endsWith('/answers')) {
      const receipt = await save(body, calls);
      data = { accepted: true, attemptStatus: 'IN_PROGRESS', questionId: body.questionId, version: body.expectedVersion + 1, ...receipt };
      if (data.accepted) savedAnswers.push(body.selectedOptionIds);
    } else if (config.url.endsWith('/submit')) {
      data = { ...attempt, status: 'SUBMITTED', submittedAt: attempt.serverTime };
    } else if (config.url.endsWith('/attempts')) {
      data = attempt;
    } else if (config.url.endsWith('/quiz-1')) {
      data = { id: 'quiz-1', classroomId: 'c1', title: 'Quiz', status: 'PUBLISHED', graded: true,
        opensAt: null, closesAt: null, durationSeconds: null, maxAttempts: 1, allowLate: false, releasePolicy: 'MANUAL' };
    } else {
      throw new Error(`Unexpected quiz request: ${config.method} ${config.url}`);
    }
    return { config, status: 200, statusText: 'OK', headers: {}, data: { success: true, data } };
  };
  const queryClient = new QueryClient({ defaultOptions: {
    queries: { retry: false, gcTime: 0 },
    mutations: { retry: false, gcTime: 0 },
  } });
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => { root.unmount(); });
    queryClient.clear();
    apiClient.defaults.adapter = oldAdapter;
    container.innerHTML = '';
  });
  await act(async () => {
    root.render(h(QueryClientProvider, { client: queryClient },
      h(MemoryRouter, { initialEntries: ['/student/classrooms/c1/quizzes/quiz-1/attempt'] },
        h(Routes, null,
          h(Route, { path: '/student/classrooms/:id/quizzes/:quizId/attempt', element: h(StudentQuizAttemptPage) }),
          h(Route, { path: '/student/classrooms/:id/quizzes/:quizId/result', element: h('p', { 'data-testid': 'quiz-result' }, 'Quiz result') }),
        ),
      ),
    ));
  });
  await waitFor(() => container.querySelector('input[value="a"]'), 'Quiz attempt should load');
  return {
    calls, savedAnswers,
    submitCalls: () => calls.filter(call => call.url.endsWith('/submit')),
    saveCalls: () => calls.filter(call => call.url.endsWith('/answers')),
    async answerAndConfirm() {
      await click(container.querySelector('input[value="a"]'));
      await click(button('Finish & Submit'));
      await click(button('Confirm Submission'));
    },
  };
}

test('Quiz submit waits for the server to acknowledge the pending answer', async t => {
  const pending = deferred();
  t.after(() => { pending.resolve({ accepted: true }); });
  const fixture = await mountFixture(t, () => pending.promise);
  await fixture.answerAndConfirm();
  await waitFor(() => fixture.saveCalls().length === 1, 'Pending answer should be flushed');
  assert.equal(fixture.submitCalls().length, 0, 'No submit may be sent before the answer is saved');
  await act(async () => { pending.resolve({ accepted: true }); });
  await waitFor(() => fixture.submitCalls().length === 1, 'Submit should follow successful autosave');
  assert.deepEqual(fixture.savedAnswers, [['a']]);
  assert.ok(fixture.calls.findIndex(call => call.url.endsWith('/answers')) < fixture.calls.findIndex(call => call.url.endsWith('/submit')));
  await waitFor(() => container.querySelector('[data-testid="quiz-result"]'), 'Successful submit should show result');
});

test('Quiz keeps the answer and blocks submit after a save failure, then allows retry', async t => {
  let fail = true;
  const fixture = await mountFixture(t, async () => {
    if (fail) throw new Error('Autosave unavailable');
    return { accepted: true };
  });
  await fixture.answerAndConfirm();
  await waitFor(() => container.querySelector('[role="alert"]'), 'Save failure should be visible');
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 75)); });
  assert.equal(fixture.submitCalls().length, 0, 'A failed save must prevent submit');
  assert.equal(container.querySelector('input[value="a"]').checked, true, 'Failed answer remains selected for retry');
  assert.doesNotMatch(container.textContent, /All answers saved/);
  fail = false;
  await click(button('Retry'));
  await click(button('Finish & Submit'));
  await click(button('Confirm Submission'));
  await waitFor(() => fixture.submitCalls().length === 1, 'Retry must save before allowing submit');
  assert.equal(fixture.saveCalls().length, 2);
  assert.deepEqual(fixture.savedAnswers, [['a']]);
});

test('Quiz treats HTTP 200 accepted:false as an unsaved answer and blocks submit', async t => {
  const fixture = await mountFixture(t, async () => ({ accepted: false, attemptStatus: 'LOCKED', version: 0 }));
  await fixture.answerAndConfirm();
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)); });
  assert.equal(fixture.saveCalls().length, 1);
  assert.equal(fixture.submitCalls().length, 0, 'A rejected receipt must never authorize submit');
  assert.ok(container.querySelector('[role="alert"]'), 'The rejected answer should show an error');
  assert.doesNotMatch(container.textContent, /All answers saved/);
  assert.equal(container.querySelector('input[value="a"]').checked, true);
});

test('Quiz locks answer editing while flushing and ignores duplicate confirmations', async t => {
  const pending = deferred();
  t.after(() => { pending.resolve({ accepted: true }); });
  const fixture = await mountFixture(t, () => pending.promise);
  await click(container.querySelector('input[value="a"]'));
  await click(button('Finish & Submit'));
  const confirm = button('Confirm Submission');
  await act(async () => { confirm.click(); confirm.click(); });
  await waitFor(() => fixture.saveCalls().length === 1, 'Flushing should start once');
  assert.equal(container.querySelector('input[value="b"]').disabled, true, 'Answers must be locked throughout flushing');
  assert.equal(confirm.disabled, true, 'Confirmation must remain disabled during autosave');
  await click(container.querySelector('input[value="b"]'));
  assert.equal(container.querySelector('input[value="a"]').checked, true);
  await act(async () => { pending.resolve({ accepted: true }); });
  await waitFor(() => fixture.submitCalls().length > 0, 'Submit should run after save');
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 75)); });
  assert.equal(fixture.submitCalls().length, 1, 'Duplicate confirmation must not duplicate submit requests');
  assert.deepEqual(fixture.savedAnswers, [['a']]);
});
