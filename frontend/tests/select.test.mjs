import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';

const compiled = await build({
  entryPoints: ['src/components/ui/Select.tsx'],
  bundle: true, platform: 'node', format: 'cjs', write: false,
  jsx: 'automatic', loader: { '.css': 'empty' }, external: ['react', 'react-dom'],
});
const bundled = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(
  bundled, bundled.exports, createRequire(import.meta.url),
);
const { Select } = bundled.exports;

test('select commits clicks and keyboard choices, dismisses safely, and respects disabled state', async () => {
  const dom = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.Node = dom.window.Node;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  const root = createRoot(document.getElementById('root'));
  const changes = [];
  const props = { id: 'type', value: 'GRADED', onValueChange: value => changes.push(value) };
  const options = [
    React.createElement('option', { key: 'GRADED', value: 'GRADED' }, 'Graded'),
    React.createElement('option', { key: 'DISABLED', value: 'DISABLED', disabled: true }, 'Disabled'),
    React.createElement('option', { key: 'UNGRADED', value: 'UNGRADED' }, 'Ungraded'),
  ];
  try {
    await act(() => root.render(React.createElement(Select, props, options)));
    const button = document.querySelector('[role="combobox"]');
    async function press(value) {
      await act(() => button.dispatchEvent(
        new dom.window.KeyboardEvent('keydown', { key: value, bubbles: true }),
      ));
    }
    await act(() => button.click());
    assert.equal(button.getAttribute('aria-expanded'), 'true');
    assert.equal(document.querySelector('[role="listbox"]').parentNode, document.body);
    await press('End');
    await press('Enter');
    assert.deepEqual(changes, ['UNGRADED']);
    assert.equal(document.querySelector('[role="listbox"]'), null);

    await act(() => button.click());
    await press('Escape');
    assert.equal(button.getAttribute('aria-expanded'), 'false');
    assert.equal(changes.length, 1);

    await act(() => button.click());
    await act(() => document.querySelectorAll('[role="option"]')[1].click());
    assert.equal(changes.length, 1);
    await act(() => document.querySelectorAll('[role="option"]')[2].click());
    assert.deepEqual(changes, ['UNGRADED', 'UNGRADED']);

    await act(() => root.render(React.createElement(Select, { ...props, disabled: true }, options)));
    assert.equal(button.disabled, true);
    await act(() => button.click());
    assert.equal(document.querySelector('[role="listbox"]'), null);
  } finally {
    await act(() => root.unmount());
    dom.window.close();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.Node;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});

test('select stays open and follows its trigger through document and container scrolls', async () => {
  const dom = new JSDOM('<div id="scroller"><div id="root"></div></div>', { pretendToBeVisual: true });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.Node = dom.window.Node;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  Object.defineProperty(dom.window, 'innerHeight', { value: 720 });
  const root = createRoot(document.getElementById('root'));
  const changes = [];
  try {
    await act(() => root.render(React.createElement(Select, {
      value: 'AUTO', onValueChange: value => changes.push(value),
    }, [
      React.createElement('option', { key: 'AUTO', value: 'AUTO' }, 'Username or email'),
      React.createElement('option', { key: 'EMAIL', value: 'EMAIL' }, 'Email'),
    ])));
    const button = document.querySelector('[role="combobox"]');
    let rect = { left: 60, top: 200, bottom: 242, width: 200 };
    button.getBoundingClientRect = () => rect;
    await act(() => button.click());
    const menu = document.querySelector('[role="listbox"]');
    assert.equal(menu.style.left, '60px');
    assert.equal(menu.style.top, '248px');

    rect = { left: 50, top: 120, bottom: 162, width: 220 };
    await act(() => document.dispatchEvent(new dom.window.Event('scroll')));
    assert.equal(button.getAttribute('aria-expanded'), 'true');
    assert.equal(document.querySelector('[role="listbox"]'), menu);
    assert.equal(menu.style.left, '50px');
    assert.equal(menu.style.top, '168px');
    assert.equal(menu.style.width, '220px');

    rect = { left: 50, top: 640, bottom: 682, width: 220 };
    await act(() => document.getElementById('scroller').dispatchEvent(new dom.window.Event('scroll')));
    assert.equal(button.getAttribute('aria-expanded'), 'true');
    assert.equal(menu.style.top, '');
    assert.equal(menu.style.bottom, '86px');
    await act(() => menu.querySelectorAll('[role="option"]')[1].click());
    assert.deepEqual(changes, ['EMAIL']);
    assert.equal(document.querySelector('[role="listbox"]'), null);

    await act(() => button.click());
    await act(() => document.body.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true })));
    assert.equal(button.getAttribute('aria-expanded'), 'false');
    assert.equal(document.querySelector('[role="listbox"]'), null);
    assert.deepEqual(changes, ['EMAIL']);
  } finally {
    await act(() => root.unmount());
    dom.window.close();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.Node;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});
