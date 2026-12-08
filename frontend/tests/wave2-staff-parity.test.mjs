import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const axios = require('axios');
const source = path => readFileSync(`src/features/${path}`, 'utf8');

const compiled = await build({
  stdin: {
    contents: `
      export { apiClient } from './src/services/apiClient';
      export * from './src/features/auth/api/authApi';
      export * from './src/features/admin/api/adminAuditApi';
      export * from './src/features/admin/api/adminSettingsApi';
      export * from './src/features/admin/utils/adminFormatters';
      export * from './src/features/notification/api/notificationApi';
      export * from './src/features/notification/notificationLinks';`,
    resolveDir: process.cwd(),
  },
  bundle: true, platform: 'node', format: 'cjs', write: false,
  external: ['axios'], alias: { '@': './src' }, define: { 'import.meta.env.DEV': 'false' },
});
const result = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(result, result.exports, require);
const { apiClient, authApi, getAdminMfaErrorCode, adminAuditApi, adminAuditKeys, adminSettingsApi,
  vnDateToUtcRange, notificationApi, notificationHref } = result.exports;

async function withAdapter(handler, run) {
  const adapter = apiClient.defaults.adapter;
  const originalStorage = globalThis.localStorage;
  const originalWindow = globalThis.window;
  const storage = new Map([['algolearner_token', 'fixture-token']]);
  const events = [];
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) };
  globalThis.window = { dispatchEvent: event => events.push(event.type) };
  const requests = [];
  apiClient.defaults.adapter = async config => {
    requests.push(config);
    const response = { config, headers: {}, status: 200, data: { success: true, data: null } };
    return { ...response, ...await handler(config, response) };
  };
  try { await run({ requests, storage, events }); }
  finally {
    apiClient.defaults.adapter = adapter;
    globalThis.localStorage = originalStorage;
    globalThis.window = originalWindow;
  }
}

const credentials = { usernameOrEmail: 'staff', password: 'fixture-password', rememberMe: true, identityType: 'USERNAME' };
const authentication = { token: 'fixture-new-token', user: { id: 'admin', role: 'ADMIN' }, expiresIn: 900 };

test('MFA endpoints opt out of refresh, preserve the bearer for rotation and commit verified sessions', async () => {
  const challenge = { challengeToken: 'fixture-challenge', enrollmentRequired: true, expiresAt: '2026-12-07T10:00:00Z' };
  await withAdapter((config, response) => {
    if (config.url === '/auth/login') return { data: { success: true, data: authentication } };
    if (config.url.endsWith('/recovery')) {
      throw new axios.AxiosError('invalid proof', undefined, config, null, {
        ...response, status: 401, data: { error: { code: 'MFA_VERIFICATION_FAILED' } },
      });
    }
    return { data: { data: challenge } };
  }, async ({ requests, storage, events }) => {
    assert.deepEqual(await authApi.login(credentials), authentication);
    assert.deepEqual(await authApi.startAdminMfaChallenge(credentials), challenge);
    await authApi.getAdminMfaEnrollment(challenge.challengeToken);
    await authApi.verifyAdminMfa(challenge.challengeToken, '123456');
    await assert.rejects(authApi.verifyAdminMfaRecovery(challenge.challengeToken, 'A'.repeat(43)),
      error => getAdminMfaErrorCode(error) === 'MFA_VERIFICATION_FAILED');
    await authApi.changeAdminMfa(credentials.password, '654321');
    assert.deepEqual(requests.slice(1).map(request => [request.url, request.method, request.skipAuthRefresh]), [
      ...['challenge', 'enrollment', 'verify', 'recovery', 'change'].map(path => [`/auth/admin/mfa/${path}`, 'post', true]),
    ]);
    assert.deepEqual(requests.slice(1).map(request => JSON.parse(request.data)), [
      credentials, { challengeToken: challenge.challengeToken }, { challengeToken: challenge.challengeToken, code: '123456' },
      { challengeToken: challenge.challengeToken, code: 'A'.repeat(43) }, { currentPassword: credentials.password, code: '654321' },
    ]);
    assert.equal(requests.at(-1).headers.get('Authorization'), 'Bearer fixture-token');
    assert.deepEqual(events, []);
    authApi.commitAuthenticatedSession(authentication);
    assert.equal(storage.get('algolearner_token'), authentication.token);
    assert.deepEqual(JSON.parse(storage.get('algolearner_user')), authentication.user);
    assert.deepEqual(events, ['algolearner:session-refreshed']);
  });
  for (const data of [{ mfaRequired: true }, { data: { mfaRequired: true } }]) {
    await withAdapter(() => ({ data }), async () => {
      await assert.rejects(authApi.login(credentials), error => getAdminMfaErrorCode(error) === 'MFA_REQUIRED');
    });
  }
  for (const data of [{ error: { code: 'MFA_REQUIRED' } }, { errorCode: 'MFA_REQUIRED' }, { message: 'MFA_REQUIRED' }]) {
    await withAdapter((config, response) => {
      throw new axios.AxiosError('forbidden', undefined, config, null, { ...response, status: 403, data });
    }, async ({ requests, events }) => {
      await assert.rejects(authApi.login(credentials), error => getAdminMfaErrorCode(error) === 'MFA_REQUIRED');
      assert.equal(requests.length, 1);
      assert.deepEqual(events, []);
    });
  }
  const login = source('auth/pages/LoginPage.tsx');
  assert.match(login, /queryClient\.clear\(\);\s+authApi\.commitAuthenticatedSession/);
  assert.match(login, /verifyAdminMfaRecovery/);
  assert.match(login, /aria-label="I saved my recovery codes — Continue"/);
  assert.match(login, /Six-digit authenticator code/);
  const profile = source('profile/pages/ProfilePage.tsx');
  assert.match(profile, /<AccountSecurityPanels user=\{user\}/);
  assert.match(source('profile/components/AccountSecurityPanels.tsx'), /<ChangePasswordForm demo=\{isDemo\}/);
  const mfa = source('profile/components/AdminMfaSecurityCard.tsx');
  assert.match(mfa, /changeAdminMfa\(password, proof\)/);
  assert.match(mfa, /commitAuthenticatedSession\(verified.authentication\)/);
  assert.match(mfa, /MFA_NOT_CONFIGURED/);
  assert.doesNotMatch(mfa, /\/mfa\/status/);
});

