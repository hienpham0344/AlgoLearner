import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const { MemoryRouter } = require('react-router-dom');
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query');

const compiled = await build({
  stdin: { contents: `
    export { LoadingScreen } from './src/components/ui/LoadingScreen';
    export { ProfileSkeleton } from './src/features/profile/components/ProfileSkeleton';
  `, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, platform: 'node', format: 'cjs', write: false,
  external: ['react', 'react-dom', 'react-router-dom', '@tanstack/react-query'], loader: { '.css': 'empty' },
  tsconfig: 'tsconfig.app.json',
  define: { 'import.meta.env.MODE': '"test"', 'import.meta.env.DEV': 'false' },
});
const bundled = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(
  bundled, bundled.exports, require,
);
const { LoadingScreen, ProfileSkeleton } = bundled.exports;
const render = (Component, props, client = new QueryClient()) => new JSDOM(renderToStaticMarkup(
  React.createElement(QueryClientProvider, { client },
    React.createElement(MemoryRouter, null, React.createElement(Component, props))),
)).window.document;

test('generic loading never invents a content layout', () => {
  const document = render(LoadingScreen, { variant: 'page', message: 'Loading lessons…' });
  assert.equal(document.querySelector('[role="status"]').textContent.trim(), 'Loading lessons…');
  assert.ok(document.querySelector('[role="status"].sr-only'));
  assert.equal(document.querySelectorAll('.loading-line').length, 0);
  assert.equal(document.querySelectorAll('.loading-bone').length, 0);
  assert.equal(document.querySelectorAll('button, input, svg, [role="progressbar"]').length, 0);
});

test('session and page gates never create a visible centered loader', () => {
  for (const props of [
    { variant: 'fullscreen' },
    { variant: 'page', appearance: 'line' },
  ]) {
    const document = render(LoadingScreen, { ...props, message: 'Loading account…', submessage: 'Checking your session' });
    assert.ok(document.querySelector('[role="status"].sr-only'));
    assert.equal(document.querySelectorAll('.loading-line').length, 0);
    assert.equal(document.querySelectorAll('.loading-skeleton-row, svg, [aria-valuenow]').length, 0);
    assert.match(document.querySelector('[role="status"]').textContent, /Loading account…/);
    assert.match(document.body.textContent, /Checking your session/);
  }
});

test('inline loading announces pending work without a visible bar, spinner or block', () => {
  const document = render(LoadingScreen, { variant: 'inline', message: 'Loading notifications…', submessage: 'Checking updates' });
  const status = document.querySelector('[role="status"]');
  assert.ok(status.classList.contains('sr-only'));
  assert.match(status.textContent, /Loading notifications… Checking updates/);
  assert.equal(document.querySelectorAll('.loading-line, .loading-state, .loading-bone, svg').length, 0);
});

test('profile loading keeps static copy and disables controls until the data arrives', () => {
  const document = render(ProfileSkeleton);
  assert.match(document.querySelector('h1').textContent, /Make ityours\./);
  assert.ok(document.querySelector('.folder-workspace .folder-sheet .folder-profile-grid'));
  assert.match(document.querySelector('[role="status"]').textContent, /Loading your profile/);
  assert.match(document.body.textContent, /Personal information/);
  assert.match(document.body.textContent, /Display name/);
  assert.match(document.body.textContent, /Short bio/);
  assert.equal(document.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [role="tab"]').length, 0);
  assert.equal(document.querySelectorAll('.folder-tabs-track').length, 1);
});

test('pending non-profile tabs do not show a different profile form', () => {
  const document = render(ProfileSkeleton, { tab: 'account' });
  assert.match(document.body.textContent, /Account details/);
  assert.doesNotMatch(document.body.textContent, /Personal information|Display name/);
  assert.ok(document.querySelector('.folder-editorial-row .loading-value'));
});


test('security skeleton never reveals cached device details or enables session actions', () => {
  const client = new QueryClient();
  client.setQueryData(['auth', 'sessions'], [{ id: 'cached-session', current: true, deviceName: 'PRIVATE CACHED DEVICE', userAgent: 'PRIVATE CACHED DEVICE' }]);
  const document = render(ProfileSkeleton, { tab: 'security' }, client);
  assert.ok(document.querySelector('.security-sessions-list[aria-busy="true"]'));
  assert.doesNotMatch(document.body.textContent, /PRIVATE CACHED DEVICE|Sign out all devices/);
  assert.equal(document.querySelectorAll('.security-sessions-count, button:not(:disabled), input:not(:disabled)').length, 0);
  client.clear();
});
