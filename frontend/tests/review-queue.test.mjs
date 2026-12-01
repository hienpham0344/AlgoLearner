import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const { act, createElement } = require('react');
const { MemoryRouter, Route, Routes } = require('react-router-dom');
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

async function buildBundle(entryContents, mockPlugin) {
  const compiled = await build({
    stdin: {
      contents: entryContents,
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
    define: { 'import.meta.env.DEV': 'false' },
    external: ['react', 'react-dom', 'react/jsx-runtime', 'react-router-dom', '@tanstack/react-query', 'axios'],
    plugins: mockPlugin ? [mockPlugin] : [],
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(mod, mod.exports, require);
  return mod.exports;
}

function setupDom(t) {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    Node: globalThis.Node,
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement,
    HTMLTableRowElement: globalThis.HTMLTableRowElement,
  };
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    Node: dom.window.Node,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    HTMLTableRowElement: dom.window.HTMLTableRowElement,
  });
  dom.window.Element.prototype.scrollIntoView = () => {};
  const { createRoot } = require('react-dom/client');
  const root = createRoot(document.getElementById('root'));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  t.after(async () => {
    await act(async () => root.unmount());
    client.clear();
    dom.window.close();
    Object.assign(globalThis, prev);
  });
  return { dom, root, client };
}

test('assignmentKeys.reviewQueue normalizes params and assignmentApi.reviewQueue forwards clean query params', async t => {
  const requests = [];
  const prevClient = globalThis.__TEST_REVIEW_QUEUE_API_CLIENT__;
  t.after(() => {
    globalThis.__TEST_REVIEW_QUEUE_API_CLIENT__ = prevClient;
  });

  const sampleItem = {
    attemptId: 'att-101',
    classroomId: 'cls-1',
    classroomName: 'Algorithms 101',
    assignmentId: 'asg-9',
    assignmentTitle: 'Graph Traversal Lab',
    studentId: 'stu-7',
    studentName: 'Nguyen Van A',
    studentUsername: 'nguyenvana',
    attemptNumber: 2,
    submittedAt: '2026-12-01T07:30:00Z',
    isLate: true,
    pendingEssayCount: 2,
  };

  globalThis.__TEST_REVIEW_QUEUE_API_CLIENT__ = {
    get: async (url, config) => {
      requests.push({ url, params: config?.params, signal: config?.signal });
      return {
        data: {
          success: true,
          data: {
            items: [sampleItem],
            pagination: {
              page: config?.params?.page ?? 0,
              size: config?.params?.size ?? 20,
              totalElements: 1,
              totalPages: 1,
              isFirst: true,
              isLast: true,
            },
          },
          timestamp: '2026-12-01T08:00:00Z',
        },
      };
    },
  };

  const { assignmentApi, assignmentKeys } = await buildBundle(
    `
      export { assignmentApi } from './src/features/classroom/assignments/api/assignmentApi.ts';
      export { assignmentKeys } from './src/features/classroom/assignments/api/assignmentKeys.ts';
    `,
    {
      name: 'api-client-mock',
      setup(buildCtx) {
        buildCtx.onResolve({ filter: /services\/apiClient$/ }, args => ({ path: args.path, namespace: 'mock-api' }));
        buildCtx.onLoad({ filter: /.*/, namespace: 'mock-api' }, () => ({
          contents: `export const apiClient = globalThis.__TEST_REVIEW_QUEUE_API_CLIENT__;`,
        }));
      },
    },
  );

  assert.deepEqual(assignmentKeys.reviewQueue(), [
    'assignments',
    'review-queue',
    { classroomId: '', q: '', page: 0, size: 20 },
  ]);
  assert.deepEqual(assignmentKeys.reviewQueue({ classroomId: '  ', q: '  graph ', page: 1, size: 10 }), [
    'assignments',
    'review-queue',
    { classroomId: '', q: 'graph', page: 1, size: 10 },
  ]);

  const controller = new AbortController();
  const page1 = await assignmentApi.reviewQueue(
    { classroomId: '  ', q: '  ', page: 0, size: 20 },
    controller.signal,
  );
  assert.equal(requests[0].url, '/assignments/review-queue');
  assert.deepEqual(requests[0].params, { page: 0, size: 20 });
  assert.equal(requests[0].signal, controller.signal);
  assert.equal(page1.items.length, 1);
  assert.deepEqual(page1.items[0], sampleItem);

  await assignmentApi.reviewQueue({ classroomId: 'cls-1', q: ' Graph ', page: 2, size: 10 });
  assert.deepEqual(requests[1].params, { classroomId: 'cls-1', q: 'Graph', page: 2, size: 10 });
});

