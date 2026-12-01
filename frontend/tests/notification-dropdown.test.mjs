import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const { act, createElement } = require('react');
const { MemoryRouter } = require('react-router-dom');
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const compiled = await build({
  entryPoints: ['src/features/notification/components/NotificationDropdown.tsx'],
  alias: { '@': './src' }, bundle: true, platform: 'node', format: 'cjs', write: false,
  jsx: 'automatic', loader: { '.css': 'empty' }, define: { 'import.meta.env.DEV': 'false' },
  external: ['react', 'react-dom', 'react/jsx-runtime', 'react-router-dom', '@tanstack/react-query', 'axios'],
  plugins: [{ name: 'demo-session', setup(build) {
    build.onResolve({ filter: /(?:hooks\/useAuth|components\/BackendStatusBanner)$/ }, args => ({ path: args.path, namespace: 'session' }));
    build.onLoad({ filter: /.*/, namespace: 'session' }, () => ({ contents: `export const useAuth = () => ({ user: { id: 'student', role: 'STUDENT' } }); export const useIsDemoMode = () => true;` }));
  } }],
});
const module = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(module, module.exports, require);
const { NotificationDropdown } = module.exports;

test('notification dropdown opens in place and restores trigger focus on Escape', async () => {
  const dom = new JSDOM('<div id="root"></div><button id="outside">Outside</button>', { url: 'http://localhost/' });
  dom.window.AnimationEvent ??= dom.window.Event;
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.Node = dom.window.Node;
  const { createRoot } = require('react-dom/client');
  const root = createRoot(document.getElementById('root'));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  try {
    await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(MemoryRouter, {}, createElement(NotificationDropdown)))));
    const trigger = document.querySelector('.notification-dropdown > button');
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    await act(async () => trigger.click());
    assert.equal(trigger.getAttribute('aria-expanded'), 'true');
    const panel = document.querySelector('[role="dialog"]');
    assert.equal(document.activeElement, panel);
    assert.equal(panel.querySelector('.notification-dropdown-footer').getAttribute('href'), '/notifications');
    await act(async () => document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert.equal(document.querySelector('[role="dialog"]'), null);
    assert.equal(document.activeElement, trigger);
    await act(async () => trigger.click());
    await act(async () => document.getElementById('outside').dispatchEvent(new window.Event('pointerdown', { bubbles: true })));
    assert.equal(document.querySelector('[role="dialog"]'), null);
  } finally {
    await act(async () => root.unmount());
    client.clear();
    dom.window.close();
  }
});

async function renderDropdown(t, { reducedMotion = false } = {}) {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
  const previousGlobals = { window: globalThis.window, document: globalThis.document, Node: globalThis.Node, Element: globalThis.Element };
  const { window } = dom;
  window.AnimationEvent ??= window.Event;
  const { document, Node, Element } = window;
  Object.assign(globalThis, { window, document, Node, Element });
  window.matchMedia = query => ({ matches: query === '(prefers-reduced-motion: reduce)' && reducedMotion });
  Element.prototype.getAnimations = () => [];
  const { createRoot } = require('react-dom/client');
  const root = createRoot(document.getElementById('root'));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  t.after(async () => {
    await act(async () => root.unmount());
    client.clear();
    window.close();
    Object.assign(globalThis, previousGlobals);
  });
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(MemoryRouter, {}, createElement(NotificationDropdown)))));
  const trigger = document.querySelector('.notification-dropdown > button');
  return {
    window, trigger,
    panel: () => document.querySelector('.notification-dropdown-panel'),
    toggle: () => act(async () => trigger.click()),
  };
}

test('notification dropdown opens with an origin relative to the bell center', async t => {
  const { window, trigger, panel, toggle } = await renderDropdown(t);
  window.innerWidth = 320;
  trigger.getBoundingClientRect = () => new window.DOMRect(272, 20, 32, 32);

  await toggle();
  assert.equal(panel().dataset.state, 'open');
  assert.equal(panel().style.getPropertyValue('--origin-x'), '276px');
  assert.equal(panel().querySelectorAll('.notification-menu-item')[1].style.getPropertyValue('--idx'), '1');

  trigger.getBoundingClientRect = () => new window.DOMRect(280, 20, 32, 32);
  await act(async () => window.dispatchEvent(new window.Event('resize')));
  assert.equal(panel().style.getPropertyValue('--origin-x'), '280px');
});

test('notification dropdown hides during exit and clears stale close timers on reopen', async t => {
  const { window, trigger, panel, toggle } = await renderDropdown(t);
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  window.setTimeout = (fn, delay = 0) => {
    const id = nextId++;
    timers.set(id, { fn, at: now + delay });
    return id;
  };
  window.clearTimeout = id => { timers.delete(id); };
  const tick = ms => act(async () => {
    now += ms;
    for (const [id, timer] of [...timers.entries()]) {
      if (timer.at <= now && timers.has(id)) {
        timers.delete(id);
        timer.fn();
      }
    }
  });
  const endAnimation = element => act(async () => element.dispatchEvent(new window.Event('animationend', { bubbles: true })));

  await toggle();
  const firstBell = trigger.querySelector('[data-ring]');
  assert.ok(firstBell);
  await toggle();
  assert.equal(panel().dataset.state, 'closing');
  assert.equal(panel().getAttribute('aria-hidden'), 'true');
  assert.equal(panel().hasAttribute('role'), false);
  assert.equal(trigger.hasAttribute('aria-controls'), false);
  await endAnimation(panel().querySelector('.notification-menu-item'));
  assert.equal(Boolean(panel()), true);
  await endAnimation(panel());
  assert.equal(Boolean(panel()), false);

  await toggle();
  await toggle();
  await toggle();
  assert.equal(panel().dataset.state, 'open');
  assert.notEqual(trigger.querySelector('[data-ring]'), firstBell);
  await endAnimation(panel());
  await tick(220);
  assert.equal(panel().dataset.state, 'open');

  await toggle();
  await tick(219);
  assert.equal(panel().dataset.state, 'closing');
  await tick(1);
  assert.equal(Boolean(panel()), false);

  await toggle();
  await act(async () => panel().querySelector('.notification-dropdown-footer').click());
  assert.equal(Boolean(panel()), false);
});

test('notification dropdown unmounts immediately when reduced motion is preferred', async t => {
  const { panel, toggle } = await renderDropdown(t, { reducedMotion: true });
  await toggle();
  assert.equal(panel().dataset.state, 'open');
  await toggle();
  assert.equal(Boolean(panel()), false);
});
