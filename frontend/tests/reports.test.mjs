import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import {
  buildFallbackExportFilename,
  createDefaultAdminFilters,
  createDefaultTeacherFilters,
  dateOnlyUtc7ToExclusiveEndDate,
  dateOnlyUtc7ToIsoUtcBoundary,
  extractFilenameFromDisposition,
  formatDateOnlyUtc7,
  resolveSystemReportType,
  validateReportDateRange,
} from '../src/features/reports/utils/reportValidation.ts';
import { reportsKeys } from '../src/features/reports/api/reportsKeys.ts';

const require = createRequire(import.meta.url);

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

test('RPT-UNIT-02: UTC+7 date-only boundaries and exclusive end dates convert accurately', () => {
  assert.equal(
    dateOnlyUtc7ToIsoUtcBoundary('2026-10-25', 'start'),
    '2026-10-24T17:00:00.000Z',
  );
  assert.equal(
    dateOnlyUtc7ToIsoUtcBoundary('2026-10-25', 'end'),
    '2026-10-25T16:59:59.999Z',
  );
  assert.equal(dateOnlyUtc7ToExclusiveEndDate('2026-12-04'), '2026-12-05');
  assert.equal(dateOnlyUtc7ToExclusiveEndDate('2026-12-31'), '2027-01-01');

  const utcMidnight = new Date('2026-10-25T17:30:00.000Z'); // 2026-10-26 00:30 UTC+7
  assert.equal(formatDateOnlyUtc7(utcMidnight), '2026-10-26');

  assert.equal(resolveSystemReportType('USERS'), 'USERS');
  assert.equal(resolveSystemReportType('CLASSROOMS'), 'CLASSROOMS');
  assert.equal(resolveSystemReportType('CONTENT'), 'CONTENT');
  assert.equal(resolveSystemReportType('JUDGE'), 'JUDGE');
  assert.equal(resolveSystemReportType('CLASSROOM_ENGAGEMENT'), 'CLASSROOMS');
  assert.equal(resolveSystemReportType('PLATFORM_ACTIVITY'), 'JUDGE');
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

test('RPT-UNIT-05: reportsApi wires PR #108 teacher/admin preview & export endpoints and isolates demoMode', async () => {
  const compiled = await build({
    entryPoints: ['src/features/reports/api/reportsApi.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    external: ['axios'],
    alias: { '@': './src' },
  });

  const axios = require('axios');
  const origAdapter = axios.defaults.adapter;
  const origStorage = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

  const seenRequests = [];
  try {
    axios.defaults.adapter = async (config) => {
      seenRequests.push({ url: config.url, params: config.params, responseType: config.responseType });

      if (config.url === '/classrooms/cls-123/reports/analytics') {
        return {
          status: 200,
          statusText: 'OK',
          config,
          headers: { 'x-algolearner-source': 'backend' },
          data: {
            success: true,
            timestamp: '2026-12-06T01:00:00Z',
            data: {
              classroomId: 'cls-123',
              fromInclusive: '2026-12-03T17:00:00Z',
              toExclusive: '2026-12-04T17:00:00Z',
              activeStudentCount: 1,
              trackableItemCount: 4,
              metrics: {
                completedItemCount: 3,
                completionRate: 75,
                submissionCount: 5,
                lateSubmissionCount: 1,
                lateSubmissionRate: 20,
                currentGradePercentage: 88.5,
              },
              students: [
                {
                  studentId: 'stu-1',
                  username: 'alice',
                  fullName: 'Alice Nguyen',
                  metrics: {
                    completedItemCount: 3,
                    completionRate: 75,
                    submissionCount: 5,
                    lateSubmissionCount: 1,
                    lateSubmissionRate: 20,
                    currentGradePercentage: 88.5,
                  },
                },
              ],
            },
          },
        };
      }

      if (config.url === '/classrooms/cls-123/gradebook/export') {
        return {
          status: 200,
          statusText: 'OK',
          config,
          headers: {
            'x-algolearner-source': 'backend',
            'content-disposition': 'attachment; filename="gradebook-cls-123.xlsx"',
          },
          data: new Blob([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          }),
        };
      }

      if (config.url === '/admin/reports/users') {
        return {
          status: 200,
          statusText: 'OK',
          config,
          headers: { 'x-algolearner-source': 'backend' },
          data: {
            success: true,
            timestamp: '2026-12-06T01:00:00Z',
            data: {
              summary: { matchingRows: 1 },
              metadata: {
                reportType: 'USERS',
                columns: ['role', 'username', 'fullName', 'email', 'status', 'activeViolationCount', 'createdAt'],
                from: '2026-12-03T17:00:00Z',
                to: '2026-12-04T17:00:00Z',
                filters: {},
                sort: 'createdAt,desc',
                timezone: 'Asia/Ho_Chi_Minh',
              },
              items: [
                {
                  role: 'STUDENT',
                  username: 'alice',
                  fullName: 'Alice Nguyen',
                  email: 'alice@example.com',
                  status: 'ACTIVE',
                  activeViolationCount: 0,
                  createdAt: '2026-12-04T02:00:00Z',
                },
              ],
              pagination: { page: 0, size: 20, totalElements: 1, totalPages: 1, isFirst: true, isLast: true },
            },
          },
        };
      }

      if (config.url === '/admin/reports/users/export') {
        return {
          status: 200,
          statusText: 'OK',
          config,
          headers: {
            'x-algolearner-source': 'backend',
            'content-disposition': 'attachment; filename="system-report-users.csv"',
          },
          data: new Blob(['role,username\nSTUDENT,alice\n'], { type: 'text/csv;charset=utf-8' }),
        };
      }

      throw new Error(`Unexpected URL: ${config.url}`);
    };

    const mod = { exports: {} };
    new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(mod, mod.exports, require);
    const { reportsApi } = mod.exports;

    const teacherDataset = await reportsApi.getTeacherReport(
      {
        classroomId: 'cls-123',
        category: 'CLASSROOM_OVERVIEW',
        fromDate: '2026-12-04',
        toDate: '2026-12-04',
        search: '',
        page: 0,
        size: 20,
      },
      { demoMode: false },
    );
    assert.equal(teacherDataset.rows.length, 1);
    assert.equal(teacherDataset.rows[0].cells.username, 'alice');
    assert.deepEqual(seenRequests[0].params, { from: '2026-12-04', to: '2026-12-05' });

    const xssFiltered = await reportsApi.getTeacherReport(
      {
        classroomId: 'cls-123',
        category: 'CLASSROOM_OVERVIEW',
        fromDate: '2026-12-04',
        toDate: '2026-12-04',
        search: "%_'<script>alert(1)</script>",
        page: 0,
        size: 20,
      },
      { demoMode: false },
    );
    assert.equal(xssFiltered.rows.length, 0);

    const teacherExport = await reportsApi.exportTeacherReport(
      {
        classroomId: 'cls-123',
        category: 'CLASSROOM_OVERVIEW',
        fromDate: '2026-12-04',
        toDate: '2026-12-04',
        search: 'alice',
        page: 0,
        size: 20,
      },
      'xlsx',
      { demoMode: false },
    );
    assert.equal(teacherExport.filename, 'gradebook-cls-123.xlsx');
    assert.deepEqual(seenRequests[2].params, { format: 'xlsx', search: 'alice' });

    const adminDataset = await reportsApi.getAdminReport(
      {
        category: 'USERS',
        fromDate: '2026-12-04',
        toDate: '2026-12-04',
        search: '',
        page: 0,
        size: 20,
      },
      { demoMode: false },
    );
    assert.equal(adminDataset.totalElements, 1);
    assert.equal(adminDataset.rows[0].cells.email, 'alice@example.com');
    assert.deepEqual(seenRequests[3].params, { from: '2026-12-04', to: '2026-12-05', page: 0, size: 20 });

    const adminExport = await reportsApi.exportAdminReport(
      {
        category: 'USERS',
        fromDate: '2026-12-04',
        toDate: '2026-12-04',
        page: 0,
        size: 20,
      },
      'csv',
      { demoMode: false },
    );
    assert.equal(adminExport.filename, 'system-report-users.csv');
    assert.deepEqual(seenRequests[4].params, { format: 'csv', from: '2026-12-04', to: '2026-12-05' });

    const countBeforeDemo = seenRequests.length;
    const demoDataset = await reportsApi.getAdminReport(
      { category: 'USERS', fromDate: '2026-12-04', toDate: '2026-12-04', page: 0, size: 20 },
      { demoMode: true },
    );
    assert.equal(seenRequests.length, countBeforeDemo, 'demoMode must not hit network');
    assert.ok(demoDataset.rows.length > 0);
  } finally {
    axios.defaults.adapter = origAdapter;
    globalThis.localStorage = origStorage;
  }
});
