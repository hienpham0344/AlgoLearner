import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFallbackExportFilename,
  createDefaultAdminFilters,
  createDefaultTeacherFilters,
  dateOnlyUtc7ToIsoUtcBoundary,
  extractFilenameFromDisposition,
  formatDateOnlyUtc7,
  validateReportDateRange,
} from '../src/features/reports/utils/reportValidation.ts';
import { reportsKeys } from '../src/features/reports/api/reportsKeys.ts';

test('RPT-UNIT-01: validateReportDateRange enforces ordering, format, and 366-day max', () => {
  assert.equal(
    validateReportDateRange({ fromDate: '2026-10-01', toDate: '2026-10-31' }).valid,
    true,
  );

  const inverted = validateReportDateRange({ fromDate: '2026-11-01', toDate: '2026-10-31' });
  assert.equal(inverted.valid, false);
  assert.match(inverted.errors.range ?? '', /after end date/i);

  const tooLong = validateReportDateRange({ fromDate: '2025-01-01', toDate: '2026-12-31' });
  assert.equal(tooLong.valid, false);
  assert.match(tooLong.errors.range ?? '', /366 days/i);

  const badFormat = validateReportDateRange({ fromDate: '2026/10/01', toDate: '2026-10-31' });
  assert.equal(badFormat.valid, false);
  assert.ok(badFormat.errors.fromDate);
});

test('RPT-UNIT-02: UTC+7 date-only boundaries convert to exact ISO-8601 UTC instants', () => {
  assert.equal(
    dateOnlyUtc7ToIsoUtcBoundary('2026-10-25', 'start'),
    '2026-10-24T17:00:00.000Z',
  );
  assert.equal(
    dateOnlyUtc7ToIsoUtcBoundary('2026-10-25', 'end'),
    '2026-10-25T16:59:59.999Z',
  );

  const utcMidnight = new Date('2026-10-25T17:30:00.000Z'); // 2026-10-26 00:30 UTC+7
  assert.equal(formatDateOnlyUtc7(utcMidnight), '2026-10-26');
});

test('RPT-UNIT-03: reportsKeys isolates cache by userId, role, classroomId, and filters', () => {
  const f1 = createDefaultTeacherFilters('cls-1', new Date('2026-10-25T10:00:00Z'));
  const f2 = createDefaultTeacherFilters('cls-2', new Date('2026-10-25T10:00:00Z'));
  const a1 = createDefaultAdminFilters(new Date('2026-10-25T10:00:00Z'));

  const kUser1 = reportsKeys.teacherReport('teacher-1', f1);
  const kUser2 = reportsKeys.teacherReport('teacher-2', f1);
  const kClass2 = reportsKeys.teacherReport('teacher-1', f2);
  const kAdmin = reportsKeys.adminReport('admin-1', a1);

  assert.notDeepEqual(kUser1, kUser2);
  assert.notDeepEqual(kUser1, kClass2);
  assert.notDeepEqual(kUser1, kAdmin);
});

test('RPT-UNIT-04: export filename extraction and fallback naming handle UTF-8 and plain headers', () => {
  assert.equal(
    extractFilenameFromDisposition(
      "attachment; filename*=UTF-8''classroom-report%202026.xlsx",
      'fallback.xlsx',
    ),
    'classroom-report 2026.xlsx',
  );
  assert.equal(
    extractFilenameFromDisposition('attachment; filename="report.csv"', 'fallback.csv'),
    'report.csv',
  );
  assert.equal(extractFilenameFromDisposition(undefined, 'fallback.csv'), 'fallback.csv');

  assert.equal(
    buildFallbackExportFilename('teacher', 'QUIZ_PERFORMANCE', 'csv', {
      fromDate: '2026-10-01',
      toDate: '2026-10-31',
    }),
    'teacher-quiz_performance-2026-10-01-to-2026-10-31.csv',
  );
});
