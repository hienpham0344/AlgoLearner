import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const require = createRequire(import.meta.url);
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query');
const h = React.createElement;
const requests = [];
const page = {
  success: true,
  timestamp: '2026-10-23T00:00:00Z',
  data: { items: [{ id: 'p1' }], pagination: { page: 2, size: 5, totalElements: 12, totalPages: 3, isFirst: false, isLast: true } },
};
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.__adminInspectApiTest = {
  async get(path, config) {
    if (path === '/classrooms/c1/members') return globalThis.__adminMembersApiTest(config.params);
    requests.push(['GET', path, config?.params]);
    return { data: path.endsWith('/practices') ? page : { data: [path] } };
  },
  async post(path, payload) {
    requests.push(['POST', path, payload]);
    return { status: 204 };
  },
  async patch(path, payload) {
    requests.push(['PATCH', path, payload]);
    return { data: { data: { questionId: 'q1', weights: payload.weights } } };
  },
};

const compiled = await build({
  stdin: {
    contents: `
      export { AdminClassroomDetailPage } from './src/features/classroom/admin/pages/AdminClassroomDetailPage';
      export { BackendClassroomPage } from './src/features/classroom/pages/BackendClassroomPage';
      export { AdminClassroomInspectPanel } from './src/features/admin/components/AdminClassroomInspectPanel';
      export * from './src/features/admin/api/adminClassroomInspectApi';
    `,
    resolveDir: process.cwd(),
    loader: 'tsx',
  },
  alias: { '@': './src' },
  bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
  external: ['react', 'react/jsx-runtime', 'react-dom', 'react-router-dom', '@tanstack/react-query'],
  loader: { '.css': 'empty', '.svg': 'dataurl' },
  define: { 'import.meta.env.MODE': '"test"', 'import.meta.env.DEV': 'false' },
  plugins: [{
    name: 'classroom-fixtures',
    setup(build) {
      const modules = new Map([
        ['apiClient', `
          export const apiClient = globalThis.__adminInspectApiTest;
          export const SESSION_REFRESHED_EVENT = 'session-refreshed';
          export const UNAUTHORIZED_EVENT = 'unauthorized';
        `],
        ['useAuth', 'export function useAuth() { return { user: { id: "admin" } }; }'],
        ['ClassroomLayout', 'export function ClassroomLayout({children}) { return <main>{children}</main> }'],
        ['ClassroomPrimaryLayout', 'export function useClassroomPrimaryOutlet() { return globalThis.__adminInspectSourceTest?.outletModel ?? null; }'],
        ['ClassroomSourceContext', `
          export function useClassroomSource() { return globalThis.__adminInspectSourceTest; }
          export function useOptionalClassroomSource() { return useClassroomSource(); }
          export function ClassroomSourceProvider({children}) { return children; }
        `],
        ['useClassroomShellData', `
          import { useClassroomSource } from './ClassroomSourceContext';
          export function useClassroomShellData({classId, role, level}) {
            const source = useClassroomSource();
            const classroom = source.mockStore.getClassroom(classId);
            return {
              classId, role, level, classroom, persona: { id: 'admin', fullName: 'Admin' },
              counts: { members: { status: 'ready', value: classroom.members.filter(member => member.status === 'ACTIVE').length },
                pendingRequests: { status: 'unavailable' } },
              canManage: true, canAccess: true, canManageEnrollment: false, isLoading: false
            };
          }
        `],
        ['classroomPrefetch', 'export function prefetchClassroomSection() {}'],
        ['AdminClassAnalyticsPanel', 'export function AdminClassAnalyticsPanel() { return <h2>Class analytics</h2> }'],
      ]);
      build.onResolve({ filter: /(?:^|\/)(apiClient|useAuth|ClassroomLayout|ClassroomPrimaryLayout|ClassroomSourceContext|useClassroomShellData|classroomPrefetch|AdminClassAnalyticsPanel)(?:\.[jt]sx?)?$/ },
        args => ({ path: args.path.split('/').at(-1).split('.')[0], namespace: 'classroom-fixtures' }));
      build.onLoad({ filter: /.*/, namespace: 'classroom-fixtures' }, args => ({ loader: 'tsx', contents: modules.get(args.path) }));
    },
  }],
});

