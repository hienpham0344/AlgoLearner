import { test, expect } from '@playwright/test';

test.skip(process.env.ALGOLEARN_LIVE_UI_CHECK !== '1', 'Run with playwright.live-ui.config.ts against the running backend');

test.afterEach(async ({ page }, info) => {
  if (info.status !== info.expectedStatus && !page.isClosed()) {
    await page.screenshot({ path: info.outputPath('failure.png'), fullPage: true }).catch(() => {});
  }
});

test('running UI proxies to the real backend', async ({ request }) => {
  const status = await request.get('/api/v1/status');
  expect(status.status()).toBe(200);
  expect(status.headers()['x-algolearner-source']).toBe('backend');
  expect((await status.json()).data.source).toBe('backend');
});

for (const role of ['TEACHER', 'STUDENT', 'ADMIN'] as const) {
  test(`${role} live pages use the shared UI with real data and no business mutations`, async ({ page }, info) => {
    const identity = process.env[`LIVE_${role}_EMAIL`] || process.env[`LIVE_${role}_USERNAME`];
    const password = process.env[`LIVE_${role}_PASSWORD`];
    test.skip(!identity || !password, `Requires a dedicated ${role} account`);
    const mutations: string[] = [];
    const failures: string[] = [];
    const reads: string[] = [];
    await page.route('**/api/v1/**', route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method()) && !/^\/api\/v1\/auth\/(login|refresh-token)$/.test(path)) {
        mutations.push(`${request.method()} ${path.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/g, ':id')}`);
        return route.abort('blockedbyclient');
      }
      return route.continue();
    });
    page.on('pageerror', failure => failures.push(failure.message));
    page.on('response', response => {
      const path = new URL(response.url()).pathname;
      if (path.startsWith('/api/v1/')) reads.push(`${response.status()} ${path.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/g, ':id').replace(/\/users\/[^/]+\/profile/, '/users/:username/profile')}`);
    });
    const waitForRead = (path: string) => page.waitForResponse(response =>
      new URL(response.url()).pathname === path && response.request().method() === 'GET', { timeout: 45_000 })
      .catch(() => { throw new Error(`No response for GET ${path.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/g, ':id')}. Observed: ${reads.slice(-20).join('; ')}`); });
    const expectRead = async (response: ReturnType<typeof waitForRead>, label: string) => {
      expect((await response).status(), `${label} must come from the real API`).toBe(200);
    };
    await page.goto('/login');
    await page.getByLabel('Username or email').fill(identity!);
    await page.getByLabel('Password', { exact: true }).fill(password!);
    const signedIn = page.waitForResponse(response => response.url().endsWith('/api/v1/auth/login'));
    const dashboard = waitForRead(role === 'ADMIN' ? '/api/v1/admin/dashboard' : `/api/v1/dashboards/${role.toLowerCase()}`);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    expect((await signedIn).status()).toBe(200);
    // The sign-in success screen redirects automatically; no race with its short-lived CTA.
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
    await expectRead(dashboard, 'Dashboard');
    await expect(page.getByText('Backend is not running', { exact: false })).toHaveCount(0);
    await expect(page.locator('.student-dashboard')).toBeVisible();
    await page.screenshot({ path: info.outputPath('dashboard.png'), fullPage: true });

    if (role !== 'ADMIN') {
      const profile = waitForRead('/api/v1/users/me/profile');
      await page.goto('/profile');
      await expectRead(profile, 'Profile');
      await expect(page.getByRole('textbox', { name: 'Display name' })).toBeVisible({ timeout: 30_000 });
    }

    const base = `/${role.toLowerCase()}/classrooms`;
    const listResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/api/v1/classrooms' && response.request().method() === 'GET');
    await page.goto(base);
    const list = await listResponse;
    expect(list.status()).toBe(200);
    const classes = (await list.json()).data.items as { id: string; name: string }[];
    await expect(page.getByRole('heading', { name: role === 'TEACHER' ? 'Classrooms & Teaching Spaces' : role === 'ADMIN' ? 'Global Classroom Administration' : 'My Classrooms & Learning Spaces', exact: true })).toBeVisible();
    if (classes.length > 0) {
      await expect(page.locator('.classroom-card').first()).toBeVisible();
      if (role === 'TEACHER') {
        await page.getByRole('button', { name: 'Create Class', exact: true }).first().click();
        await expect(page.getByRole('dialog').getByLabel('Code Expiration')).toBeVisible();
        await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
      }
      const classroom = classes[0];
      const classroomPath = `/api/v1/classrooms/${classroom.id}`;
      const overviewPaths = [classroomPath, ...(role === 'ADMIN' ? ['/members'] : ['/lessons', '/assignments', '/quizzes', '/announcements']).map(suffix => classroomPath + suffix)];
      const overviewResponses = overviewPaths.map(path => ({ path, response: waitForRead(path) }));
      await page.goto(`${base}/${encodeURIComponent(classroom.id)}`);
      await Promise.all(overviewResponses.map(({ path, response }) => expectRead(response, path.slice(classroomPath.length) || 'Classroom')));
      await expect(page.locator('.classroom-summary-card')).toBeVisible({ timeout: 30_000 });
      await page.screenshot({ path: info.outputPath('detail-desktop.png'), fullPage: true });
      await expect(page.locator('.classroom-summary-card h1')).toHaveText(classroom.name, { timeout: 15_000 });
      if (role === 'TEACHER') {
        await expect(page.locator('.classroom-metrics-strip')).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Teaching & Evaluation Hub' })).toBeVisible();
        const nav = page.getByRole('navigation', { name: 'Classroom sections' });
        await nav.getByRole('link', { name: /Members & Access/ }).click();
        await expect(page.getByRole('tab', { name: /Enrolled Students/ })).toBeVisible();
        await page.screenshot({ path: info.outputPath('members.png'), fullPage: true });
        await nav.getByRole('link', { name: 'Settings', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Class access' })).toBeVisible();
        await expect(page.getByRole('textbox', { name: 'Classroom name' })).toBeVisible();
      } else if (role === 'STUDENT') {
        await expect(page.getByRole('navigation', { name: 'Classroom sections' }).getByRole('link', { name: /Members|Class Code|Settings/i })).toHaveCount(0);
        await expect(page.locator('.classroom-summary-card').getByText('Code:', { exact: true })).toHaveCount(0);
      } else {
        await expect(page.getByRole('heading', { name: 'Classroom Policy & Access Overview' })).toBeVisible();
      }
      if (role !== 'ADMIN') {
        for (const section of ['lessons', 'assignments', 'quizzes']) {
          const sectionResponse = waitForRead(`${classroomPath}/${section}`);
          await page.goto(`${base}/${encodeURIComponent(classroom.id)}/${section}`);
          await expectRead(sectionResponse, section);
          await expect(page.locator('.student-dashboard')).toBeVisible({ timeout: 30_000 });
          await expect(page.getByText('Backend is not running', { exact: false })).toHaveCount(0);
          await expect(page.getByRole('alert')).toHaveCount(0);
        }
      }
      await page.goto(`${base}/${encodeURIComponent(classroom.id)}`);
      await expect(page.locator('.classroom-summary-card')).toBeVisible({ timeout: 30_000 });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: info.outputPath('detail-mobile.png'), fullPage: true });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    } else {
      info.annotations.push({ type: 'coverage', description: 'Account has no classrooms; detail routes could not be verified.' });
    }
    expect(mutations).toEqual([]);
    expect(failures).toEqual([]);
  });
}
