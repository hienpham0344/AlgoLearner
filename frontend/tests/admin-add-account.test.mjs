import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { build } from 'esbuild';

const compiled = await build({
  entryPoints: ['src/features/admin/store/adminMockStore.ts'],
  bundle: true, platform: 'node', format: 'cjs', write: false, external: ['react'],
});
const bundle = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(
  bundle, bundle.exports, createRequire(import.meta.url),
);
const { ADMIN_MOCK_STORAGE_KEY, createAdminMockStore } = bundle.exports;
const timestamp = '2026-11-20T08:00:00.000Z';
const now = () => new Date(timestamp);
const input = {
  fullName: '  Linh New  ', username: '  linh_new  ', email: '  Linh.New@example.test  ',
  role: 'TEACHER', password: 'TempPass1234',
};

test('Demo creation prepends a verified active account, publishes state and persists without the password', () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key),
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  const store = createAdminMockStore({ now, storage });
  let notifications = 0;
  store.subscribeAdminMockStore(() => { notifications += 1; });
  const result = store.createDemoAdminAccount(input);

  assert.equal(result.ok, true);
  const { account } = result;
  assert.equal(store.getAdminMockSnapshot().accounts[0], account);
  assert.equal(notifications, 1);
  assert.deepEqual({
    fullName: account.fullName, username: account.username, email: account.email,
    role: account.role, status: account.status, emailVerified: account.emailVerified,
    createdAt: account.createdAt, lastActiveAt: account.lastActiveAt,
    lastLoginAt: account.lastLoginAt, activeViolationCount: account.activeViolationCount,
    violations: account.violations,
  }, {
    fullName: 'Linh New', username: 'linh_new', email: 'Linh.New@example.test',
    role: 'TEACHER', status: 'ACTIVE', emailVerified: true, createdAt: timestamp,
    lastActiveAt: null, lastLoginAt: null, activeViolationCount: 0, violations: [],
  });
  assert.ok(!values.get(ADMIN_MOCK_STORAGE_KEY).includes(input.password));

  const reloaded = createAdminMockStore({ now, storage });
  assert.deepEqual(reloaded.getAdminMockSnapshot().accounts[0], account);
  const next = reloaded.createDemoAdminAccount({
    ...input, fullName: '  ', username: 'another', email: 'another@example.test', role: 'STUDENT',
  });
  assert.equal(next.ok, true);
  assert.equal(next.account.fullName, '');
  assert.notEqual(next.account.id, account.id);

  const confirmed = reloaded.confirmViolation(account.id, { requestId: 'new-violation', reason: 'Test violation' });
  assert.equal(confirmed.data.account.activeViolationCount, 1);
  const revoked = reloaded.revokeViolation(account.id, confirmed.data.violation.id, { reason: 'Test revocation' });
  assert.equal(revoked.data.account.activeViolationCount, 0);
});

test('Demo creation rejects invalid fields and case-insensitive identity collisions across namespaces', () => {
  const initialState = createAdminMockStore({ now, storage: null }).getAdminMockSnapshot();
  const [legacy, second] = initialState.accounts;
  initialState.accounts = [
    { ...legacy, username: 'Legacy@example.test', email: 'LegacyAlias' },
    second, ...initialState.accounts.slice(2),
  ];
  const store = createAdminMockStore({ now, storage: null, initialState });
  const before = store.getAdminMockSnapshot();
  const cases = [
    ['username', ' ab '], ['username', 'a'.repeat(51)], ['username', 'lo@cal'],
    ['username', 'user\u0000name'], ['username', 'user\u0085name'], ['username', '\tlinh_new'],
    ['email', 'not-an-email'], ['email', 'broken..local@example.test'], ['email', `${'a'.repeat(250)}@test.example`],
    ['password', 'short1'], ['password', `Aa1${'x'.repeat(70)}`],
    ['password', `A1${'é'.repeat(36)}`], ['password', 'NoDigitsHere'], ['password', '12345678'],
    ['password', 'É1234567'], ['password', 'Password１'],
    ['role', 'ADMIN'], ['fullName', 'a'.repeat(151)],
    ['username', second.username.toUpperCase()], ['email', second.email.toUpperCase()],
    ['username', 'legacyalias'], ['email', 'LEGACY@example.test'],
  ];
  for (const [field, value] of cases) {
    const result = store.createDemoAdminAccount({ ...input, [field]: value });
    assert.equal(result.ok, false, `${field}: ${value}`);
    assert.equal(result.field, field);
    assert.ok(result.error);
  }
  assert.equal(store.getAdminMockSnapshot(), before);
  assert.equal(store.createDemoAdminAccount({ ...input, password: `A1${'é'.repeat(35)}` }).ok, true);
});
