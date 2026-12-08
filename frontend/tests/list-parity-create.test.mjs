import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const require = createRequire(import.meta.url);
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { renderToStaticMarkup } = require('react-dom/server');
const { MemoryRouter } = require('react-router-dom');
const compiled = await build({
  stdin: { contents: `export { CreateClassroomModal } from './src/features/classroom/components/CreateClassroomModal.tsx'; export { BackendCreateClassroomModal } from './src/features/classroom/components/BackendCreateClassroomModal.tsx'; export { BackendClassroomListView } from './src/features/classroom/components/BackendClassroomListView.tsx';`, resolveDir: process.cwd(), loader: 'tsx' },
  alias: { '@': './src' }, jsx: 'automatic', bundle: true, platform: 'node', format: 'cjs', write: false,
  external: ['react', 'react-dom', 'react-dom/client', 'react-router-dom', 'react/jsx-runtime', 'axios'], loader: { '.css': 'empty' },
  define: { 'import.meta.env.DEV': 'true' },
});
const module = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(module, module.exports, require);
const { CreateClassroomModal, BackendCreateClassroomModal, BackendClassroomListView } = module.exports;

test('ADMIN backend empty list shows the governance empty state and create action', () => {
  const html = renderToStaticMarkup(React.createElement(MemoryRouter, {}, React.createElement(BackendClassroomListView, {
    role: 'ADMIN', base: '/admin/classrooms', pending: false, error: '', notice: '',
    listData: { items: [], pagination: { page: 0, size: 20, totalElements: 0, totalPages: 0 } },
    listPending: false, listIsError: false, pageNumber: 0, notificationPage: 0,
    notificationsPending: false, notificationsIsError: false, onClearFeedback() {},
  })));
  const document = new JSDOM(html).window.document;
  assert.equal(document.querySelector('h1')?.textContent, 'Classrooms.');
  assert.equal(document.querySelector('.admin-empty-state h2')?.textContent, 'No classrooms yet');
  assert.equal(document.querySelectorAll('tbody tr').length, 0);
  const createButton = [...document.querySelectorAll('button')]
    .find(button => button.textContent.trim() === 'Create for Teacher');
  assert.ok(createButton);
  assert.equal(createButton.disabled, false);
  assert.doesNotMatch(html, /AlgoLearner Minimal Workspace/);
});

for (const role of ['TEACHER', 'STUDENT']) {
  test(`${role} backend empty list uses the canonical demo empty state`, () => {
    const html = renderToStaticMarkup(React.createElement(MemoryRouter, {}, React.createElement(BackendClassroomListView, {
      role, base: `/${role.toLowerCase()}/classrooms`, pending: false, error: '', notice: '',
      listData: { items: [], pagination: { page: 0, size: 20, totalElements: 0, totalPages: 0 } },
      listPending: false, listIsError: false, pageNumber: 0, notificationPage: 0,
      notificationsPending: false, notificationsIsError: false, onClearFeedback() {},
    })));
    assert.match(html, /classroom-empty-state/);
    assert.match(html, /classroom-empty-icon/);
    assert.match(html, /classroom-empty-title/);
    assert.match(html, /classroom-empty-desc/);
    assert.doesNotMatch(html, /AlgoLearner Minimal Workspace/);
  });
}

test('backend create uses the same canonical form fields as demo, including optional expiry', () => {
  const common = { isOpen: true, onClose() {}, onSubmit() {} };
  const prototype = new JSDOM(renderToStaticMarkup(React.createElement(CreateClassroomModal, { ...common, currentRole: 'TEACHER', teachers: [] }))).window.document;
  const backend = new JSDOM(renderToStaticMarkup(React.createElement(BackendCreateClassroomModal, { ...common, role: 'TEACHER', pending: false }))).window.document;
  assert.deepEqual([...backend.querySelectorAll('label')].map(label => label.textContent.trim()), [...prototype.querySelectorAll('label')].map(label => label.textContent.trim()));
  assert.ok(backend.querySelector('input[type="date"]'));
});

const setValue = async (input, value) => {
  const setter = Object.getOwnPropertyDescriptor(input instanceof dom.window.HTMLTextAreaElement ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
};

test('backend create retains entered form on rejection and submits expiry at Vietnam end of day', async () => {
  const container = document.getElementById('root');
  const root = createRoot(container);
  const calls = [];
  let closed = 0;
  const props = { isOpen: true, role: 'ADMIN', pending: false, onClose() { closed++; }, onSubmit(input) { calls.push(input); } };
  await act(async () => root.render(React.createElement(BackendCreateClassroomModal, props)));
  const date = container.querySelector('input[type="date"]');
  assert.ok(date, 'Backend creation must support the canonical date field');
  await setValue(container.querySelector('[aria-label="Classroom name"]'), '  Algorithms  ');
  await setValue(container.querySelector('[aria-label="Teacher account UUID"]'), 'teacher-real-id');
  await setValue(date, '2030-05-04');
  await act(async () => container.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
  assert.deepEqual(calls, [{ name: 'Algorithms', description: '', joinMode: 'AUTO_JOIN', codeExpiresAt: '2030-05-04T16:59:59.000Z', ownerId: 'teacher-real-id' }]);
  assert.equal(closed, 0, 'Only successful backend completion closes the modal');
  await act(async () => root.render(React.createElement(BackendCreateClassroomModal, { ...props, pending: true })));
  assert.equal(container.querySelector('input[type="date"]').disabled || container.querySelector('fieldset').disabled, true);
  await act(async () => root.render(React.createElement(BackendCreateClassroomModal, { ...props, error: 'Teacher account unavailable' })));
  assert.match(container.querySelector('[role="alert"]').textContent, /Teacher account unavailable/);
  assert.equal(container.querySelector('input[type="date"]').value, '2030-05-04');
  await act(async () => root.unmount());
});

test('backend no-match view shares demo empty styling and reset restores server records', async () => {
  const container = document.getElementById('root');
  const root = createRoot(container);
  const classroom = { id: 'real-class', name: 'Real Algorithms', status: 'ACTIVE', description: '',
    ownerId: 'real-owner', classCode: 'REAL1234', joinMode: 'AUTO_JOIN', codeLocked: false, joiningOpen: true };
  await act(async () => root.render(React.createElement(MemoryRouter, {}, React.createElement(BackendClassroomListView, {
    role: 'TEACHER', base: '/teacher/classrooms', pending: false, error: '', notice: '',
    listData: { items: [classroom], pagination: { page: 0, size: 20, totalElements: 1, totalPages: 1 } },
    listPending: false, listIsError: false, pageNumber: 0, notificationPage: 0,
    notificationsPending: false, notificationsIsError: false, onClearFeedback() {},
  }))));
  const archived = [...container.querySelectorAll('[role="tab"]')].find(tab => tab.textContent.startsWith('Archived'));
  await act(async () => archived.click());
  assert.ok(container.querySelector('.classroom-empty-state .classroom-empty-title'));
  assert.match(container.querySelector('.classroom-empty-desc').textContent, /on this page/);
  const reset = [...container.querySelectorAll('button')].find(button => button.textContent.trim() === 'Reset filters');
  await act(async () => reset.click());
  assert.equal(container.querySelector('.classroom-empty-state'), null);
  assert.match(container.querySelector('.classroom-card').textContent, /Real Algorithms/);
  await act(async () => root.unmount());
});
