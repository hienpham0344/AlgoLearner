import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { installBackendFixture } from './backendFixture';
import { pendingTextPosition, expectTextPosition } from './loadingTextGeometry';

const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3101';

test('loading patterns fit small screens, expose a status and respect reduced motion', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await installBackendFixture(page);
  await page.goto(`${base}/preview/loading`);

  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const name of ['Profile skeleton', 'List skeleton', 'Component loading']) {
      await page.getByRole('button', { name, exact: true }).click();
      await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
      const stage = page.getByRole('group', { name, exact: true });
      await expect(stage.getByRole('status')).toContainText(/Loading/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
      await expect(stage.locator('input:not(:disabled), textarea:not(:disabled), button:not(:disabled), [role="tab"]')).toHaveCount(0);
    }
  }

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.component-loading-dots i')).toHaveCount(3);
  await expect(page.locator('.component-loading-dots i').first()).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.component-loading-label')).toHaveText('Loading your profile…');
  await expect(page.locator('.loading-line, .loading-state--fullscreen')).toHaveCount(0);
  await page.getByRole('button', { name: 'Profile skeleton', exact: true }).click();
  await expect(page.locator('.loading-bone').first()).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.profile-skeleton .folder-avatar-circle')).toHaveCSS('border-radius', '19px');
  await expect(page.locator('.profile-skeleton .folder-input')).toHaveCSS('height', '44px');

  const accessibility = await new AxeBuilder({ page }).include('.loading-preview-stage').analyze();
  expect(accessibility.violations).toEqual([]);

  await expect(page.getByRole('button', { name: /Thin progress line|Preview fullscreen/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('profile shows a layout skeleton while its request is pending, then real editable content', async ({ page }) => {
  await installBackendFixture(page);
  await page.goto(`${base}/login`);
  await page.getByLabel('Username or email').fill('student@example.test');
  await page.getByLabel('Password', { exact: true }).fill('ExamplePass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Continue to your workspace' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  let release: () => void = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/users/me/profile', async route => {
    await pending;
    await route.fallback();
  });
  await page.goto(`${base}/profile`);
  await expect(page.locator('.profile-skeleton')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Make it yours.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Personal information' })).toBeVisible();
  await expect(page.getByText('Display name', { exact: true })).toBeVisible();
  await expect(page.getByText('Short bio', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upload new image' })).toBeDisabled();
  const valueSelectors = ['.identity-name', '.identity-handle', '.identity-stat-num'];
  const valuePositions = await Promise.all(valueSelectors.map(selector => pendingTextPosition(page.locator(`.profile-skeleton ${selector}`).first())));
  const inputAlignment = await page.locator('.profile-pending-input').evaluateAll(fields => fields.map(field => {
    const control = field.querySelector('input, textarea');
    const bone = field.querySelector('.loading-bone');
    if (!control || !bone) throw new Error('Missing pending field');
    const style = getComputedStyle(control);
    const rect = control.getBoundingClientRect();
    const bar = bone.getBoundingClientRect();
    const centerY = control.tagName === 'TEXTAREA'
      ? rect.y + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop) + parseFloat(style.lineHeight) / 2
      : rect.y + rect.height / 2;
    return { actualX: bar.x, expectedX: rect.x + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft), actualCenterY: bar.y + bar.height / 2, expectedCenterY: centerY };
  }));
  for (const field of inputAlignment) {
    expect(Math.abs(field.actualX - field.expectedX)).toBeLessThanOrEqual(1);
    expect(Math.abs(field.actualCenterY - field.expectedCenterY)).toBeLessThanOrEqual(1);
  }
  const selectors = ['.folder-sheet', '.folder-pane-title', '.folder-avatar-circle', '.folder-field-label-text', '.folder-input', '.folder-textarea', '.folder-preview-pane', '.identity-avatar-squircle', '.identity-stat-label'];
  const before = await Promise.all(selectors.map(selector => page.locator(`.profile-skeleton ${selector}`).first().boundingBox()));
  release();
  await expect(page.locator('.profile-skeleton')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Profile', exact: true })).toBeVisible();
  for (const [index, selector] of valueSelectors.entries()) await expectTextPosition(page.locator(`.folder-workspace ${selector}`).first(), valuePositions[index]);
  await expect(page.getByRole('heading', { name: 'Personal information' })).toBeVisible();
  for (const [index, selector] of selectors.entries()) {
    const after = await page.locator(`.folder-workspace ${selector}`).first().boundingBox();
    expect(before[index], selector).not.toBeNull();
    expect(after, selector).not.toBeNull();
    expect(Math.abs(before[index]!.x - after!.x), `${selector} x`).toBeLessThanOrEqual(1);
    expect(Math.abs(before[index]!.y - after!.y), `${selector} y`).toBeLessThanOrEqual(1);
    expect(Math.abs(before[index]!.width - after!.width), `${selector} width`).toBeLessThanOrEqual(1);
  }
});
