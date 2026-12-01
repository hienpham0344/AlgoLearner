import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const compiled = await build({
  entryPoints: ['src/features/classroom/components/BackendClassroomListView.tsx'],
  jsx: 'automatic', alias: { '@': './src' }, bundle: true, platform: 'node', format: 'cjs', write: false,
  external: ['react', 'react-dom', 'react-router-dom', 'axios', 'react/jsx-runtime'], loader: { '.css': 'empty' },
  define: { 'import.meta.env.DEV': 'true' },
});
const bundled = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(
  bundled, bundled.exports, createRequire(import.meta.url),
);
const { BackendClassroomListView } = bundled.exports;
const record = { id: 'real-1', name: 'Algorithms', description: 'Weekly algorithms', status: 'ACTIVE',
  classCode: 'REAL1234', codeLocked: false, joiningOpen: true, joinMode: 'AUTO_JOIN', ownerId: 'teacher-1' };
const props = { role: 'TEACHER', base: '/teacher/classrooms', pending: false, error: '', notice: '',
  listIsError: false, pageNumber: 0, notificationPage: 0, notificationsPending: false,
  notificationsIsError: false, onClearFeedback() {} };
const render = extra => new JSDOM(renderToStaticMarkup(React.createElement(MemoryRouter, {},
  React.createElement(BackendClassroomListView, { ...props, ...extra }),
))).window.document;

test('pending classroom data keeps the real header, statistics, toolbar and card grid in order', () => {
  const loading = render({ listPending: true });
  const ready = render({ listPending: false, listData: { items: [record], pagination: { totalElements: 1, totalPages: 1 } } });
  for (const selector of ['.classroom-stats-grid', '.classroom-toolbar', '#classroom-page-filter-note', '.classroom-card-grid']) {
    assert.ok(loading.querySelector(selector), `Pending list must render ${selector}`);
    assert.ok(ready.querySelector(selector), `Ready list must render ${selector}`);
  }
  assert.deepEqual([...loading.querySelectorAll('.classroom-stats-grid .text-2xl .sr-only')].map(node => node.textContent.trim()), [
    'Loading all classrooms…', 'Loading active classes…', 'Loading archived classes…',
  ]);
  assert.equal(loading.querySelectorAll('.classroom-card-grid .classroom-card').length, 3);
  assert.equal(loading.querySelectorAll('.classroom-card-grid a, .classroom-card-grid button').length, 0);
  assert.equal(loading.querySelectorAll('.loading-skeleton-row').length, 0);
  assert.equal(loading.querySelector('[role="status"] > .sr-only').textContent.trim(), 'Loading classrooms…');
  assert.ok(loading.querySelector('.classroom-toolbar input[aria-label="Search classrooms"]'));
  assert.match(loading.querySelector('#classroom-page-filter-note').textContent, /Search and status filters apply/);
  for (const selector of ['.classroom-card-header', '.classroom-card-title', '.classroom-card-desc', '.classroom-card-foot']) {
    assert.equal(loading.querySelector(selector).parentElement.className, ready.querySelector(selector).parentElement.className);
  }
});

test('fetching a new response retains existing cards instead of hiding them behind placeholders', () => {
  const document = render({ listPending: true, listData: { items: [record], pagination: { totalElements: 1, totalPages: 1 } } });
  assert.match(document.querySelector('.classroom-card-title').textContent, /Algorithms/);
  assert.equal(document.querySelectorAll('.classroom-card[aria-hidden="true"]').length, 0);
});
