import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { MemoryRouter } = require('react-router-dom');
const compiled = await build({
  stdin: { contents: "export { ClassroomTeacherOverview } from './src/features/classroom/components/ClassroomTeacherOverview.tsx';", resolveDir: process.cwd(), loader: 'tsx' },
  alias: { '@': './src' }, jsx: 'automatic', bundle: true, platform: 'node', format: 'cjs', write: false,
  external: ['react', 'react-dom', 'react-router-dom', 'react/jsx-runtime'], metafile: true,
});
assert.equal(Object.keys(compiled.metafile.inputs).some(path => path.includes('/mock/')), false);
const module = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(module, module.exports, require);
const { ClassroomTeacherOverview } = module.exports;
const classroom = { id: 'actual/class', description: 'Actual course objectives', classCode: 'ACTL1234', joinMode: 'REQUIRE_APPROVAL', status: 'ACTIVE' };
const lesson = { id: 'lesson/1', title: 'Actual draft lesson', status: 'DRAFT', materialCount: 9, attachments: [], completionMode: 'MANUAL' };
const render = props => renderToStaticMarkup(React.createElement(MemoryRouter, {}, React.createElement(ClassroomTeacherOverview, { classroom, lessons: [], onOpenAnnouncements() {}, ...props })));

test('teacher overview renders real statuses, materials, class-scoped actions and partial-page metrics', () => {
  const html = render({ lessons: [lesson], lessonTotal: 25, assignmentsCount: 4, quizzesCount: 0 });
  assert.match(html, /classroom-metrics-strip/);
  assert.match(html, /1 drafts on this page/);
  assert.match(html, /9 materials/);
  assert.match(html, />Draft<\/span>/);
  assert.match(html, /\/teacher\/classrooms\/actual%2Fclass\/lessons\/new/);
  assert.match(html, /\/teacher\/classrooms\/actual%2Fclass\/assignments/);
  assert.match(html, /\/teacher\/classrooms\/actual%2Fclass\/quizzes/);
  assert.doesNotMatch(html, /\/teacher\/review-queue/);
  assert.match(html, /Actual course objectives/);
});

test('missing counts stay unknown, loading and error never masquerade as empty lessons', () => {
  const loading = render({ lessonsPending: true });
  assert.match(loading, /Loading classroom lessons/);
  assert.doesNotMatch(loading, /No lessons created yet/);
  assert.match(loading, /<strong>—<\/strong><span>Assignments/);
  assert.match(loading, /<strong>—<\/strong><span>Quizzes/);
  const error = render({ lessonsError: 'Cannot load actual classroom lessons.' });
  assert.match(error, /Cannot load actual classroom lessons/);
  assert.doesNotMatch(error, /No lessons created yet/);
});

test('archived teacher overview omits new-lesson action and preserves read access', () => {
  const html = render({ classroom: { ...classroom, status: 'ARCHIVED', classCode: null } });
  assert.doesNotMatch(html, /New lesson|Class Code for Students/);
  assert.match(html, /Manage lessons/);
});

test('actual announcement preview uses the shared noticeboard', () => {
  const html = render({ announcementsCount: 30, announcements: [{ id: 'notice1', title: 'Actual pinned notice', content: 'Real notice text', isPinned: true, createdAt: '2026-11-29T00:00:00Z' }] });
  assert.match(html, /Announcements Noticeboard/);
  assert.match(html, /Actual pinned notice/);
  assert.match(html, /Real notice text/);
});
