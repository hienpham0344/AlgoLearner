import test from 'node:test';
import assert from 'node:assert/strict';

import { courseKeys } from '../src/features/course/courseKeys.ts';
import {
  formatDurationMinutes,
  formatTimerSeconds,
  formatUtcToVn,
  getCourseErrorMessage,
  isSafeHttpsUrl,
} from '../src/features/course/utils/courseFormatters.ts';

test('courseKeys isolates catalog, detail, lesson, quiz, teacher, and admin caches', () => {
  const c1 = courseKeys.catalog({ q: 'dp', level: 'BEGINNER' });
  const c2 = courseKeys.catalog({ q: 'graph', level: 'ADVANCED' });
  assert.notDeepEqual(c1, c2);
  assert.deepEqual(courseKeys.lesson('c1', 'l1'), ['courses', 'detail', 'c1', 'lessons', 'l1']);
  assert.deepEqual(courseKeys.quizStatus('c1', 'q1'), ['courses', 'detail', 'c1', 'quizzes', 'q1']);
  assert.deepEqual(courseKeys.adminReviews('PENDING_REVIEW'), ['courses', 'admin', 'reviews', 'PENDING_REVIEW']);
});

test('courseFormatters formats UTC timestamps to Asia/Ho_Chi_Minh (UTC+7)', () => {
  const formatted = formatUtcToVn('2026-10-25T14:30:00Z');
  assert.ok(formatted.includes('21:30'), `Expected 21:30 in ${formatted}`);
  assert.ok(formatted.includes('(UTC+7)'), `Expected (UTC+7) in ${formatted}`);
  assert.equal(formatUtcToVn(null), '—');
});

test('courseFormatters formats duration, timer, and validates HTTPS image URLs', () => {
  assert.equal(formatDurationMinutes(45), '45 min');
  assert.equal(formatDurationMinutes(90), '1h 30m');
  assert.equal(formatTimerSeconds(65), '01:05');
  assert.equal(formatTimerSeconds(3661), '01:01:01');
  assert.equal(isSafeHttpsUrl('https://example.com/diagram.png'), true);
  assert.equal(isSafeHttpsUrl('http://example.com/diagram.png'), false);
  assert.equal(isSafeHttpsUrl('javascript:alert(1)'), false);
});

test('getCourseErrorMessage maps official 4.11 business error codes', () => {
  assert.match(getCourseErrorMessage('COURSE_ALREADY_STARTED', 'fallback'), /cannot unenroll/i);
  assert.match(getCourseErrorMessage('QUIZ_ATTEMPTS_EXHAUSTED', 'fallback'), /used all allowed attempts/i);
  assert.match(getCourseErrorMessage('QUIZ_TIME_EXPIRED', 'fallback'), /time limit has expired/i);
  assert.equal(getCourseErrorMessage('UNKNOWN_CODE', 'fallback'), 'fallback');
});
