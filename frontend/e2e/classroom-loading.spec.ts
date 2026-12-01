import { expect, test } from '@playwright/test';
import { installBackendFixture } from './backendFixture';
import { pendingTextPosition, expectTextPosition } from './loadingTextGeometry';

const origin = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3101';
const record = { id: 'class-loading', name: 'Graph Algorithms', description: 'Explore paths and trees.', status: 'ACTIVE',
  classCode: 'GRAPH777', codeLocked: false, joiningOpen: true, joinMode: 'AUTO_JOIN', ownerId: 'test-teacher',
  codeExpiresAt: null, createdAt: '2026-11-29T00:00:00Z', updatedAt: '2026-11-29T00:00:00Z' };

test('classroom loading occupies the final statistics, toolbar and card slots', async ({ page }) => {
  await installBackendFixture(page);
  let release: () => void = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/classrooms?**', async route => {
    const pageNumber = Number(new URL(route.request().url()).searchParams.get('page') ?? 0);
    if (pageNumber === 1) await pending;
    await route.fulfill({ json: { success: true, data: {
      items: [record], pagination: { page: pageNumber, size: 20, totalElements: 2, totalPages: 2,
        isFirst: pageNumber === 0, isLast: pageNumber === 1 },
    }, timestamp: record.createdAt } });
  });

  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
  await page.goto(`${origin}/teacher/classrooms`);
  await expect(page.locator('.classroom-card').first()).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('.classroom-card[aria-hidden="true"]')).toHaveCount(3);
  await expect(page.getByRole('textbox', { name: 'Search classrooms' })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));

  const selectors = ['.classroom-stats-grid', '.classroom-toolbar', '.classroom-card-grid',
    '.classroom-card-header', '.classroom-card-title', '.classroom-card-desc', '.classroom-card-foot'];
  const before: Record<string, { x: number; y: number; width: number; height: number }> = {};
  for (const selector of selectors) before[selector] = (await page.locator(selector).first().boundingBox())!;
  const textPosition = await pendingTextPosition(page.locator('.classroom-card-title').first());
  release();
  await expect(page.locator('.classroom-card[aria-hidden="true"]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Graph Algorithms', exact: true })).toBeVisible();
  await expectTextPosition(page.getByRole('link', { name: 'Graph Algorithms', exact: true }), textPosition);
  for (const selector of selectors) {
    const after = (await page.locator(selector).first().boundingBox())!;
    expect(Math.abs(before[selector].x - after.x), `${selector}: horizontal alignment`).toBeLessThanOrEqual(1);
    expect(Math.abs(before[selector].y - after.y), `${selector}: vertical alignment`).toBeLessThanOrEqual(1);
  }
});
