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
const compiled = await build({
  stdin: { contents: "export { JoinClassroomModal } from './src/features/classroom/components/JoinClassroomModal.tsx';", resolveDir: process.cwd(), loader: 'tsx' },
  alias: { '@': './src' }, jsx: 'automatic', bundle: true, platform: 'node', format: 'cjs', write: false,
  external: ['react', 'react-dom', 'react/jsx-runtime'],
});
const module = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(module, module.exports, require);
const { JoinClassroomModal } = module.exports;

async function mountAndSubmit(onJoin) {
  const container = document.getElementById('root');
  const root = createRoot(container);
  const calls = { closed: 0, succeeded: 0 };
  await act(async () => root.render(React.createElement(JoinClassroomModal, {
    isOpen: true, onJoin, onClose() { calls.closed++; }, onSuccess() { calls.succeeded++; },
  })));
  assert.equal(container.querySelectorAll('input').length, 8);
  await act(async () => {
    const paste = new dom.window.Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', { value: { getData: () => 'abcd1234' } });
    container.querySelector('input').dispatchEvent(paste);
  });
  assert.equal([...container.querySelectorAll('input')].map(input => input.value).join(''), 'ABCD1234');
  await act(async () => container.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
  return { root, container, calls };
}

test('segmented join waits for async success and never closes before resolution', async () => {
  let resolve;
  const pending = new Promise(done => { resolve = done; });
  let received;
  const { root, container, calls } = await mountAndSubmit(code => { received = code; return pending; });
  assert.equal(received, 'ABCD1234');
  assert.equal(container.querySelector('button[type="submit"]').disabled, true);
  assert.equal(container.querySelector('input').disabled, true);
  assert.deepEqual(calls, { closed: 0, succeeded: 0 });
  await act(async () => resolve({ outcome: 'PENDING_APPROVAL', classroomId: 'actual-class', message: 'Waiting for teacher approval.' }));
  assert.match(container.textContent, /Request Submitted/);
  assert.match(container.textContent, /Waiting for teacher approval/);
  assert.deepEqual(calls, { closed: 0, succeeded: 0 });
  await act(async () => root.unmount());
});

test('segmented join keeps code and shows exact network rejection', async () => {
  let reject;
  const pending = new Promise((_, fail) => { reject = fail; });
  const { root, container, calls } = await mountAndSubmit(() => pending);
  await act(async () => reject(new Error('This class code has expired.')));
  assert.match(container.querySelector('[role="alert"]').textContent, /This class code has expired/);
  assert.equal([...container.querySelectorAll('input')].map(input => input.value).join(''), 'ABCD1234');
  assert.equal(container.querySelector('button[type="submit"]').disabled, false);
  assert.deepEqual(calls, { closed: 0, succeeded: 0 });
  await act(async () => root.unmount());
});

test('callback-based API join does not infer success from a void return', async () => {
  const { root, container, calls } = await mountAndSubmit(() => undefined);
  assert.equal(container.querySelector('[role="status"]'), null);
  assert.deepEqual(calls, { closed: 0, succeeded: 0 });
  await act(async () => root.unmount());
});

test('callback-based join reflects pending and API errors without clearing code', async () => {
  const { root, container, calls } = await mountAndSubmit(() => undefined);
  const props = { isOpen: true, onJoin() {}, onClose() { calls.closed++; } };
  await act(async () => root.render(React.createElement(JoinClassroomModal, { ...props, pending: true })));
  assert.equal(container.querySelector('input').disabled, true);
  assert.equal(container.querySelector('button[aria-label="Close dialog"]').disabled, true);
  await act(async () => root.render(React.createElement(JoinClassroomModal, { ...props, pending: false, error: 'Classroom joining is closed.' })));
  assert.match(container.querySelector('[role="alert"]').textContent, /Classroom joining is closed/);
  assert.equal([...container.querySelectorAll('input')].map(input => input.value).join(''), 'ABCD1234');
  assert.equal(calls.closed, 0);
  await act(async () => root.unmount());
});