const bundle = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(bundle, bundle.exports, require);
const { AdminClassroomDetailPage, BackendClassroomPage, AdminClassroomInspectPanel, adminClassroomInspectApi, adminClassroomInspectKeys } = bundle.exports;

function setupClassroom(members = [], status = 'ACTIVE') {
  const classroom = {
    id: 'c1', name: 'Algorithm Design', description: 'DSA course', classCode: 'ALGO26',
    ownerId: 't1', ownerName: 'Teacher One', ownerEmail: 'one@example.test', status,
    codeLocked: false, joiningOpen: true, joinMode: 'AUTO_JOIN', codeExpiresAt: null,
    members, joinRequests: [], invitations: [], createdAt: '2026-10-19T02:00:00Z', updatedAt: '2026-10-22T00:00:00Z',
  };
  const calls = [];
  globalThis.__adminInspectSourceTest = {
    classroom: 'mock', effectiveRole: 'ADMIN', authRole: 'ADMIN', isPreview: false,
    mockStore: {
      getClassroom: () => classroom,
      teachers: [{ id: 't2', role: 'TEACHER', fullName: 'Teacher Two', username: 'two', email: 'two@example.test' }],
      transferOwnership: (id, teacherId) => calls.push(['transfer', id, teacherId]),
      archiveClassroom: id => calls.push(['archive', id]),
      restoreClassroom: id => calls.push(['restore', id]),
      updateClassroom: (id, fields) => calls.push(['edit', id, fields]),
    },
  };
  return calls;
}

function renderAdmin(route = '/admin/classrooms/c1') {
  function LocationProbe() {
    const { pathname, search } = useLocation();
    return h('output', { 'data-route': true }, pathname + search);
  }
  return h(MemoryRouter, { initialEntries: [route] },
    h(LocationProbe),
    h(Routes, {}, h(Route, { path: '/admin/classrooms/:id', element: h(AdminClassroomDetailPage) })));
}

function renderWithQuery(element, client = new QueryClient()) {
  return h(QueryClientProvider, { client }, element);
}

function renderStatic(element) {
  return new JSDOM(renderToStaticMarkup(renderWithQuery(element))).window.document;
}

async function mount(element) {
  const dom = new JSDOM('<!doctype html><main id="root"></main>', { url: 'http://localhost' });
  const win = dom.window;
  const globals = { window: win, document: win.document, HTMLElement: win.HTMLElement,
    navigator: win.navigator, getComputedStyle: win.getComputedStyle };
  const descriptors = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, value });
  const root = require('react-dom/client').createRoot(document.getElementById('root'));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => root.render(renderWithQuery(element, client)));
  return {
    document,
    async click(button) {
      assert.ok(button);
      await act(async () => button.click());
    },
    async fill(field, value) {
      assert.ok(field);
      const prototype = Object.getPrototypeOf(field);
      await act(async () => {
        Object.getOwnPropertyDescriptor(prototype, 'value').set.call(field, value);
        field.dispatchEvent(new win.Event(field instanceof win.HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
      });
    },
    async cleanup() {
      await act(async () => root.unmount());
      client.clear();
      win.close();
      for (const [key, descriptor] of Object.entries(descriptors)) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete globalThis[key];
      }
    },
  };
}

function button(root, label) {
  return [...root.querySelectorAll('button')].find(item => item.textContent.trim() === label);
}

async function waitForElement(root, selector) {
  const deadline = Date.now() + 2000;
  let element = root.querySelector(selector);
  while (!element && Date.now() < deadline) {
    await act(async () => new Promise(resolve => setTimeout(resolve, 10)));
    element = root.querySelector(selector);
  }
  assert.ok(element, `Expected ${selector} to appear`);
  return element;
}

const auditMembers = [
  { studentId: 's1', fullName: 'Ada Nguyen', username: 'ada+algo', email: 'ada@example.test', status: 'ACTIVE', joinedAt: '2026-10-19T19:00:00Z' },
  { studentId: 's2', fullName: 'Bao Tran', username: 'bao', email: 'bao@example.test', status: 'LEFT', joinedAt: '2026-10-19T11:00:00Z', endedAt: '2026-10-23T19:00:00Z' },
  { studentId: 's3', fullName: 'Chi Le', status: 'REMOVED', joinedAt: '2026-10-19T11:00:00Z' },
];
const membersRoute = '/admin/classrooms/c1?section=members';