test('TeacherReviewQueuePage renders pending items, badges, deep-links, classroom filter, and empty state', async t => {
  const { root, client } = setupDom(t);
  const requests = [];
  let currentMode = 'populated';
  const prevClient = globalThis.__TEST_RQ_PAGE_CLIENT__;
  t.after(() => {
    globalThis.__TEST_RQ_PAGE_CLIENT__ = prevClient;
  });

  globalThis.__TEST_RQ_PAGE_CLIENT__ = {
    get: async (url, config) => {
      requests.push({ url, params: config?.params });
      if (url === '/classrooms') {
        return {
          data: {
            success: true,
            data: {
              items: [
                { id: 'cls-1', name: 'Algorithms 101', ownerId: 'teacher-1', status: 'ACTIVE' },
                { id: 'cls-2', name: 'Data Structures', ownerId: 'teacher-1', status: 'ACTIVE' },
                { id: 'cls-archived', name: 'Old Class', ownerId: 'teacher-1', status: 'ARCHIVED' },
              ],
              pagination: { page: 0, size: 20, totalElements: 3, totalPages: 1, isFirst: true, isLast: true },
            },
          },
        };
      }
      if (url === '/assignments/review-queue') {
        if (currentMode === 'empty') {
          return {
            data: {
              success: true,
              data: {
                items: [],
                pagination: { page: 0, size: 20, totalElements: 0, totalPages: 0, isFirst: true, isLast: true },
              },
            },
          };
        }
        return {
          data: {
            success: true,
            data: {
              items: [
                {
                  attemptId: 'att-42',
                  classroomId: 'cls-1',
                  classroomName: 'Algorithms 101',
                  assignmentId: 'asg-7',
                  assignmentTitle: 'Dynamic Programming Essay',
                  studentId: 'stu-1',
                  studentName: 'Tran Minh',
                  studentUsername: 'tranminh',
                  attemptNumber: 1,
                  submittedAt: '2026-12-01T07:00:00Z',
                  isLate: true,
                  pendingEssayCount: 2,
                },
              ],
              pagination: { page: 0, size: 20, totalElements: 25, totalPages: 2, isFirst: true, isLast: false },
            },
          },
        };
      }
      throw new Error(`Unexpected GET ${url}`);
    },
  };

  const { TeacherReviewQueuePage, buildSubmissionDeepLink } = await buildBundle(
    `export { TeacherReviewQueuePage, buildSubmissionDeepLink } from './src/features/classroom/assignments/pages/TeacherReviewQueuePage.tsx';`,
    {
      name: 'rq-page-mocks',
      setup(buildCtx) {
        buildCtx.onResolve(
          { filter: /(?:hooks\/useAuth|components\/BackendStatusBanner|components\/layout\/WorkspaceLayout|services\/apiClient)$/ },
          args => ({ path: args.path, namespace: 'rq-mocks' }),
        );
        buildCtx.onLoad({ filter: /.*/, namespace: 'rq-mocks' }, args => {
          if (args.path.endsWith('services/apiClient')) {
            return { contents: `export const apiClient = globalThis.__TEST_RQ_PAGE_CLIENT__;` };
          }
          if (args.path.endsWith('WorkspaceLayout')) {
            return { contents: `import React from 'react'; export const WorkspaceLayout = ({ children }) => React.createElement('div', { 'data-workspace': 'true' }, children);` };
          }
          return {
            contents: `export const useAuth = () => ({ user: { id: 'teacher-1', role: 'TEACHER' }, isLoading: false }); export const useIsDemoMode = () => false;`,
          };
        });
      },
    },
  );

  assert.equal(
    buildSubmissionDeepLink({ classroomId: 'cls-1', assignmentId: 'asg-7', attemptId: 'att-42' }),
    '/teacher/classrooms/cls-1/assignments/asg-7/submissions?attemptId=att-42',
  );

  await act(async () => {
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(
          MemoryRouter,
          { initialEntries: ['/teacher/review-queue'] },
          createElement(TeacherReviewQueuePage),
        ),
      ),
    );
  });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });

  assert.match(document.body.textContent, /Review Queue/);
  assert.match(document.body.textContent, /Tran Minh/);
  assert.match(document.body.textContent, /@tranminh/);
  assert.match(document.body.textContent, /Dynamic Programming Essay/);
  assert.match(document.body.textContent, /2 pending essays/);
  assert.match(document.body.textContent, /Late/);
  assert.match(document.body.textContent, /Page 1 of 2/);

  const gradeLink = document.querySelector('a[aria-label="Grade submission by Tran Minh for Dynamic Programming Essay"]');
  assert.ok(gradeLink, 'Expected Grade submission link');
  assert.equal(
    gradeLink.getAttribute('href'),
    '/teacher/classrooms/cls-1/assignments/asg-7/submissions?attemptId=att-42',
  );

  // Classroom filter should list only ACTIVE classrooms (not ARCHIVED)
  const classroomSelectBtn = document.getElementById('review-queue-classroom');
  assert.ok(classroomSelectBtn, 'Expected classroom select trigger');
  await act(async () => {
    classroomSelectBtn.click();
  });
  const options = [...document.querySelectorAll('[role="option"]')];
  const optionLabels = options.map(opt => opt.textContent.trim());
  assert.deepEqual(optionLabels, ['All active classrooms', 'Algorithms 101', 'Data Structures']);

  // Switching classroom filter queries backend with classroomId
  currentMode = 'empty';
  const dataStructuresOption = options.find(opt => opt.textContent.trim() === 'Data Structures');
  assert.ok(dataStructuresOption);
  await act(async () => {
    dataStructuresOption.click();
  });
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50));
  });
  assert.equal(requests.some(r => r.url === '/assignments/review-queue' && r.params?.classroomId === 'cls-2'), true);
  assert.match(document.body.textContent, /No matching submissions/);
});

