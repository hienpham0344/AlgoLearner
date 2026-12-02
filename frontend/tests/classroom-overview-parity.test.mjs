import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const compiled = await build({
  stdin: { contents: `export * from './src/features/classroom/components/ClassroomAnnouncementPreview'; export * from './src/features/classroom/components/ClassroomPolicyOverview';`, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
  alias: { '@': './src' }, loader: { '.css': 'empty' },
  external: ['react', 'react-dom', 'react/jsx-runtime'],
});
const module = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(module, module.exports, require);
const { ClassroomAnnouncementPreview, ClassroomPolicyOverview } = module.exports;
const render = (component, props) => renderToStaticMarkup(React.createElement(component, props));

test('student noticeboard shows actual total, pinned state and Vietnam date', () => {
  const html = render(ClassroomAnnouncementPreview, { mode: 'student', totalCount: 21,
    onViewAll() {}, announcements: [{ id: 'a1', title: 'Class notice', content: '<script>unsafe</script>',
      isPinned: true, createdAt: '2026-12-01T18:00:00Z' }] });
  assert.match(html, /Instructor Announcements/);
  assert.match(html, /View All \(21\)/);
  assert.match(html, /Pinned Notice/);
  assert.match(html, /Dec 2, 2026/);
  assert.doesNotMatch(html, /<script>/);
});

test('noticeboard preserves real loading and failure instead of showing an empty demo', () => {
  const common = { announcements: [], mode: 'student', onViewAll() {} };
  assert.match(render(ClassroomAnnouncementPreview, { ...common, loading: true }), /role="status"/);
  const failed = render(ClassroomAnnouncementPreview, { ...common, error: 'Access denied' });
  assert.match(failed, /Access denied/);
  assert.doesNotMatch(failed, /No announcements/);
  assert.equal(render(ClassroomAnnouncementPreview, common), '');
});

test('API policy preview never infers deletion eligibility from an active-only roster', () => {
  const html = render(ClassroomPolicyOverview, {});
  assert.match(html, /Classroom Policy &amp; Access Overview/);
  assert.match(html, /server checks retained student history/);
  assert.doesNotMatch(html, /eligible for deletion|Current member count: 0/);
  assert.match(render(ClassroomPolicyOverview, { historicalMemberCount: 7, canHardDelete: false }), /Current member count: 7/);
});
