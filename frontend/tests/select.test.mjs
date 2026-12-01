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