test('TeacherSubmissionsPage auto-selects attempt from ?attemptId= query param on load', async t => {
  const { root, client } = setupDom(t);
  const prevClient = globalThis.__TEST_SUB_PAGE_CLIENT__;
  t.after(() => {
    globalThis.__TEST_SUB_PAGE_CLIENT__ = prevClient;
  });

  globalThis.__TEST_SUB_PAGE_CLIENT__ = {
    get: async (url) => {
      if (url.endsWith('/submissions')) {
        return {
          data: {
            success: true,
            data: [
              {
                id: 'att-1',
                assignmentId: 'asg-1',
                studentId: 'stu-1',
                studentName: 'First Student',
                attemptNumber: 1,
                status: 'EVALUATED',
                startedAt: '2026-12-01T05:00:00Z',
                submittedAt: '2026-12-01T05:30:00Z',
                isLate: false,
                autoScore: 10,
                manualScore: 10,
                finalScore: 20,
                answers: [],
              },
              {
                id: 'att-2',
                assignmentId: 'asg-1',
                studentId: 'stu-2',
                studentName: 'Deep Linked Student',
                attemptNumber: 1,
                status: 'SUBMITTED',
                startedAt: '2026-12-01T06:00:00Z',
                submittedAt: '2026-12-01T06:45:00Z',
                isLate: true,
                autoScore: 8,
                manualScore: null,
                finalScore: 8,
                answers: [
                  {
                    id: 'ans-1',
                    questionId: 'q-essay-1',
                    textAnswer: 'Time complexity is O(V + E) using adjacency lists.',
                    isDraft: false,
                    score: null,
                    feedback: null,
                    version: 1,
                  },
                ],
              },
            ],
          },
        };
      }
      if (url.endsWith('/assignments/asg-1')) {
        return {
          data: {
            success: true,
            data: {
              id: 'asg-1',
              classroomId: 'cls-1',
              title: 'Graph Homework',
              type: 'GRADED',
              status: 'PUBLISHED',
              allowLateSubmission: true,
              timeExpiredAction: 'AUTO_SUBMIT',
              maxAttempts: 2,
              scoringPolicy: 'HIGHEST',
              shuffleQuestions: false,
              shuffleAnswers: false,
              gradePublishMode: 'MANUAL',
              isGradePublished: false,
              viewAnswersMode: 'AFTER_SUBMIT',
              codeFeedbackLevel: 'FULL_DETAILS',
              questions: [
                {
                  id: 'q-essay-1',
                  questionType: 'ESSAY',
                  title: 'Analyze BFS Complexity',
                  prompt: 'Explain time and space complexity.',
                  points: 15,
                  displayOrder: 1,
                  gradingPolicy: 'ALL_OR_NOTHING',
                  options: [],
                  questionWeight: 1,
                },
              ],
              createdAt: '2026-12-01T00:00:00Z',
              updatedAt: '2026-12-01T00:00:00Z',
            },
          },
        };
      }
      throw new Error(`Unexpected GET ${url}`);
    },
  };

  const { TeacherSubmissionsPage } = await buildBundle(
    `export { TeacherSubmissionsPage } from './src/features/classroom/assignments/pages/TeacherSubmissionsPage.tsx';`,
    {
      name: 'sub-page-mocks',
      setup(buildCtx) {
        buildCtx.onResolve(
          { filter: /(?:ClassroomShell|ClassroomSourceContext|services\/apiClient)$/ },
          args => ({ path: args.path, namespace: 'sub-mocks' }),
        );
        buildCtx.onLoad({ filter: /.*/, namespace: 'sub-mocks' }, args => {
          if (args.path.endsWith('services/apiClient')) {
            return { contents: `export const apiClient = globalThis.__TEST_SUB_PAGE_CLIENT__;` };
          }
          if (args.path.endsWith('ClassroomShell')) {
            return {
              contents: `
                import React from 'react';
                export const ClassroomShell = ({ children }) => {
                  const [ready, setReady] = React.useState(false);
                  React.useEffect(() => {
                    const id = setTimeout(() => setReady(true), 10);
                    return () => clearTimeout(id);
                  }, []);
                  return children({ canAccess: ready, isLoading: !ready });
                };
              `,
            };
          }
          return {
            contents: `export const useClassroomSource = () => ({ assessmentSupported: true, isPreview: false });`,
          };
        });
      },
    },
  );

  await act(async () => {
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(
          MemoryRouter,
          { initialEntries: ['/teacher/classrooms/cls-1/assignments/asg-1/submissions?attemptId=att-2'] },
          createElement(
            Routes,
            {},
            createElement(Route, {
              path: '/teacher/classrooms/:id/assignments/:assignmentId/submissions',
              element: createElement(TeacherSubmissionsPage),
            }),
          ),
        ),
      ),
    );
  });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 25)); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 35)); });

  const selectedPanel = document.querySelector('[data-selected-attempt-id="att-2"]');
  assert.ok(selectedPanel, 'Expected selected submission panel for deep-linked attemptId');
  assert.doesNotMatch(document.body.textContent, /could not be found/);
  assert.match(selectedPanel.textContent, /Deep Linked Student/);
  assert.match(selectedPanel.textContent, /Analyze BFS Complexity/);
  assert.match(selectedPanel.textContent, /Max 15 pts/);
  assert.match(selectedPanel.textContent, /Time complexity is O\(V \+ E\)/);

  const selectedRow = document.querySelector('tr[data-attempt-id="att-2"]');
  assert.ok(selectedRow);
  assert.equal(selectedRow.getAttribute('data-selected'), 'true');
  assert.equal(document.querySelector('tr[data-attempt-id="att-1"]').getAttribute('data-selected'), null);
});
