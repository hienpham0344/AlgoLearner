import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const base = process.env.ALGO_E2E_BASE || 'http://127.0.0.1:3100';

test('admin can filter content queues and inspect reviews', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`${base}/login`);
  await page.getByLabel('Username or email').fill('admin@example.test');
  await page.getByLabel('Password', { exact: true }).fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Continue to your workspace' }).click();
  await page.goto(`${base}/admin/submissions`);

  await expect(page.getByRole('heading', { name: 'Content & Reviews' })).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: 'test-results/admin-moderation-courses.png', animations: 'disabled', fullPage: true });
  await page.getByRole('searchbox', { name: 'Search public courses' }).fill('Graph Algorithms');
  await expect(page.getByRole('button', { name: /Review course Graph Algorithms in Practice/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Inspect course Java Collections Workshop/ })).toHaveCount(0);
  await page.getByRole('button', { name: /Review course Graph Algorithms in Practice/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Review Decision');
  await page.getByRole('button', { name: 'Close details' }).click();

  await page.getByRole('tab', { name: /Public Problems/ }).click();
  await page.getByRole('searchbox', { name: 'Search public problems' }).fill('Maximum Network Flow');
  await expect(page.getByRole('button', { name: /Review problem Maximum Network Flow/ })).toBeVisible();
  await page.getByRole('button', { name: /Review problem Maximum Network Flow/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Judge Constraints');
  await page.getByRole('dialog').getByRole('button', { name: 'Request Changes' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Review reason is required');
  await expect(page.getByRole('dialog').getByRole('textbox', { name: /Review Reason/ })).toBeFocused();
  await page.screenshot({ path: 'test-results/admin-moderation-problem-review.png', animations: 'disabled', fullPage: true });
  await page.getByRole('dialog').getByRole('textbox', { name: /Review Reason/ }).fill('Clarify the sample output before publication.');
  await page.getByRole('dialog').getByRole('button', { name: 'Request Changes' }).click();
  await expect(page.getByRole('dialog').getByRole('status').filter({ hasText: 'Changes requested' })).toBeVisible();
  await page.getByRole('button', { name: 'Close details' }).click();

  await page.getByRole('tab', { name: /Problem Reports/ }).click();
  await page.getByRole('searchbox', { name: 'Search problem reports' }).fill('PR-0104');
  await expect(page.getByRole('button', { name: /Inspect report PR-0104/ })).toBeVisible();
  await page.getByRole('button', { name: /Inspect report PR-0104/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Triage Status');
  await page.screenshot({ path: 'test-results/admin-moderation-report-review.png', animations: 'disabled', fullPage: true });
  await page.getByRole('dialog').getByRole('combobox', { name: 'Report Status' }).click();
  await page.getByRole('option', { name: 'In Review' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save Status' }).click();
  await expect(page.getByRole('dialog').getByRole('status').filter({ hasText: 'updated to In Review' })).toBeVisible();
  await page.getByRole('button', { name: 'Close details' }).click();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await expect(page.getByRole('tab', { name: /Problem Reports/ })).toBeVisible();
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(accessibility.violations).toEqual([]);
  await page.screenshot({ path: 'test-results/admin-moderation-mobile.png', animations: 'disabled', fullPage: true });
});
