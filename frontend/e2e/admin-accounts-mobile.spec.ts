import { expect, test } from '@playwright/test';

const base = process.env.ADMIN_MOBILE_BASE ?? 'http://127.0.0.1:3100';

test('Admin Accounts mobile directory keeps navigation, filters, and details usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/login`);
  await page.getByLabel('Username or email').fill('admin@example.test');
  await page.getByLabel('Password', { exact: true }).fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const continueButton = page.getByRole('button', { name: 'Continue to your workspace' });
  if (await continueButton.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true).catch(() => false)) {
    await continueButton.click();
  }
  await page.goto(`${base}/admin/accounts`);
  await expect(page.getByRole('heading', { name: 'Accounts.', exact: true })).toBeVisible();

  const environment = page.locator('.admin-acct-mobile-environment');
  await environment.locator('summary').click();
  await expect(environment.getByText(/saved in this browser only/i)).toBeVisible();
  await expect(environment.getByRole('button', { name: 'Reset Demo Data' })).toBeVisible();
  await environment.locator('summary').click();

  const needsAttention = page.getByRole('button', { name: /Needs attention/ });
  await needsAttention.click();
  await expect(needsAttention).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('list', { name: 'Managed user accounts' }).getByRole('listitem')).toHaveCount(1);
  await needsAttention.click();
  await expect(needsAttention).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('list', { name: 'Managed user accounts' }).getByRole('listitem')).toHaveCount(8);

  for (const width of [320, 360, 375, 390, 414, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator('.dashboard-sidebar-mobile-profile')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open account filters' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Managed user accounts' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  const filterButton = page.getByRole('button', { name: 'Open account filters' });
  await filterButton.click();
  const sheet = page.getByRole('dialog', { name: 'Filters' });
  await expect(sheet).toBeVisible();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await sheet.getByRole('radio', { name: 'Teacher' }).check();
  await sheet.getByRole('checkbox', { name: 'Flagged only' }).check();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(filterButton).toHaveAttribute('data-active', 'false');
  await expect(page.getByRole('list', { name: 'Managed user accounts' }).getByRole('listitem')).toHaveCount(8);

  await filterButton.click();
  await sheet.getByRole('radio', { name: 'Teacher' }).check();
  await sheet.getByRole('checkbox', { name: 'Flagged only' }).check();
  await sheet.getByRole('button', { name: 'Apply filters' }).click();
  await expect(filterButton).toContainText('2');
  await expect(page.getByRole('list', { name: 'Managed user accounts' }).getByRole('listitem')).toHaveCount(1);

  const search = page.getByRole('searchbox', { name: 'Search accounts by username or email' });
  await search.fill('no-account-matches');
  await expect(page.locator('.admin-acct-summary')).toHaveText('No matching accounts');
  await filterButton.click();
  await sheet.getByRole('button', { name: 'Reset' }).click();
  await sheet.getByRole('button', { name: 'Apply filters' }).click();
  await expect(search).toHaveValue('');
  await expect(page.getByRole('list', { name: 'Managed user accounts' }).getByRole('listitem')).toHaveCount(8);

  await page.getByRole('combobox', { name: 'More account statuses' }).click();
  await page.getByRole('listbox').getByRole('option', { name: /Pending/ }).click();
  await expect(page.getByRole('combobox', { name: 'More account statuses' })).toContainText('Pending 1');
  await expect(page.locator('.admin-acct-mobile-more')).toHaveAttribute('data-active', 'true');
  await expect(page.getByRole('list', { name: 'Managed user accounts' }).getByRole('listitem')).toHaveCount(1);
  const statusNav = page.getByRole('group', { name: 'Account status navigation' });
  const allStatuses = statusNav.getByRole('button', { name: /^All/ });
  await allStatuses.click();
  await expect(allStatuses).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: /View details for Alex Chen/ }).click();
  const detail = page.getByRole('dialog');
  await expect(detail.getByText('alex.chen@student.algolearn.example')).toBeVisible();
  await expect(detail.getByText(/Last active/i)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Actions for alex_chen' }).click();
  await expect(page.getByRole('menu', { name: 'Account actions for alex_chen' }).getByRole('menuitem', { name: /Suspend account/ })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.getByRole('navigation', { name: 'admin workspace' }).getByRole('link', { name: 'Content & Reviews' })).toBeVisible();
  await page.getByRole('button', { name: 'Close navigation' }).click();
  const mobileProfile = page.locator('.dashboard-sidebar-mobile-profile');
  const profileMenu = mobileProfile.getByLabel('Account menu', { exact: true });
  await profileMenu.click();
  const accountSecurity = mobileProfile.getByRole('link', { name: 'Account security' });
  await expect(accountSecurity).toBeVisible();
  await expect(accountSecurity).toHaveAttribute('href', '/profile?tab=security');
  await expect(mobileProfile.getByRole('link', { name: 'Profile settings' })).toHaveCount(0);
  await profileMenu.click();

  await page.setViewportSize({ width: 320, height: 568 });
  await filterButton.click();
  await expect(sheet.getByRole('button', { name: 'Apply filters' })).toBeInViewport();
  await sheet.getByRole('checkbox', { name: 'Flagged only' }).scrollIntoViewIfNeeded();
  await expect(sheet.getByRole('checkbox', { name: 'Flagged only' })).toBeInViewport();
  await page.keyboard.press('Escape');

  await search.fill('no-account-matches');
  await expect(page.getByRole('list', { name: 'Managed user accounts' }).getByRole('listitem')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
