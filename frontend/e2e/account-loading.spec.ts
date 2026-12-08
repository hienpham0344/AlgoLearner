import { expect, test, type Page } from '@playwright/test';
import { installBackendFixture } from './backendFixture';
import { pendingTextPosition, expectTextPosition } from './loadingTextGeometry';

const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3101';
const timestamp = '2026-11-11T00:00:00Z';

async function session(page: Page, username: 'student' | 'admin') {
  await installBackendFixture(page);
  await page.addInitScript(identity => {
    localStorage.setItem('algolearner_token', `fixture-${identity}`);
  }, username);
}

async function coordinates(page: Page, selectors: string[]) {
  return Promise.all(selectors.map(selector => page.locator(selector).first().boundingBox()));
}

async function unchanged(page: Page, selectors: string[], before: Awaited<ReturnType<typeof coordinates>>) {
  const after = await coordinates(page, selectors);
  for (const [index, selector] of selectors.entries()) {
    expect(before[index], selector).not.toBeNull();
    expect(after[index], selector).not.toBeNull();
    for (const axis of ['x', 'y'] as const) expect(Math.abs(before[index]![axis] - after[index]![axis]), `${selector} ${axis}`).toBeLessThanOrEqual(1);
  }
}

for (const tab of ['privacy', 'account', 'security']) {
  test(`profile ${tab} keeps static labels in place while values load`, async ({ page }) => {
    await session(page, 'student');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    let release: () => void = () => {};
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/api/v1/users/me/profile', async route => { await pending; await route.fallback(); });
    await page.route('**/api/v1/auth/sessions', route => route.fulfill({ json: { data: [] } }));
    await page.goto(`${base}/profile?tab=${tab}`);
    await expect(page.locator('.profile-skeleton')).toBeVisible();
    const selectors = ['.folder-sheet', '.folder-panel[data-state="active"] .folder-pane-title', `.folder-panel[data-state="active"] ${tab === 'privacy' ? '.folder-row-title' : tab === 'account' ? '.folder-term-label' : '.security-form-label'}`];
    const before = await coordinates(page, selectors);
    if (tab === 'account') await expect(page.getByText('Email address', { exact: true })).toBeVisible();
    if (tab === 'security') await expect(page.getByLabel('Current password', { exact: true })).toBeDisabled();
    release();
    await expect(page.locator('.profile-skeleton')).toHaveCount(0);
    await unchanged(page, selectors, before);
  });
}

test('admin rows keep identity slots while account actions wait for real status', async ({ page }) => {
  await session(page, 'admin');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let release: () => void = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/admin/accounts?**', async route => {
    await pending;
    await route.fulfill({ json: { data: { items: [{ id: 'student-one', username: 'learner', email: 'learner@example.test', role: 'STUDENT', status: 'ACTIVE', createdAt: timestamp }], pagination: { page: 0, size: 20, totalElements: 1, totalPages: 1, isFirst: true, isLast: true } } } });
  });
  await page.goto(`${base}/admin/accounts`);
  await expect(page.getByRole('heading', { name: 'Accounts.', exact: true })).toBeVisible();
  await expect(page.locator('ul[aria-busy="true"] .loading-value')).not.toHaveCount(0);
  const selectors = ['main h1', '.admin-acct-ledger .admin-acct-row', '.admin-acct-row .admin-acct-name', '.admin-acct-row .admin-acct-email'];
  const identityPosition = await pendingTextPosition(page.locator('.admin-acct-row .admin-acct-name').first());
  const before = await coordinates(page, selectors);
  await expect(page.getByRole('button', { name: /^Actions for / })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Suspend account…', exact: true })).toHaveCount(0);
  release();
  const identity = page.getByRole('button', { name: 'View details for learner (@learner)', exact: true });
  await expect(identity).toBeVisible();
  await expect(page.locator('ul[aria-busy="true"]')).toHaveCount(0);
  await expectTextPosition(identity, identityPosition);
  await unchanged(page, selectors, before);
  const actions = page.getByRole('button', { name: 'Actions for learner', exact: true });
  await expect(actions).toBeEnabled();
  await actions.click();
  await expect(page.getByRole('menuitem', { name: 'Suspend account…', exact: true })).toBeEnabled();
});

for (const width of [1280, 390]) {
 test(`public folio keeps identity text anchored at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });
  await installBackendFixture(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let release: () => void = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/users/learner/profile', async route => {
    await pending;
    await route.fulfill({ json: { data: { username: 'learner', avatarUrl: null, shortBio: width === 390 ? 'Learning algorithms through practice, building useful projects and sharing ideas with other learners.' : '', solved: 12, streak: { currentStreak: 2, highestStreak: 7 } } } });
  });
  await page.goto(`${base}/u/learner`);
  await expect(page.getByRole('heading', { name: 'Learning overview' })).toBeVisible();
  await expect(page.locator('.folio-document')).toHaveAttribute('aria-busy', 'true');
  const selectors = ['.folio-document', '.folio-doc-header', '.folio-avatar-squircle', '.folio-learner-title', ...(width === 1280 ? ['.folio-overview-stat dt'] : [])];
  const before = await coordinates(page, selectors);
  const titlePosition = await pendingTextPosition(page.locator('.folio-learner-title'));
  release();
  await expect(page.getByRole('heading', { name: 'learner', exact: true })).toBeVisible();
  await expectTextPosition(page.locator('.folio-learner-title'), titlePosition);
  await unchanged(page, selectors, before);
});
}
