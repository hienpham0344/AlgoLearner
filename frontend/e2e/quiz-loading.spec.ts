import { expect, test } from '@playwright/test';
import { installBackendFixture } from './backendFixture';
import { pendingTextPosition, expectTextPosition } from './loadingTextGeometry';

const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3101';
const quiz = { id: 'quiz-one', classroomId: 'class-one', title: 'Graph traversal', status: 'PUBLISHED', graded: true,
  opensAt: null, closesAt: null, durationSeconds: null, maxAttempts: 2, allowLate: false, releasePolicy: 'IMMEDIATE' };

for (const role of ['teacher', 'student']) {
  test(`${role} quiz list preserves the real row title position`, async ({ page }) => {
    await installBackendFixture(page);
    await page.addInitScript(identity => localStorage.setItem('algolearner_token', `fixture-${identity}`), role);
    await page.route('**/api/v1/classrooms/class-one', route => route.fulfill({ json: { success: true, data: {
      id: 'class-one', name: 'Algorithms', ownerId: 'test-teacher', status: 'ACTIVE',
    } } }));
    let release: () => void = () => {};
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/api/v1/classrooms/class-one/quizzes', async route => {
      await pending;
      await route.fulfill({ json: { success: true, data: [quiz] } });
    });
    await page.goto(`${base}/${role}/classrooms/class-one/quizzes`);
    await expect(page.getByRole('heading', { name: 'Class Quizzes' })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Loading quizzes' })).toBeVisible();
    const title = page.locator('[role="status"] .text-base').first();
    const before = await title.boundingBox();
    const textPosition = await pendingTextPosition(title);
    release();
    const link = page.getByRole('link', { name: 'Graph traversal', exact: true });
    await expect(link).toBeVisible();
    const after = await link.boundingBox();
    await expectTextPosition(link, textPosition);
    expect(Math.abs(before!.x - after!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(before!.y - after!.y)).toBeLessThanOrEqual(1);
  });
}

test('quiz briefing shows information labels while metadata and eligibility are pending', async ({ page }) => {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-student'));
  await page.route('**/api/v1/classrooms/class-one', route => route.fulfill({ json: { success: true, data: {
    id: 'class-one', name: 'Algorithms', ownerId: 'test-teacher', status: 'ACTIVE',
  } } }));
  let release: () => void = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/classrooms/class-one/quizzes/quiz-one', async route => {
    await pending;
    await route.fulfill({ json: { success: true, data: quiz } });
  });
  await page.goto(`${base}/student/classrooms/class-one/quizzes/quiz-one`);
  await expect(page.getByRole('heading', { name: 'Quiz Information' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Timeline & Availability' })).toBeVisible();
  const heading = page.getByRole('heading', { name: 'Quiz Information' });
  const before = await heading.boundingBox();
  await expect(page.getByRole('button', { name: /Start|Resume/ })).toHaveCount(0);
  release();
  await expect(page.getByRole('heading', { name: 'Graph traversal', exact: true })).toBeVisible();
  const after = await heading.boundingBox();
  expect(Math.abs(before!.x - after!.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(before!.y - after!.y)).toBeLessThanOrEqual(1);
});