test('system logs query UTC bounds, paginate and normalize both envelope shapes', async () => {
  const { fromUtc: from, toUtc: to } = vnDateToUtcRange('2026-12-07', '2026-12-07');
  assert.equal(from, '2026-12-06T17:00:00.000Z');
  assert.equal(to, '2026-12-07T16:59:59.999Z');
  const params = { level: 'WARN', service: 'AUTH_SERVICE', q: ' trace ', from, to, page: 1, size: 20 };
  const items = [
    { id: 'old', level: 'WARN', createdAt: from, module: 'AUTH_SERVICE', requestId: 'trace', event: 'RETRY', message: 'Retry scheduled' },
    { id: 'current', timestamp: to, level: 'INFO', service: 'API_GATEWAY', event: 'HTTP', message: 'Request complete', correlationId: 'trace-2', httpMethod: 'GET', path: '/example', statusCode: 200, durationMs: 0, actorUsername: 'staff' },
  ];
  const pagination = { page: 1, size: 20, totalElements: 22, totalPages: 2, isFirst: false, isLast: true };
  let nested = false;
  await withAdapter(() => {
    nested = !nested;
    return { data: { data: nested ? { data: { items, pagination } } : { items, pagination } } };
  }, async ({ requests }) => {
    const first = await adminAuditApi.listSystemLogs(params);
    assert.deepEqual(await adminAuditApi.listSystemLogs(params), first);
    assert.equal(requests[0].url, '/admin/system-logs');
    assert.deepEqual(requests[0].params, { ...params, q: 'trace' });
    assert.equal(adminAuditKeys.systemLogs(params)[2], 'system-logs');
    assert.deepEqual(first.items[0], {
      id: 'old', timestamp: from, level: 'WARN', service: 'AUTH_SERVICE', event: 'RETRY',
      message: 'Retry scheduled', correlationId: 'trace', httpMethod: null, path: null,
      statusCode: null, durationMs: null, actorUsername: null,
    });
    assert.deepEqual(first.items[1], items[1]);
    assert.deepEqual(first.pagination, pagination);
  });
  const audit = source('admin/pages/AdminAuditLogPage.tsx');
  assert.doesNotMatch(audit, /Server-Side Only/);
  assert.match(audit, /<TechnicalLogsPanel/);
  const logs = source('admin/components/TechnicalLogsPanel.tsx');
  assert.match(logs, /adminAuditApi.listSystemLogs\(params, signal\)/);
  assert.match(logs, /<TechnicalLogDetailDrawer/);
  assert.match(source('admin/components/AuditDetailDrawer.tsx'), /Filter by correlation ID/);
});

