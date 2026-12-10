import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const compiled = await build({
  stdin: {
    contents: `
      export * from './src/features/admin/utils/systemConfigModel.ts';
      export * from './src/features/admin/api/adminSettingsApi.ts';
      export * from './src/features/admin/store/adminMockStore.ts';
    `,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  alias: { '@': './src' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  external: ['react', 'axios'],
  define: { 'import.meta.env.DEV': 'true' },
});

const mod = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(mod, mod.exports, require);

const {
  BYTES_PER_MB,
  DEMO_PRESET_FILE_KINDS,
  LIVE_MAX_UPLOAD_MB,
  MAX_BACKEND_FILE_POLICY_BYTES,
  MAX_POLICY_REASON_LENGTH,
  bytesToMbInput,
  computeValidMaxBytes,
  formatOutputBytes,
  formatRuntimeVersionLabel,
  normalizeAllowedKindsKey,
  isPolicyDraftDirty,
  validatePolicyDraft,
  createAdminMockStore,
} = mod.exports;

function makeStore(startIso = '2026-12-07T08:00:00.000Z') {
  let tick = 0;
  const baseMs = Date.parse(startIso);
  return createAdminMockStore({
    storage: null,
    now: () => new Date(baseMs + tick++ * 1000),
  });
}

test('bytesToMbInput and computeValidMaxBytes enforce demo and live upload bounds', () => {
  assert.equal(bytesToMbInput(10 * BYTES_PER_MB), '10');
  assert.equal(bytesToMbInput(5.5 * BYTES_PER_MB), '5.5');
  assert.equal(bytesToMbInput(0), '10');
  assert.equal(bytesToMbInput(Number.NaN), '10');

  assert.deepEqual(computeValidMaxBytes('25', true), {
    parsedMb: 25,
    maxUploadMb: 100,
    computedBytes: 25 * BYTES_PER_MB,
  });
  assert.deepEqual(computeValidMaxBytes('25', false), {
    parsedMb: 25,
    maxUploadMb: LIVE_MAX_UPLOAD_MB,
    computedBytes: null,
  });
  assert.deepEqual(computeValidMaxBytes('20', false), {
    parsedMb: 20,
    maxUploadMb: LIVE_MAX_UPLOAD_MB,
    computedBytes: MAX_BACKEND_FILE_POLICY_BYTES,
  });
  assert.equal(computeValidMaxBytes('0.5', true).computedBytes, null);
  assert.equal(computeValidMaxBytes('', false).computedBytes, null);
});

test('formatOutputBytes and formatRuntimeVersionLabel format runtime metadata consistently', () => {
  assert.equal(formatOutputBytes(0), '—');
  assert.equal(formatOutputBytes(-10), '—');
  assert.equal(formatOutputBytes(512), '512 B');
  assert.equal(formatOutputBytes(65536), '64 KB');

  assert.equal(
    formatRuntimeVersionLabel({
      id: 'java',
      name: 'Java',
      version: '21',
      enabled: true,
      judgeSupported: true,
      defaultTimeLimitMs: 2000,
      defaultMemoryLimitMb: 512,
      maxOutputBytes: 65536,
      notes: 'OpenJDK',
      updatedAt: '2026-12-07T08:00:00.000Z',
      updatedBy: 'admin',
    }),
    'Runtime 21',
  );

  assert.equal(
    formatRuntimeVersionLabel({
      id: 'CPP',
      name: 'C++',
      version: 'C++20',
      enabled: false,
      judgeSupported: false,
      defaultTimeLimitMs: 2000,
      defaultMemoryLimitMb: 512,
      maxOutputBytes: 65536,
      notes: 'GCC',
      updatedAt: null,
      updatedBy: null,
      warning: 'Unsupported by Code Judge.',
      readOnly: true,
    }),
    'CPP · C++20',
  );
});

test('isPolicyDraftDirty distinguishes saved policy from unsaved edits', () => {
  assert.equal(
    isPolicyDraftDirty({
      savedMaxBytes: null,
      savedAllowedKinds: null,
      draftMaxSizeMbInput: '10',
      draftAllowedKinds: ['PDF'],
      isDemoMode: true,
    }),
    false,
  );

  assert.equal(
    isPolicyDraftDirty({
      savedMaxBytes: 10 * BYTES_PER_MB,
      savedAllowedKinds: ['PDF', 'ZIP'],
      draftMaxSizeMbInput: '10.0',
      draftAllowedKinds: ['zip', 'pdf'],
      isDemoMode: false,
    }),
    false,
  );

  assert.equal(
    isPolicyDraftDirty({
      savedMaxBytes: 10 * BYTES_PER_MB,
      savedAllowedKinds: ['PDF', 'ZIP'],
      draftMaxSizeMbInput: '15',
      draftAllowedKinds: ['PDF', 'ZIP'],
      isDemoMode: false,
    }),
    true,
  );

  assert.equal(
    isPolicyDraftDirty({
      savedMaxBytes: 10 * BYTES_PER_MB,
      savedAllowedKinds: ['PDF', 'ZIP'],
      draftMaxSizeMbInput: '10',
      draftAllowedKinds: ['PDF', 'ZIP', 'IMAGE'],
      isDemoMode: false,
    }),
    true,
  );

  assert.equal(
    isPolicyDraftDirty({
      savedMaxBytes: 10 * BYTES_PER_MB,
      savedAllowedKinds: ['PDF'],
      draftMaxSizeMbInput: '',
      draftAllowedKinds: ['PDF'],
      isDemoMode: true,
    }),
    true,
  );

  assert.equal(normalizeAllowedKindsKey([' py ', 'PDF', 'pdf']), 'PDF,PY');
});

test('validatePolicyDraft enforces size, allowed kinds, and audit reason rules in demo and live modes', () => {
  assert.ok(DEMO_PRESET_FILE_KINDS.includes('PDF'));

  const validDemo = validatePolicyDraft({
    maxSizeMbInput: '25',
    selectedKinds: ['PDF', 'JAVA'],
    reason: '  Allow larger Java source archives  ',
    isDemoMode: true,
  });
  assert.equal(validDemo.isValid, true);
  assert.equal(validDemo.computedMaxBytes, 25 * BYTES_PER_MB);
  assert.equal(validDemo.trimmedReason, 'Allow larger Java source archives');
  assert.equal(validDemo.sizeError, null);
  assert.equal(validDemo.kindsError, null);
  assert.equal(validDemo.reasonError, null);

  const invalidLive = validatePolicyDraft({
    maxSizeMbInput: '21',
    selectedKinds: ['JAVA', 'PY'],
    reason: '   ',
    isDemoMode: false,
  });
  assert.equal(invalidLive.isValid, false);
  assert.match(invalidLive.sizeError ?? '', /between 1 and 20 MB/i);
  assert.equal(invalidLive.kindsError, 'Select at least one allowed file kind.');
  assert.match(invalidLive.reasonError ?? '', /Change reason is required/i);

  const longLiveReason = validatePolicyDraft({
    maxSizeMbInput: '12',
    selectedKinds: ['PDF', 'IMAGE'],
    reason: 'x'.repeat(MAX_POLICY_REASON_LENGTH + 1),
    isDemoMode: false,
  });
  assert.equal(longLiveReason.isValid, false);
  assert.equal(longLiveReason.sizeError, null);
  assert.equal(longLiveReason.kindsError, null);
  assert.deepEqual(longLiveReason.validLiveKinds, ['PDF', 'IMAGE']);
  assert.match(longLiveReason.reasonError ?? '', /500 characters or fewer/i);
});

test('adminMockStore protects unsupported runtimes and logs system config mutations', () => {
  const store = makeStore();
  const initial = store.getAdminMockSnapshot();
  assert.equal(initial.codeLanguages.find((item) => item.id === 'cpp')?.enabled, false);
  assert.equal(initial.codeLanguages.find((item) => item.id === 'cpp')?.judgeSupported, false);

  const blockedCpp = store.toggleCodeLanguage('cpp', true, 'Attempt enabling unsupported C++ runtime');
  assert.equal(blockedCpp.ok, false);
  assert.equal(
    store.getAdminMockSnapshot().codeLanguages.find((item) => item.id === 'cpp')?.enabled,
    false,
  );
  assert.equal(store.getAdminMockSnapshot().auditLogs[0].outcome, 'FAILURE');
  assert.equal(store.getAdminMockSnapshot().auditLogs[0].category, 'CONFIG');

  const disablePython = store.toggleCodeLanguage('python', false, 'Temporary Python sandbox maintenance');
  assert.equal(disablePython.ok, true);
  assert.equal(
    store.getAdminMockSnapshot().codeLanguages.find((item) => item.id === 'python')?.enabled,
    false,
  );
  assert.equal(store.getAdminMockSnapshot().auditLogs[0].outcome, 'SUCCESS');

  const policySave = store.updateFileUploadPolicy({
    maxBytes: 15 * BYTES_PER_MB,
    allowedKinds: ['ZIP', 'PDF', 'DOCX', 'PDF', 'JAVA'],
    reason: 'Allow DOCX lab reports up to 15 MB',
  });
  assert.equal(policySave.ok, true);
  const updatedPolicy = store.getAdminMockSnapshot().fileUploadPolicy;
  assert.equal(updatedPolicy.maxBytes, 15 * BYTES_PER_MB);
  assert.deepEqual(updatedPolicy.allowedKinds, ['PDF', 'DOCX', 'ZIP']);
  assert.deepEqual(updatedPolicy.allowedMimeTypes, [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/zip',
  ]);
  assert.equal(store.getAdminMockSnapshot().auditLogs[0].reason, 'Allow DOCX lab reports up to 15 MB');
});
