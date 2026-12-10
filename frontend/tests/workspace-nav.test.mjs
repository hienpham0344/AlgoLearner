import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const navPath = new URL('../src/components/layout/workspaceNav.ts', import.meta.url);
const source = await readFile(navPath, 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext },
});
const { getWorkspaceNavItems } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

test('workspace nav labels and hrefs are unique for every role', () => {
  for (const role of ['STUDENT', 'TEACHER', 'ADMIN']) {
    const items = getWorkspaceNavItems(role, '/dashboard');
    assert.equal(new Set(items.map(item => item.label)).size, items.length, `${role} labels`);
    assert.equal(new Set(items.map(item => item.href)).size, items.length, `${role} hrefs`);
  }
});

test('student taskbar excludes Class lessons, Notifications and Profile and keeps Public courses inside workspace', () => {
  const onDashboard = getWorkspaceNavItems('STUDENT', '/dashboard');
  const dashboardMap = Object.fromEntries(onDashboard.map((item) => [item.label, item]));

  assert.equal('Class lessons' in dashboardMap, false);
  assert.equal('Notifications' in dashboardMap, false);
  assert.equal('My profile' in dashboardMap, false);
  assert.equal(dashboardMap['Dashboard'].isCurrent, true);
  assert.equal(dashboardMap['My classes'].href, '/student/classrooms');
  assert.equal(dashboardMap['Public courses'].href, '/student/courses');
  assert.equal(dashboardMap['Coding practice'].href, '/practice');

  const onClassroomLessons = getWorkspaceNavItems('STUDENT', '/student/classrooms/cls-algo-2026/lessons');
  const lessonsMap = Object.fromEntries(onClassroomLessons.map((item) => [item.label, item]));
  assert.equal(lessonsMap['My classes'].isCurrent, true);

  const onClassroomPractice = getWorkspaceNavItems('STUDENT', '/student/classrooms/cls-algo-2026/practice');
  const practiceMap = Object.fromEntries(onClassroomPractice.map((item) => [item.label, item]));
  assert.equal(practiceMap['My classes'].isCurrent, true);
  assert.equal(practiceMap['Coding practice'].isCurrent, false);
});

test('teacher taskbar exposes public practice and proposals while admin keeps its separate workspace', () => {
  const teacherLessons = getWorkspaceNavItems('TEACHER', '/teacher/classrooms/cls-algo-2026/lessons');
  assert.equal(teacherLessons.some((item) => /class lessons|notification|profile/i.test(item.label)), false);
  const teacherMap = Object.fromEntries(teacherLessons.map((item) => [item.label, item]));
  assert.equal(teacherMap['My classes'].isCurrent, true);
  assert.equal(teacherMap['Coding practice'].href, '/practice?scope=public');
  assert.equal(teacherMap['Problem proposals'].href, '/teacher/problems');

  const adminClassrooms = getWorkspaceNavItems('ADMIN', '/admin/classrooms');
  assert.equal(adminClassrooms.some((item) => /practice|notification|profile|security$/i.test(item.label)), false);
  const adminMap = Object.fromEntries(adminClassrooms.map((item) => [item.label, item]));
  assert.equal(adminMap['Classrooms'].isCurrent, true);
});


test('teacher Assessments navigation is canonical and active for both hub routes', () => {
  for (const path of ['/teacher/assessments', '/teacher/assignments', '/dashboard']) {
    const items = getWorkspaceNavItems('TEACHER', path);
    const assessments = items.find(item => item.label === 'Assessments');
    assert.ok(assessments);
    assert.equal(assessments.href, '/teacher/assessments');
    assert.equal(assessments.isCurrent, path !== '/dashboard');
    assert.equal(items.some(item => item.label === 'Assignments'), false);
  }
});

test('admin taskbar exposes the exact 7 SRS-aligned items and active states', () => {
  const expected = [
    { label: 'Dashboard', href: '/dashboard', iconKey: 'dashboard' },
    { label: 'Accounts', href: '/admin/accounts', iconKey: 'accounts' },
    { label: 'Classrooms', href: '/admin/classrooms', iconKey: 'classes' },
    { label: 'Content & Reviews', href: '/admin/submissions', iconKey: 'submissions' },
    { label: 'Reports & Export', href: '/admin/reports', iconKey: 'reports' },
    { label: 'Audit Log', href: '/admin/security-audit', iconKey: 'audit' },
    { label: 'System Config', href: '/admin/settings', iconKey: 'settings' },
  ];

  const routeActivePairs = [
    ['/dashboard', 'Dashboard'],
    ['/admin/accounts', 'Accounts'],
    ['/admin/classrooms', 'Classrooms'],
    ['/admin/classrooms/cls-algo-2026', 'Classrooms'],
    ['/admin/submissions', 'Content & Reviews'],
    ['/admin/content', 'Content & Reviews'],
    ['/admin/courses', 'Content & Reviews'],
    ['/admin/courses/reviews/revision-1', 'Content & Reviews'],
    ['/admin/reports', 'Reports & Export'],
    ['/admin/reports/system', 'Reports & Export'],
    ['/admin/security-audit', 'Audit Log'],
    ['/admin/system-logs', 'Audit Log'],
    ['/admin/settings', 'System Config'],
  ];

  for (const [pathname, expectedActiveLabel] of routeActivePairs) {
    const items = getWorkspaceNavItems('ADMIN', pathname);
    assert.equal(items.length, 7, `expected 7 admin nav items for ${pathname}`);
    assert.deepEqual(
      items.map(({ label, href, iconKey }) => ({ label, href, iconKey })),
      expected,
    );
    const activeItems = items.filter((item) => item.isCurrent);
    assert.deepEqual(
      activeItems.map((item) => item.label),
      [expectedActiveLabel],
      `expected only "${expectedActiveLabel}" active on ${pathname}`,
    );
  }
});

test('teacher Problem proposals navigation marks only the proposals section current', () => {
  const routeActivePairs = [
    ['/teacher/problems', true],
    ['/teacher/problems/draft-1/edit', true],
    ['/teacher/problems-extra', false],
    ['/teacher/public-problems', true],
    ['/teacher/public-problems/proposal-1', true],
    ['/teacher/public-problems-extra', false],
    ['/dashboard', false],
  ];

  for (const [path, active] of routeActivePairs) {
    const items = getWorkspaceNavItems('TEACHER', path);
    assert.deepEqual(items.filter(item => item.label === 'Problem proposals'), [
      { label: 'Problem proposals', href: '/teacher/problems', iconKey: 'practice', isCurrent: active },
    ], path);
    if (active) {
      assert.deepEqual(items.filter(item => item.isCurrent).map(item => item.label), ['Problem proposals'], path);
    }
  }
  assert.equal(getWorkspaceNavItems('STUDENT', '/teacher/problems').some(item => item.label === 'Problem proposals'), false);
});
