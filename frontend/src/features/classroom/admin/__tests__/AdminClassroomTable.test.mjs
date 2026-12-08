import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

const require = createRequire(import.meta.url);
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
dom.window.Element.prototype.scrollIntoView ??= () => {};
for (const key of [
  'window', 'document', 'HTMLElement', 'Element', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement',
  'localStorage', 'sessionStorage',
]) {
  globalThis[key] = key === 'window' ? dom.window : dom.window[key];
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
after(() => dom.window.close());
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query');
const compiled = await build({
  stdin: {
    contents: `
      export { AdminClassroomTable, filterAdminClassroomRows } from './src/features/classroom/admin/components/AdminClassroomTable';
      export { AdminClassroomListPage } from './src/features/classroom/admin/pages/AdminClassroomListPage';
      export { BackendClassroomListView } from './src/features/classroom/components/BackendClassroomListView';
      export { adminAccountsApi } from './src/features/admin/api/adminAccountsApi';
      export { classroomApi } from './src/features/classroom/api/classroomApi';
      export { AuthContext } from './src/context/AuthContext';
      export { DEMO_PERSONAS } from './src/features/classroom/mock/classroomMockData';
      export { STORAGE_KEY_CLASSROOMS } from './src/features/classroom/mock/useClassroomStore';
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
  loader: { '.css': 'empty', '.svg': 'dataurl' },
  define: { 'import.meta.env': '{"DEV":true,"MODE":"auth-demo"}' },
  external: ['react', 'react-dom', 'react-router-dom', '@tanstack/react-query', 'axios'],
});
const bundled = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(bundled, bundled.exports, require);
const {
  AdminClassroomTable, filterAdminClassroomRows, AdminClassroomListPage, BackendClassroomListView,
  adminAccountsApi, classroomApi, AuthContext, DEMO_PERSONAS, STORAGE_KEY_CLASSROOMS,
} = bundled.exports;

const base = '/admin/classrooms';
const owner = { id: '154cf210-b630-41b7-bee6-9c8a14981114', name: 'Ada Lovelace', email: 'ada@example.test' };
const nextTeacher = { id: 'd77044f0-ac73-4d10-8f85-6b1464c18592', name: 'Grace Hopper', email: 'grace@example.test' };
const rows = [
  { id: 'active/algorithms', name: 'Algorithms Lab', description: 'Graph exercises', classCode: 'ALGO1234', owner, status: 'ACTIVE', activeStudentCount: 1234 },
  { id: 'archive-1', name: 'Data Structures', classCode: null, owner: nextTeacher, status: 'ARCHIVED', activeStudentCount: 0 },
];
const metrics = { totalClassrooms: 2, activeClassrooms: 1, archivedClassrooms: 1, totalActiveStudents: 1234 };
const noop = () => {};

async function withView(verify) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  sessionStorage.clear();
  localStorage.clear();
  const render = async element => act(async () => root.render(React.createElement(MemoryRouter, {}, element)));
  try {
    await verify(container, render);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
}

function button(container, label) {
  const match = [...container.querySelectorAll('button')].find(element =>
    (element.getAttribute('aria-label') ?? element.textContent.trim()) === label,
  );
  assert.ok(match, `Missing button ${label}`);
  return match;
}

function dialog(container) {
  const modal = container.querySelector('[role="dialog"]');
  assert.ok(modal, 'Expected an open dialog');
  return modal;
}

const click = element => act(async () => element.click());
async function change(element, value) {
  assert.ok(element, 'Expected a form control');
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value').set.call(element, value);
    element.dispatchEvent(new dom.window.Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
}

function visibleClassrooms(container) {
  return [...container.querySelectorAll('tbody th[scope="row"] a')].map(link => link.textContent);
}

function metricValues(container) {
  return Object.fromEntries([...container.querySelectorAll('.admin-kpi-card')].map(card => [
    card.querySelector('dt').textContent,
    card.querySelector('.admin-kpi-value').textContent,
  ]));
}

test('shared table searches classroom names, codes, teacher names and email and exposes row controls', async () => {
  assert.deepEqual(filterAdminClassroomRows(rows, '  ALGO1234 ', 'ALL'), [rows[0]]);
  assert.deepEqual(filterAdminClassroomRows(rows, 'hopper', 'ACTIVE'), []);
  await withView(async (container, render) => {
    const transferred = [];
    const toggled = [];
    await render(React.createElement(AdminClassroomTable, {
      base, rows, metrics, onCreateForTeacher: noop, onClearFeedback: noop,
      onTransfer: row => transferred.push(row.id), onToggleArchive: row => toggled.push(row.id),
    }));
    const search = container.querySelector('[aria-label="Search classrooms by name, class code, or owner teacher"]');
    await act(async () => document.body.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: '/', bubbles: true })));
    assert.equal(document.activeElement, search);
    for (const [query, expected] of [
      ['  algorithms ', rows[0]], ['ALGO1234', rows[0]], ['lovelace', rows[0]], ['grace@example.test', rows[1]],
    ]) {
      await change(search, query);
      assert.deepEqual(visibleClassrooms(container), [expected.name]);
    }
    await click(button(container, 'Archived 1'));
    assert.equal(button(container, 'Archived 1').getAttribute('aria-pressed'), 'true');
    await click(button(container, 'Active 1'));
    assert.equal(button(container, 'Archived 1').getAttribute('aria-pressed'), 'false');
    assert.equal(button(container, 'Active 1').getAttribute('aria-pressed'), 'true');
    assert.match(container.textContent, /No classrooms match your filters/);
    await click(button(container, 'Clear filters'));
    assert.equal(button(container, 'All 2').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(visibleClassrooms(container), rows.map(row => row.name));
    await click(button(container, 'Active 1'));
    assert.deepEqual(visibleClassrooms(container), [rows[0].name]);
    await click(button(container, 'Archived 1'));
    assert.deepEqual(visibleClassrooms(container), [rows[1].name]);
    await click(button(container, 'All 2'));
    assert.equal(container.querySelector('[aria-label="Inspect Algorithms Lab"]').getAttribute('href'), `${base}/active%2Falgorithms?tab=inspect`);
    assert.equal(container.querySelector('tbody th a').getAttribute('href'), `${base}/active%2Falgorithms`);
    await click(button(container, 'Transfer owner for Algorithms Lab'));
    const archivedTransfer = button(container, 'Transfer owner for Data Structures (unarchive classroom first)');
    assert.equal(archivedTransfer.disabled, true);
    assert.match(archivedTransfer.getAttribute('title') ?? '', /Unarchive.*before transferring ownership/i);
    await click(archivedTransfer);
    await click(button(container, 'Archive Algorithms Lab'));
    await click(button(container, 'Unarchive Data Structures'));
    assert.deepEqual(transferred, [rows[0].id]);
    assert.deepEqual(toggled, rows.map(row => row.id));
  });
});

test('demo page renders roster metrics and completes create, transfer, archive and unarchive', async () => {
  await withView(async (container, render) => {
    const [firstTeacher, secondTeacher] = DEMO_PERSONAS.filter(persona => persona.role === 'TEACHER');
    const demoRows = rows.map((row, index) => ({
      ...row, classCode: row.classCode ?? 'DEMO5678', description: row.description ?? '',
      ownerId: firstTeacher.id, ownerName: firstTeacher.fullName, ownerEmail: firstTeacher.email,
      members: index === 0 ? [{ status: 'ACTIVE' }, { status: 'LEFT' }] : [{ status: 'ACTIVE' }],
      joinRequests: [], invitations: [],
    }));
    sessionStorage.setItem(STORAGE_KEY_CLASSROOMS, JSON.stringify(demoRows));
    const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
    const user = DEMO_PERSONAS.find(persona => persona.role === 'ADMIN');
    const page = React.createElement(AuthContext.Provider, { value: { user, logout: noop } }, React.createElement(AdminClassroomListPage));
    await render(React.createElement(QueryClientProvider, { client }, page));
    assert.deepEqual(metricValues(container), {
      'Total Classrooms': '2', Active: '1', Archived: '1', 'Active Enrolled Students': '2',
    });
    const search = container.querySelector('[aria-keyshortcuts="/"]');
    await change(search, 'ALGO1234');
    assert.deepEqual(visibleClassrooms(container), ['Algorithms Lab']);
    await click(button(container, 'Archived 1'));
    assert.deepEqual(visibleClassrooms(container), []);
    await click(button(container, 'Clear filters'));
    await click(button(container, 'Transfer owner for Algorithms Lab'));
    const transfer = dialog(container);
    const teacher = transfer.querySelector('select');
    if (teacher) {
      assert.ok(![...teacher.options].some(option => option.value === firstTeacher.id));
      await change(teacher, secondTeacher.id);
    } else {
      const combobox = transfer.querySelector('[role="combobox"]');
      assert.ok(combobox, 'Expected teacher selector combobox');
      await click(combobox);
      const options = [...document.querySelectorAll('[role="option"]')];
      assert.ok(!options.some(option => option.textContent.includes(firstTeacher.email)));
      const targetOption = options.find(option => option.textContent.includes(secondTeacher.email));
      assert.ok(targetOption, 'Expected second teacher option');
      await click(targetOption);
    }
    await click(button(transfer, 'Confirm Transfer'));
    assert.match(container.querySelector('tbody tr').textContent, new RegExp(secondTeacher.email));
    assert.match(container.querySelector('.admin-cls-feedback').textContent, /Ownership transferred/);
    await click(button(container, 'Dismiss feedback'));
    assert.equal(container.querySelector('.admin-cls-feedback'), null);
    await click(button(container, 'Archive Algorithms Lab'));
    assert.match(dialog(container).textContent, /read-only/);
    await click(button(dialog(container), 'Archive Classroom'));
    assert.equal(metricValues(container).Archived, '2');
    assert.match(container.querySelector('.admin-cls-feedback').textContent, /Classroom archived/);
    await click(button(container, 'Unarchive Algorithms Lab'));
    await click(button(dialog(container), 'Restore classroom'));
    assert.equal(metricValues(container).Active, '1');
    assert.match(container.querySelector('.admin-cls-feedback').textContent, /Classroom unarchived/);
    await click(button(container, 'Create for Teacher'));
    const create = dialog(container);
    await change(create.querySelector('#class-name-input'), 'Recursion Clinic');
    await click(button(create, 'Create Classroom'));
    assert.ok(visibleClassrooms(container).includes('Recursion Clinic'));
    assert.match(container.querySelector('.admin-cls-feedback').textContent, /Classroom created: Recursion Clinic/);
    client.clear();
  });
});

function backendProps(role = 'ADMIN', extra = {}) {
  const items = rows.map(row => ({ ...row, ownerId: row.owner.id, codeLocked: false, joiningOpen: true, joinMode: 'AUTO_JOIN' }));
  return {
    role, base: `/${role.toLowerCase()}/classrooms`, pending: false, error: '', notice: '',
    listData: { items, pagination: { page: 1, size: 20, totalElements: 41, totalPages: 3 } },
    listPending: false, listIsError: false, pageNumber: 1, onPageChange: noop, onRetryList: noop,
    notificationPage: 0, notificationsPending: false, notificationsIsError: false, onClearFeedback: noop,
    ...extra,
  };
}

test('live ADMIN keeps server pagination and awaits transfer and both archive actions', async t => {
  const list = t.mock.method(adminAccountsApi, 'list', async () => { throw new Error('Unexpected fetch'); });
  await withView(async (container, render) => {
    const calls = [];
    let completeTransfer;
    const transferRequest = new Promise(resolve => { completeTransfer = resolve; });
    const props = backendProps('ADMIN', {
      teacherDirectory: [owner, nextTeacher],
      onPageChange: page => calls.push(['page', page]),
      onRetryList: () => calls.push(['refresh']),
      notice: 'Previous request succeeded',
      onClearFeedback: () => calls.push(['dismiss']),
      onTransferClassroom: (id, teacherId) => {
        calls.push(['transfer', id, teacherId]);
        return transferRequest;
      },
      onArchiveClassroom: async id => { calls.push(['archive', id]); },
      onUnarchiveClassroom: async id => { calls.push(['unarchive', id]); },
    });
    await render(React.createElement(BackendClassroomListView, props));
    assert.equal(list.mock.callCount(), 0);
    assert.match(container.textContent, /Page 2 of 3/);
    assert.match(container.textContent, /Showing this page/);
    assert.equal(metricValues(container)['Total Classrooms'], '41');
    assert.equal(metricValues(container)['Active Enrolled Students'], '—');
    assert.equal(container.querySelectorAll('[aria-label="Enrolled count available in classroom detail"]').length, 2);
    await click(button(container, 'Previous'));
    await click(button(container, 'Next'));
    await click(button(container, 'Dismiss feedback'));
    assert.deepEqual(calls.splice(0), [['page', 0], ['page', 2], ['dismiss']]);
    await click(button(container, 'Transfer owner for Algorithms Lab'));
    const transfer = dialog(container);
    const select = transfer.querySelector('select');
    assert.deepEqual([...select.options].map(option => option.value), ['', nextTeacher.id]);
    assert.match(select.options[1].textContent, /Grace Hopper — grace@example.test/);
    await click(button(transfer, 'Enter Teacher Account UUID'));
    assert.ok(transfer.querySelector('input'));
    await click(button(transfer, 'Choose from teacher list'));
    await change(transfer.querySelector('select'), nextTeacher.id);
    await click(button(transfer, 'Confirm Transfer'));
    assert.equal(transfer.querySelector('fieldset').disabled, true);
    assert.deepEqual(calls.splice(0), [['dismiss'], ['transfer', rows[0].id, nextTeacher.id]]);
    await act(async () => completeTransfer());
    assert.equal(container.querySelector('[role="dialog"]'), null);
    assert.match(container.querySelector('.admin-cls-feedback').textContent, /Ownership transferred/);
    assert.deepEqual(calls.splice(0), [['refresh']]);
    for (const [label, row] of [['Archive', rows[0]], ['Unarchive', rows[1]]]) {
      await click(button(container, `${label} ${row.name}`));
      assert.deepEqual(calls.splice(0), [['dismiss']]);
       await click(button(dialog(container), label === 'Unarchive' ? 'Restore classroom' : `${label} Classroom`));
      assert.deepEqual(calls.splice(0), [[label.toLowerCase(), row.id], ['refresh']]);
      assert.equal(container.querySelector('[role="dialog"]'), null);
    }
  });
});

test('live teacher lookup failure falls back to UUID entry and a rejected transfer can be retried', async t => {
  const list = t.mock.method(adminAccountsApi, 'list', async () => { throw new Error('Directory unavailable'); });
  let rejectTransfer = true;
  const transfer = t.mock.method(classroomApi, 'transferOwner', async () => {
    if (rejectTransfer) throw new Error('Transfer rejected');
  });
  await withView(async (container, render) => {
    let refreshes = 0;
    await render(React.createElement(BackendClassroomListView, backendProps('ADMIN', { onRetryList: () => refreshes++ })));
    assert.equal(list.mock.callCount(), 1);
    assert.deepEqual(list.mock.calls[0].arguments, [{ role: 'TEACHER', status: 'ACTIVE', size: 100 }]);
    assert.equal(container.querySelector(`[title="${owner.id}"]`).textContent, `${owner.id.slice(0, 8)}…`);
    assert.equal(container.querySelector('[role="alert"]'), null);
    await click(button(container, 'Transfer owner for Algorithms Lab'));
    const modal = dialog(container);
    const uuid = modal.querySelector('input');
    await change(uuid, owner.id.toUpperCase());
    await click(button(modal, 'Confirm Transfer'));
    assert.match(modal.querySelector('[role="alert"]').textContent, /other than the current owner/);
    assert.equal(transfer.mock.callCount(), 0);
    await change(uuid, ` ${nextTeacher.id} `);
    await click(button(modal, 'Confirm Transfer'));
    assert.match(dialog(container).querySelector('[role="alert"]').textContent, /Transfer rejected/);
    assert.equal(modal.querySelector('fieldset').disabled, false);
    assert.equal(refreshes, 0);
    rejectTransfer = false;
    await click(button(modal, 'Confirm Transfer'));
    assert.deepEqual(transfer.mock.calls.map(call => call.arguments), Array(2).fill([rows[0].id, nextTeacher.id]));
    assert.equal(refreshes, 1);
    assert.equal(container.querySelector('[role="dialog"]'), null);
  });
});

for (const role of ['TEACHER', 'STUDENT']) {
  test(`live ${role} retains classroom cards, pagination and keyboard shortcuts`, async t => {
    const list = t.mock.method(adminAccountsApi, 'list', async () => { throw new Error('Unexpected fetch'); });
    await withView(async (container, render) => {
      await render(React.createElement(BackendClassroomListView, backendProps(role)));
      assert.ok(container.querySelector('.classroom-card-grid .classroom-card.group'));
      assert.equal(container.querySelector('table'), null);
      assert.match(container.textContent, /Page 2 of 3/);
      assert.equal(list.mock.callCount(), 0);
      await act(async () => document.body.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: '/', bubbles: true })));
      assert.equal(document.activeElement.getAttribute('aria-label'), 'Search classrooms');
      if (role === 'STUDENT') {
        assert.ok(container.querySelector('#invitations'));
        await click(button(container, 'Join Class'));
        assert.match(dialog(container).textContent, /Join Classroom/);
      } else {
        await act(async () => document.body.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'n', bubbles: true })));
        assert.match(dialog(container).textContent, /Create New Classroom/);
      }
    });
  });
}
