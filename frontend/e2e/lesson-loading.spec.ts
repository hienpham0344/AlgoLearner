import { expect, test } from '@playwright/test';
import { installBackendFixture } from './backendFixture';
import { pendingTextPosition, expectTextPosition } from './loadingTextGeometry';

const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3101';
const time = '2026-11-11T00:00:00Z';
test('curriculum keeps filters, rail labels and lesson row positions while its data loads', async ({ page }) => {
  await installBackendFixture(page);
  await page.route('**/api/v1/classrooms/class-loading-lessons', route => route.fulfill({ json: { data: {
    id: 'class-loading-lessons', name: 'Algorithms', description: '', status: 'ACTIVE', ownerId: 'test-teacher',
    classCode: 'LESSONS1', joiningOpen: true, joinMode: 'AUTO_JOIN', codeLocked: false, codeExpiresAt: null,
    createdAt: time, updatedAt: time,
  } } }));
  let release: () => void = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/classrooms/class-loading-lessons/lessons', async route => {
    await pending;
    await route.fulfill({ json: { success: true, data: {
      items: [{ id: 'lesson-one', classroomId: 'class-loading-lessons', title: 'Recursion', status: 'PUBLISHED', completionMode: 'MANUAL', content: 'Theory', materialCount: 1, createdAt: time, updatedAt: time }],
      pagination: { page: 0, size: 20, totalElements: 1, totalPages: 1, isFirst: true, isLast: true },
    } } });
  });
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
  await page.goto(`${base}/teacher/classrooms/class-loading-lessons/lessons`);
  await expect(page.getByRole('heading', { name: 'Your curriculum' })).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole('searchbox', { name: 'Search curriculum lessons' })).toBeVisible();
  await expect(page.locator('.lesson-list-item[data-loading="true"]')).toHaveCount(3);
  const selectors = ['.lesson-library-bar', '.lesson-filter-bar', '.lesson-list-item', '.lesson-item-meta', '.lesson-list-copy h3', '.lesson-list-copy p', '.lesson-list-copy small'];
  const before = await Promise.all(selectors.map(selector => page.locator(selector).first().boundingBox()));
  const textPosition = await pendingTextPosition(page.locator('.lesson-list-copy h3').first());
  release();
  await expect(page.getByRole('heading', { name: 'Recursion', exact: true })).toBeVisible();
  await expectTextPosition(page.getByRole('heading', { name: 'Recursion', exact: true }), textPosition);
  for (const [index, selector] of selectors.entries()) {
    const after = await page.locator(selector).first().boundingBox();
    expect(Math.abs(before[index]!.x - after!.x), `${selector} x`).toBeLessThanOrEqual(1);
    expect(Math.abs(before[index]!.y - after!.y), `${selector} y`).toBeLessThanOrEqual(1);
  }
});
