import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const compiled = await build({
  entryPoints: ['src/features/classroom/components/ClassroomSummaryCard.tsx'],
  bundle: true, platform: 'node', format: 'cjs', write: false,
  external: ['react', 'react-dom'],
  tsconfig: 'tsconfig.app.json',
});
const bundled = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(
  bundled, bundled.exports, createRequire(import.meta.url),
);
const { ClassroomSummaryCard } = bundled.exports;
const record = { id: 'class-1', name: 'Algorithms', description: 'Learn together', status: 'ACTIVE',
  ownerId: 'teacher-1', joinMode: 'AUTO_JOIN', codeLocked: false, classCode: null };
const render = props => renderToStaticMarkup(React.createElement(ClassroomSummaryCard, props));

test('backend summary uses the demo presentation without inventing protected or unavailable metadata', () => {
  const html = render({ classroom: record, currentRole: 'STUDENT', memberCount: null });
  assert.match(html, /classroom-summary-card/);
  assert.match(html, /Algorithms/);
  assert.doesNotMatch(html, /Code:|Copy class code|Instructor|students enrolled/);
});

test('backend summary uses server totals rather than the current roster page', () => {
  const html = render({ classroom: { ...record, classCode: 'ALGO1234' }, currentRole: 'TEACHER',
    memberCount: 42, pendingRequestCount: 7 });
  assert.match(html, />42<\/strong>/);
  assert.match(html, /7 pending join requests/);
  assert.match(html, /Copy class code ALGO1234/);
});

test('demo summary retains its existing member and pending request counts', () => {
  const html = render({ classroom: { ...record, classCode: 'DEMO1234', ownerName: 'Demo Teacher',
    members: [{ studentId: 'student-1', status: 'ACTIVE' }, { studentId: 'student-2', status: 'LEFT' }],
    joinRequests: [{ status: 'PENDING_APPROVAL' }] }, currentRole: 'TEACHER' });
  assert.match(html, /Demo Teacher/);
  assert.match(html, />1<\/strong>/);
  assert.match(html, /1 pending join request/);
});

test('summary banner mounts shared interactive course canvas instead of legacy svg star layers', () => {
  const html = render({ classroom: record, currentRole: 'TEACHER', memberCount: 3 });
  assert.match(html, /<canvas[^>]*dashboard-course-canvas[^>]*aria-hidden="true"/);
  assert.doesNotMatch(html, /classroom-star-layer/);
});
