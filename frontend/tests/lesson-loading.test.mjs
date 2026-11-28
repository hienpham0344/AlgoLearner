import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { JSDOM } from 'jsdom';

const compiled = await build({
  entryPoints: ['src/features/classroom/lessons/components/LessonLoading.tsx'],
  bundle: true, platform: 'node', format: 'cjs', write: false,
  external: ['react', 'react-dom', 'react-router-dom'],
  tsconfig: 'tsconfig.app.json',
});
const bundled = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(bundled, bundled.exports, createRequire(import.meta.url));
const { LessonListRow, LessonListRowSkeleton, LessonDetailSkeleton, LessonReadingPanel } = bundled.exports;
const render = (Component, props) => new JSDOM(renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(Component, props)))).window.document;

test('curriculum placeholders use the same row slots as the lessons they replace without fake navigation', () => {
  const pending = render(LessonListRowSkeleton, { role: 'TEACHER' });
  const ready = render(LessonListRow, { href: 'lesson-1', number: '01', metadata: 'Published', title: 'Recursion', description: 'Read lesson', updated: 'Today', action: 'Manage' });
  for (const selector of ['.lesson-number', '.lesson-list-copy', '.lesson-item-meta', '.lesson-list-copy h3', '.lesson-list-copy p', '.lesson-list-copy small', '.lesson-list-cta']) {
    assert.ok(pending.querySelector(selector), selector);
    assert.ok(ready.querySelector(selector), selector);
  }
  assert.equal(pending.querySelectorAll('a, button').length, 0);
  assert.equal(pending.querySelector('.lesson-list-item').getAttribute('aria-hidden'), 'true');
  assert.equal(ready.querySelector('a').getAttribute('href'), '/lesson-1');
});

test('lesson detail reserves the real reading panel title/content slots and reports loading without percentages', () => {
  const pending = render(LessonDetailSkeleton, { backTo: '/lessons', classroomBase: '/class', classroomName: 'Algorithms' });
  const ready = render(LessonReadingPanel, { metadata: 'Published', title: 'Recursion', children: React.createElement('div', { className: 'lesson-content' }, 'Theory') });
  for (const selector of ['.lesson-reading', '.lesson-section-head', '.lesson-title', '.lesson-content']) {
    assert.ok(pending.querySelector(selector));
    assert.ok(ready.querySelector(selector));
  }
  assert.match(pending.querySelector('[role="status"]').textContent, /Loading lesson content/);
  assert.equal(pending.querySelectorAll('[role="progressbar"], [aria-valuenow]').length, 0);
  assert.match(pending.body.textContent, /All lessons/);
  assert.ok(pending.querySelector('.lesson-console-head .lesson-console-badge'));
  assert.ok(pending.querySelector('.lesson-console-head .lesson-ring svg[width="52"]'));
});
