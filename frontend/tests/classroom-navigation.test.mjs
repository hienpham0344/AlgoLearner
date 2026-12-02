import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const compiled = await build({
  stdin: { contents: "export * from './src/features/classroom/navigation/classroomNavigation.ts';", resolveDir: process.cwd(), loader: 'ts' },
  alias: { '@': './src' }, bundle: true, platform: 'node', format: 'cjs', write: false,
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url));
const { classroomHref, resolveClassroomSection, normalizeClassroomSearch } = mod.exports;
const roles = ['TEACHER', 'STUDENT', 'ADMIN'];
const sections = ['overview', 'lessons', 'assignments', 'quizzes', 'practice', 'announcements', 'members', 'classmates', 'settings', 'security'];

test('classroomHref canonicalizes every role and section', () => {
  for (const role of roles) for (const section of sections) {
    const href = classroomHref({ role, classId: 'class id/1', section });
    const canonical = role === 'TEACHER' && section === 'security' ? 'settings' : role === 'ADMIN' && section === 'settings' ? 'security' : section;
    const path = `/${role.toLowerCase()}/classrooms/class%20id%2F1`;
    assert.equal(href, ['lessons', 'assignments', 'quizzes', 'practice'].includes(canonical) ? `${path}/${canonical}` : `${path}${canonical === 'overview' ? '' : `?tab=${canonical}`}`);
  }
});

test('classroomHref preserves preview only for teachers and announcement id only for announcements', () => {
  for (const role of roles) {
    const preview = classroomHref({ role, classId: 'c1', section: 'overview', search: '?preview=student&x=1&announcementId=a', announcementId: 'new id' });
    assert.equal(new URLSearchParams(preview.split('?')[1]).get('preview'), role === 'TEACHER' ? 'student' : null);
    assert.equal(new URLSearchParams(preview.split('?')[1]).has('announcementId'), false);
    const announcement = classroomHref({ role, classId: 'c1', section: 'announcements', announcementId: 'new id' });
    assert.equal(new URLSearchParams(announcement.split('?')[1]).get('announcementId'), 'new id');
  }
});

test('legacy tabs resolve and normalize to canonical sections', () => {
  for (const tab of ['lessons', 'assignments', 'quizzes', 'practice']) {
    assert.equal(resolveClassroomSection({ pathname: '/student/classrooms/c1', search: `?tab=${tab}`, role: 'STUDENT' }), tab);
    const params = normalizeClassroomSearch({ pathname: '/student/classrooms/c1', search: `?tab=${tab}`, role: 'STUDENT' });
    assert.equal(params.has('tab'), false);
  }
  assert.equal(resolveClassroomSection({ pathname: '/student/classrooms/c1/practice', search: '', role: 'STUDENT' }), 'practice');
  assert.equal(resolveClassroomSection({ pathname: '/teacher/classrooms/c1/practice', search: '?preview=student', role: 'TEACHER' }), 'practice');
  for (const tab of ['code', 'security']) assert.equal(resolveClassroomSection({ pathname: '/teacher/classrooms/c1', search: `?tab=${tab}`, role: 'TEACHER' }), 'settings');
  assert.equal(resolveClassroomSection({ pathname: '/student/classrooms/c1/lessons', search: '?tab=assignments', role: 'STUDENT' }), 'lessons');
});

test('analytics tab canonicalizes cleanly for ADMIN and falls back to overview for STUDENT and TEACHER', () => {
  assert.equal(
    resolveClassroomSection({ pathname: '/admin/classrooms/c1', search: '?tab=analytics', role: 'ADMIN' }),
    'analytics',
  );
  const adminParams = normalizeClassroomSearch({ pathname: '/admin/classrooms/c1', search: '?tab=analytics', role: 'ADMIN' });
  assert.equal(adminParams.get('tab'), 'analytics');
  assert.equal(
    classroomHref({ role: 'ADMIN', classId: 'c1', section: 'analytics' }),
    '/admin/classrooms/c1?tab=analytics',
  );

  for (const role of ['STUDENT', 'TEACHER']) {
    const pathname = `/${role.toLowerCase()}/classrooms/c1`;
    assert.equal(
      resolveClassroomSection({ pathname, search: '?tab=analytics', role }),
      'overview',
    );
    const params = normalizeClassroomSearch({ pathname, search: '?tab=analytics', role });
    assert.equal(params.has('tab'), false);
    assert.equal(
      classroomHref({ role, classId: 'c1', section: 'analytics' }),
      pathname,
    );
  }
});

test('inspect belongs to Admin and the section alias canonicalizes without dropping other parameters', () => {
  const pathname = '/admin/classrooms/c1';
  const role = 'ADMIN';
  assert.equal(classroomHref({ role, classId: 'c1', section: 'inspect' }), pathname + '?tab=inspect');
  for (const search of ['?tab=inspect', '?section=Inspect']) {
    assert.equal(resolveClassroomSection({ pathname, search, role }), 'inspect');
    assert.equal(normalizeClassroomSearch({ pathname, search, role }).toString(), 'tab=inspect');
  }
  assert.equal(normalizeClassroomSearch({ pathname, search: '?section=members&tab=inspect&x=1', role }).toString(), 'x=1&tab=inspect');
  for (const otherRole of ['TEACHER', 'STUDENT']) {
    const path = `/${otherRole.toLowerCase()}/classrooms/c1`;
    assert.equal(resolveClassroomSection({ pathname: path, search: '?section=inspect', role: otherRole }), 'overview');
    assert.equal(classroomHref({ role: otherRole, classId: 'c1', section: 'inspect' }), path);
  }
});
