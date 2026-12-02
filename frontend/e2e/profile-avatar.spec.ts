import { expect, test } from '@playwright/test';
import { installBackendFixture } from './backendFixture';

const base = process.env.PROFILE_TEST_BASE_URL ?? 'http://127.0.0.1:3101';
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');

for (const width of [375, 1440]) {
  test(`failed avatar upload keeps controls in place at ${width}px and allows retry`, async ({ page }) => {
    await installBackendFixture(page);
    await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-student'));
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    let attempts = 0;
    let release: () => void = () => {};
    const uploading = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/api/v1/users/me/profile/avatar', async route => {
      attempts += 1;
      await uploading;
      return route.fulfill({ status: 503, json: { errorCode: 'FILE_STORAGE_UNAVAILABLE' } });
    });
    await page.goto(`${base}/profile`);
    await expect(page.getByRole('textbox', { name: 'Display name' })).toHaveValue('student', { timeout: 15_000 });
    await page.locator('input[type="file"]').setInputFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: image });
    const selectors = ['.folder-avatar-circle', '.folder-upload-btn', '.folder-avatar-hint', '.folder-field'];
    const positions = () => Promise.all(selectors.map(selector => page.locator(selector).first().evaluate(node => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x, y: rect.y + window.scrollY };
    })));
    await page.getByRole('button', { name: 'Save changes', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Saving changes…', exact: true })).toBeDisabled();
    const before = await positions();
    release();
    await expect(page.locator('.folder-avatar-error')).toContainText('Your previous avatar is unchanged');
    await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeEnabled();
    const after = await positions();
    for (const [index, selector] of selectors.entries()) {
      for (const axis of ['x', 'y'] as const) {
        expect(Math.abs(after[index][axis] - before[index][axis]), `${selector} ${axis}`).toBeLessThanOrEqual(1);
      }
    }
    await page.getByRole('button', { name: 'Save changes', exact: true }).click();
    await expect.poll(() => attempts).toBe(2);
    await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Discard', exact: true }).click();
    await expect(page.locator('.folder-avatar-error')).toBeEmpty();
    await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeDisabled();
  });
}

test('failed avatar does not save profile fields or report success; retry persists both', async ({ page }) => {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-student'));
  let available = false;
  let patches = 0;
  const profile = {
    fullName: 'student', username: 'student', email: 'student@example.test', role: 'STUDENT',
    shortBio: '', avatarUrl: null as string | null, joinedAt: '2026-11-11T00:00:00Z',
    isPublic: false, publicPracticeStatistics: { solved: 0 }, streak: { currentStreak: 0, highestStreak: 0 },
  };
  await page.route('**/api/v1/users/student/profile/avatar*', route => route.fulfill({ contentType: 'image/png', body: image }));
  await page.route('**/api/v1/users/me/profile', route => {
    if (route.request().method() === 'PATCH') {
      patches += 1;
      Object.assign(profile, route.request().postDataJSON());
    }
    return route.fulfill({ json: { data: profile } });
  });
  await page.route('**/api/v1/users/me/profile/avatar', route => {
    if (!available) return route.fulfill({ status: 503, json: { errorCode: 'FILE_STORAGE_UNAVAILABLE' } });
    profile.avatarUrl = '/api/v1/users/student/profile/avatar';
    return route.fulfill({ json: { data: profile } });
  });
  await page.goto(`${base}/profile`);
  const name = page.getByRole('textbox', { name: 'Display name' });
  await expect(name).toHaveValue('student');
  await name.fill('Updated Student');
  await page.locator('input[type="file"]').setInputFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: image });
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.locator('.folder-avatar-error')).toContainText('Your previous avatar is unchanged');
  await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeEnabled();
  expect(patches).toBe(0);
  expect(profile.fullName).toBe('student');
  await expect(name).toHaveValue('Updated Student');
  await expect(page.getByText('Profile changes saved.', { exact: true })).toHaveCount(0);

  available = true;
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeDisabled();
  await expect(page.locator('.folder-avatar-error')).toBeEmpty();
  expect(patches).toBe(1);
  await page.reload();
  await expect(name).toHaveValue('Updated Student');
  await expect(page.locator('.folder-avatar-img')).toBeVisible();
  expect(profile.avatarUrl).toBe('/api/v1/users/student/profile/avatar');
});
