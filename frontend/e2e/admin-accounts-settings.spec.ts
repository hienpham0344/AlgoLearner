import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const base = process.env.ALGO_E2E_BASE || 'http://127.0.0.1:3100';

test('admin can inspect account access and change audited settings with keyboard and mobile layout', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${base}/login`);
  await page.getByLabel('Username or email').fill('admin@example.test');
  await page.getByLabel('Password', { exact: true }).fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Continue to your workspace' }).click();

  await page.goto(`${base}/admin/accounts`);
  await expect(page.getByRole('heading', { name: 'Accounts', exact: true })).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Search accounts by username or email' });
  await search.fill('Alex Chen');
  const account = page.getByRole('button', { name: 'View details for Alex Chen (@alex_chen)' });
  await expect(account).toBeVisible();
  await account.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('Account Overview');
  await page.getByRole('button', { name: 'Close details' }).click();
  await expect(account).toBeFocused();

  await search.fill('');
  await page.getByRole('button', { name: 'Actions for alex_chen' }).click();
  await page.getByRole('menuitem', { name: /Suspend account/ }).click();
  const confirm = page.getByRole('dialog');
  await expect(confirm).toContainText('Suspend');
  await confirm.getByRole('button', { name: 'Confirm Suspension' }).click();
  await expect(confirm.getByRole('textbox', { name: 'Reason' })).toHaveAttribute('aria-invalid', 'true');
  await confirm.getByRole('textbox', { name: 'Reason' }).fill('Repeated misuse of classroom resources');
  await confirm.getByRole('button', { name: 'Confirm Suspension' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Suspended @alex_chen' })).toBeVisible();
  await page.screenshot({ path: 'test-results/admin-accounts-desktop.png', animations: 'disabled', fullPage: true });

  await page.goto(`${base}/admin/settings`);
  await expect(page.getByRole('heading', { name: 'System Config' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Supported Code Languages' })).toBeVisible();
  await page.getByRole('button', { name: 'Save Policy Changes' }).click();
  await expect(page.getByText('Change reason is required to record this update in the Security Audit Log.')).toBeVisible();
  await page.getByRole('textbox', { name: /Change Reason/ }).fill('Reduce upload exposure for this release');
  await page.getByRole('button', { name: 'Save Policy Changes' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'File upload policy updated' })).toBeVisible();
  await page.screenshot({ path: 'test-results/admin-settings-desktop.png', animations: 'disabled', fullPage: true });

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await expect(page.getByRole('heading', { name: 'File Upload Policy' })).toBeVisible();
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(accessibility.violations).toEqual([]);
  await page.screenshot({ path: 'test-results/admin-settings-mobile.png', animations: 'disabled', fullPage: true });

  await page.goto(`${base}/admin/accounts`);
  await expect(page.getByRole('heading', { name: 'Accounts', exact: true })).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.screenshot({ path: 'test-results/admin-accounts-mobile.png', animations: 'disabled' });
});
