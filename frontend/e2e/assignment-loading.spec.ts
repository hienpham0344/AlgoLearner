import { expect, test } from '@playwright/test';
import { installBackendFixture } from './backendFixture';
import { pendingTextPosition, expectTextPosition } from './loadingTextGeometry';

const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3101';
const assignment = { id: 'assignment-one', classroomId: 'class-one', title: 'Graph Algorithms', type: 'GRADED', status: 'PUBLISHED',
  description: null, durationMinutes: 30, maxAttempts: 3, myRemainingAttempts: 2, myBestScore: 9,
  startTime: null, deadline: null, allowLateSubmission: false, questions: [], gradePublishMode: 'IMMEDIATE',
  createdAt: '2026-11-11T00:00:00Z', updatedAt: '2026-11-11T00:00:00Z' };

test('student assignment keeps its title and specification grid while data is pending', async ({ page }) => {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-student'));
  await page.route('**/api/v1/classrooms/class-one', route => route.fulfill({ json: { success: true, data: {
    id: 'class-one', name: 'Algorithms', ownerId: 'test-teacher', status: 'ACTIVE',
  } } }));
  let release: () => void = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/classrooms/class-one/assignments/assignment-one', async route => {
    await pending;
    await route.fulfill({ json: { success: true, data: assignment } });
  });
  await page.goto(`${base}/student/classrooms/class-one/assignments/assignment-one`);
  await expect(page.getByText('Time limit', { exact: true })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toBeVisible();
  const selectors = ['main h1', 'main .grid.grid-cols-2', 'main .grid.grid-cols-2 > div'];
  const before = await Promise.all(selectors.map(selector => page.locator(selector).first().boundingBox()));
  const textPosition = await pendingTextPosition(page.locator('main h1'));
  release();
  await expect(page.getByRole('heading', { name: 'Graph Algorithms', exact: true })).toBeVisible();
  await expectTextPosition(page.getByRole('heading', { name: 'Graph Algorithms', exact: true }), textPosition, 3);
  for (const [index, selector] of selectors.entries()) {
    const after = await page.locator(selector).first().boundingBox();
    expect(Math.abs(before[index]!.x - after!.x), `${selector} x`).toBeLessThanOrEqual(1);
    expect(Math.abs(before[index]!.y - after!.y), `${selector} y`).toBeLessThanOrEqual(1);
  }
});

test('teacher assignment list keeps its row title slot and filter controls', async ({ page }) => {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
  await page.route('**/api/v1/classrooms/class-one', route => route.fulfill({ json: { success: true, data: {
    id: 'class-one', name: 'Algorithms', ownerId: 'test-teacher', status: 'ACTIVE',
  } } }));
  let release: () => void = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/classrooms/class-one/assignments', async route => {
    await pending;
    await route.fulfill({ json: { success: true, data: [assignment] } });
  });
  await page.goto(`${base}/teacher/classrooms/class-one/assignments`);
  const title = page.locator('[inert] a.text-base').first();
  await expect(title).toBeVisible();
  const before = await title.boundingBox();
  const textPosition = await pendingTextPosition(title);
  release();
  const ready = page.getByRole('link', { name: 'Graph Algorithms', exact: true });
  await expect(ready).toBeVisible();
  const after = await ready.boundingBox();
  await expectTextPosition(ready, textPosition);
  expect(Math.abs(before!.x - after!.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(before!.y - after!.y)).toBeLessThanOrEqual(1);
});
