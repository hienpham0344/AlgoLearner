import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { installBackendFixture } from './backendFixture';
import type { PublicProfile } from '../src/features/profile/api/profileApi';

const base = 'http://127.0.0.1:3101';
const profile: PublicProfile = {
  username: 'hien', avatarUrl: null, shortBio: 'Learning to build, one small step at a time.',
  solved: 128, streak: { currentStreak: 12, highestStreak: 28 },
};

async function mockProfile(page: Page, data = profile) {
  await installBackendFixture(page);
  await page.route('**/api/v1/users/*/profile', route => route.fulfill({
    json: { success: true, data },
  }));
}

test('shared folio uses public totals in a vertical profile without private dashboard requests', async ({ page }, testInfo) => {
  const privateRequests: string[] = [];
  page.on('request', request => {
    if (/\/api\/v1\/(users\/me|dashboard)/.test(request.url())) privateRequests.push(request.url());
  });
  await mockProfile(page);
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.goto(`${base}/u/hien`);
  await expect(page.getByRole('heading', { name: 'Learning overview' })).toBeVisible({ timeout: 5000 });
  await expect(page.getByRole('heading', { name: 'hien', exact: true })).toBeVisible();
  const stats = page.getByRole('region', { name: 'Learning overview' });
  await expect(stats).toContainText('128');
  await expect(stats).toContainText('12');
  await expect(stats).toContainText('28');
  await expect(page.getByRole('heading', { name: 'Activity', exact: true })).toBeVisible();
  await expect(page.getByText('Daily activity is not shared publicly.')).toBeVisible();
  await expect(page.getByText('Course progress is not shared publicly.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Milestones', exact: true })).toBeVisible();
  await expect(page.getByText('100 problems solved', { exact: true })).toBeVisible();
  await expect(page.getByText('7-day streak reached', { exact: true })).toBeVisible();
  await expect(page.getByText('Based on shared totals, not a dated activity log.')).toBeVisible();
  await expect(page.locator('.folio-charcoal-backing')).toBeVisible();
  await expect(page.locator('.folio-underlay-sheet')).toBeVisible();
  await expect(page.locator('.folio-contour-waves')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/README\.md|Two Sum|Python Fundamentals|128 active days/);
  expect(privateRequests).toEqual([]);
  const accessibility = await new AxeBuilder({ page }).include('.public-profile-page').analyze();
  expect(accessibility.violations).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('public-folio-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.screenshot({ path: testInfo.outputPath('public-folio-mobile.png'), fullPage: true });
});

test('share link reports clipboard success and failure truthfully', async ({ page, context }) => {
  await mockProfile(page);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(`${base}/u/hien`);
  const button = page.getByRole('button', { name: /public profile link/i });
  await button.click();
  await expect(button).toContainText('Copied link');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${base}/u/hien`);
  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, 'writeText', {
      configurable: true,
      value: () => Promise.reject(new Error('Clipboard denied')),
    });
  });
  await button.click();
  await expect(button).toContainText('Share profile');
  await expect(page.getByRole('status')).toContainText('Could not copy the link. Copy the address from your browser.');
});

test('new learners get an honest empty state and unknown streaks are not shown as zero', async ({ page }) => {
  await mockProfile(page, { ...profile, shortBio: '', solved: 0, streak: { currentStreak: 0, highestStreak: 0 } });
  await page.goto(`${base}/u/hien`);
  await expect(page.getByText('Your next chapter starts here.')).toBeVisible();
  await expect(page.getByText('100 problems solved', { exact: true })).toHaveCount(0);
  await expect(page.locator('.folio-bio-content')).toHaveText('Learning to build, one small step at a time.');
  await page.route('**/api/v1/users/*/profile', route => route.fulfill({
    json: { success: true, data: { ...profile, streak: null } },
  }));
  await page.reload();
  const overview = page.getByRole('region', { name: 'Learning overview' });
  await expect(overview.locator('dd').filter({ hasText: '—' })).toHaveCount(2);
});

test('folio stays inside narrow screens and zoom with long content and reduced motion', async ({ page }) => {
  const username = 'a-long-learner-username-that-keeps-going';
  await mockProfile(page, { ...profile, username, shortBio: 'A'.repeat(300), avatarUrl: '/missing-avatar.png' });
  await page.goto(`${base}/u/${username}`);
  await expect(page.getByRole('heading', { name: username, exact: true })).toBeVisible();
  await expect(page.locator('.folio-document-settled')).toBeVisible();
  await expect(page.locator('.folio-avatar-fallback')).toHaveText('A');
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    await expect(page.getByRole('button', { name: /public profile link/i })).toBeVisible();
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1024, height: 1000 });
  await page.evaluate(() => { document.documentElement.style.zoom = '200%'; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await expect(page.locator('.folio-document')).toHaveCSS('animation-name', 'none');
});

test('private and missing profiles reveal no content; transient errors can retry', async ({ page }) => {
  await installBackendFixture(page);
  let status = 404;
  await page.route('**/api/v1/users/*/profile', route => status === 200
    ? route.fulfill({ json: { success: true, data: profile } })
    : route.fulfill({ status, json: { message: 'Unavailable' } }));
  await page.goto(`${base}/u/hien`);
  await expect(page.getByRole('heading', { name: 'Profile unavailable.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Learning overview' })).toHaveCount(0);
  status = 503;
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Could not load this profile.' })).toBeVisible();
  status = 200;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Learning overview' })).toBeVisible();
});

test('pending public profiles keep the real folio sections while only values are loading', async ({ page }) => {
  await installBackendFixture(page);
  let release = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/users/*/profile', async route => {
    await pending;
    await route.fulfill({ json: { success: true, data: profile } });
  });
  await page.goto(`${base}/u/hien`);
  await expect(page.locator('.folio-document')).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByRole('heading', { name: 'Learning overview' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Activity', exact: true })).toBeVisible();
  await expect(page.locator('.folio-overview-stat .loading-value')).toHaveCount(3);
  await expect(page.getByRole('button', { name: /public profile link/i })).toBeDisabled();
  release();
  await expect(page.getByRole('heading', { name: 'Learning overview' })).toBeVisible();
  await expect(page.locator('.folio-document')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('.folio-overview-stat .loading-value')).toHaveCount(0);
});