test('Admin Members Audit shows enrollment details, owner, and read-only controls', () => {
  setupClassroom(auditMembers);
  const doc = renderStatic(renderAdmin(membersRoute));
  const table = doc.querySelector('.admin-table.admin-members-table');
  assert.ok(table);
  assert.deepEqual([...table.querySelectorAll('thead th')].map(th => th.textContent),
    ['Student', 'Email', 'Status', 'Joined (UTC+7)', 'Ended (UTC+7)']);
  assert.match(doc.body.textContent, /Read-only Enrollment Audit · Viewing classroom enrollment history does not modify student memberships or grades\./);
  assert.match(doc.body.textContent, /Classroom Owner.*Teacher One.*one@example\.test.*Owner/);
  assert.match(doc.body.textContent, /Active Students1Currently enrolled/);
  assert.match(doc.body.textContent, /Historical Records2Preserved for audit & gradebook/);
  assert.ok(table.querySelector('a[href="/u/ada%2Balgo"]'));
  assert.match(table.textContent, /@ada\+algo/);
  const [active, left, removed] = table.tBodies[0].rows;
  assert.equal(active.cells[3].textContent, '20/10/2026');
  assert.equal(active.cells[4].textContent, '—');
  assert.equal(left.cells[4].textContent, '24/10/2026');
  assert.equal(removed.cells[1].textContent, '—');
  assert.equal(removed.cells[0].querySelector('strong').textContent, 'Chi Le');
  assert.equal(removed.cells[2].querySelector('.admin-pill--crimson').textContent, 'REMOVED');
  for (const control of doc.querySelectorAll('button, a, [role="button"]')) {
    assert.doesNotMatch(control.getAttribute('aria-label') ?? control.textContent.trim(), /^(Direct Add|Remove|Invite|Approve|Reject)\b/i);
  }
});

test('Admin Members Audit searches names, email, and usernames and can reset its filters', async () => {
  setupClassroom(auditMembers);
  const ui = await mount(renderAdmin(membersRoute));
  const doc = ui.document;
  const search = doc.querySelector('[aria-label="Filter enrollment records"]');
  const rows = () => [...doc.querySelectorAll('.admin-members-table tbody tr')].map(row => row.cells[0].textContent);
  try {
    for (const [query, name] of [[' ADA NGUYEN ', /Ada Nguyen/], ['bao@example', /Bao Tran/], ['@ada+algo', /Ada Nguyen/]]) {
      await ui.fill(search, query);
      assert.equal(rows().length, 1);
      assert.match(rows()[0], name);
    }
    await ui.click(doc.querySelector('[aria-label="Clear search"]'));
    assert.equal(rows().length, 3);
    await ui.click(button(doc, 'Active (1)'));
    await ui.fill(search, 'missing');
    assert.match(doc.body.textContent, /No enrollment records match/);
    await ui.click(button(doc, 'Reset filters'));
    assert.equal(search.value, '');
    assert.equal(button(doc, 'All (3)').getAttribute('aria-pressed'), 'true');
    assert.equal(rows().length, 3);
  } finally {
    await ui.cleanup();
  }
});

test('Admin Members Audit switches between all, active, and historical enrollment statuses', async () => {
  setupClassroom(auditMembers);
  const ui = await mount(renderAdmin(membersRoute));
  const doc = ui.document;
  const statuses = () => [...doc.querySelectorAll('.admin-members-table tbody tr')].map(row => row.cells[2].textContent);
  try {
    for (const [label, expected] of [
      ['Active (1)', ['ACTIVE']],
      ['Historical (2)', ['LEFT', 'REMOVED']],
      ['All (3)', ['ACTIVE', 'LEFT', 'REMOVED']],
    ]) {
      const selected = button(doc, label);
      await ui.click(selected);
      assert.equal(selected.getAttribute('aria-pressed'), 'true');
      assert.equal(doc.querySelectorAll('button[aria-pressed="true"]').length, 1);
      assert.deepEqual(statuses(), expected);
    }
  } finally {
    await ui.cleanup();
  }
});

