import { test, expect, type Page, type APIRequestContext, type APIResponse, type Response } from '@playwright/test';
import {
  ADVERSARIAL_CASES,
  attachBackendAndErrorMonitor,
  buildQaIdentifier,
  recordCreatedQaEntity,
  registerAndVerifyUser,
  waitForMailpitOtp,
  type RegisteredQaUser,
} from './helpers/liveStackHelper';

const BASE_URL = 'http://127.0.0.1:3000';
const API = '/api/v1';
const AUTH = `${API}/auth`;
const ME = `${API}/users/me/profile`;
const LOGIN_URL = /\/login(?:[?#].*)?$/;
const DASHBOARD_URL = /\/dashboard(?:[?#].*)?$/;
const WAIT = 20_000;
const PASSWORD = 'QaPass123!Aa';
const bioPlaceholder = "A few words about your learning goals, favorite languages, or algorithms you're tackling...";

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

function apiResponse(page: Page, path: string, method = 'GET', timeout = WAIT) {
  return page.waitForResponse(response =>
    new URL(response.url()).pathname === path && response.request().method() === method,
  { timeout });
}

async function uiAction(page: Page, path: string, method: string, action: () => Promise<void>, status = 200) {
  const [response] = await Promise.all([apiResponse(page, path, method), action()]);
  expectBackend(response);
  expect(response.status(), `${method} ${path}`).toBe(status);
}

async function uiLogin(page: Page, identity: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Username or email').fill(identity);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await uiAction(page, `${AUTH}/login`, 'POST', () => page.getByRole('button', { name: 'Sign in' }).click());
  await expect(page).toHaveURL(DASHBOARD_URL, { timeout: WAIT });
}

function loginRequest(request: APIRequestContext, identity: string, password: string) {
  return request.post(`${AUTH}/login`, { data: { usernameOrEmail: identity, password, rememberMe: false } });
}

async function apiLogin(request: APIRequestContext, identity: string, password: string): Promise<string> {
  const { token } = await apiData<{ token: string }>(await loginRequest(request, identity, password));
  expect(Boolean(token), 'Successful login must issue an access token').toBe(true);
  return token;
}

async function expectInvalidCredentials(request: APIRequestContext, identity: string, password: string) {
  const response = await loginRequest(request, identity, password);
  expectBackend(response);
  expect(response.status(), 'BUG: old password must be rejected').toBe(401);
  expect(await response.json()).toMatchObject({ success: false, errorCode: 'INVALID_CREDENTIALS' });
}

function registration(tag: string) {
  const username = buildQaIdentifier(tag);
  return {
    username, email: `${username}@algolearner.local`, password: PASSWORD, confirmPassword: PASSWORD,
    role: 'STUDENT', termsAccepted: true, privacyAccepted: true,
  };
}

function recordAccount({ username, email }: { username: string; email: string }, tag: string, identifier = username) {
  recordCreatedQaEntity({ entityType: 'account', identifier, username, email, role: 'STUDENT', tag });
}

async function registerPending(request: APIRequestContext, tag: string) {
  const account = registration(tag);
  const response = await request.post(`${AUTH}/register`, { data: account });
  if (response.status() === 201) recordAccount(account, tag);
  await apiData<{ email: string }>(response, 201);
  return account;
}

function requireToken(token: string | null): string {
  if (!token) throw new Error('Verified QA account has no access token');
  return token;
}

browserTest('guest is redirected from protected routes and unknown profiles stay private', async ({ livePage: page, request }) => {
  await page.goto('/courses');
  await expect(page).toHaveURL(LOGIN_URL, { timeout: WAIT });
  const courses = await request.get(`${API}/courses`);
  expectBackend(courses);
  expect(courses.status()).toBe(401);

  for (const path of ['/dashboard', '/profile', '/account/security', '/notifications', '/student/courses', '/teacher/courses']) {
    await page.goto(path);
    await expect(page, `BUG: guest entered ${path}`).toHaveURL(LOGIN_URL, { timeout: WAIT });
  }

  const username = buildQaIdentifier('missing_profile');
  await uiAction(page, `${API}/users/${username}/profile`, 'GET', async () => { await page.goto(`/u/${username}`); }, 404);
  await expect(page.getByRole('heading', { name: 'Profile unavailable.' })).toBeVisible({ timeout: WAIT });
});

for (const role of ['STUDENT', 'TEACHER'] as const) {
  browserTest(`${role} registers, verifies, signs out and back in, and sees live notifications`, async ({ livePage: page, request }) => {
    const [firstDashboard, user] = await Promise.all([
      apiResponse(page, `${API}/dashboards/${role.toLowerCase()}`, 'GET', 60_000),
      registerAndVerifyUser(page, { role, tag: 'ui_signup' }),
    ]);
    await expect(page).toHaveURL(DASHBOARD_URL, { timeout: WAIT });
    expectBackend(firstDashboard);
    expect(firstDashboard.status()).toBe(200);

    await page.locator('summary:visible').filter({ hasText: 'Account menu' }).click();
    await uiAction(page, `${AUTH}/logout`, 'POST', () => page.getByRole('button', { name: 'Sign out' }).click());
    await expect(page).toHaveURL(LOGIN_URL, { timeout: WAIT });
    await expect.poll(() => page.evaluate(() => localStorage.getItem('algolearner_token'))).toBeNull();

    const [secondDashboard] = await Promise.all([
      apiResponse(page, `${API}/dashboards/${role.toLowerCase()}`),
      uiLogin(page, role === 'STUDENT' ? user.username : user.email, user.password),
    ]);
    expectBackend(secondDashboard);
    expect(secondDashboard.status()).toBe(200);
    const token = requireToken(await page.evaluate(() => localStorage.getItem('algolearner_token')));

    await uiAction(page, `${API}/notifications`, 'GET', async () => { await page.goto('/notifications'); });
    await expect(page.getByRole('region', { name: 'All notifications' })).toBeVisible({ timeout: WAIT });
    const headers = apiAuth(token);
    const notifications = await apiData<{ items: unknown[] }>(await request.get(`${API}/notifications`, { headers }));
    expect(Array.isArray(notifications.items)).toBe(true);
    const unread = await apiData<{ count: number }>(await request.get(`${API}/notifications/unread-count`, { headers }));
    expect(Number.isSafeInteger(unread.count)).toBe(true);
    expect(unread.count).toBeGreaterThanOrEqual(0);
  });
}

test.describe('verified QA identities', () => {
  test.describe.configure({ mode: 'serial' });

  let profileUser: RegisteredQaUser;
  let securityUser: RegisteredQaUser;
  let recoveryUser: RegisteredQaUser;

  test.beforeAll(async ({ playwright }) => {
    const setup = await playwright.request.newContext({ baseURL: BASE_URL });
    try {
      profileUser = await registerAndVerifyUser(setup, { role: 'STUDENT', tag: 'profile' });
      securityUser = await registerAndVerifyUser(setup, { role: 'STUDENT', tag: 'security' });
      recoveryUser = await registerAndVerifyUser(setup, { role: 'TEACHER', tag: 'recovery' });
    } finally {
      await setup.dispose();
    }
  });

  browserTest('rejects tampered access tokens in the API and browser', async ({ livePage: page, request }) => {
    const valid = requireToken(profileUser.accessToken);
    await apiData(await request.get(ME, { headers: apiAuth(valid) }));

    const changedSignature = valid.slice(0, -1) + (valid.endsWith('A') ? 'Q' : 'A');
    const unsignedWithoutClaims = 'eyJhbGciOiJub25lIn0.e30.';
    for (const token of [changedSignature, unsignedWithoutClaims]) {
      const response = await request.get(ME, { headers: apiAuth(token) });
      expectBackend(response);
      expect(response.status(), 'BUG: invalid token accessed the private profile').toBe(401);

      await page.goto('/login');
      await page.getByRole('button', { name: 'Sign in' }).waitFor({ state: 'visible', timeout: WAIT });
      await page.evaluate(candidate => localStorage.setItem('algolearner_token', candidate), token);
      await uiAction(page, `${AUTH}/me`, 'GET', async () => { await page.goto('/dashboard'); }, 401);
      await expect(page, 'BUG: browser accepted an invalid access token').toHaveURL(LOGIN_URL, { timeout: WAIT });
    }
  });

  browserTest('changes password and immediately revokes a second session', async ({ livePage: page, playwright }) => {
    const first = await playwright.request.newContext({ baseURL: BASE_URL });
    const second = await playwright.request.newContext({ baseURL: BASE_URL });
    try {
      await uiLogin(page, securityUser.username, securityUser.password);
      await page.goto('/account/security');
      const newPassword = 'QaChanged245!Bb';
      await page.getByLabel('Current password', { exact: true }).fill(securityUser.password);
      await page.getByLabel('New password', { exact: true }).fill(newPassword);
      await page.getByLabel('Confirm new password', { exact: true }).fill(newPassword);
      await uiAction(page, `${AUTH}/change-password`, 'POST', () =>
        page.getByRole('button', { name: 'Change password', exact: true }).click());
      await expectInvalidCredentials(first, securityUser.email, securityUser.password);

      const firstHeaders = apiAuth(await apiLogin(first, securityUser.email, newPassword));
      const secondHeaders = apiAuth(await apiLogin(second, securityUser.email, newPassword));
      type Session = { id: string; createdAt: string; current: boolean };
      const sessions = await apiData<Session[]>(await second.get(`${AUTH}/sessions`, { headers: secondHeaders }));
      expect(sessions.length).toBeGreaterThanOrEqual(1);
      for (const session of sessions) expect(session.createdAt).toMatch(/Z$/);
      const current = sessions.find(session => session.current);
      if (!current) throw new Error('Second session is missing from the active session list');

      await apiData(await second.get(ME, { headers: secondHeaders }));
      const removed = await first.delete(`${AUTH}/sessions/${current.id}`, { headers: firstHeaders });
      expectBackend(removed);
      expect(removed.status()).toBe(204);
      const revoked = await second.get(ME, { headers: secondHeaders });
      expectBackend(revoked);
      expect(revoked.status(), 'BUG: revoked bearer can still access a private profile').toBe(401);
      await apiData(await first.get(ME, { headers: firstHeaders }));
    } finally {
      await Promise.all([first.dispose(), second.dispose()]);
    }
  });

  browserTest('resets password via Mailpit and rejects reuse of the reset OTP', async ({ livePage: page, request }) => {
    await page.goto('/forgot-password');
    await page.getByLabel('Username or email').fill(recoveryUser.email);
    const sendCode = () => page.getByRole('button', { name: 'Send reset code' }).click();
    const started = Date.now() - 1_500;
    let [sent] = await Promise.all([apiResponse(page, `${AUTH}/forgot-password`, 'POST'), sendCode()]);
    expectBackend(sent);
    if (sent.status() === 409) {
      expect(await sent.json()).toMatchObject({ errorCode: 'AMBIGUOUS_IDENTITY' });
      await page.getByLabel('Identify account by').click();
      await page.getByRole('option', { name: 'Email', exact: true }).click();
      [sent] = await Promise.all([apiResponse(page, `${AUTH}/forgot-password`, 'POST'), sendCode()]);
      expectBackend(sent);
    }
    expect(sent.status()).toBe(200);
    await expect(page).toHaveURL(/\/verify-otp\?/, { timeout: WAIT });
    const code = await waitForMailpitOtp(recoveryUser.email, {
      minCreatedAfterMs: started, subjectIncludes: 'password reset', timeoutMs: 35_000,
    });
    for (const [index, digit] of [...code].entries()) {
      await page.getByLabel(`Digit ${index + 1}`, { exact: true }).fill(digit);
    }
    await uiAction(page, `${AUTH}/verify-otp`, 'POST', () => page.getByRole('button', { name: 'Verify code' }).click());
    await expect(page).toHaveURL(/\/reset-password$/, { timeout: WAIT });
    const newPassword = 'QaReset678!Cc';
    await page.getByLabel('New password', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirm password', { exact: true }).fill(newPassword);
    await uiAction(page, `${AUTH}/reset-password`, 'POST', () => page.getByRole('button', { name: 'Update password' }).click());
    await expect(page).toHaveURL(LOGIN_URL, { timeout: WAIT });
    await uiLogin(page, recoveryUser.email, newPassword);
    await expectInvalidCredentials(request, recoveryUser.email, recoveryUser.password);

    const replay = await request.post(`${AUTH}/verify-otp`, {
      data: { email: recoveryUser.email, code, purpose: 'RESET_PASSWORD' },
    });
    expectBackend(replay);
    expect(replay.status(), 'BUG: reset OTP replay was not rejected').toBeGreaterThanOrEqual(400);
  });

  browserTest('persists profile edits, respects guest privacy, and keeps markup out of the DOM', async ({ livePage: page, browser }) => {
    await uiLogin(page, profileUser.username, profileUser.password);
    await page.goto('/profile');
    const displayName = page.getByRole('textbox', { name: 'Display name' });
    const bioField = page.getByPlaceholder(bioPlaceholder);
    const privacy = page.getByRole('tab', { name: 'Privacy' });
    const visibilitySwitch = page.locator('label[aria-label="Toggle public profile visibility"]');
    const visibility = visibilitySwitch.getByRole('checkbox');
    const publicApi = `${API}/users/${encodeURIComponent(profileUser.username)}/profile`;
    const publicUrl = `/u/${encodeURIComponent(profileUser.username)}`;
    const save = () => uiAction(page, ME, 'PATCH', () => page.getByRole('button', { name: 'Save changes' }).click());
    const bio = `Learning algorithms with ${profileUser.username}`;
    const name = 'QA profile display name';

    await displayName.fill(name, { timeout: WAIT });
    await bioField.fill(bio);
    await save();
    await page.reload();
    await expect(displayName).toHaveValue(name, { timeout: WAIT });
    await expect(bioField).toHaveValue(bio, { timeout: WAIT });

    const guestContext = await browser.newContext({ baseURL: BASE_URL });
    try {
      const guest = await guestContext.newPage();
      const monitor = attachBackendAndErrorMonitor(guest);
      try {
        await privacy.click();
        await expect(visibility).toBeEnabled({ timeout: WAIT });
        if (!(await visibility.isChecked())) {
          await uiAction(page, `${ME}/privacy`, 'PATCH', () => visibilitySwitch.click());
        }
        await uiAction(page, `${ME}/privacy`, 'PATCH', () => visibilitySwitch.click());
        const hidden = await guestContext.request.get(publicApi);
        expectBackend(hidden);
        expect([403, 404], 'BUG: private profile is exposed to a guest').toContain(hidden.status());
        await uiAction(guest, publicApi, 'GET', async () => { await guest.goto(publicUrl); }, hidden.status());
        await expect(guest.getByText(bio, { exact: true }), 'BUG: guest UI renders a private bio').toHaveCount(0);

        await uiAction(page, `${ME}/privacy`, 'PATCH', () => visibilitySwitch.click());
        expect(await apiData<{ shortBio: string }>(await guestContext.request.get(publicApi))).toMatchObject({ shortBio: bio });
        await uiAction(guest, publicApi, 'GET', async () => { await guest.reload(); });
        await expect(guest.getByText(bio, { exact: true })).toBeVisible({ timeout: WAIT });

        await page.goto('/profile?tab=profile');
        const scriptPayload = ADVERSARIAL_CASES.xssPayloads[0];
        const imgPayload = ADVERSARIAL_CASES.xssPayloads[1];
        await displayName.fill(scriptPayload);
        await bioField.fill(`${imgPayload} ${scriptPayload}`);
        await save();
        await uiAction(page, ME, 'GET', async () => { await page.reload(); });
        await expect(displayName).toHaveValue(scriptPayload, { timeout: WAIT });
        await expect(bioField).toHaveValue(`${imgPayload} ${scriptPayload}`, { timeout: WAIT });

        await uiAction(guest, publicApi, 'GET', async () => { await guest.reload(); });
        await expect(guest.getByText(`${imgPayload} ${scriptPayload}`, { exact: true })).toBeVisible({ timeout: WAIT });
        for (const viewed of [page, guest]) {
          await expect(viewed.locator('img[src="x"]'), 'BUG: profile markup became DOM elements').toHaveCount(0);
          expect(
            await viewed.evaluate(() => (window as unknown as { __xssExecuted?: boolean }).__xssExecuted),
            'BUG: XSS payload executed in browser',
          ).toBeUndefined();
        }
      } finally {
        try {
          monitor.assertNoServerOrPageErrors();
        } finally {
          monitor.detach();
        }
      }
    } finally {
      await guestContext.close();
    }
  });

  test('rejects case-insensitive duplicate identities and email-as-username registration', async ({ request }) => {
    const candidates = [
      { tag: 'duplicate_email', overrides: { email: profileUser.email.toUpperCase() }, statuses: [409] },
      { tag: 'duplicate_username', overrides: { username: profileUser.username.toUpperCase() }, statuses: [409] },
      { tag: 'email_as_username', overrides: { username: profileUser.email }, statuses: [400, 409] },
    ];
    for (const { tag, overrides, statuses } of candidates) {
      const payload = { ...registration(tag), ...overrides };
      const response = await request.post(`${AUTH}/register`, { data: payload });
      if (response.status() === 201) recordAccount(payload, tag);
      expectBackend(response);
      expect.soft(statuses, `BUG: unexpected registration result for ${tag}`).toContain(response.status());
    }
  });
});

browserTest('empty registration shows inline errors without sending a registration request', async ({ livePage: page }) => {
  const registrations: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === `${AUTH}/register` && request.method() === 'POST') {
      registrations.push(request.url());
    }
  });
  await page.goto('/register');
  await page.getByRole('button', { name: 'Create account' }).click();
  for (const label of ['Email address', 'Username', 'Password', 'Confirm password']) {
    await expect(page.getByLabel(label, { exact: true })).toHaveAttribute('aria-invalid', 'true', { timeout: WAIT });
  }
  await expect(page.getByText('Enter a valid email address.', { exact: true })).toBeVisible();
  await expect(page.getByText('Passwords must match.', { exact: true })).toBeVisible();
  expect(registrations, 'BUG: client sent an empty registration').toEqual([]);
});

test('rejects malformed registration fields and unknown properties', async ({ request }) => {
  const invalid: Array<[string, Record<string, string>]> = [
    ['blank username', { username: '   ' }],
    ['blank email', { email: '   ' }],
    ['at sign in username', { username: 'invalid@username' }],
    ['administrator role', { role: 'ADMIN' }],
    ['unknown field', { unexpected: 'value' }],
  ];
  for (const value of ['a', 'test', '123']) {
    invalid.push([`vague identity and password ${value}`, { username: value, password: value, confirmPassword: value }]);
  }
  for (const email of ADVERSARIAL_CASES.malformedEmails) invalid.push([`malformed email ${email}`, { email }]);
  for (const [index, password] of [...ADVERSARIAL_CASES.weakPasswords, ADVERSARIAL_CASES.over72ByteUtf8Password].entries()) {
    invalid.push([`invalid password case ${index + 1}`, { password, confirmPassword: password }]);
  }
  for (const [index, [name, fields]] of invalid.entries()) {
    const candidate = registration(`invalid_reg_${index}`);
    const payload = { ...candidate, ...fields };
    const response = await request.post(`${AUTH}/register`, { data: payload });
    if (response.status() === 201) recordAccount(payload, 'invalid_registration', candidate.username);
    expectBackend(response);
    expect.soft(response.status(), `BUG: ${name} must be rejected with 400`).toBe(400);
  }
});

test('blocks unverified login and exhausts a registration OTP after five wrong codes', async ({ request }) => {
  const started = Date.now() - 1_500;
  const account = await registerPending(request, 'otp_attempts');
  const login = await loginRequest(request, account.email, account.password);
  expectBackend(login);
  expect([401, 403], 'BUG: unverified account was allowed to sign in').toContain(login.status());
  const correct = await waitForMailpitOtp(account.email, {
    minCreatedAfterMs: started, subjectIncludes: 'registration code', timeoutMs: 35_000,
  });
  const wrong = correct === '000000' ? '000001' : '000000';
  for (const code of ['abcdef', ...Array<string>(5).fill(wrong), correct]) {
    const response = await request.post(`${AUTH}/verify-otp`, {
      data: { email: account.email, code, purpose: 'REGISTER' },
    });
    expectBackend(response);
    expect(response.status(), code === correct ? 'BUG: correct OTP still works after five wrong attempts' : 'Invalid OTP must return 400').toBe(400);
    expect(await response.json()).toMatchObject({ success: false, errorCode: 'INVALID_OTP' });
  }
});

test('rate-limits an immediate second OTP resend', async ({ request }) => {
  test.setTimeout(120_000);
  const account = await registerPending(request, 'otp_resend');
  const resend = () => request.post(`${AUTH}/resend-otp`, { data: { email: account.email, purpose: 'REGISTER' } });
  const initial = await resend();
  expectBackend(initial);
  expect(initial.status()).toBe(429);
  const retryAfter = Number(initial.headers()['retry-after']);
  expect(retryAfter).toBeGreaterThan(0);
  expect(retryAfter).toBeLessThanOrEqual(60);
  await new Promise<void>(resolve => setTimeout(resolve, retryAfter * 1_000 + 250));

  await apiData(await resend());
  const repeated = await resend();
  expectBackend(repeated);
  expect(repeated.status(), 'BUG: two consecutive OTP resends were accepted').toBe(429);
});

browserTest('double-clicking Create account creates at most one registration', async ({ livePage: page }) => {
  const account = registration('double_click');
  const responses: Promise<Response | null>[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === `${AUTH}/register` && request.method() === 'POST') {
      responses.push(request.response());
    }
  });
  await page.goto('/register');
  await page.getByLabel('Email address').fill(account.email);
  await page.getByLabel('Username').fill(account.username);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByLabel('Confirm password').fill(account.confirmPassword);
  await page.getByLabel(/I agree to the Terms of Service/).check();
  await page.getByLabel(/I accept the Privacy Policy/).check();
  const [first] = await Promise.all([
    apiResponse(page, `${AUTH}/register`, 'POST'),
    page.getByRole('button', { name: 'Create account', exact: true }).dblclick(),
  ]);
  if (first.status() === 201) recordAccount(account, 'double_click');
  await expect(page).toHaveURL(/\/verify-otp\?/, { timeout: WAIT });
  const submissions: number[] = [];
  for (const response of await Promise.all(responses)) {
    if (!response) throw new Error('Registration request returned no response');
    expectBackend(response);
    submissions.push(response.status());
  }
  expect(submissions.filter(status => status === 201), 'BUG: double-click did not create exactly one account').toHaveLength(1);
  expect(submissions.every(status => status === 201 || status === 409)).toBe(true);
});
