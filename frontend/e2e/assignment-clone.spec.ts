import { expect, test, type Page } from '@playwright/test';
import { installBackendFixture } from './backendFixture';

const base = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3101';
const assignment = {
  id: 'assignment-one', classroomId: 'class-one', title: 'Graph Algorithms', type: 'GRADED',
  status: 'DRAFT', maxAttempts: 1, createdAt: '2026-11-11T00:00:00Z',
};
const source = { id: 'class-one', name: 'Source Class', ownerId: 'test-teacher', status: 'ACTIVE' };
const target = { ...source, id: 'class-two', name: 'Algorithms Class B' };
const classroomPage = (items: typeof source[], page = 0, totalPages = 1) => ({
  success: true,
  data: { items, pagination: { page, size: 20, totalElements: items.length, totalPages, isFirst: page === 0, isLast: page === totalPages - 1 } },
});

async function openAssignmentList(page: Page) {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
  await page.route('**/api/v1/classrooms/class-one', route => route.fulfill({ json: { success: true, data: source } }));
  await page.route('**/api/v1/classrooms/class-one/assignments', route =>
    route.fulfill({ json: { success: true, data: [assignment] } })
  );
  await page.goto(`${base}/teacher/classrooms/class-one/assignments`);
  await expect(page.getByRole('button', { name: 'Clone assignment', exact: true })).toBeVisible();
}

test('clone selects an eligible classroom from later pages and submits its ID', async ({ page }) => {
  await openAssignmentList(page);
  const pages: number[] = [];
  await page.route(url => url.pathname === '/api/v1/classrooms', route => {
    const pageNumber = Number(new URL(route.request().url()).searchParams.get('page'));
    pages.push(pageNumber);
    const items = pageNumber === 0 ? [
      source,
      { ...source, id: 'archived', name: 'Archived Class', status: 'ARCHIVED' },
      { ...target, id: 'other-owner', name: 'Other Teacher Class', ownerId: 'another-teacher' },
    ] : [target];
    return route.fulfill({ json: classroomPage(items, pageNumber, 2) });
  });
  let receivedTarget: string | null = null;
  await page.route('**/assignments/assignment-one/clone?*', route => {
    expect(route.request().method()).toBe('POST');
    receivedTarget = new URL(route.request().url()).searchParams.get('targetClassroomId');
    return route.fulfill({ json: { success: true, data: { ...assignment, id: 'copy-one', classroomId: receivedTarget } } });
  });
  await page.getByRole('button', { name: 'Clone assignment', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Clone Assignment' });
  const select = dialog.getByRole('combobox', { name: /Target Classroom/ });
  const submit = dialog.getByRole('button', { name: 'Clone Assignment', exact: true });
  await expect(submit).toBeDisabled();
  await expect(select).toBeEnabled();
  await select.click();
  await expect(page.getByRole('option', { name: target.name, exact: true })).toBeVisible();
  for (const name of ['Source Class', 'Archived Class', 'Other Teacher Class']) {
    await expect(page.getByRole('option', { name, exact: true })).toHaveCount(0);
  }
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(select).toHaveText(target.name);
  await submit.click();
  await expect(dialog).toHaveCount(0);
  expect(receivedTarget).toBe(target.id);
  expect(pages).toContain(1);
  await page.getByRole('button', { name: 'Clone assignment', exact: true }).click();
  await expect(select).toHaveText('Select a classroom');
  await expect(submit).toBeDisabled();
});

test('clone waits for the classroom list and shows an empty state when no other class is active', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await openAssignmentList(page);
  let release: () => void = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(url => url.pathname === '/api/v1/classrooms', async route => {
    await pending;
    await route.fulfill({ json: classroomPage([source]) });
  });
  await page.getByRole('button', { name: 'Clone assignment', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Clone Assignment' });
  await expect(dialog.getByRole('status')).toHaveText('Loading classrooms…');
  await expect(dialog.getByRole('combobox')).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Clone Assignment', exact: true })).toBeDisabled();
  release();
  await expect(dialog.getByRole('status')).toHaveText('No other active classrooms available.');
  await expect(dialog.getByRole('combobox')).toBeDisabled();
  const box = await dialog.locator('form').boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
});

test('classroom loading failure supports retry and clone failure preserves the selection', async ({ page }) => {
  await openAssignmentList(page);
  let requests = 0;
  await page.route(url => url.pathname === '/api/v1/classrooms', route => {
    requests++;
    return requests === 1
      ? route.fulfill({ status: 503, json: { message: 'Classroom list temporarily unavailable.' } })
      : route.fulfill({ json: classroomPage([source, target]) });
  });
  await page.route('**/assignments/assignment-one/clone?*', route =>
    route.fulfill({ status: 403, json: { message: 'Permission changed.' } })
  );
  await page.getByRole('button', { name: 'Clone assignment', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Clone Assignment' });
  const select = dialog.getByRole('combobox', { name: /Target Classroom/ });
  const submit = dialog.getByRole('button', { name: 'Clone Assignment', exact: true });
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(submit).toBeDisabled();
  await dialog.getByRole('button', { name: 'Retry loading classrooms', exact: true }).click();
  await expect(select).toBeEnabled();
  await select.click();
  await page.getByRole('option', { name: target.name, exact: true }).click();
  await submit.click();
  await expect(dialog.getByRole('alert')).toContainText('You do not have permission');
  await expect(select).toHaveText(target.name);
  await expect(submit).toBeEnabled();
});