test('Live Admin Members Audit keeps page controls through a failed request and can return to the previous page', async () => {
  setupClassroom();
  const source = globalThis.__adminInspectSourceTest;
  source.outletModel = {
    classroom: { id: 'c1', classCode: 'LIVE26', ownerId: 'teacher-id', status: 'ACTIVE' },
    counts: { members: { status: 'ready', value: 21 } },
  };
  const requestedPages = [];
  let rejectPage;
  globalThis.__adminMembersApiTest = async ({ page, size }) => {
    requestedPages.push(page);
    if (page === 1) return new Promise((_, reject) => { rejectPage = reject; });
    return { data: { data: {
      items: [{ studentId: 's1', username: 'ada', email: 'ada@example.test', status: 'ACTIVE', joinedAt: '2026-10-19T19:00:00Z' }],
      pagination: { page, size, totalElements: 21, totalPages: 2, isFirst: true, isLast: false },
    } } };
  };
  const route = h(MemoryRouter, { initialEntries: [membersRoute] },
    h(Routes, {}, h(Route, { path: '/admin/classrooms/:id', element: h(BackendClassroomPage, { role: 'ADMIN' }) })));
  const ui = await mount(route);
  const doc = ui.document;
  try {
    const table = (await waitForElement(doc, '.admin-members-table tbody a')).closest('table');
    assert.equal(table.querySelector('a').getAttribute('href'), '/u/ada');
    assert.equal(table.tBodies[0].rows[0].cells[4].textContent, '—');
    assert.match(doc.body.textContent, /Active Students21Currently enrolled/);
    assert.match(doc.body.textContent, /teacher-id/);
    assert.match(doc.body.textContent, /1 shown \/ 21 total/);
    assert.match(doc.body.textContent, /Search and status filters apply to the current page\./);
    assert.equal(button(doc, 'Previous').disabled, true);
    await ui.click(button(doc, 'Next'));
    assert.match(doc.querySelector('[role="status"]').textContent, /Loading enrollment records/);
    assert.match(doc.querySelector('nav[aria-label="Enrollment pages"]').textContent, /Page 2 of 2/);
    await act(async () => {
      rejectPage(new Error('Request failed'));
      await new Promise(resolve => setTimeout(resolve, 20));
    });
    assert.ok(doc.querySelector('[role="alert"]'));
    assert.equal(button(doc, 'Next').disabled, true);
    await ui.click(button(doc, 'Previous'));
    assert.ok(doc.querySelector('.admin-members-table'));
    assert.equal(doc.querySelector('[role="alert"]'), null);
    assert.deepEqual(requestedPages.slice(0, 2), [0, 1]);
    assert.equal(button(doc, 'Direct Add'), undefined);
  } finally {
    await ui.cleanup();
    delete globalThis.__adminMembersApiTest;
  }
});

test('Admin governance header shows dedicated actions and blocks Delete with retained demo records', () => {
  setupClassroom([{ studentId: 's1', status: 'LEFT' }]);
  let doc = renderStatic(renderAdmin());
  const header = doc.querySelector('.admin-page header');
  for (const label of ['Transfer Owner', 'Archive', 'Edit Info', 'Delete']) assert.ok(button(header, label));
  assert.equal(button(header, 'Settings'), undefined);
  const deletion = button(header, 'Delete');
  assert.equal(deletion.disabled, true);
  assert.match(doc.getElementById(deletion.getAttribute('aria-describedby')).textContent, /retained student records/);
  setupClassroom([], 'ARCHIVED');
  doc = renderStatic(renderAdmin());
  assert.ok(button(doc, 'Unarchive'));
  assert.equal(button(doc, 'Delete').disabled, false);
});

