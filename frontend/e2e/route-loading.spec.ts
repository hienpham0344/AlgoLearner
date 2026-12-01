import { expect, test } from '@playwright/test';
import { installBackendFixture } from './backendFixture';

const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3101';
const classId = 'route-loading';
const time = '2026-11-11T00:00:00Z';

test('cold component shows dots, then pending data shows the destination curriculum skeleton', async ({ page }) => {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
  await page.route(`**/api/v1/classrooms/${classId}`, route => route.fulfill({ json: { data: {
    id: classId, name: 'Algorithms', description: '', status: 'ACTIVE', ownerId: 'test-teacher',
    classCode: 'LESSONS1', joiningOpen: true, joinMode: 'AUTO_JOIN', codeLocked: false, codeExpiresAt: null,
    createdAt: time, updatedAt: time,
  } } }));
  await page.goto(`${base}/profile`);
  await expect(page.getByRole('heading', { name: 'Personal information' })).toBeVisible();

  let releaseModule: () => void = () => {};
  let releaseData: () => void = () => {};
  const modulePending = new Promise<void>(resolve => { releaseModule = resolve; });
  const dataPending = new Promise<void>(resolve => { releaseData = resolve; });
  await page.route('**/src/features/classroom/lessons/pages/LessonWorkspacePage.tsx*', async route => {
    await modulePending;
    await route.continue();
  });
  await page.route(`**/api/v1/classrooms/${classId}/lessons`, async route => {
    await dataPending;
    await route.fulfill({ json: { success: true, data: [] } });
  });
  try {
    // Exercise a client-side location change after the app has started, with a cold destination.
    await page.evaluate(path => {
      history.pushState(null, '', path);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, `/teacher/classrooms/${classId}/lessons`);
    await expect(page.locator('.component-loading')).toBeVisible();
    await expect(page.locator('.component-loading-dots i')).toHaveCount(3);
    await expect(page.locator('.component-loading-label')).toHaveText('Loading…');
    await expect(page.locator('.profile-skeleton')).toHaveCount(0);
    releaseModule();
    await expect(page.getByRole('heading', { name: 'Your curriculum' })).toBeVisible({ timeout: 10000 });
    await expect(page.locator('.component-loading')).toHaveCount(0);
    await expect(page.locator('.lesson-list-item[data-loading="true"]')).toHaveCount(3);
    await expect(page.getByText('Loading page…', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Please wait a moment', { exact: true })).toHaveCount(0);
  } finally {
    releaseModule();
    releaseData();
  }
});

test('route loading changes keep authentication and role checks ahead of lesson requests', async ({ page }) => {
  await installBackendFixture(page);
  let lessonRequests = 0;
  page.on('request', request => { if (request.url().includes(`/api/v1/classrooms/${classId}`)) lessonRequests++; });
  await page.goto(`${base}/teacher/classrooms/${classId}/lessons`);
  await expect(page).toHaveURL(/\/login$/);
  expect(lessonRequests).toBe(0);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-student'));
  await page.goto(`${base}/teacher/classrooms/${classId}/quizzes`);
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(lessonRequests).toBe(0);
});

for (const owner of ['test-teacher', 'another-teacher']) {
  test(`classroom metadata shows the curriculum shell and checks owner ${owner} before lesson requests`, async ({ page }) => {
    await installBackendFixture(page);
    await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
    let release: () => void = () => {};
    const pending = new Promise<void>(resolve => { release = resolve; });
    let lessonRequests = 0;
    await page.route(`**/api/v1/classrooms/${classId}`, async route => {
      await pending;
      await route.fulfill({ json: { data: {
        id: classId, name: 'Algorithms', status: 'ACTIVE', ownerId: owner,
        createdAt: time, updatedAt: time,
      } } });
    });
    await page.route(`**/api/v1/classrooms/${classId}/lessons`, route => {
      lessonRequests++;
      return route.fulfill({ json: { success: true, data: { items: [], pagination: { page: 0, totalPages: 0, totalElements: 0 } } } });
    });
    try {
      await page.goto(`${base}/teacher/classrooms/${classId}/lessons`);
      await expect(page.getByRole('heading', { name: 'Your curriculum' })).toBeVisible();
      await expect(page.locator('.lesson-list-item[data-loading="true"]')).toHaveCount(3);
      await expect(page.locator('.loading-line')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Create lesson', exact: true })).toBeDisabled();
      expect(lessonRequests).toBe(0);
      release();
      if (owner === 'test-teacher') {
        await expect.poll(() => lessonRequests).toBeGreaterThan(0);
        await expect(page.getByRole('link', { name: 'Create lesson', exact: true })).toBeVisible();
      } else {
        await expect(page.getByRole('alert')).toContainText('Only the classroom owner');
        expect(lessonRequests).toBe(0);
      }
    } finally {
      release();
    }
  });
}
