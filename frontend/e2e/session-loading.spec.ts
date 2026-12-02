import { expect, test } from '@playwright/test';
import { installBackendFixture } from './backendFixture';

const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3101';

for (const tab of ['profile', 'privacy', 'security', 'account']) {
  test(`session restoration keeps the ${tab} folder skeleton in place without protected requests`, async ({ page }) => {
    await installBackendFixture(page);
    await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-student'));
    let releaseSession: () => void = () => {};
    let releaseProfile: () => void = () => {};
    const sessionPending = new Promise<void>(resolve => { releaseSession = resolve; });
    const profilePending = new Promise<void>(resolve => { releaseProfile = resolve; });
    let profileRequests = 0;
    let sessionRequests = 0;
    page.on('request', request => {
      if (request.url().includes('/api/v1/users/me/profile')) profileRequests++;
      if (request.url().includes('/api/v1/auth/sessions')) sessionRequests++;
    });
    await page.route('**/api/v1/auth/me', async route => { await sessionPending; await route.fallback(); });
    await page.route('**/api/v1/users/me/profile', async route => { await profilePending; await route.fallback(); });
    try {
      await page.goto(`${base}/profile?tab=${tab}`);
      const folder = page.getByRole('main', { name: 'Personal learning folder' });
      await expect(folder).toBeVisible();
      await expect(folder).toHaveAttribute('aria-busy', 'true');
      await expect(page.locator('.folder-tab[data-active="true"]')).toHaveText(new RegExp(`^${tab}$`, 'i'));
      await expect(page.locator('.loading-line')).toHaveCount(0);
      await expect(page.getByText('Initializing workspace…', { exact: true })).toHaveCount(0);
      expect(profileRequests).toBe(0);
      expect(sessionRequests).toBe(0);
      await page.evaluate(() => document.fonts.ready);
      if (tab === 'profile') await page.screenshot({ path: '/tmp/algolearner-profile-session-loading.png', fullPage: true });
      const before = await folder.boundingBox();
      releaseSession();
      await expect.poll(() => profileRequests).toBeGreaterThan(0);
      await expect(folder).toHaveAttribute('aria-busy', 'true');
      expect(sessionRequests).toBe(0);
      expect(await folder.boundingBox()).toEqual(before);
      releaseProfile();
      await expect(folder).toHaveAttribute('aria-busy', 'false');
      await expect(page.locator('.loading-line')).toHaveCount(0);
    } finally {
      releaseSession();
      releaseProfile();
    }
  });
}

test('legacy security bookmark restores the matching folder tab before redirecting', async ({ page }) => {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-student'));
  let release: () => void = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/auth/me', async route => { await pending; await route.fallback(); });
  try {
    await page.goto(`${base}/account/security`);
    await expect(page.locator('.folder-tab[data-active="true"]')).toHaveText('Security');
    await expect(page.getByLabel('Current password', { exact: true })).toBeDisabled();
    await expect(page.locator('.loading-line')).toHaveCount(0);
    release();
    await expect(page).toHaveURL(/\/profile\?tab=security$/);
    await expect(page.getByRole('tab', { name: 'Security', exact: true })).toHaveAttribute('aria-selected', 'true');
  } finally {
    release();
  }
});

test('an expired session leaves the folder shell without loading private profile data', async ({ page }) => {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-expired'));
  await page.route('**/api/v1/auth/me', route => route.fulfill({ status: 401, json: { message: 'Expired session' } }));
  let profileRequests = 0;
  page.on('request', request => { if (request.url().includes('/api/v1/users/me/profile')) profileRequests++; });
  await page.goto(`${base}/profile`);
  await expect(page).toHaveURL(/\/login$/);
  expect(profileRequests).toBe(0);
});