test('demo Admin overview, legacy cleanup, and inspect use governance-only content', async () => {
  setupClassroom();
  const overview = renderStatic(renderAdmin());
  assert.match(overview.body.textContent, /Classroom Policy & Access Overview/);
  assert.match(overview.body.textContent, /Recent Classroom Audit Trail/);
  assert.match(overview.body.textContent, /Delete eligibility/);
  assert.equal(overview.querySelector('a[href="/admin/security-audit"]')?.textContent, 'View audit logs');
  for (const legacy of ['announcements', 'security', 'code', 'settings']) {
    const mounted = await mount(renderAdmin(`/admin/classrooms/c1?tab=${legacy}`));
    try {
      assert.equal(mounted.document.querySelector('[data-route]').textContent, '/admin/classrooms/c1');
      assert.doesNotMatch(mounted.document.body.textContent, /Announcements|Create announcement/i);
    } finally {
      await mounted.cleanup();
    }
  }
  const inspect = renderStatic(renderAdmin('/admin/classrooms/c1?section=inspect'));
  assert.match(inspect.body.textContent, /Assignments & Judge Ops.*Graph Traversal Lab/);
});

test('Admin transfer, archive, edit and delete open their dedicated dialogs', async () => {
  const calls = setupClassroom();
  const ui = await mount(renderAdmin());
  const doc = ui.document;
  const dialog = () => doc.querySelector('[role="dialog"]');
  try {
    const copiedCodes = [];
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async code => copiedCodes.push(code) } });
    await ui.click(doc.querySelector('button[aria-label="Copy class code ALGO26"]'));
    assert.deepEqual(copiedCodes, ['ALGO26']);
    assert.match(doc.querySelector('header [role="status"]').textContent, /Class code copied/);

    await ui.click(button(doc, 'Transfer Owner'));
    assert.match(dialog().textContent, /Transfer Ownership/);
    await ui.click(button(dialog(), 'Confirm Transfer'));
    assert.deepEqual(calls.at(-1), ['transfer', 'c1', 't2']);

    await ui.click(button(doc, 'Archive'));
    await ui.click(button(dialog(), 'Archive Classroom'));
    assert.deepEqual(calls.at(-1), ['archive', 'c1']);

    await ui.click(button(doc, 'Edit Info'));
    assert.match(dialog().textContent, /Edit Classroom Info/);
    assert.equal(dialog().querySelectorAll('input,textarea,select').length, 2);
    await ui.fill(dialog().querySelector('input'), 'Updated algorithms');
    await ui.fill(dialog().querySelector('textarea'), 'New description');
    await ui.click(button(dialog(), 'Save changes'));
    assert.deepEqual(calls.at(-1), ['edit', 'c1', { name: 'Updated algorithms', description: 'New description' }]);

    await ui.click(button(doc, 'Delete'));
    assert.match(dialog().textContent, /Permanently Delete Classroom/);
  } finally {
    await ui.cleanup();
  }
});

const panel = (classroomStatus = 'ACTIVE') => h(AdminClassroomInspectPanel, { mode: 'demo', classroomId: 'c1', classroomStatus });

