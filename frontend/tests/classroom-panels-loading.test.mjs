import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { JSDOM } from 'jsdom';

const compiled = await build({
  stdin: { contents: `
    export { ClassroomMembersList } from './src/features/classroom/components/ClassroomMembersList';
    export { ClassroomInvitationsPanel } from './src/features/classroom/components/ClassroomInvitationsPanel';
    export { ClassroomJoinRequestsPanel } from './src/features/classroom/components/ClassroomJoinRequestsPanel';
    export { ClassroomSummaryCard } from './src/features/classroom/components/ClassroomSummaryCard';
    export { ClassroomAnnouncementPreview } from './src/features/classroom/components/ClassroomAnnouncementPreview';
    export { AnnouncementCardSkeleton } from './src/features/classroom/components/AnnouncementCard';
  `, resolveDir: process.cwd(), loader: 'tsx' },
  alias: { '@': './src' }, jsx: 'automatic', bundle: true, platform: 'node', format: 'cjs', write: false,
  external: ['react', 'react-dom', 'react-router-dom', 'react/jsx-runtime'],
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url));
const render = (name, props) => new JSDOM(renderToStaticMarkup(React.createElement(MemoryRouter, {}, React.createElement(mod.exports[name], props)))).window.document;
const common = { loading: true, isOwnerOrAdmin: true, isArchived: false };

test('pending people panels keep real headers and controls while reserving ledger rows', () => {
  const members = render('ClassroomMembersList', { ...common, members: [], onOpenDirectAddModal() {} });
  assert.ok(members.querySelector('input[placeholder="Search students..."]'));
  assert.equal(members.querySelectorAll('.classroom-ledger-row').length, 3);
  assert.equal(members.querySelectorAll('.classroom-empty-state').length, 0);
  for (const [name, key, heading] of [
    ['ClassroomInvitationsPanel', 'invitations', 'Class Invitations'],
    ['ClassroomJoinRequestsPanel', 'requests', 'Pending Join Requests'],
  ]) {
    const doc = render(name, { ...common, [key]: [] });
    assert.match(doc.querySelector('h3').textContent, new RegExp(heading));
    assert.equal(doc.querySelectorAll('.classroom-ledger-row').length, 3);
    assert.equal(doc.querySelectorAll('.classroom-empty-state').length, 0);
    assert.match(doc.querySelector('[role="status"]').textContent, /Loading/);
  }
});

test('summary and announcements reserve the same named data slots without fabricated records', () => {
  const summary = render('ClassroomSummaryCard', { currentRole: 'TEACHER', loading: true });
  assert.ok(summary.querySelector('.classroom-summary-card #classroom-title .loading-bone'));
  assert.match(summary.body.textContent, /Instructor/);
  assert.doesNotMatch(summary.body.textContent, /Approval Required|Auto Join/);
  const notice = render('ClassroomAnnouncementPreview', { loading: true, announcements: [], onViewAll() {} });
  assert.match(notice.querySelector('h2').textContent, /Announcements Noticeboard/);
  assert.equal(notice.querySelectorAll('button:disabled').length, 2);
  assert.doesNotMatch(notice.body.textContent, /No announcements published/);
  const card = render('AnnouncementCardSkeleton');
  assert.ok(card.querySelector('.announcement-card .announcement-content'));
});

test('classroom summary keeps the member count slot until the independently fetched roster arrives', () => {
  const classroom = { name: 'Algorithms', description: '', status: 'ACTIVE', joinMode: 'AUTO_JOIN', codeLocked: false };
  const pending = render('ClassroomSummaryCard', { classroom, currentRole: 'TEACHER', memberCount: null, memberCountLoading: true });
  const ready = render('ClassroomSummaryCard', { classroom, currentRole: 'TEACHER', memberCount: 12 });
  assert.match(pending.body.textContent, /students enrolled/);
  assert.ok(pending.querySelector('[aria-busy="true"] .loading-bone'));
  assert.match(ready.body.textContent, /12 students enrolled/);
});
