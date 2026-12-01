import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const { act, createElement } = require('react');
const { MemoryRouter } = require('react-router-dom');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const compiled = await build({
  stdin: { contents: `
    export { DirectAddStudentModal } from './src/features/classroom/components/DirectAddStudentModal';
    export { InviteStudentModal } from './src/features/classroom/components/InviteStudentModal';
    export { ClassroomCodePanel } from './src/features/classroom/components/ClassroomCodePanel';
    export { ClassroomMembersList } from './src/features/classroom/components/ClassroomMembersList';
  `, resolveDir: process.cwd(), loader: 'tsx' },
  alias: { '@': './src' }, bundle: true, platform: 'node', format: 'cjs', write: false,
  jsx: 'automatic', external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react-router-dom'],
  loader: { '.css': 'empty' },
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(mod, mod.exports, require);
const components = mod.exports;

async function mount(name, props) {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.Event = dom.window.Event;
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  const { createRoot } = require('react-dom/client');
  const container = document.getElementById('root');
  const root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, {}, createElement(components[name], props))));
  return { container, cleanup: async () => { await act(async () => root.unmount()); dom.window.close(); } };
}

test('direct add keeps the dialog open until the API succeeds and reports failures', async () => {
  let resolveRequest;
  let closed = 0;
  const pending = new Promise(resolve => { resolveRequest = resolve; });
  const { container, cleanup } = await mount('DirectAddStudentModal', {
    isOpen: true, students: [{ id: 's1', email: 'student@example.test', fullName: 'Student', username: 'student' }],
    onClose: () => { closed += 1; }, onDirectAdd: () => pending,
  });
  try {
    await act(async () => container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    assert.equal(closed, 0, 'must not close before the request resolves');
    assert.equal(container.querySelector('button[type="submit"]').disabled, true);
    await act(async () => resolveRequest(false));
    assert.equal(closed, 0, 'failed API response must keep the form open');
    assert.equal(container.querySelector('button[type="submit"]').disabled, false);
  } finally { await cleanup(); }
});

test('invitation without a directory accepts an email and converts Vietnam expiry to UTC', async () => {
  const calls = [];
  const { container, cleanup } = await mount('InviteStudentModal', {
    isOpen: true, students: [], onClose() {}, onInvite: async (...args) => { calls.push(args); return true; },
  });
  try {
    const email = container.querySelector('input[type="email"]');
    assert.ok(email, 'backend has no student directory; allow entering the registered email');
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      set.call(email, 'student@example.test');
      email.dispatchEvent(new Event('input', { bubbles: true }));
      email.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const expiry = container.querySelector('input[type="date"]');
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      set.call(expiry, '2027-01-05');
      expiry.dispatchEvent(new Event('input', { bubbles: true }));
      expiry.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    assert.deepEqual(calls, [['student@example.test', '2027-01-05T16:59:59.000Z']]);
  } finally { await cleanup(); }
});

test('join configuration does not announce success when the API rejects the save', async () => {
  const { container, cleanup } = await mount('ClassroomCodePanel', {
    classroom: { classCode: 'ABCD1234', status: 'ACTIVE', codeLocked: false, joiningOpen: true,
      joinMode: 'AUTO_JOIN', codeExpiresAt: null },
    isOwnerOrAdmin: true, onRegenerateCode() {}, onUpdateConfig: async () => false,
  });
  try {
    await act(async () => container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    assert.doesNotMatch(container.textContent, /Settings saved/i);
  } finally { await cleanup(); }
});

test('join expiry keeps its original instant, converts Vietnam dates and can be cleared', async () => {
  const calls = [];
  const originalExpiry = '2027-01-05T10:30:00.000Z';
  const { container, cleanup } = await mount('ClassroomCodePanel', {
    classroom: { classCode: 'ABCD1234', status: 'ACTIVE', codeLocked: false, joiningOpen: true,
      joinMode: 'AUTO_JOIN', codeExpiresAt: originalExpiry },
    isOwnerOrAdmin: true, onRegenerateCode() {}, onUpdateConfig: async config => { calls.push(config); return true; },
  });
  try {
    const form = container.querySelector('form');
    const date = container.querySelector('input[type="date"]');
    assert.equal(date.value, '2027-01-05');
    const submit = async () => act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    await submit();
    assert.equal(calls.at(-1).codeExpiresAt, originalExpiry);
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    for (const [value, expected] of [['2027-02-03', '2027-02-03T16:59:59.000Z'], ['', null]]) {
      await act(async () => {
        set.call(date, value);
        date.dispatchEvent(new Event('input', { bubbles: true }));
        date.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await submit();
      assert.equal(calls.at(-1).codeExpiresAt, expected);
    }
  } finally { await cleanup(); }
});

test('archived and pending class access cannot submit configuration', async () => {
  for (const state of [{ status: 'ARCHIVED', pending: false }, { status: 'ACTIVE', pending: true }]) {
    const calls = [];
    const { container, cleanup } = await mount('ClassroomCodePanel', {
      classroom: { classCode: 'ABCD1234', status: state.status, codeLocked: false, joiningOpen: true,
        joinMode: 'AUTO_JOIN', codeExpiresAt: null },
      pending: state.pending, isOwnerOrAdmin: true, onRegenerateCode() {}, onUpdateConfig: config => calls.push(config),
    });
    try {
      assert.equal(container.querySelector('button[type="submit"]').disabled, true);
      await act(async () => container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
      assert.equal(calls.length, 0);
    } finally { await cleanup(); }
  }
});

test('read-only class access exposes the code without enrollment mutations', async () => {
  const { container, cleanup } = await mount('ClassroomCodePanel', {
    classroom: { classCode: 'ABCD1234', status: 'ACTIVE', codeLocked: true, joiningOpen: false,
      joinMode: 'REQUIRE_APPROVAL', codeExpiresAt: null },
    isOwnerOrAdmin: false, onRegenerateCode() {}, onUpdateConfig() {},
  });
  try {
    assert.equal(container.querySelector('code').textContent, 'ABCD1234');
    assert.equal(container.querySelectorAll('form, input, .class-access-regenerate').length, 0);
    assert.match(container.querySelector('.class-access-status').textContent, /Joining closedCode lockedNo expiry/);
  } finally { await cleanup(); }
});

test('shared roster exposes encoded profile links and keeps removal behind confirmation', async () => {
  const removed = [];
  const username = 'student+profile@example.test';
  const { container, cleanup } = await mount('ClassroomMembersList', {
    members: [{ studentId: 's1', username, fullName: username, email: 'student@example.test',
      status: 'ACTIVE', joinedAt: '2026-11-01T00:00:00Z' }],
    isOwnerOrAdmin: true, isArchived: false, onRemoveMember: async id => { removed.push(id); return true; },
    onOpenDirectAddModal() {}, showStatusFilter: false, pageScoped: true,
  });
  try {
    const links = [...container.querySelectorAll('a')];
    assert.ok(links.some(link => link.getAttribute('href') === `/u/${encodeURIComponent(username)}`));
    assert.doesNotMatch(container.textContent, /All Records/);
    assert.match(container.querySelector('input').getAttribute('aria-label'), /page/i);
    const remove = [...container.querySelectorAll('button')].find(button => button.textContent.trim() === 'Remove');
    await act(async () => remove.click());
    assert.deepEqual(removed, []);
    const confirm = [...container.querySelectorAll('[role="dialog"] button')].find(button => button.textContent.trim() === 'Remove Student');
    await act(async () => confirm.click());
    assert.deepEqual(removed, ['s1']);
  } finally { await cleanup(); }
});
