import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveAdminActivityHref,
  resolveAdminAuditEventHref,
} from '../src/features/dashboard/adminDashboardNavigation.ts';
import { mapStudentDashboard } from '../src/features/dashboard/mapStudentDashboard.ts';

test('student dashboard maps only account-scoped API items and preserves UTC deadlines', () => {
  const source = {
    classrooms: { items: [{ classroomId: 'class-1', name: 'Algorithms' }], totalElements: 1, hasMore: false },
    upcomingAssignments: { items: [{ assignmentId: 'assignment-1', classroomId: 'class-1', classroomName: 'Algorithms', title: 'Sorting', effectiveDueAt: '2026-11-06T01:00:00Z' }], totalElements: 1, hasMore: false },
    upcomingQuizzes: { items: [], totalElements: 0, hasMore: false },
    enrolledCourses: { items: [{ courseId: 'course-1', title: 'Python', completedUnits: 3, totalUnits: 5, progressPercent: 60 }], totalElements: 1, hasMore: false },
    publicPracticeStatistics: { solved: 7 }, streak: { currentStreak: 2, highestStreak: 4 },
    recentNotifications: { items: [{ notificationId: 'note-1', title: 'New assignment', createdAt: '2026-11-05T08:00:00Z', readAt: null }], totalElements: 1, hasMore: false },
  };
  const result = mapStudentDashboard(source);
  assert.equal(result.courses[0].progressPercent, 60);
  assert.equal(result.courses[0].href, undefined);
  assert.equal(result.deadlines[0].dueAt, '2026-11-06T01:00:00Z');
  assert.equal(result.deadlines[0].status, undefined);
  assert.equal(result.classes[0].href, undefined);
  assert.equal(result.practice.totalSolved, 7);
  assert.equal(result.practice.currentStreak, 2);
  assert.equal(result.practice.easy, null);
  assert.equal(result.notifications[0].read, false);
});

test('empty API previews stay empty and zero practice values stay zero', () => {
  const empty = { items: [], totalElements: 0, hasMore: false };
  const result = mapStudentDashboard({ classrooms: empty, upcomingAssignments: empty, upcomingQuizzes: empty, enrolledCourses: empty, recentNotifications: empty, publicPracticeStatistics: { solved: 0 }, streak: { currentStreak: 0, highestStreak: 0 } });
  assert.deepEqual(result.courses, []);
  assert.deepEqual(result.deadlines, []);
  assert.deepEqual(result.classes, []);
  assert.deepEqual(result.notifications, []);
  assert.equal(result.practice.totalSolved, 0);
  assert.equal(result.practice.currentStreak, 0);
});

test('admin activity rows route demo items and normalized source modules', () => {
  const cases = [
    [{ sourceModule: 'classroom', action: 'CLASS_CREATED' }, '/admin/classrooms'],
    [{ sourceModule: 'catalog', action: 'PROBLEM_PUBLISHED' }, '/admin/submissions?tab=problems'],
    [{ sourceModule: 'evaluation', action: 'BATCH_GRADED' }, '/admin/system-logs'],
    [{ sourceModule: '  cLaSsRoOmS  ' }, '/admin/classrooms'],
    [{ sourceModule: 'problem_report', action: 'PROBLEM_UPDATED' }, '/admin/submissions?tab=reports'],
    [{ sourceModule: 'analytics' }, '/admin/reports'],
    [{ sourceModule: 'problems' }, '/admin/submissions?tab=problems'],
    [{ sourceModule: 'courses' }, '/admin/submissions?tab=courses'],
    [{ sourceModule: 'moderation' }, '/admin/submissions?tab=courses'],
    [{ sourceModule: 'auth' }, '/admin/accounts'],
    [{ sourceModule: 'sandbox' }, '/admin/settings'],
    [{ sourceModule: 'system', action: 'SYSTEM_CONFIGURATION_UPDATED' }, '/admin/settings'],
    [{ sourceModule: 'submissions' }, '/admin/system-logs'],
  ];

  for (const [item, href] of cases) {
    assert.equal(resolveAdminActivityHref(item), href, JSON.stringify(item));
  }
});

test('admin activity and audit rows route known actions with specific matches first', () => {
  const cases = [
    ['ACCOUNT_LOCKED', '/admin/accounts'],
    ['SYSTEM_CONFIGURATION_UPDATED', '/admin/settings'],
    ['ADMIN_LOCK', '/admin/accounts'],
    ['COURSE_APPROVED', '/admin/submissions?tab=courses'],
    ['PROBLEM_REPORT_RESOLVED', '/admin/submissions?tab=reports'],
    ['CONTENT_REPORT_DISMISSED', '/admin/submissions?tab=reports'],
    ['  report_reviewed  ', '/admin/submissions?tab=reports'],
    ['EXPORT_GENERATED', '/admin/reports'],
    ['REJUDGE_TRIGGERED', '/admin/system-logs'],
    ['POLICY_UPDATED', '/admin/settings'],
    ['AUTH_LOCKOUT_POLICY_UPDATED', '/admin/settings'],
    ['TRANSFER_CLASS_OWNERSHIP', '/admin/classrooms'],
  ];

  for (const [action, href] of cases) {
    assert.equal(resolveAdminActivityHref({ action }), href, action);
    assert.equal(resolveAdminAuditEventHref({ action }), href, action);
  }
});

test('admin rows use ledger fallbacks for unknown or empty events', () => {
  const action = '  Custom Event & Review  ';

  assert.equal(resolveAdminActivityHref({ sourceModule: 'unknown', action }), '/admin/system-logs');
  assert.equal(resolveAdminActivityHref({ sourceModule: null, action: '  ' }), '/admin/system-logs');
  assert.equal(resolveAdminActivityHref({}), '/admin/system-logs');
  assert.equal(resolveAdminAuditEventHref({ action }), '/admin/security-audit?action=Custom%20Event%20%26%20Review');
  assert.equal(resolveAdminAuditEventHref({ action: '  ' }), '/admin/security-audit');
  assert.equal(resolveAdminAuditEventHref({ action: null }), '/admin/security-audit');
  assert.equal(resolveAdminAuditEventHref({}), '/admin/security-audit');
});
