import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const React = require('react');
const { act, createElement } = React;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const compiled = await build({
  stdin: {
    contents: `
      export { useElasticInk, useTabSlideDirection } from './src/hooks/useElasticInk.ts';
      export { ElasticProgressBar } from './src/components/ui/ElasticProgressBar.tsx';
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
  external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime'],
  loader: { '.css': 'empty' },
});

const mod = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(mod, mod.exports, require);
const { useElasticInk, useTabSlideDirection, ElasticProgressBar } = mod.exports;

function setBox(el, { left, top = 0, width, height = 36 }) {
  Object.defineProperties(el, {
    offsetLeft: { value: left, configurable: true },
    offsetTop: { value: top, configurable: true },
    offsetWidth: { value: width, configurable: true },
    offsetHeight: { value: height, configurable: true },
  });
}

async function setupDom({ reducedMotion = false } = {}) {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.Event = dom.window.Event;
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });

  dom.window.matchMedia = (query) => ({
    matches: reducedMotion && query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent() { return false; },
  });

  const resizeObservers = [];
  class MockResizeObserver {
    constructor(cb) {
      this.cb = cb;
      this.observed = [];
      this.disconnected = false;
      resizeObservers.push(this);
    }
    observe(target) { this.observed.push(target); }
    unobserve() {}
    disconnect() { this.disconnected = true; }
  }
  globalThis.ResizeObserver = MockResizeObserver;
  dom.window.ResizeObserver = MockResizeObserver;

  const { createRoot } = require('react-dom/client');
  const container = document.getElementById('root');
  const root = createRoot(container);

  return {
    dom,
    container,
    resizeObservers,
    render: async (node) => {
      await act(async () => root.render(node));
    },
    cleanup: async () => {
      await act(async () => root.unmount());
      delete globalThis.ResizeObserver;
      dom.window.close();
    },
  };
}

function InkHarness({ items, activeKey, layoutKey, maxStretch }) {
  const ink = useElasticInk({ activeKey, layoutKey, maxStretch });
  return createElement(
    'div',
    {
      ref: ink.containerRef,
      'data-testid': 'track',
      'data-elastic-ink': ink.ready ? 'true' : 'false',
    },
    ...items.map((item) =>
      createElement(
        'button',
        {
          key: item.key,
          type: 'button',
          ref: (el) => {
            if (el) setBox(el, item.box);
            ink.registerItem(item.key)(el);
          },
        },
        item.key,
      ),
    ),
    createElement('span', { 'data-testid': 'ink', style: ink.style }),
  );
}

test('useElasticInk registers DOM items, animates two-phase stretch/settle, and cleans up timers and observers', async () => {
  const env = await setupDom({ reducedMotion: false });
  const items = [
    { key: 'overview', box: { left: 0, top: 0, width: 100, height: 36 } },
    { key: 'lessons', box: { left: 120, top: 0, width: 110, height: 36 } },
    { key: 'quizzes', box: { left: 260, top: 0, width: 90, height: 36 } },
  ];

  const scheduledTimers = [];
  const clearedTimers = [];
  const realSetTimeout = globalThis.setTimeout;
  const realClearTimeout = globalThis.clearTimeout;
  globalThis.setTimeout = (fn, ms) => {
    const id = scheduledTimers.length + 1;
    scheduledTimers.push({ id, fn, ms, cleared: false });
    return id;
  };
  globalThis.clearTimeout = (id) => {
    clearedTimers.push(id);
    const entry = scheduledTimers.find((t) => t.id === id);
    if (entry) entry.cleared = true;
  };

  try {
    await env.render(createElement(InkHarness, { items, activeKey: 'overview' }));
    const track = env.container.querySelector('[data-testid="track"]');
    const ink = env.container.querySelector('[data-testid="ink"]');

    assert.equal(track.getAttribute('data-elastic-ink'), 'true');
    assert.match(ink.style.transform, /^translate3d\(0px,\s*0(px)?,\s*0(px)?\)$/);
    assert.equal(ink.style.width, '100px');
    assert.equal(ink.style.transition, 'none');
    assert.equal(scheduledTimers.length, 0, 'initial mount snaps without scheduling phase 2 timer');

    // Switch to lessons: Phase 1 stretches, schedules 120ms settle timer.
    await env.render(createElement(InkHarness, { items, activeKey: 'lessons' }));
    assert.equal(scheduledTimers.length, 1);
    assert.equal(scheduledTimers[0].ms, 120);
    assert.match(ink.style.transition, /130ms/);
    assert.equal(ink.style.width, '205px'); // min(230 - 0, 110 + 95)

    // Fire Phase 2 settle timer -> settles to exact target geometry.
    await act(async () => {
      scheduledTimers[0].fn();
    });
    assert.match(ink.style.transform, /^translate3d\(120px,\s*0(px)?,\s*0(px)?\)$/);
    assert.equal(ink.style.width, '110px');
    assert.match(ink.style.transition, /220ms/);

    // Switch to quizzes then unmount BEFORE timer fires -> verifies timer & ResizeObserver cleanup.
    await env.render(createElement(InkHarness, { items, activeKey: 'quizzes' }));
    assert.equal(scheduledTimers.length, 2);
    const pendingTimerId = scheduledTimers[1].id;
    const observersBeforeUnmount = [...env.resizeObservers];
    assert.ok(observersBeforeUnmount.length > 0);

    await env.cleanup();
    assert.ok(clearedTimers.includes(pendingTimerId), 'unmount must clear pending elastic timer');
    assert.ok(observersBeforeUnmount.every((obs) => obs.disconnected), 'all ResizeObservers must disconnect');
  } finally {
    globalThis.setTimeout = realSetTimeout;
    globalThis.clearTimeout = realClearTimeout;
  }
});

test('useElasticInk snaps immediately under reduced motion without scheduling a stretch timer', async () => {
  const rmEnv = await setupDom({ reducedMotion: true });
  const rowItems = [
    { key: 'assignments', box: { left: 4, top: 0, width: 112, height: 36 } },
    { key: 'quizzes', box: { left: 132, top: 0, width: 88, height: 36 } },
  ];
  try {
    await rmEnv.render(createElement(InkHarness, { items: rowItems, activeKey: 'assignments' }));
    const ink = rmEnv.container.querySelector('[data-testid="ink"]');
    assert.match(ink.style.transform, /^translate3d\(4px,\s*0(px)?,\s*0(px)?\)$/);
    assert.equal(ink.style.width, '112px');

    await rmEnv.render(createElement(InkHarness, { items: rowItems, activeKey: 'quizzes' }));
    assert.match(ink.style.transform, /^translate3d\(132px,\s*0(px)?,\s*0(px)?\)$/);
    assert.equal(ink.style.width, '88px');
    assert.equal(ink.style.transition, 'none', 'reduced motion must snap directly without stretch');
  } finally {
    await rmEnv.cleanup();
  }
});

test('useTabSlideDirection returns none on cold mount and resetKey change, and right/left on tab switches', async () => {
  const env = await setupDom();
  const ordered = ['assignments', 'quizzes', 'grades'];
  function DirectionHarness({ activeKey, resetKey }) {
    const direction = useTabSlideDirection(activeKey, ordered, resetKey);
    return createElement('div', { 'data-testid': 'dir' }, direction);
  }
  try {
    await env.render(createElement(DirectionHarness, { activeKey: 'assignments', resetKey: 'c1' }));
    const node = env.container.querySelector('[data-testid="dir"]');
    assert.equal(node.textContent, 'none', 'cold mount must return none');

    await env.render(createElement(DirectionHarness, { activeKey: 'quizzes', resetKey: 'c1' }));
    assert.equal(node.textContent, 'right');

    await env.render(createElement(DirectionHarness, { activeKey: 'assignments', resetKey: 'c1' }));
    assert.equal(node.textContent, 'left');

    await env.render(createElement(DirectionHarness, { activeKey: 'grades', resetKey: 'c2' }));
    assert.equal(node.textContent, 'none', 'resetKey change must reset direction to none');
  } finally {
    await env.cleanup();
  }
});

test('ElasticProgressBar toggles data-loading and applies optional className', async () => {
  const env = await setupDom();
  try {
    await env.render(createElement(ElasticProgressBar, { loading: false, className: 'custom-bar' }));
    const progress = env.container.querySelector('.elastic-nav-progress');
    assert.ok(progress);
    assert.equal(progress.getAttribute('data-loading'), 'false');
    assert.equal(progress.getAttribute('aria-hidden'), 'true');
    assert.ok(progress.classList.contains('custom-bar'));
    assert.ok(progress.querySelector('.elastic-nav-progress-bar'));

    await env.render(createElement(ElasticProgressBar, { loading: true }));
    const active = env.container.querySelector('.elastic-nav-progress');
    assert.equal(active.getAttribute('data-loading'), 'true');
  } finally {
    await env.cleanup();
  }
});

test('useElasticInk snaps immediately when track mounts after an early return without activeKey changing', async () => {
  const env = await setupDom({ reducedMotion: false });
  const items = [
    { key: 'all', box: { left: 0, top: 0, width: 72, height: 32 } },
    { key: 'published', box: { left: 80, top: 0, width: 96, height: 32 } },
  ];
  function ConditionalTrack({ show, activeKey }) {
    const ink = useElasticInk({ activeKey });
    if (!show) return createElement('div', { 'data-testid': 'placeholder' }, 'hidden');
    return createElement(
      'div',
      { ref: ink.containerRef, 'data-testid': 'track', 'data-elastic-ink': ink.ready ? 'true' : 'false' },
      ...items.map((item) =>
        createElement('button', {
          key: item.key,
          type: 'button',
          ref: (el) => {
            if (el) setBox(el, item.box);
            ink.registerItem(item.key)(el);
          },
        }, item.key),
      ),
      createElement('span', { 'data-testid': 'ink', style: ink.style }),
    );
  }
  try {
    await env.render(createElement(ConditionalTrack, { show: false, activeKey: 'all' }));
    assert.ok(env.container.querySelector('[data-testid="placeholder"]'));

    await env.render(createElement(ConditionalTrack, { show: true, activeKey: 'all' }));
    const track = env.container.querySelector('[data-testid="track"]');
    const ink = env.container.querySelector('[data-testid="ink"]');
    assert.equal(track.getAttribute('data-elastic-ink'), 'true');
    assert.match(ink.style.transform, /^translate3d\(0px,\s*0(px)?,\s*0(px)?\)$/);
    assert.equal(ink.style.width, '72px');
  } finally {
    await env.cleanup();
  }
});
