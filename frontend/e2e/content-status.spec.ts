import { expect, test } from '@playwright/test';
import { installBackendFixture } from './backendFixture';

const base = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3101';
const time = '2026-11-11T00:00:00Z';

for (const kind of ['lesson', 'quiz'] as const) {
  test(`${kind} supports confirmed publish, archive/close and republish from its list`, async ({ page }) => {
    await installBackendFixture(page);
    await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
    const resource = `/api/v1/classrooms/class-one/${kind === 'lesson' ? 'lessons' : 'quizzes'}`;
    let status = 'DRAFT';
    const requests: string[] = [];
    const view = () => ({ id: 'content-one', classroomId: 'class-one', title: 'Graph theory', status,
      completionMode: 'MANUAL', content: 'Graph notes', createdAt: time, updatedAt: time,
      graded: true, opensAt: null, closesAt: null, durationSeconds: null, maxAttempts: 2, allowLate: false, releasePolicy: 'MANUAL' });
    await page.route('**/api/v1/classrooms/class-one', route => route.fulfill({ json: { data: {
      id: 'class-one', name: 'Algorithms', status: 'ACTIVE', ownerId: 'test-teacher',
      classCode: 'GRAPH001', joinMode: 'AUTO_JOIN', createdAt: time, updatedAt: time,
    } } }));
    await page.route(`**${resource}`, route => route.fulfill({ json: { success: true, data: [view()] } }));
    await page.route(`**${resource}/content-one/*`, async route => {
      if (route.request().method() === 'GET') {
        await route.fulfill({ status: 403, json: { message: 'Authoring is unavailable in this fixture.' } });
        return;
      }
      const action = new URL(route.request().url()).pathname.split('/').at(-1)!;
      requests.push(action);
      expect(route.request().method()).toBe(kind === 'lesson' ? 'PATCH' : 'POST');
      status = action === 'archive' ? 'ARCHIVED' : action === 'close' ? 'CLOSED' : 'PUBLISHED';
      await route.fulfill({ json: { success: true, data: view() } });
    });
    await page.goto(`${base}/teacher/classrooms/class-one/${kind === 'lesson' ? 'lessons' : 'quizzes'}`);
    const actions = kind === 'lesson' ? ['Publish', 'Archive', 'Restore'] : ['Publish', 'Close', 'Reopen'];
    for (const [index, action] of actions.entries()) {
      const trigger = page.getByRole('button', { name: `${action} ${kind} Graph theory`, exact: true });
      await trigger.click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      expect(requests).toHaveLength(index);
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await expect(trigger).toBeFocused();
      await trigger.click();
      await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByRole('button', { name: `${actions[index + 1] || actions[1]} ${kind} Graph theory`, exact: true })).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/${kind === 'lesson' ? 'lessons' : 'quizzes'}$`));
    }
    expect(requests).toEqual(kind === 'lesson' ? ['publish', 'archive', 'restore'] : ['publish', 'close', 'publish']);
    await page.setViewportSize({ width: 320, height: 800 });
    const box = await page.getByRole('button', { name: `${actions[1]} ${kind} Graph theory`, exact: true }).boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  });
}

test('lesson status transition closes dialog immediately and ignores stale pre-mutation GET', async ({ page }) => {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
  const resource = '/api/v1/classrooms/class-one/lessons';
  let status = 'DRAFT';
  let getCount = 0;
  let releaseStaleGet: () => void = () => {};
  let releaseBgGet: () => void = () => {};
  const staleGetPending = new Promise<void>(resolve => { releaseStaleGet = resolve; });
  const bgGetPending = new Promise<void>(resolve => { releaseBgGet = resolve; });
  let staleGetStartedResolve: () => void = () => {};
  const staleGetStarted = new Promise<void>(resolve => { staleGetStartedResolve = resolve; });

  const makeView = (overrideStatus = status) => ({
    id: 'content-one', classroomId: 'class-one', title: 'Graph theory', status: overrideStatus,
    completionMode: 'MANUAL', content: 'Graph notes', createdAt: time, updatedAt: time,
  });

  await page.route('**/api/v1/classrooms/class-one', route => route.fulfill({ json: { data: {
    id: 'class-one', name: 'Algorithms', status: 'ACTIVE', ownerId: 'test-teacher',
    classCode: 'GRAPH001', joinMode: 'AUTO_JOIN', createdAt: time, updatedAt: time,
  } } }));
  await page.route(`**${resource}`, async route => {
    getCount++;
    if (getCount === 1) {
      await route.fulfill({ json: { success: true, data: [makeView('DRAFT')] } });
      return;
    }
    if (getCount === 2) {
      staleGetStartedResolve();
      await staleGetPending;
      await route.fulfill({ json: { success: true, data: [makeView('DRAFT')] } }).catch(() => undefined);
      return;
    }
    await bgGetPending;
    await route.fulfill({ json: { success: true, data: [makeView()] } });
  });
  await page.route(`**${resource}/content-one/publish`, async route => {
    status = 'PUBLISHED';
    await route.fulfill({ json: { success: true, data: makeView('PUBLISHED') } });
  });

  await page.goto(`${base}/teacher/classrooms/class-one/lessons`);
  const trigger = page.getByRole('button', { name: 'Publish lesson Graph theory', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await page.evaluate(() => { window.dispatchEvent(new Event('visibilitychange')); });
  await staleGetStarted;

  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Archive lesson Graph theory', exact: true })).toBeVisible();

  // Resolving the stale pre-mutation GET with DRAFT must not overwrite the patched PUBLISHED state.
  releaseStaleGet();
  await page.waitForTimeout(50);
  await expect(page.getByRole('button', { name: 'Archive lesson Graph theory', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish lesson Graph theory', exact: true })).toHaveCount(0);

  releaseBgGet();
  await expect(page.getByRole('button', { name: 'Archive lesson Graph theory', exact: true })).toBeVisible();
});

test('quiz status transition closes dialog and updates status immediately while background GET stays pending', async ({ page }) => {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
  await page.route('**/api/v1/classrooms/class-one', route => route.fulfill({ json: { success: true, data: {
    id: 'class-one', name: 'Algorithms', ownerId: 'test-teacher', status: 'ACTIVE',
  } } }));
  const resource = '/api/v1/classrooms/class-one/quizzes';
  let status = 'DRAFT';
  let getCount = 0;
  let releaseBgGet: () => void = () => {};
  const bgGetPending = new Promise<void>(resolve => { releaseBgGet = resolve; });

  const view = () => ({
    id: 'content-one', classroomId: 'class-one', title: 'Graph theory', status,
    graded: true, opensAt: null, closesAt: null, durationSeconds: null, maxAttempts: 2, allowLate: false, releasePolicy: 'MANUAL',
  });

  await page.route(`**${resource}`, async route => {
    getCount++;
    if (getCount >= 2) {
      await bgGetPending;
    }
    await route.fulfill({ json: { success: true, data: [view()] } });
  });
  await page.route(`**${resource}/content-one/*`, async route => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ status: 403, json: { message: 'Authoring is unavailable in this fixture.' } });
      return;
    }
    status = 'PUBLISHED';
    await route.fulfill({ json: { success: true, data: view() } });
  });

  await page.goto(`${base}/teacher/classrooms/class-one/quizzes`);
  await page.getByRole('button', { name: 'Publish quiz Graph theory', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Close quiz Graph theory', exact: true })).toBeVisible();
  await expect.poll(() => getCount).toBe(2);

  releaseBgGet();
  await expect(page.getByRole('button', { name: 'Close quiz Graph theory', exact: true })).toBeVisible();
});
