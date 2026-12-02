import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { MemoryRouter } = require('react-router-dom');
async function loadViews() {
  const compiled = await build({
    stdin: { contents: `export { ClassroomCardView } from './src/features/classroom/components/ClassroomCardView.tsx'; export { BackendClassroomListView } from './src/features/classroom/components/BackendClassroomListView.tsx'; export { BackendCreateClassroomModal } from './src/features/classroom/components/BackendCreateClassroomModal.tsx';`, resolveDir: process.cwd(), loader: 'tsx' },
    jsx: 'automatic', alias: { '@': './src' }, bundle: true, platform: 'node', format: 'cjs', write: false,
    external: ['react', 'react-dom', 'react-router-dom', 'axios', 'react/jsx-runtime'], loader: { '.css': 'empty' }, metafile: true, define: { 'import.meta.env.DEV': 'true' },
  });
  assert.equal(Object.keys(compiled.metafile.inputs).some(path => path.includes('/mock/')), false, 'Backend card must not load prototype stores');
  const module = { exports: {} };
  new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(module, module.exports, require);
  return module.exports;
}
const classroom = { id: 'real-1', name: 'Real algorithms', description: null, status: 'ACTIVE', classCode: 'REAL1234', codeLocked: false, joiningOpen: true, joinMode: 'AUTO_JOIN', ownerId: 'real-owner', codeExpiresAt: null, createdAt: '2026-11-29T00:00:00Z', updatedAt: '2026-11-29T00:00:00Z' };
const render = element => renderToStaticMarkup(React.createElement(MemoryRouter, {}, element));
test('real classroom cards omit metadata absent from the API', async () => {
  const { ClassroomCardView } = await loadViews();
  const html = render(React.createElement(ClassroomCardView, { classroom, destinationUrl: '/teacher/classrooms/real-1', showClassCode: true }));
  assert.match(html, /classroom-card group/);
  assert.match(html, /Real algorithms/);
  assert.doesNotMatch(html, /0 students|0 lessons|Instructor:|Enrolled/);
  assert.match(html, /href="\/teacher\/classrooms\/real-1"/);
});
test('shared cards display only supplied roster and lesson summaries', async () => {
  const { ClassroomCardView } = await loadViews();
  const html = render(React.createElement(ClassroomCardView, { classroom, destinationUrl: '/student/classrooms/real-1', ownerName: 'Actual teacher', activeMembersCount: 8, lessonSummary: { totalCount: 5, publishedCount: 4, completedCount: 2 }, isEnrolled: true }));
  assert.match(html, /Actual teacher/);
  assert.match(html, />8<\/strong>/);
  assert.match(html, />5<\/strong>/);
  assert.match(html, /2\/4/);
  assert.doesNotMatch(html, /Copy class code/);
});
for (const role of ['TEACHER', 'STUDENT']) {
  test(`${role} backend list uses shared cards and preserves server pagination`, async () => {
    const { BackendClassroomListView } = await loadViews();
    const html = render(React.createElement(BackendClassroomListView, {
      role, base: `/${role.toLowerCase()}/classrooms`, pending: false, error: '', notice: '',
      listData: { items: [classroom], pagination: { page: 1, size: 20, totalElements: 41, totalPages: 3 } },
      listPending: false, listIsError: false, pageNumber: 1, notificationPage: 0,
      notificationsPending: false, notificationsIsError: false, onClearFeedback() {},
    }));
    assert.match(html, /classroom-card-grid/);
    assert.match(html, /classroom-card group/);
    assert.doesNotMatch(html, /<table/);
    assert.match(html, /Page 2 of 3/);
    assert.match(html, /41/);
    assert.match(html, /this page/);
  });
}

test('ADMIN backend list uses the management table and preserves server pagination', async () => {
  const { BackendClassroomListView } = await loadViews();
  const html = render(React.createElement(BackendClassroomListView, {
    role: 'ADMIN', base: '/admin/classrooms', pending: false, error: '', notice: '',
    listData: { items: [classroom], pagination: { page: 1, size: 20, totalElements: 41, totalPages: 3 } },
    listPending: false, listIsError: false, pageNumber: 1, notificationPage: 0,
    notificationsPending: false, notificationsIsError: false, onClearFeedback() {},
  }));
  assert.match(html, /<table class="admin-table admin-cls-table"/);
  assert.match(html, /Inspect/);
  assert.match(html, /Transfer/);
  assert.match(html, /Archive/);
  assert.match(html, /Page 2 of 3/);
  assert.match(html, /41/);
  assert.match(html, /this page/);
  assert.match(html, /Open classroom for roster/);
  assert.doesNotMatch(html, /classroom-card-grid/);
});

for (const role of ['TEACHER', 'ADMIN']) {
  test(`${role} create dialog keeps real account fields and pending/error states`, async () => {
    const { BackendCreateClassroomModal } = await loadViews();
    const html = render(React.createElement(BackendCreateClassroomModal, { isOpen: true, role, pending: true, error: 'Request rejected', onClose() {}, onSubmit() {} }));
    assert.match(html, /classroom-modal-content/);
    assert.match(html, /<fieldset disabled/);
    assert.match(html, /Request rejected/);
    assert.match(html, /Creating…/);
    assert.equal(html.includes('Teacher account UUID'), role === 'ADMIN');
    assert.doesNotMatch(html, /teacher@example|Demo Teacher/);
  });
}

test('create submit label matches the prototype', async () => {
  const { BackendCreateClassroomModal } = await loadViews();
  const html = render(React.createElement(BackendCreateClassroomModal, { isOpen: true, role: 'TEACHER', pending: false, onClose() {}, onSubmit() {} }));
  assert.match(html, /Create Classroom<\/span>/);
});
