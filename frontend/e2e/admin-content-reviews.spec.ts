import { expect, test } from '@playwright/test';

test('admin can filter content queues and inspect reviews', async ({ page }) => {
  await page.goto('http://127.0.0.1:3100/login');
  await page.getByLabel('Username or email').fill('admin@example.test');
  await page.getByLabel('Password', { exact: true }).fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Continue to your workspace' }).click();
  await page.goto('http://127.0.0.1:3100/admin/submissions');

  await expect(page.getByRole('heading', { name: 'Content & Reviews' })).toBeVisible();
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
  await page.getByRole('button', { name: 'Close details' }).click();

  await page.getByRole('tab', { name: /Problem Reports/ }).click();
  await page.getByRole('searchbox', { name: 'Search problem reports' }).fill('PR-0104');
  await expect(page.getByRole('button', { name: /Inspect report PR-0104/ })).toBeVisible();
  await page.getByRole('button', { name: /Inspect report PR-0104/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Triage Status');
});
