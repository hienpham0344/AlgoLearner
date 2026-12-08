import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const base = process.env.ADMIN_DOSSIER_BASE ?? 'http://127.0.0.1:3100';

test('Account dossier keeps identity, moderation, and composer usable across viewports', async ({ page }) => {
  await page.goto(`${base}/login`);
  await page.getByLabel('Username or email').fill('admin@example.test');
  await page.getByLabel('Password', { exact: true }).fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const next = page.getByRole('button', { name: 'Continue to your workspace' });
  if (await next.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true).catch(() => false)) await next.click();
  await page.goto(`${base}/admin/accounts`);
  await page.getByRole('button', { name: /View details for Alex Chen/ }).click();

  const dossier = page.getByRole('dialog', { name: 'Alex Chen' });
  await expect(dossier.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
  await expect(dossier.getByText('alex.chen@student.algolearn.example')).toBeVisible();
  await expect(dossier.getByRole('button', { name: 'Record violation' })).toBeVisible();

  for (const width of [320, 360, 375, 390, 414, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(dossier.getByRole('tab', { name: 'Overview' })).toBeInViewport();
    await expect(dossier.getByRole('button', { name: 'Record violation' })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  const accessibility = await new AxeBuilder({ page }).include('.admin-account-dossier').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(accessibility.violations.map((violation) => violation.id)).toEqual([]);
  await dossier.getByRole('button', { name: 'Manage account' }).click();
  await expect(dossier.getByRole('menuitem', { name: /Suspend account/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dossier).toBeVisible();

  await dossier.getByRole('button', { name: 'Record violation' }).click();
  const composerAccessibility = await new AxeBuilder({ page }).include('.admin-account-dossier').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(composerAccessibility.violations.map((violation) => violation.id)).toEqual([]);
  const composer = dossier.getByRole('textbox', { name: 'Violation reason' });
  await expect(composer).toBeVisible();
  await expect(dossier.getByRole('button', { name: 'Confirm violation' })).toBeDisabled();
  await composer.fill('Draft moderation reason');
  await dossier.getByRole('button', { name: 'Back to account details' }).click();
  await expect(dossier.getByText('Discard the unsaved violation reason?')).toBeVisible();
  await dossier.getByRole('button', { name: 'Keep editing' }).click();
  await expect(composer).toHaveValue('Draft moderation reason');
  await dossier.getByRole('button', { name: 'Cancel' }).click();
  await dossier.getByRole('button', { name: 'Discard draft' }).click();
  await expect(dossier.getByRole('tab', { name: 'Overview' })).toBeVisible();

  await dossier.getByRole('button', { name: 'Record violation' }).click();
  await dossier.getByRole('textbox', { name: 'Violation reason' }).fill('Documented policy breach');
  await dossier.getByRole('button', { name: 'Confirm violation' }).click();
  await expect(dossier.getByRole('tab', { name: /Violations 1/ })).toHaveAttribute('aria-selected', 'true');
  await expect(dossier.getByText('Documented policy breach')).toBeVisible();
  await dossier.getByRole('button', { name: /Actions for violation recorded/ }).click();
  const revokeMenuItem = dossier.getByRole('menuitem', { name: 'Revoke violation' });
  const menuBox = await revokeMenuItem.boundingBox();
  const drawerBox = await dossier.boundingBox();
  const footerBox = await dossier.locator('.admin-drawer-footer').boundingBox();
  expect(menuBox).not.toBeNull();
  expect(drawerBox).not.toBeNull();
  expect(footerBox).not.toBeNull();
  expect(menuBox!.y).toBeGreaterThanOrEqual(drawerBox!.y);
  expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(footerBox!.y);
  await revokeMenuItem.click();
  const revoke = page.getByRole('dialog', { name: /Revoke violation for/ });
  await revoke.getByRole('textbox', { name: 'Reason' }).fill('Record corrected');
  await revoke.getByRole('button', { name: 'Revoke Violation' }).click();
  await expect(revoke).toHaveCount(0);
  await expect(dossier.getByRole('tabpanel', { name: /Violations/ }).getByText('Revoked', { exact: true })).toBeVisible();
  await expect(dossier.getByText(/Record corrected/)).toBeVisible();
});