test('upload policy uses the canonical endpoint, validates before saving, and maps MIME types', async () => {
  const legacy = { maxBytes: 1, allowedKinds: ['PDF'] };
  await withAdapter(config => ({
    data: { data: config.method === 'get' ? legacy : { ...JSON.parse(config.data), updatedBy: 'staff', updatedAt: '2026-12-07T00:00:00Z' } },
  }), async ({ requests }) => {
    const policy = await adminSettingsApi.getFilePolicy();
    assert.deepEqual(policy, { ...legacy, maxUploadBytes: 1, allowedMimeTypes: ['application/pdf'], updatedBy: null, updatedAt: null, reason: null });
    const input = { maxBytes: 20_971_520, allowedKinds: ['IMAGE', 'PDF', 'IMAGE'], reason: '  Extend image uploads  ' };
    const saved = await adminSettingsApi.updateUploadPolicy(input);
    assert.equal(saved.updatedBy, 'staff');
    assert.deepEqual(requests.map(request => [request.method, request.url]), [
      ['get', '/admin/settings/upload-policy'], ['put', '/admin/settings/upload-policy'],
    ]);
    assert.deepEqual(JSON.parse(requests[1].data), {
      maxBytes: 20_971_520, maxUploadBytes: 20_971_520, allowedKinds: ['PDF', 'IMAGE'],
      allowedMimeTypes: ['application/pdf', 'image/png', 'image/jpeg'], reason: 'Extend image uploads',
    });
    for (const maxBytes of [0, 20_971_521]) {
      await assert.rejects(adminSettingsApi.updateUploadPolicy({ ...input, maxBytes }), /1 byte to 20 MiB/);
    }
    await assert.rejects(adminSettingsApi.updateUploadPolicy({ ...input, reason: '  short  ' }), /at least 6/);
    for (const reason of ['Change', 'update!', 'aaaa00']) {
      await assert.rejects(adminSettingsApi.updateUploadPolicy({ ...input, reason }), /Describe why/);
    }
    await assert.rejects(adminSettingsApi.updateUploadPolicy({ ...input, allowedKinds: [] }), /at least one/);
    assert.equal(requests.length, 2);
  });
  const page = source('admin/pages/AdminSettingsPage.tsx');
  assert.match(page, /title="Confirm upload policy changes"/);
  assert.match(page, /confirmLabel="Confirm Save"/);
  assert.match(page, /<dt>Updated By<\/dt>/);
  assert.match(page, /Last Updated \(UTC\+7\)/);
  assert.doesNotMatch(page, /Policy Source/);
});

test('notifications normalize live counts and fall back from PATCH only when unsupported', async () => {
  await withAdapter((config, response) => {
    if (config.url.endsWith('/unread-count')) return { data: { data: { count: '4' } } };
    if (config.url.endsWith('/read-all')) return { data: { data: { updated: 4 } } };
    if (config.url.includes('legacy') && config.method === 'patch') {
      throw new axios.AxiosError('unsupported', undefined, config, null, { ...response, status: 405 });
    }
    if (config.url.includes('failed')) {
      throw new axios.AxiosError('failed', undefined, config, null, { ...response, status: 500 });
    }
    return { status: 204, data: undefined };
  }, async ({ requests }) => {
    assert.deepEqual(await notificationApi.getUnreadCount(), { unreadCount: 4 });
    assert.deepEqual(await notificationApi.markAllRead(), { updatedCount: 4 });
    await notificationApi.markRead('current');
    await notificationApi.markRead('legacy');
    await assert.rejects(notificationApi.markRead('failed'), /failed/);
    assert.deepEqual(requests.slice(2).map(request => request.method), ['patch', 'patch', 'post', 'patch']);
  });
  for (const role of ['STUDENT', 'TEACHER', 'ADMIN']) assert.match(source('notification/hooks/useNotifications.ts'), new RegExp(`role === '${role}'`));
  assert.match(source('notification/components/NotificationDropdown.tsx'), /useNotificationUnreadCount\(\)/);
  assert.doesNotMatch(source('dashboard/pages/NotificationsPage.tsx'), /if \(user.role === 'ADMIN'\)/);
  assert.match(source('dashboard/pages/NotificationsPage.tsx'), /'Unread' : 'All'/);
  assert.equal(notificationHref('/admin/security-audit?q=trace', 'ADMIN'), '/admin/security-audit?q=trace');
  assert.equal(notificationHref('/admin/audit-logs?q=trace', 'ADMIN'), '/admin/security-audit?q=trace');
  assert.equal(notificationHref('//example.com', 'ADMIN'), '/admin/submissions');
  assert.equal(notificationHref('/student/classrooms/private', 'ADMIN'), '/admin/submissions');
  assert.equal(notificationHref('/classrooms/demo/assignments', 'TEACHER'), '/teacher/classrooms/demo/assignments');
  assert.match(source('classroom/admin/pages/AdminClassroomDetailPage.tsx'), /href="\/admin\/security-audit"/);
});
