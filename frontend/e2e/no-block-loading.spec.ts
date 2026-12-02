import { expect, test, type Page } from '@playwright/test';
import { installBackendFixture } from './backendFixture';

const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3101';
const preview = { items: [], totalElements: 0, hasMore: false };
const teacherData = { role: 'TEACHER', generatedAt: '2026-11-29T00:00:00Z', displayTimeZone: 'Asia/Ho_Chi_Minh',
  classrooms: preview, classroomStatistics: preview, openOrUpcomingAssignments: preview,
  ungradedSubmissions: preview, recentSubmissions: preview, recentNotifications: preview,
  pendingContributions: { courseCount: 0, problemCount: 0 } };

async function session(page: Page, role: string) {
  await installBackendFixture(page);
  await page.addInitScript(identity => localStorage.setItem('algolearner_token', `fixture-${identity}`), role);
}

test('teacher dashboard keeps its contextual loader, then renders the real dashboard', async ({ page }) => {
  await session(page, 'teacher');
  let release: () => void = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/dashboards/teacher', async route => {
    await pending;
    await route.fulfill({ headers: { 'x-algolearner-source': 'backend' }, json: { success: true, data: teacherData } });
  });
  await page.goto(`${base}/dashboard`);
  await expect(page.getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();
  await expect(page.getByRole('status', { name: /Loading .* dashboard/ })).toBeVisible();
  await expect(page.locator('main .loading-bone').first()).toBeVisible();
  await expect(page.locator('main .loading-line')).toHaveCount(0);
  await expect(page.locator('.dashboard-learning-card')).toBeVisible();
  release();
  await expect(page.getByRole('heading', { name: 'Keep the class moving.' })).toBeVisible();
  await expect(page.getByText('No open or upcoming assignments.', { exact: true })).toBeVisible();
  await expect(page.getByRole('status', { name: /Loading .* dashboard/ })).toHaveCount(0);
});

for (const role of ['student', 'admin']) {
  test(`${role} dashboard keeps its contextual loader while pending`, async ({ page }) => {
    await session(page, role);
    let release: () => void = () => {};
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route(role === 'student' ? '**/api/v1/dashboards/student' : '**/api/v1/admin/dashboard', async route => {
      await pending;
      await route.fulfill({ status: 503, headers: { 'x-algolearner-source': 'backend' }, json: { message: 'Unavailable' } });
    });
    await page.goto(`${base}/dashboard`);
    await expect(page.getByRole('status', { name: /Loading .* dashboard/ })).toBeVisible();
    await expect(page.locator('main .loading-bone').first()).toBeVisible();
    await expect(page.locator('main .loading-line')).toHaveCount(0);
    release();
    await expect(page.getByRole('alert')).toBeVisible();
  });
}

test('teacher dashboard keeps retry behavior after an API failure', async ({ page }) => {
  await session(page, 'teacher');
  let failed = true;
  await page.route('**/api/v1/dashboards/teacher', route => failed
    ? route.fulfill({ status: 503, headers: { 'x-algolearner-source': 'backend' }, json: { message: 'Unavailable' } })
    : route.fulfill({ headers: { 'x-algolearner-source': 'backend' }, json: { success: true, data: teacherData } }));
  await page.goto(`${base}/dashboard`);
  await expect(page.getByRole('heading', { name: 'Dashboard unavailable.' })).toBeVisible();
  failed = false;
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Keep the class moving.' })).toBeVisible();
});

test('loading preview no longer displays the inline panel demo', async ({ page }) => {
  await installBackendFixture(page);
  await page.goto(`${base}/preview/loading`);
  await expect(page.getByRole('button', { name: 'Profile skeleton', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Inline loading preview' })).toHaveCount(0);
  await expect(page.getByText('WITHIN A PANEL', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Loading notifications…', { exact: true })).toHaveCount(0);
});
