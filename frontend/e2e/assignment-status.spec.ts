import { expect, test, type Page } from '@playwright/test';
import { installBackendFixture } from './backendFixture';

const base = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3101';
const resource = '**/api/v1/classrooms/class-one/assignments';
const assignment = {
  id: 'assignment-one', classroomId: 'class-one', title: 'Graph Algorithms', type: 'GRADED',
  status: 'DRAFT', startTime: null as string | null, deadline: null,
  maxAttempts: 1, createdAt: '2026-11-11T00:00:00Z', questions: [],
};

async function openAssignments(page: Page, readAssignment: () => typeof assignment) {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
  await page.route('**/api/v1/classrooms/class-one', route => route.fulfill({ json: { success: true, data: {
    id: 'class-one', name: 'Algorithms', ownerId: 'test-teacher', status: 'ACTIVE',
  } } }));
  await page.route('**/api/v1/classrooms/class-one', route => route.fulfill({ json: { success: true, data: {
    id: 'class-one', name: 'Algorithms', ownerId: 'test-teacher', status: 'ACTIVE',
  } } }));
  await page.route(resource, route => route.fulfill({ json: { success: true, data: [readAssignment()] } }));
  await page.goto(`${base}/teacher/classrooms/class-one/assignments`);
  await expect(page.getByRole('link', { name: assignment.title, exact: true })).toBeVisible();
}

for (const scheduled of [false, true]) {
  test(`publish from list updates the badge and ${scheduled ? 'Scheduled' : 'Published'} filter`, async ({ page }) => {
    let current = { ...assignment, startTime: scheduled ? '2099-01-01T00:00:00Z' : null };
    let requests = 0;
    let release: () => void = () => {};
    const pending = new Promise<void>(resolve => { release = resolve; });
    await openAssignments(page, () => current);
    await page.route(`${resource}/assignment-one/publish`, async route => {
      expect(route.request().method()).toBe('PATCH');
      requests++;
      await pending;
      current = { ...current, status: scheduled ? 'SCHEDULED' : 'PUBLISHED' };
      await route.fulfill({ json: { success: true, data: current } });
    });
    await page.getByRole('button', { name: 'Draft', exact: true }).click();
    const publish = page.getByRole('button', { name: 'Publish assignment Graph Algorithms', exact: true });
    await publish.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    expect(requests).toBe(0);
    await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(publish).toBeDisabled();
    await expect.poll(() => requests).toBe(1);
    release();
    await expect(page.getByRole('link', { name: assignment.title, exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Draft', exact: true })).toBeFocused();
    const label = scheduled ? 'Scheduled' : 'Published';
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: label })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Close assignment Graph Algorithms', exact: true })).toBeEnabled();
    expect(requests).toBe(1);
  });
}

for (const status of ['PUBLISHED', 'SCHEDULED']) {
  test(`close ${status.toLowerCase()} assignment supports cancellation and refreshes the list`, async ({ page }) => {
    let current = { ...assignment, status };
    let requests = 0;
    await openAssignments(page, () => current);
    await page.route(`${resource}/assignment-one/close`, async route => {
      expect(route.request().method()).toBe('PATCH');
      requests++;
      current = { ...current, status: 'CLOSED' };
      await route.fulfill({ json: { success: true, data: current } });
    });
    const close = page.getByRole('button', { name: 'Close assignment Graph Algorithms', exact: true });
    await close.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(requests).toBe(0);
    await expect(close).toBeEnabled();
    await close.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Closed' })).toBeVisible();
    await expect(close).toHaveCount(0);
    await page.getByRole('button', { name: 'Closed', exact: true }).click();
    await expect(page.getByRole('link', { name: assignment.title, exact: true })).toBeVisible();
    expect(requests).toBe(1);
  });
}

test('failed publish keeps the draft and supports retry on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  let current = { ...assignment };
  let requests = 0;
  await openAssignments(page, () => current);
  await page.route(`${resource}/assignment-one/publish`, async route => {
    requests++;
    if (requests === 1) {
      await route.fulfill({ status: 422, json: { message: 'Please review the assignment configuration.' } });
      return;
    }
    current = { ...current, status: 'PUBLISHED' };
    await route.fulfill({ json: { success: true, data: current } });
  });
  const publish = page.getByRole('button', { name: 'Publish assignment Graph Algorithms', exact: true });
  await publish.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Please review the assignment configuration.');
  await expect(page.getByRole('status').filter({ hasText: 'Draft' })).toBeVisible();
  await expect(publish).toBeEnabled();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Published' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  const close = page.getByRole('button', { name: 'Close assignment Graph Algorithms', exact: true });
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const actions = close.locator('..');
    const box = await actions.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
  }
  expect(requests).toBe(2);
});

test('closed assignment can be republished only after confirmation', async ({ page }) => {
  let current = { ...assignment, status: 'CLOSED' };
  let requests = 0;
  await openAssignments(page, () => current);
  await page.route(`${resource}/assignment-one/publish`, route => {
    requests++;
    current = { ...current, status: 'PUBLISHED' };
    return route.fulfill({ json: { success: true, data: current } });
  });
  const reopen = page.getByRole('button', { name: 'Reopen assignment Graph Algorithms', exact: true });
  await reopen.click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(requests).toBe(0);
  await expect(reopen).toBeFocused();
  await reopen.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Published' })).toBeVisible();
  expect(requests).toBe(1);
});

test('publish updates status, filter, and focus immediately while background GET refetch stays pending', async ({ page }) => {
  let current = { ...assignment };
  let getCount = 0;
  let releaseBackgroundGet: () => void = () => {};
  const backgroundGetPending = new Promise<void>(resolve => { releaseBackgroundGet = resolve; });

  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
  await page.route('**/api/v1/classrooms/class-one', route => route.fulfill({ json: { success: true, data: {
    id: 'class-one', name: 'Algorithms', ownerId: 'test-teacher', status: 'ACTIVE',
  } } }));
  await page.route(resource, async route => {
    getCount++;
    if (getCount >= 2) {
      await backgroundGetPending;
    }
    await route.fulfill({ json: { success: true, data: [current] } });
  });
  await page.route(`${resource}/assignment-one/publish`, async route => {
    current = { ...current, status: 'PUBLISHED' };
    await route.fulfill({ json: { success: true, data: current } });
  });

  await page.goto(`${base}/teacher/classrooms/class-one/assignments`);
  await expect(page.getByRole('link', { name: assignment.title, exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Draft', exact: true }).click();
  await page.getByRole('button', { name: 'Publish assignment Graph Algorithms', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('link', { name: assignment.title, exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Draft', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Published', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Published' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close assignment Graph Algorithms', exact: true })).toBeEnabled();
  await expect.poll(() => getCount).toBe(2);

  releaseBackgroundGet();
  await expect(page.getByRole('status').filter({ hasText: 'Published' })).toBeVisible();
});
