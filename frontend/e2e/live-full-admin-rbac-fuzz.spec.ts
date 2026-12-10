import { test, expect, type Page, type APIRequestContext, type APIResponse } from '@playwright/test';
import { adminLogin as sharedAdminLogin } from './helpers/liveAdminAuth';
import {
  ADVERSARIAL_CASES,
  attachBackendAndErrorMonitor,
  buildQaIdentifier,
  loadLiveQaEnv,
  recordCreatedQaEntity,
  registerAndVerifyUser,
  waitForMailpitOtp,
  type LiveQaEnv,
  type RegisteredQaUser,
} from './helpers/liveStackHelper';

const BASE_URL = 'http://127.0.0.1:3000';
const API = '/api/v1';
const AUTH = `${API}/auth`;
const ADMIN = `${API}/admin`;
const ACCOUNTS = `${ADMIN}/accounts`;
const LANGUAGES = `${ADMIN}/code-languages`;
const AUDIT = `${ADMIN}/audit-logs`;
const REVIEWS = `${ADMIN}/courses/reviews`;
const EXPORT = `${ADMIN}/reports/export`;
const ME = `${API}/users/me/profile`;
const CLASSROOMS = `${API}/classrooms`;
const WAIT = 18_000;
const PASSWORD = 'QaPass123!Aa';
const LOGIN_URL = /\/login(?:[?#].*)?$/;
const DASHBOARD_URL = /\/dashboard(?:[?#].*)?$/;
const UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const ADMIN_PAGES = ['/admin/accounts', '/admin/classrooms', '/admin/submissions', '/admin/courses',
  '/admin/reports', '/admin/reports/system', '/admin/security-audit', '/admin/system-logs', '/admin/settings'];
const EXPORT_PARAMS = { dataset: 'CLASSROOMS', format: 'CSV' };
const ADMIN_UNAVAILABLE = 'Admin credentials unavailable: pre-existing non-e2e ADMIN; see live-qa-env.json reason';

type Role = 'STUDENT' | 'TEACHER';
type AuthUser = { id: string; email: string; username: string; role: Role | 'ADMIN'; lifecycleStatus: string };
type AuthSession = { token: string; user: AuthUser };
type Account = { id: string; username: string; status: string };
type CourseRevision = { courseId: string; title: string; revisionId: string; revisionNo: number; status: string };
type Language = { id: string; name: string; enabled: boolean; judgeSupported: boolean; readOnly: boolean };
type AuditEvent = { targetId: string; action: string; createdAt: string; actorId: string; reason: string | null };
type ApiPage<T> = { items: T[]; pagination: { size: number } };

const browserTest = test.extend<{ livePage: Page }>({
  livePage: async ({ page }, use) => {
    const monitor = attachBackendAndErrorMonitor(page);
    try {
      await use(page);
    } finally {
      try {
        monitor.assertNoServerOrPageErrors();
      } finally {
        monitor.detach();
      }
    }
  },
});

function expectBackend(response: Pick<APIResponse, 'headers' | 'status' | 'url'>): void {
  expect(response.headers()['x-algolearner-source'], response.url()).toBe('backend');
  expect(response.status(), response.url()).toBeLessThan(500);
}

async function apiData<T>(response: APIResponse, status = 200): Promise<T> {
  expectBackend(response);
  expect(response.status(), response.url()).toBe(status);
  const body = (await response.json()) as { success: boolean; data: T };
  expect(body.success, response.url()).toBe(true);
  return body.data;
}

function apiAuth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

function tokenOf({ accessToken }: RegisteredQaUser): string {
  if (!accessToken) throw new Error('Verified QA account has no access token');
  return accessToken;
}

function apiResponse(page: Page, path: string, method = 'GET') {
  return page.waitForResponse(response =>
    new URL(response.url()).pathname === path && response.request().method() === method,
  { timeout: WAIT });
}

async function uiLogin(page: Page, identity: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Username or email').fill(identity);
  await page.getByLabel('Password', { exact: true }).fill(password);
  const [response] = await Promise.all([
    apiResponse(page, `${AUTH}/login`, 'POST'),
    page.getByRole('button', { name: 'Sign in', exact: true }).click(),
  ]);
  expectBackend(response);
  expect(response.status()).toBe(200);
  await expect(page).toHaveURL(DASHBOARD_URL, { timeout: WAIT });
}

function loginRequest(request: APIRequestContext, identity: string, password: string) {
  return request.post(`${AUTH}/login`, { data: { usernameOrEmail: identity, password, rememberMe: false } });
}

async function apiLogin(request: APIRequestContext, identity: string, password: string): Promise<string> {
  const session = await apiData<AuthSession>(await loginRequest(request, identity, password));
  expect(Boolean(session.token), 'Successful login must issue an access token').toBe(true);
  return session.token;
}

function registration(username: string, role: string) {
  return {
    username, email: `${username}@algolearner.local`, password: PASSWORD, confirmPassword: PASSWORD,
    role, termsAccepted: true, privacyAccepted: true,
  };
}

async function registerLocktarget(request: APIRequestContext, role: Role, tag: string) {
  const username = `${buildQaIdentifier(tag, 39)}_locktarget`;
  const data = registration(username, role);
  const started = Date.now() - 1_500;
  const created = await request.post(`${AUTH}/register`, { data });
  if (created.status() === 201) {
    recordCreatedQaEntity({ entityType: 'account', identifier: username, email: data.email, username, role, tag });
  }
  await apiData(created, 201);
  const code = await waitForMailpitOtp(data.email, {
    minCreatedAfterMs: started, subjectIncludes: 'registration code', timeoutMs: 35_000,
  });
  const session = await apiData<AuthSession>(await request.post(`${AUTH}/verify-otp`, {
    data: { email: data.email, code, purpose: 'REGISTER' },
  }));
  expect(session.user).toMatchObject({ username, role });
  expect(Boolean(session.user.id && session.token)).toBe(true);
  return { ...data, id: session.user.id, token: session.token };
}

function suspensionPath(target: { username: string; id: string }): string {
  expect(target.username).toMatch(/^e2e_qa_.+_locktarget$/);
  return `${ACCOUNTS}/${target.id}/suspend`;
}

function classroomData(tag: string) {
  return { name: buildQaIdentifier(tag), description: 'Live QA classroom', joinMode: 'AUTO_JOIN' };
}

type Query = Record<string, string>;

const fuzzParams: Query[] = [
  { q: "%_'\"<script>" },
  { page: '-1' },
  { size: '99999' },
  { size: 'abc' },
  { from: '2026-12-31T00:00:00Z', to: '2026-01-01T00:00:00Z' },
  { unreadOnly: 'maybe' },
  { type: '<script>' },
];

async function fuzzQuery(request: APIRequestContext, path: string, headers?: ReturnType<typeof apiAuth>) {
  for (const params of fuzzParams) {
    const response = await request.get(path, { headers, params });
    expectBackend(response);
    expect([200, 400, 401, 403, 404, 422], `BUG: ${response.url()} returned an unexpected status`).toContain(response.status());
    if (response.status() === 200 && params.size === '99999') {
      const data = await apiData<Partial<ApiPage<unknown>> & { size?: number }>(response);
      const size = data.pagination?.size ?? data.size;
      if (size !== undefined) expect(size, `BUG: ${path} did not cap page size`).toBeLessThanOrEqual(100);
      if (data.items) expect(data.items.length, `BUG: ${path} returned too many items`).toBeLessThanOrEqual(100);
    }
  }
}

test('admin API rejects guest, Student, and Teacher across the RBAC matrix', async ({ request }) => {
  const student = await registerLocktarget(request, 'STUDENT', 'rbac_student');
  const teacher = await registerLocktarget(request, 'TEACHER', 'rbac_teacher');
  const getPaths = [ACCOUNTS, AUDIT, LANGUAGES, REVIEWS, `${ADMIN}/dashboard`,
    `${EXPORT}?${new URLSearchParams(EXPORT_PARAMS)}`];

  for (const { actor, status, target } of [
    { actor: 'guest', status: 401, target: student },
    { actor: 'Student', status: 403, target: student },
    { actor: 'Teacher', status: 403, target: teacher },
  ]) {
    const headers = actor === 'guest' ? {} : apiAuth(target.token);
    const mutations = [
      { method: 'PATCH', path: `${LANGUAGES}/QA_NOT_A_RUNTIME`, data: { enabled: false } },
      { method: 'POST', path: suspensionPath(target), data: { reason: 'Dedicated QA RBAC account suspension check', endsAt: new Date(Date.now() + 60_000).toISOString() } },
    ];
    for (const path of getPaths) {
      const response = await request.get(path, { headers });
      expectBackend(response);
      expect.soft(response.status(), `BUG: ${actor} GET ${path} must return ${status}`).toBe(status);
    }
    for (const { method, path, data } of mutations) {
      const response = await request.fetch(path, { method, headers, data });
      expectBackend(response);
      expect.soft(response.status(), `BUG: ${actor} ${method} ${path} must return ${status}`).toBe(status);
    }
  }
});

browserTest('guest is redirected to login from every admin page', async ({ livePage: page }) => {
  for (const path of ADMIN_PAGES) {
    await page.goto(path);
    await expect.soft(page, `BUG: guest can enter ${path}`).toHaveURL(LOGIN_URL, { timeout: WAIT });
    await expect(page.getByRole('list', { name: 'Managed user accounts' })).toBeHidden();
  }
});

test.describe('verified Student and Teacher', () => {
  test.describe.configure({ mode: 'serial' });
  let student: RegisteredQaUser;
  let teacher: RegisteredQaUser;

  test.beforeAll(async ({ playwright }) => {
    const setup = await playwright.request.newContext({ baseURL: BASE_URL });
    try {
      student = await registerAndVerifyUser(setup, { role: 'STUDENT', tag: 'role_student' });
      teacher = await registerAndVerifyUser(setup, { role: 'TEACHER', tag: 'role_teacher' });
    } finally {
      await setup.dispose();
    }
  });

  for (const role of ['STUDENT', 'TEACHER'] as const) {
    browserTest(`${role} is redirected away from every admin page`, async ({ livePage: page }) => {
      const user = role === 'STUDENT' ? student : teacher;
      await uiLogin(page, user.username, user.password);
      for (const path of ADMIN_PAGES) {
        await page.goto(path);
        await expect.soft(page, `BUG: ${role} can enter ${path}`).not.toHaveURL(/\/admin(?:\/|$)/, { timeout: WAIT });
        await expect(page.getByRole('list', { name: 'Managed user accounts' })).toBeHidden();
      }
    });
  }

  test('Teacher creates a classroom and Student cannot create or join by bogus code', async ({ request }) => {
    const studentHeaders = apiAuth(tokenOf(student));
    const deniedClass = classroomData('student_class');
    const denied = await request.post(CLASSROOMS, { headers: studentHeaders, data: deniedClass });
    if (denied.status() === 201) {
      const { id } = await apiData<{ id: string }>(denied, 201);
      recordCreatedQaEntity({ entityType: 'classroom', identifier: deniedClass.name, id, tag: 'unexpected_student_classroom' });
    }
    expectBackend(denied);
    expect.soft(denied.status(), 'BUG: Student can create a classroom').toBe(403);

    const data = classroomData('teacher_class');
    const response = await request.post(CLASSROOMS, { headers: apiAuth(tokenOf(teacher)), data });
    const classroom = await apiData<{ id: string; name: string }>(response, 201);
    recordCreatedQaEntity({ entityType: 'classroom', identifier: data.name, id: classroom.id, tag: 'teacher_class' });
    expect(classroom.name).toBe(data.name);

    const joined = await request.post(`${CLASSROOMS}/join`, { headers: studentHeaders, data: { classCode: '!invalid!' } });
    expectBackend(joined);
    expect(joined.status(), 'BUG: Student joined a classroom with a bogus code').toBeGreaterThanOrEqual(400);
  });

  test('Student and Teacher APIs handle malformed query inputs and reject oversized bios', async ({ request }) => {
    for (const user of [student, teacher]) {
      const headers = apiAuth(tokenOf(user));
      await fuzzQuery(request, `${API}/notifications`, headers);
      await fuzzQuery(request, ME, headers);
      const oversized = await request.patch(ME, { headers, data: { shortBio: ADVERSARIAL_CASES.long5500 } });
      expectBackend(oversized);
      expect.soft(oversized.status(), `BUG: ${user.role} can save an oversized bio`).toBe(400);
    }
    const marker = buildQaIdentifier('unknown_profile');
    for (const name of ["%_'<script>", `${marker}'"\\%_`, `'${marker}''`]) {
      await fuzzQuery(request, `${API}/users/${encodeURIComponent(name)}/profile`);
    }
  });

  test('profile rejects role as an unknown field and retains the stored role', async ({ request }) => {
    for (const user of [student, teacher]) {
      const headers = apiAuth(tokenOf(user));
      const before = await apiData<{ role: Role; fullName: string | null }>(await request.get(ME, { headers }));
      expect(before.role).toBe(user.role);
      const update = await request.patch(ME, { headers, data: { fullName: 'x', role: 'ADMIN' } });
      expectBackend(update);
      expect.soft(update.status(), `BUG: ${user.role} profile accepted a role update`).toBe(400);
      const after = await apiData<{ role: Role; fullName: string | null }>(await request.get(ME, { headers }));
      expect(after, 'BUG: invalid profile PATCH mutated role or display name').toMatchObject(before);
    }
  });

  browserTest('Student cannot enter Teacher review queue, assessments, or course authoring', async ({ livePage: page }) => {
    await uiLogin(page, student.username, student.password);
    for (const path of ['/teacher/review-queue', '/teacher/assessments', '/teacher/courses']) {
      await page.goto(path);
      await expect.soft(page, `BUG: Student can enter ${path}`).toHaveURL(DASHBOARD_URL, { timeout: WAIT });
    }
  });
});

test('public registration rejects both ADMIN and admin roles', async ({ request }) => {
  for (const role of ['ADMIN', 'admin']) {
    const username = buildQaIdentifier('invalid_admin_role');
    const data = registration(username, role);
    const response = await request.post(`${AUTH}/register`, { data });
    if (response.status() === 201) {
      recordCreatedQaEntity({ entityType: 'account', identifier: username, email: data.email, username, tag: 'unexpected_admin_role' });
    }
    expectBackend(response);
    expect.soft(response.status(), `BUG: public registration accepted role ${role}`).toBe(400);
  }
});

async function adminLogin(request: APIRequestContext, env: LiveQaEnv & { adminTotpSecret?: string }) {
  return (await sharedAdminLogin(request, env)) as unknown as AuthSession;
}

async function openAdminPage(page: Page, path: string, expectedApi?: string): Promise<void> {
  if (expectedApi) {
    const [response] = await Promise.all([apiResponse(page, expectedApi), page.goto(path)]);
    expectBackend(response);
    expect(response.status()).toBe(200);
  } else {
    await page.goto(path);
  }
  await expect(page).toHaveURL(url => url.pathname === path, { timeout: WAIT });
}

async function expectAudit(request: APIRequestContext, headers: ReturnType<typeof apiAuth>, targetId: string) {
  const result = await apiData<ApiPage<AuditEvent>>(await request.get(AUDIT, {
    headers, params: { q: targetId, size: 100 },
  }));
  for (const entry of result.items) expect(entry.createdAt, `Audit timestamp for ${entry.action}`).toMatch(UTC_TIMESTAMP);
  return result.items.filter(entry => entry.targetId === targetId);
}

async function expectLanguagePersistence(page: Page, request: APIRequestContext, headers: ReturnType<typeof apiAuth>) {
  const languages = () => request.get(LANGUAGES, { headers }).then(response => apiData<Language[]>(response));
  const original = (await languages()).find(language => language.judgeSupported && !language.readOnly);
  if (!original) throw new Error('No writable Judge runtime is available for the policy persistence check');
  await openAdminPage(page, '/admin/settings', LANGUAGES);
  const settings = page.getByRole('region', { name: 'Supported Code Languages' });
  const runtime = settings.getByRole('article').filter({
    has: page.getByRole('heading', { name: original.name, exact: true }),
  });
  await expect(runtime).toBeVisible({ timeout: WAIT });
  const action = original.enabled ? 'Disable' : 'Enable';
  const toggle = runtime.getByRole('button', { name: new RegExp(`^${action}(?: ${original.name})?$`, 'i') });
  const readEnabled = async () => (await languages()).find(language => language.id === original.id)?.enabled;

  try {
    const apiPatched = await apiData<Language>(await request.patch(`${LANGUAGES}/${original.id}`, {
      headers, data: { enabled: !original.enabled },
    }));
    expect(apiPatched.enabled).toBe(!original.enabled);
    const apiRestored = await apiData<Language>(await request.patch(`${LANGUAGES}/${original.id}`, {
      headers, data: { enabled: original.enabled },
    }));
    expect(apiRestored.enabled).toBe(original.enabled);

    await expect.soft(toggle, `BUG: live Judge settings has no ${action} control for ${original.name}`).toBeVisible({ timeout: 5_000 });
    if (await toggle.isVisible()) {
      await toggle.click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('button', { name: `${action} ${original.name}`, exact: true }).click();
      await expect.poll(readEnabled, {
        timeout: WAIT, message: `BUG: toggling ${original.name} in settings did not persist to the backend`,
      }).toBe(!original.enabled);
      await page.reload();
      await expect(runtime).toBeVisible({ timeout: WAIT });
      expect(await readEnabled()).toBe(!original.enabled);
    }
  } finally {
    if ((await readEnabled()) !== original.enabled) {
      const restored = await apiData<Language>(await request.patch(`${LANGUAGES}/${original.id}`, {
        headers, data: { enabled: original.enabled },
      }));
      expect(restored.enabled).toBe(original.enabled);
      expect(await readEnabled()).toBe(original.enabled);
    }
  }
}

browserTest('Admin manages QA accounts and courses, exports reports, audits changes, and persists Judge settings', async ({ livePage: page, request }) => {
  const env = loadLiveQaEnv();
  test.skip(!env.adminAvailable, ADMIN_UNAVAILABLE);
  test.setTimeout(240_000);

  const session = await adminLogin(request, env);
  expect(session.user.role).toBe('ADMIN');
  expect(session.user.username.startsWith(env.qaPrefix)).toBe(true);
  expect(Boolean(session.token && session.user.id)).toBe(true);
  const headers = apiAuth(session.token);
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible({ timeout: WAIT });
  await page.evaluate(({ token, user }) => {
    localStorage.setItem('algolearner_token', token);
    localStorage.setItem('algolearner_user', JSON.stringify(user));
  }, session);

  const target = await registerLocktarget(request, 'STUDENT', 'acct_lock');
  const suspendPath = suspensionPath(target);
  const unsuspendPath = `${ACCOUNTS}/${target.id}/unsuspend`;
  const suspendReason = 'Live QA verifies suspension and session revocation';
  const unsuspendReason = 'Live QA restores the dedicated lock target';
  const endsAt = new Date(Date.now() + 10 * 60_000).toISOString();
  await apiData(await request.get(ME, { headers: apiAuth(target.token) }));

  await test.step('validate suspension reasons and verify Admin account protections', async () => {
    await openAdminPage(page, '/admin/accounts', ACCOUNTS);
    const accounts = page.getByRole('list', { name: 'Managed user accounts' });
    const search = page.getByPlaceholder('Search name, username, or email…');
    await search.fill(session.user.email);
    const adminRow = accounts.getByRole('listitem').filter({ has: page.getByText(session.user.email, { exact: true }) });
    await expect(adminRow).toBeVisible({ timeout: WAIT });
    await expect(adminRow.getByRole('button', { name: `Actions for ${session.user.username}` }),
      'BUG: Admin directory exposes an action menu for the current Admin').toBeHidden();
    const selfLock = await request.post(`${ACCOUNTS}/${session.user.id}/suspend`, {
      headers, data: { reason: suspendReason, endsAt },
    });
    expectBackend(selfLock);
    expect(selfLock.status(), 'BUG: Admin self-suspension was not rejected').toBe(400);

    const suspend = (reason: string) => request.post(suspendPath, { headers, data: { reason, endsAt } });
    const unsuspend = () => request.post(unsuspendPath, { headers, data: { reason: unsuspendReason } });
    try {
      let activeToken = target.token;
      for (const reason of ['', '   ', 'a', 'test', '123']) {
        const invalid = await suspend(reason);
        if (invalid.ok()) {
          await apiData(await unsuspend());
          activeToken = await apiLogin(request, target.email, target.password);
        }
        expectBackend(invalid);
        expect.soft(invalid.status(), `BUG: suspension accepted invalid reason ${JSON.stringify(reason)}`).toBe(400);
      }

      const locked = await apiData<Account>(await suspend(suspendReason));
      expect(locked).toMatchObject({ id: target.id, status: 'SUSPENDED' });
      const blocked = await request.get(ME, { headers: apiAuth(activeToken) });
      expectBackend(blocked);
      expect.soft([401, 403], 'BUG: suspension left an active JWT authorized').toContain(blocked.status());
      const loggedOut = await loginRequest(request, target.email, target.password);
      expectBackend(loggedOut);
      expect.soft(loggedOut.status(), 'BUG: suspended account could sign in').toBe(403);

      await search.fill(target.username);
      const lockedRow = accounts.getByRole('listitem').filter({ hasText: target.username });
      await expect(lockedRow.getByText('Suspended', { exact: true })).toBeVisible({ timeout: WAIT });
      await expect(lockedRow.getByRole('button', { name: `Actions for ${target.username}` })).toBeVisible();
    } finally {
      const listed = await apiData<ApiPage<Account>>(await request.get(ACCOUNTS, { headers, params: { q: target.username } }));
      if (listed.items.some(account => account.id === target.id && account.status === 'SUSPENDED')) {
        const unlocked = await apiData<Account>(await unsuspend());
        expect(unlocked).toMatchObject({ id: target.id, status: 'ACTIVE' });
      }
    }

    const recovered = await apiLogin(request, target.email, target.password);
    await apiData(await request.get(ME, { headers: apiAuth(recovered) }));
    await openAdminPage(page, '/admin/accounts', ACCOUNTS);
    await search.fill(target.username);
    await expect(accounts.getByRole('listitem').filter({ hasText: target.username }).getByText('Active', { exact: true }))
      .toBeVisible({ timeout: WAIT });
  });

  const courseId = await test.step('submit a Teacher course and moderate the exact pending revision', async () => {
    const teacher = await registerAndVerifyUser(request, { role: 'TEACHER', tag: 'course_author' });
    const author = apiAuth(tokenOf(teacher));
    const metadata = { title: buildQaIdentifier('course_moderation'), description: 'Live QA contribution',
      level: 'BEGINNER', topic: 'Algorithms', estimatedMinutes: 10 };
    const course = await apiData<{ id: string }>(await request.post(`${API}/courses`, { headers: author, data: metadata }), 201);
    recordCreatedQaEntity({ entityType: 'course', identifier: metadata.title, id: course.id, tag: 'course_moderation' });
    const coursePath = `${API}/courses/${course.id}`;
    const saved = await apiData<{ summary: CourseRevision }>(await request.put(`${coursePath}/contribution`, {
      headers: author,
      data: { ...metadata, lessons: [{ title: 'QA lesson', estimatedMinutes: 10, preview: true,
        blocks: [{ type: 'TEXT', text: 'An example of algorithm reasoning.' }] }], quizzes: [] },
    }));
    expect(saved.summary.status).toBe('DRAFT');

    const submitted = await apiData<CourseRevision>(await request.post(`${coursePath}/review-requests`, { headers: author }));
    expect(submitted).toMatchObject({ courseId: course.id, title: metadata.title, status: 'PENDING_REVIEW' });
    const queue = await apiData<ApiPage<CourseRevision>>(await request.get(REVIEWS, {
      headers, params: { status: 'PENDING_REVIEW', size: 100 },
    }));
    expect(queue.items).toContainEqual(expect.objectContaining({ revisionId: submitted.revisionId, courseId: course.id }));

    await openAdminPage(page, '/admin/submissions', REVIEWS);
    await expect(page.getByRole('link', { name: 'Manage public courses' })).toBeVisible({ timeout: WAIT });
    const categories = page.getByRole('tablist', { name: 'Moderation categories' });
    await categories.getByRole('tab', { name: /Public Courses/ }).click();
    await page.getByRole('searchbox', { name: 'Search public courses' }).fill(metadata.title);
    await expect(page.getByRole('button').filter({
      has: page.getByText(metadata.title, { exact: true }),
    })).toBeVisible({ timeout: WAIT });

    const moderated = await apiData<CourseRevision>(await request.post(`${ADMIN}/courses/${course.id}/reviews`, {
      headers, data: { decision: 'APPROVE', reason: 'Live QA reviewed the sample contribution', publish: false },
    }));
    expect(moderated).toMatchObject({ revisionId: submitted.revisionId, courseId: course.id, status: 'APPROVED' });
    return course.id;
  });

  await test.step('export a bounded report and restrict Admin classroom membership', async () => {
    await openAdminPage(page, '/admin/reports');
    await expect(page.getByRole('link', { name: 'System reports' })).toBeVisible({ timeout: WAIT });
    await expect(page.getByRole('region', { name: 'Report templates' })).toBeVisible({ timeout: WAIT });
    await expect(page.getByRole('region', { name: 'Export controls' })).toBeVisible({ timeout: WAIT });
    const from = '2026-01-01T00:00:00Z';
    const to = '2026-01-02T00:00:00Z';
    const valid = await request.get(EXPORT, { headers, params: { ...EXPORT_PARAMS, from, to } });
    expectBackend(valid);
    expect(valid.status()).toBe(200);
    expect(valid.headers()['content-type']).toMatch(/^text\/csv/i);
    for (const invalidFrom of [to, '2026-01-03T00:00:00Z']) {
      const invalid = await request.get(EXPORT, { headers, params: { ...EXPORT_PARAMS, from: invalidFrom, to } });
      expectBackend(invalid);
      expect.soft(invalid.status(), 'BUG: report accepted a non-increasing date range').toBe(400);
    }

    const data = classroomData('admin_no_owner');
    const create = await request.post(CLASSROOMS, { headers, data });
    if (create.status() === 201) {
      const { id } = await apiData<{ id: string }>(create, 201);
      recordCreatedQaEntity({ entityType: 'classroom', identifier: data.name, id, tag: 'unexpected_admin_classroom' });
    }
    expectBackend(create);
    expect.soft(create.status(), 'BUG: Admin created a classroom without an ownerId').toBe(403);
    const join = await request.post(`${CLASSROOMS}/join`, { headers, data: { classCode: '!invalid!' } });
    expectBackend(join);
    expect.soft(join.status(), 'BUG: Admin was not blocked from joining a classroom').toBe(403);
  });

  await test.step('show audit workspaces and verify persisted UTC audit events', async () => {
    await openAdminPage(page, '/admin/security-audit', AUDIT);
    await expect(page.getByRole('table', { name: 'Security audit events' })).toBeVisible({ timeout: WAIT });
    await openAdminPage(page, '/admin/system-logs');
    await expect(page.getByRole('heading', { name: 'Technical Logs', exact: true })).toBeVisible({ timeout: WAIT });

    const accounts = await expectAudit(request, headers, target.id);
    expect(accounts).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: 'SUSPEND', actorId: session.user.id, reason: suspendReason }),
      expect.objectContaining({ action: 'UNSUSPEND', actorId: session.user.id, reason: unsuspendReason }),
    ]));
    expect(await expectAudit(request, headers, courseId)).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: 'PUBLIC_COURSE_REVIEWED', actorId: session.user.id }),
    ]));
    await fuzzQuery(request, AUDIT, headers);
    await fuzzQuery(request, `${API}/notifications`, headers);
    await fuzzQuery(request, ME, headers);
  });

  await test.step('verify and restore the Judge language toggle', async () => {
    await expectLanguagePersistence(page, request, headers);
  });
});
