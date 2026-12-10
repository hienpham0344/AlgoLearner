import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const compiled = await build({
  stdin: {
    contents: `
      export * from './src/features/admin/store/adminMockStore.ts';
      export * from './src/features/admin/utils/adminFormatters.ts';
    `,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  alias: { '@': './src' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  external: ['react'],
});

const mod = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(mod, mod.exports, require);

const {
  ADMIN_MOCK_STORAGE_KEY,
  createAdminMockStore,
  formatUtcToVn,
  formatVnDateOnly,
  formatVnTimeShort,
  vnDateToUtcRange,
  sanitizeExportRow,
  buildCsvContent,
  buildExcelSpreadsheetXml,
} = mod.exports;

const UTC_ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

function makeStore(startIso = '2026-11-20T08:00:00.000Z') {
  let tick = 0;
  const baseMs = Date.parse(startIso);
  return createAdminMockStore({
    storage: null,
    now: () => new Date(baseMs + tick++ * 1000),
  });
}

test('confirmViolation is idempotent on requestId and emits structured UTC audit logs', () => {
  const store = makeStore();
  const initialAuditCount = store.getAdminMockSnapshot().auditLogs.length;
  const beforeAccount = store.getAdminMockSnapshot().accounts.find((a) => a.id === 'student-1');
  assert.ok(beforeAccount);
  const initialViolationCount = beforeAccount.violations.length;

  const first = store.confirmViolation('student-1', {
    requestId: 'REQ-IDEMP-001',
    reason: 'Plagiarized submission confirmed by moderator',
  });
  assert.equal(first.ok, true);
  assert.equal(first.data.deduplicated, false);
  assert.equal(first.data.violation.requestId, 'REQ-IDEMP-001');
  assert.equal(first.data.account.violations.length, initialViolationCount + 1);
  assert.equal(store.getAdminMockSnapshot().auditLogs.length, initialAuditCount + 1);

  const auditEntry = store.getAdminMockSnapshot().auditLogs[0];
  assert.equal(auditEntry.action, 'CONFIRM_VIOLATION');
  assert.equal(auditEntry.category, 'ACCOUNT');
  assert.equal(auditEntry.outcome, 'SUCCESS');
  assert.equal(auditEntry.targetId, 'student-1');
  assert.ok(auditEntry.correlationId && auditEntry.correlationId.startsWith('corr-'));
  assert.match(auditEntry.createdAt, UTC_ISO_RE);
  assert.equal(auditEntry.beforeState.violations.length, initialViolationCount);
  assert.equal(auditEntry.afterState.violations.length, initialViolationCount + 1);

  // Repeat with identical requestId must deduplicate without creating a second violation or audit entry
  const duplicate = store.confirmViolation('student-1', {
    requestId: 'REQ-IDEMP-001',
    reason: 'Duplicate retry submission',
  });
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.data.deduplicated, true);
  assert.equal(duplicate.data.violation.id, first.data.violation.id);
  assert.equal(
    store.getAdminMockSnapshot().accounts.find((a) => a.id === 'student-1').violations.length,
    initialViolationCount + 1,
  );
  assert.equal(store.getAdminMockSnapshot().auditLogs.length, initialAuditCount + 1);

  // Revoking the confirmed violation updates the record and logs before/after state
  const revoked = store.revokeViolation('student-1', first.data.violation.id, {
    reason: 'Appeal approved after manual review',
  });
  assert.equal(revoked.ok, true);
  assert.match(revoked.data.violation.revokedAt, UTC_ISO_RE);
  assert.equal(store.getAdminMockSnapshot().auditLogs[0].action, 'REVOKE_VIOLATION');
});

test('account status mutations automatically emit audit logs with beforeState, afterState, correlationId, and UTC timestamp', () => {
  const store = makeStore('2026-11-20T09:00:00.000Z');
  const suspendResult = store.suspendAccount('student-1', {
    reason: 'Repeated policy violation',
    endsAt: '2026-11-25T09:00:00.000Z',
  });
  assert.equal(suspendResult.ok, true);
  assert.equal(suspendResult.data.status, 'SUSPENDED');

  const log = store.getAdminMockSnapshot().auditLogs[0];
  assert.equal(log.action, 'SUSPEND_ACCOUNT');
  assert.equal(log.outcome, 'SUCCESS');
  assert.equal(log.beforeState.status, 'ACTIVE');
  assert.equal(log.afterState.status, 'SUSPENDED');
  assert.equal(log.reason, 'Repeated policy violation');
  assert.ok(log.correlationId);
  assert.match(log.createdAt, UTC_ISO_RE);
});

test('reviewCourse and reviewProblem separate APPROVED decision from explicit publish action', () => {
  const store = makeStore();

  // Approving a course without publish keeps publicationStatus as DRAFT
  const reviewedCourse = store.reviewCourse('course-graph', {
    decision: 'APPROVED',
    publish: false,
    reason: 'Curriculum reviewed; defer catalog publication',
  });
  assert.equal(reviewedCourse.ok, true);
  assert.equal(reviewedCourse.data.reviewStatus, 'APPROVED');
  assert.equal(reviewedCourse.data.publicationStatus, 'DRAFT');

  // Explicit publish transitions APPROVED course to PUBLISHED
  const publishedCourse = store.updateCoursePublication('course-graph', {
    action: 'PUBLISH',
    reason: 'Release approved course to public catalog',
  });
  assert.equal(publishedCourse.ok, true);
  assert.equal(publishedCourse.data.publicationStatus, 'PUBLISHED');

  // Approving a problem without publish keeps publicationStatus as DRAFT
  const reviewedProblem = store.reviewProblem('problem-flow', {
    decision: 'APPROVED',
    publish: false,
    reason: 'Editorial and hidden testcases verified',
  });
  assert.equal(reviewedProblem.ok, true);
  assert.equal(reviewedProblem.data.reviewStatus, 'APPROVED');
  assert.equal(reviewedProblem.data.publicationStatus, 'DRAFT');

  const publishedProblem = store.updateProblemPublication('problem-flow', {
    action: 'PUBLISH',
    reason: 'Open problem for public practice',
  });
  assert.equal(publishedProblem.ok, true);
  assert.equal(publishedProblem.data.publicationStatus, 'PUBLISHED');

  // Rejecting with publish=true or publishing an unapproved course/problem is blocked
  const invalidReview = store.reviewCourse('course-os', {
    decision: 'REJECTED',
    publish: true,
    reason: 'Cannot publish rejected content',
  });
  assert.equal(invalidReview.ok, false);

  const invalidPublishCourse = store.updateCoursePublication('course-os', {
    action: 'PUBLISH',
    reason: 'Attempt to bypass review approval',
  });
  assert.equal(invalidPublishCourse.ok, false);

  const invalidPublishProblem = store.updateProblemPublication('problem-windows', {
    action: 'PUBLISH',
    reason: 'Attempt to bypass problem review approval',
  });
  assert.equal(invalidPublishProblem.ok, false);
});

test('hard delete is blocked when enrolledCount > 0 or submissionCount > 0 and succeeds when usage is 0', () => {
  const store = makeStore();

  // Course with enrolledCount > 0 (course-python has 186) cannot be deleted
  const enrolledCourse = store.getAdminMockSnapshot().courses.find((c) => c.id === 'course-python');
  assert.ok(enrolledCourse && enrolledCourse.enrolledCount > 0);
  const blockedCourseDelete = store.updateCoursePublication('course-python', {
    action: 'DELETE',
    reason: 'Attempt to delete active course',
  });
  assert.equal(blockedCourseDelete.ok, false);
  assert.ok(store.getAdminMockSnapshot().courses.some((c) => c.id === 'course-python'));
  assert.equal(store.getAdminMockSnapshot().auditLogs[0].action, 'DELETE_COURSE');
  assert.equal(store.getAdminMockSnapshot().auditLogs[0].outcome, 'FAILURE');

  // Unpublishing an enrolled course requires an explicit access policy
  const missingPolicy = store.updateCoursePublication('course-python', {
    action: 'UNPUBLISH',
    reason: 'Pause new enrollments',
  });
  assert.equal(missingPolicy.ok, false);
  const withPolicy = store.updateCoursePublication('course-python', {
    action: 'UNPUBLISH',
    unpublishPolicy: 'KEEP_ENROLLED_ACCESS',
    reason: 'Pause new enrollments while keeping enrolled access',
  });
  assert.equal(withPolicy.ok, true);
  assert.equal(withPolicy.data.publicationStatus, 'UNPUBLISHED');
  assert.equal(withPolicy.data.unpublishPolicy, 'KEEP_ENROLLED_ACCESS');

  // Problem with submissionCount > 0 (problem-pair-sum has 1428) cannot be deleted
  const activeProblem = store.getAdminMockSnapshot().problems.find((p) => p.id === 'problem-pair-sum');
  assert.ok(activeProblem && activeProblem.submissionCount > 0);
  const blockedProblemDelete = store.updateProblemPublication('problem-pair-sum', {
    action: 'DELETE',
    reason: 'Attempt to delete active problem',
  });
  assert.equal(blockedProblemDelete.ok, false);
  assert.ok(store.getAdminMockSnapshot().problems.some((p) => p.id === 'problem-pair-sum'));
  assert.equal(store.getAdminMockSnapshot().auditLogs[0].action, 'DELETE_PROBLEM');
  assert.equal(store.getAdminMockSnapshot().auditLogs[0].outcome, 'FAILURE');

  // Zero-usage course and problem can be deleted
  const deletedCourse = store.updateCoursePublication('course-os', {
    action: 'DELETE',
    reason: 'Remove obsolete zero-enrollment draft',
  });
  assert.equal(deletedCourse.ok, true);
  assert.equal(deletedCourse.data, null);
  assert.equal(store.getAdminMockSnapshot().courses.some((c) => c.id === 'course-os'), false);
  assert.equal(store.getAdminMockSnapshot().auditLogs[0].afterState, null);

  const deletedProblem = store.updateProblemPublication('problem-windows', {
    action: 'DELETE',
    reason: 'Remove zero-submission rejected draft',
  });
  assert.equal(deletedProblem.ok, true);
  assert.equal(deletedProblem.data, null);
  assert.equal(store.getAdminMockSnapshot().problems.some((p) => p.id === 'problem-windows'), false);
});

test('toggleCodeLanguage blocks enabling C++ when judgeSupported is false and logs failure', () => {
  const store = makeStore();
  const cppBefore = store.getAdminMockSnapshot().codeLanguages.find((lang) => lang.id === 'cpp');
  assert.ok(cppBefore);
  assert.equal(cppBefore.judgeSupported, false);
  assert.equal(cppBefore.enabled, false);

  const enableCpp = store.toggleCodeLanguage('cpp', true, 'Enable C++ runtime');
  assert.equal(enableCpp.ok, false);
  assert.equal(
    store.getAdminMockSnapshot().codeLanguages.find((lang) => lang.id === 'cpp').enabled,
    false,
  );
  const failLog = store.getAdminMockSnapshot().auditLogs[0];
  assert.equal(failLog.action, 'TOGGLE_CODE_LANGUAGE');
  assert.equal(failLog.outcome, 'FAILURE');
  assert.equal(failLog.targetId, 'cpp');
  assert.match(failLog.createdAt, UTC_ISO_RE);

  // Supported language (python) can be toggled cleanly
  const disablePython = store.toggleCodeLanguage('python', false, 'Scheduled judge maintenance');
  assert.equal(disablePython.ok, true);
  assert.equal(disablePython.data.enabled, false);
  const okLog = store.getAdminMockSnapshot().auditLogs[0];
  assert.equal(okLog.outcome, 'SUCCESS');
  assert.equal(okLog.beforeState.enabled, true);
  assert.equal(okLog.afterState.enabled, false);
});

test('sanitizeExportRow, buildCsvContent (UTF-8 BOM), and buildExcelSpreadsheetXml strip sensitive keys', () => {
  const rawRow = {
    username: 'alex_chen',
    role: 'STUDENT',
    passwordHash: 'hashed-secret-123',
    otpCode: '482910',
    accessToken: 'jwt-abc',
    clientSecret: 's3cr3t',
    credentialId: 'cred-99',
    nested: {
      safeLabel: 'ok, "quoted"',
      refreshToken: 'should-be-stripped',
      dbPassword: 'hidden',
    },
  };

  const sanitized = sanitizeExportRow(rawRow);
  assert.equal(sanitized.username, 'alex_chen');
  assert.equal(sanitized.role, 'STUDENT');
  assert.equal('passwordHash' in sanitized, false);
  assert.equal('otpCode' in sanitized, false);
  assert.equal('accessToken' in sanitized, false);
  assert.equal('clientSecret' in sanitized, false);
  assert.equal('credentialId' in sanitized, false);
  assert.deepEqual(sanitized.nested, { safeLabel: 'ok, "quoted"' });

  const headers = [
    { key: 'username', label: 'Username' },
    { key: 'role', label: 'Role' },
    { key: 'passwordHash', label: 'Password Hash' },
    { key: 'accessToken', label: 'Token' },
    { key: 'nested', label: 'Metadata' },
  ];

  const csv = buildCsvContent(headers, [rawRow]);
  assert.equal(csv.startsWith('\uFEFF'), true, 'CSV output must start with UTF-8 BOM');
  assert.match(csv, /Username,Role,Metadata/);
  assert.match(csv, /alex_chen,STUDENT/);
  assert.doesNotMatch(csv, /passwordHash|hashed-secret-123|482910|jwt-abc|s3cr3t|cred-99|should-be-stripped|hidden/i);

  const xml = buildExcelSpreadsheetXml('Users & Audit <Report>', headers, [rawRow]);
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<\?mso-application progid="Excel\.Sheet"\?>/);
  assert.match(xml, /<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"/);
  assert.match(xml, /<Worksheet ss:Name="Users &amp; Audit &lt;Report&gt;">/);
  assert.match(xml, /<Data ss:Type="String">alex_chen<\/Data>/);
  assert.doesNotMatch(xml, /passwordHash|hashed-secret-123|482910|jwt-abc|s3cr3t|cred-99|should-be-stripped|hidden/i);
});

test('UTC to UTC+7 (Asia/Ho_Chi_Minh) formatters and vnDateToUtcRange convert accurately', () => {
  // 2026-11-19T17:30:00Z is 20/11/2026 00:30 in UTC+7
  const crossMidnightUtc = '2026-11-19T17:30:00Z';
  assert.equal(formatUtcToVn(crossMidnightUtc), '20/11/2026 00:30');
  assert.equal(formatVnDateOnly(crossMidnightUtc), '20/11/2026');
  assert.equal(formatVnTimeShort(crossMidnightUtc), '00:30');

  // Non-UTC / invalid inputs fall back to em-dash
  assert.equal(formatUtcToVn(null), '—');
  assert.equal(formatUtcToVn('2026-11-19T17:30:00+07:00'), '—');
  assert.equal(formatUtcToVn('not-a-date'), '—');

  // Local VN date range maps cleanly to UTC boundaries
  assert.deepEqual(vnDateToUtcRange('2026-11-20', '2026-11-20'), {
    fromUtc: '2026-11-19T17:00:00.000Z',
    toUtc: '2026-11-20T16:59:59.999Z',
  });
  assert.deepEqual(vnDateToUtcRange('2026-02-30', null), {
    fromUtc: null,
    toUtc: null,
  });
});

test('updateProblemJudgeConstraints persists to store, emits FR-AUD-001 audit log, and resets cleanly', () => {
  const backing = new Map();
  const mockStorage = {
    getItem: (key) => (backing.has(key) ? backing.get(key) : null),
    setItem: (key, value) => {
      backing.set(key, String(value));
    },
    removeItem: (key) => {
      backing.delete(key);
    },
  };

  let tick = 0;
  const baseMs = Date.parse('2026-11-20T10:00:00.000Z');
  const nextNow = () => new Date(baseMs + tick++ * 1000);
  const store = createAdminMockStore({ storage: mockStorage, now: nextNow });

  const initialProblem = store.getAdminMockSnapshot().problems.find((p) => p.id === 'problem-flow');
  assert.ok(initialProblem);
  const initialTime = initialProblem.timeLimitMs;
  const initialMemory = initialProblem.memoryLimitMb;
  const initialAuditCount = store.getAdminMockSnapshot().auditLogs.length;

  // Rejects invalid bounds and blank reason without mutating state or audit logs
  assert.equal(
    store.updateProblemJudgeConstraints('problem-flow', {
      timeLimitMs: 50,
      memoryLimitMb: 256,
      reason: 'Too low time limit',
    }).ok,
    false,
  );
  assert.equal(
    store.updateProblemJudgeConstraints('problem-flow', {
      timeLimitMs: 2000,
      memoryLimitMb: 4096,
      reason: 'Too high memory limit',
    }).ok,
    false,
  );
  assert.equal(
    store.updateProblemJudgeConstraints('problem-flow', {
      timeLimitMs: 2000,
      memoryLimitMb: 512,
      reason: '   ',
    }).ok,
    false,
  );
  assert.equal(store.getAdminMockSnapshot().auditLogs.length, initialAuditCount);

  // Valid update mutates store, persists to algolearner_admin_mock_v1, and appends structured audit entry
  const updated = store.updateProblemJudgeConstraints('problem-flow', {
    timeLimitMs: 3000,
    memoryLimitMb: 512,
    reason: 'Allow Java Dinic max-flow worst-case runtime',
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.data.timeLimitMs, 3000);
  assert.equal(updated.data.memoryLimitMb, 512);
  assert.match(updated.data.updatedAt, UTC_ISO_RE);
  assert.ok(backing.has(ADMIN_MOCK_STORAGE_KEY));

  const log = store.getAdminMockSnapshot().auditLogs[0];
  assert.equal(store.getAdminMockSnapshot().auditLogs.length, initialAuditCount + 1);
  assert.equal(log.action, 'PROBLEM_JUDGE_CONSTRAINTS_UPDATED');
  assert.equal(log.category, 'PUBLICATION');
  assert.equal(log.targetType, 'PROBLEM');
  assert.equal(log.targetId, 'problem-flow');
  assert.equal(log.outcome, 'SUCCESS');
  assert.deepEqual(log.beforeState, { timeLimitMs: initialTime, memoryLimitMb: initialMemory });
  assert.deepEqual(log.afterState, { timeLimitMs: 3000, memoryLimitMb: 512 });
  assert.equal(log.reason, 'Allow Java Dinic max-flow worst-case runtime');
  assert.match(log.createdAt, UTC_ISO_RE);

  // Reloading from persisted storage retains updated judge constraints
  const reloaded = createAdminMockStore({ storage: mockStorage, now: nextNow });
  const reloadedProblem = reloaded.getAdminMockSnapshot().problems.find((p) => p.id === 'problem-flow');
  assert.equal(reloadedProblem.timeLimitMs, 3000);
  assert.equal(reloadedProblem.memoryLimitMb, 512);

  // Reset Demo Data cleanly resets judge constraints and clears persisted key
  reloaded.resetAdminMockStore();
  assert.equal(backing.has(ADMIN_MOCK_STORAGE_KEY), false);
  const resetProblem = reloaded.getAdminMockSnapshot().problems.find((p) => p.id === 'problem-flow');
  assert.equal(resetProblem.timeLimitMs, initialTime);
  assert.equal(resetProblem.memoryLimitMb, initialMemory);
});

test('reviewCourse and reviewProblem with publish=false preserve PUBLISHED status on already-published items', () => {
  const store = makeStore();

  const publishedCourseBefore = store.getAdminMockSnapshot().courses.find((c) => c.id === 'course-python');
  assert.ok(publishedCourseBefore);
  assert.equal(publishedCourseBefore.publicationStatus, 'PUBLISHED');
  assert.ok(publishedCourseBefore.enrolledCount > 0);

  const courseReview = store.reviewCourse('course-python', {
    decision: 'APPROVED',
    publish: false,
    reason: 'Re-approved curriculum metadata update without unpublishing',
  });
  assert.equal(courseReview.ok, true);
  assert.equal(courseReview.data.reviewStatus, 'APPROVED');
  assert.equal(courseReview.data.publicationStatus, 'PUBLISHED');
  const courseLog = store.getAdminMockSnapshot().auditLogs[0];
  assert.equal(courseLog.beforeState.publicationStatus, 'PUBLISHED');
  assert.equal(courseLog.afterState.publicationStatus, 'PUBLISHED');

  const publishedProblemBefore = store.getAdminMockSnapshot().problems.find((p) => p.id === 'problem-pair-sum');
  assert.ok(publishedProblemBefore);
  assert.equal(publishedProblemBefore.publicationStatus, 'PUBLISHED');

  const problemReview = store.reviewProblem('problem-pair-sum', {
    decision: 'APPROVED',
    publish: false,
    reason: 'Re-approved statement wording fix while keeping problem live',
  });
  assert.equal(problemReview.ok, true);
  assert.equal(problemReview.data.reviewStatus, 'APPROVED');
  assert.equal(problemReview.data.publicationStatus, 'PUBLISHED');
});

test('confirmViolation rejects cross-account requestId collision', () => {
  const store = makeStore();
  const initialStudent2Violations = store
    .getAdminMockSnapshot()
    .accounts.find((a) => a.id === 'student-2').violations.length;

  const first = store.confirmViolation('student-1', {
    requestId: 'REQ-CROSS-ACCOUNT-001',
    reason: 'Confirmed plagiarism on lab submission',
  });
  assert.equal(first.ok, true);
  const auditCountAfterFirst = store.getAdminMockSnapshot().auditLogs.length;

  const collision = store.confirmViolation('student-2', {
    requestId: 'REQ-CROSS-ACCOUNT-001',
    reason: 'Reused request ID on a different account',
  });
  assert.equal(collision.ok, false);
  assert.equal(collision.error, 'Violation requestId already belongs to another account.');
  assert.equal(
    store.getAdminMockSnapshot().accounts.find((a) => a.id === 'student-2').violations.length,
    initialStudent2Violations,
  );
  assert.equal(store.getAdminMockSnapshot().auditLogs.length, auditCountAfterFirst);
});

test('demo technical logs carry the same diagnostics as the live contract and retain legacy aliases', () => {
  const { technicalLogs } = makeStore().getAdminMockSnapshot();
  assert.deepEqual(new Set(technicalLogs.map(log => log.service)), new Set([
    'API_GATEWAY', 'AUTH_SERVICE', 'JUDGE_SANDBOX', 'CLASSROOM_LMS', 'STORAGE_ENGINE', 'SCHEDULER',
  ]));
  for (const log of technicalLogs) {
    assert.match(log.timestamp, UTC_ISO_RE);
    assert.equal(log.timestamp, log.createdAt);
    assert.equal(log.correlationId, log.requestId);
    assert.ok(log.event && log.message);
    for (const key of ['httpMethod', 'path', 'statusCode', 'durationMs', 'actorUsername']) assert.ok(key in log);
  }
  assert.ok(technicalLogs.some(log => log.statusCode === 200 && log.durationMs > 0 && log.actorUsername));
});

test('demo upload policy validates the live bounds and records canonical kinds, MIME types and audit metadata', () => {
  const store = makeStore();
  const input = { maxBytes: 20_971_520, allowedKinds: ['IMAGE', 'PDF', 'IMAGE'], reason: '  Enable assessment images  ' };
  assert.equal(store.updateFileUploadPolicy({ ...input, maxBytes: 20_971_521 }).ok, false);
  assert.equal(store.updateFileUploadPolicy({ ...input, reason: 'change' }).ok, false);
  assert.equal(store.updateFileUploadPolicy({ ...input, allowedKinds: [] }).ok, false);
  const result = store.updateFileUploadPolicy(input);
  assert.equal(result.ok, true);
  assert.equal(result.data.reason, 'Enable assessment images');
  assert.deepEqual(result.data.allowedKinds, ['PDF', 'IMAGE']);
  assert.deepEqual(result.data.allowedMimeTypes, ['application/pdf', 'image/png', 'image/jpeg']);
  assert.ok(result.data.updatedBy);
  assert.match(result.data.updatedAt, UTC_ISO_RE);
  const [audit] = store.getAdminMockSnapshot().auditLogs;
  assert.equal(audit.action, 'UPDATE_FILE_UPLOAD_POLICY');
  assert.equal(audit.reason, result.data.reason);
});