test('inspect switches sections and keeps official submissions and weights in separate cards', async () => {
  const ui = await mount(panel());
  const doc = ui.document;
  try {
    const switcher = doc.querySelector('[role="group"][aria-label="Inspection sections"]');
    assert.ok(switcher.closest('.admin-inspect-header-strip'));
    const assignments = button(switcher, 'Assignments & Judge Ops');
    const practices = button(switcher, 'Classroom Practices (Read-Only)');
    assert.equal(assignments.getAttribute('aria-pressed'), 'true');
    assert.equal(practices.getAttribute('aria-pressed'), 'false');

    const region = doc.querySelector('[aria-label="Official submissions table"]');
    assert.deepEqual([...region.querySelectorAll('thead th[scope="col"]')].map(cell => cell.textContent),
      ['Student', 'Status', 'Score', 'Submitted (UTC+7)', 'Snapshot', 'Runs', 'Action']);
    const row = region.querySelector('tbody tr');
    assert.equal(row.cells.length, 7);
    assert.match(row.cells[0].textContent, /Linh Nguyễn.*linh@example.test/);
    assert.match(row.cells[1].textContent, /#1.*GRADED/);
    assert.doesNotMatch(row.cells[1].textContent, /LATE/);
    assert.match(row.cells[2].textContent, /8 \/ 10.*AUTO/);
    assert.match(row.cells[3].textContent, /22\/10\/2026 17:10.*Graded 22\/10\/2026 17:11/);
    assert.equal(row.cells[4].textContent, 'ORIGINAL');
    assert.equal(row.cells[5].textContent, '1');
    assert.ok(button(row.cells[6], 'View Evaluations'));
    const submissionsCard = region.closest('.admin-card');
    const weightsCard = button(doc, 'Edit Weights').closest('.admin-card');
    assert.ok(submissionsCard && weightsCard);
    assert.notEqual(submissionsCard, weightsCard);
    assert.ok(button(submissionsCard, 'Rejudge Assignment'));

    const [code, essay] = doc.querySelectorAll('button.admin-inspect-assignment-card');
    assert.equal(code.getAttribute('aria-pressed'), 'true');
    await ui.click(essay);
    assert.equal(code.getAttribute('aria-pressed'), 'false');
    assert.equal(essay.getAttribute('aria-pressed'), 'true');
    assert.match(weightsCard.textContent, /This assignment has no code questions\./);

    await ui.click(practices);
    assert.equal(assignments.getAttribute('aria-pressed'), 'false');
    assert.equal(practices.getAttribute('aria-pressed'), 'true');
    assert.ok(doc.querySelector('[aria-label="Classroom practices table"]'));
    assert.equal(doc.querySelector('button.admin-inspect-assignment-card'), null);
    await ui.click(assignments);
    assert.equal(assignments.getAttribute('aria-pressed'), 'true');
    assert.equal(practices.getAttribute('aria-pressed'), 'false');
    assert.match(doc.querySelector('button.admin-inspect-assignment-card[aria-pressed="true"]').textContent, /Dynamic Programming Notes/);
  } finally {
    await ui.cleanup();
  }
});

test('demo inspect rejudges with a reason and preserves immutable evaluation history', async () => {
  const ui = await mount(panel());
  const doc = ui.document;
  const dialog = () => doc.querySelector('[role="dialog"]');
  try {
    assert.match(doc.body.textContent, /Graph Traversal Lab/);
    assert.match(doc.body.textContent, /22\/10\/2026 17:10/);
    await ui.click(button(doc, 'Rejudge Assignment'));
    assert.equal(dialog().querySelector('select').value, 'ORIGINAL');
    assert.equal(button(dialog(), 'Confirm rejudge').disabled, true);
    await ui.fill(dialog().querySelector('textarea'), '   ');
    assert.equal(button(dialog(), 'Confirm rejudge').disabled, true);
    await ui.fill(dialog().querySelector('select'), 'LATEST_PUBLISHED');
    await ui.fill(dialog().querySelector('textarea'), 'Check revised judge snapshot');
    await ui.click(button(dialog(), 'Confirm rejudge'));
    assert.match(doc.querySelector('[role="status"]').textContent, /rejudge requested/i);
    assert.match(doc.querySelector('tbody').textContent, /REJUDGING.*2View Evaluations/);

    await ui.click(button(doc, 'View Evaluations'));
    assert.match(dialog().textContent, /Evaluation History/);
    assert.equal(dialog().querySelectorAll('li').length, 2);
    assert.deepEqual(JSON.parse(dialog().querySelector('pre').textContent), { question: 'Shortest path on a grid', passed: 2, total: 3 });
    assert.deepEqual(JSON.parse(dialog().querySelectorAll('pre')[1].textContent), { target: 'LATEST_PUBLISHED', state: 'Queued' });
    assert.match(dialog().textContent, /Check revised judge snapshot/);
  } finally {
    await ui.cleanup();
  }
});

test('demo inspect validates and saves testcase weights, and lists read-only practices', async () => {
  const ui = await mount(panel());
  const doc = ui.document;
  const dialog = () => doc.querySelector('[role="dialog"]');
  try {
    const cards = doc.querySelectorAll('button.admin-inspect-assignment-card');
    assert.ok(cards.length >= 2);
    assert.ok(cards[0].querySelector('span.admin-inspect-assignment-meta'));
    await ui.click(button(doc, 'Edit Weights'));
    assert.equal(button(dialog(), 'Save weights').disabled, true);
    const weightInputs = [...dialog().querySelectorAll('input[type="number"]')];
    const weight = weightInputs[0];
    await ui.fill(weight, '-3');
    await ui.fill(dialog().querySelector('textarea'), 'Correct BFS testcase weights');
    assert.equal(button(dialog(), 'Save weights').disabled, true);
    for (const input of weightInputs) await ui.fill(input, '0');
    assert.equal(button(dialog(), 'Save weights').disabled, true);
    await ui.fill(weightInputs[0], '3');
    await ui.fill(weightInputs[1], '2');
    await ui.fill(weightInputs[2], '2');
    await ui.click(button(dialog(), 'Save weights'));
    assert.match(doc.querySelector('[role="status"]').textContent, /weights updated/i);
    assert.match(doc.body.textContent, /TC #13.*Total7/);
    await ui.click(button(doc, 'Classroom Practices (Read-Only)'));
    assert.match(doc.body.textContent, /Read-only.*Teachers author them/);
    const practices = doc.querySelector('table');
    assert.match(practices.textContent, /Balanced Brackets.*AVAILABLE.*JAVA.*1000 ms/);
    assert.equal(practices.querySelectorAll('button').length, 0);
  } finally {
    await ui.cleanup();
  }
});

test('archived classrooms allow evaluation inspection and disable both judge writes', () => {
  const doc = renderStatic(panel('ARCHIVED'));
  for (const label of ['Rejudge Assignment', 'Edit Weights']) {
    const action = button(doc, label);
    assert.equal(action.disabled, true);
    assert.match(doc.getElementById(action.getAttribute('aria-describedby')).textContent, /archived/);
  }
  assert.equal(button(doc, 'View Evaluations').disabled, false);
});

test('Inspect API uses the admin routes, exact targets, and directly returns the practices PageResponse', async () => {
  const api = adminClassroomInspectApi;
  const keys = adminClassroomInspectKeys;
  const base = '/admin/classrooms/c1/assignments';
  assert.deepEqual(await api.assignments('c1'), [base]);
  assert.deepEqual(await api.submissions('c1', 'a1'), [base + '/a1/submissions']);
  for (const target of ['ORIGINAL', 'LATEST_PUBLISHED']) {
    assert.equal(await api.rejudge('c1', 'a1', { target, reason: ' Check scoring ' }), undefined);
  }
  assert.deepEqual(await api.evaluations('c1', 'a1', 's1'), [base + '/a1/submissions/s1/evaluations']);
  assert.deepEqual(await api.updateCodeCaseWeights('c1', 'a1', 'q1', { weights: [0, 2.5], reason: ' Correct scoring ' }), { questionId: 'q1', weights: [0, 2.5] });
  assert.deepEqual(await api.practices('c1', 2, 5), page);
  assert.deepEqual(requests, [
    ['GET', base, undefined],
    ['GET', base + '/a1/submissions', undefined],
    ['POST', base + '/a1/rejudge', { target: 'ORIGINAL', reason: 'Check scoring' }],
    ['POST', base + '/a1/rejudge', { target: 'LATEST_PUBLISHED', reason: 'Check scoring' }],
    ['GET', base + '/a1/submissions/s1/evaluations', undefined],
    ['PATCH', base + '/a1/questions/q1/code-case-weights', { weights: [0, 2.5], reason: 'Correct scoring' }],
    ['GET', '/classrooms/c1/practices', { page: 2, size: 5 }],
  ]);
  assert.deepEqual(keys.all, ['admin', 'classroom-inspect']);
  assert.deepEqual(keys.assignments('c1'), [...keys.all, 'assignments', 'c1']);
  assert.deepEqual(keys.submissions('c1', 'a1'), [...keys.all, 'submissions', 'c1', 'a1']);
  assert.deepEqual(keys.evaluations('c1', 'a1', 's1'), [...keys.all, 'evaluations', 'c1', 'a1', 's1']);
  assert.deepEqual(keys.practices('c1'), [...keys.all, 'practices', 'c1', 0, 20]);
  assert.deepEqual(keys.practices('c1', 2, 5), [...keys.all, 'practices', 'c1', 2, 5]);
});
