import { expect, test } from '@playwright/test';
import { installBackendFixture } from './backendFixture';

const base = 'http://127.0.0.1:3101';
const envelope = <T,>(data: T) => ({ success: true, data, timestamp: '2026-12-04T00:00:00Z' });
const pageData = <T,>(items: T[]) => envelope({ items, pagination: { page: 0, size: 20, totalElements: items.length, totalPages: items.length ? 1 : 0, isFirst: true, isLast: true } });

test('Teacher creates, edits and submits a public problem proposal', async ({ page }) => {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
  let content: Record<string, unknown> | null = null;
  let status = 'DRAFT';
  let reviewReason: string | null = null;
  const calls: string[] = [];
  await page.route('**/api/v1/problems**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    if (path === '/api/v1/problems/contributions/me' && method === 'GET') return route.fulfill({ json: pageData(content ? [{ id: 'proposal-1', title: content.title, status, createdAt: '2026-12-04T00:00:00Z' }] : []) });
    if (path === '/api/v1/problems/proposal-1/contribution' && method === 'GET') return route.fulfill({ json: envelope({ id: 'proposal-1', status, reviewReason, publicationStatus: 'DRAFT', content: { revisionId: 'revision-1', ...content } }) });
    if (path === '/api/v1/problems' && method === 'POST') {
      content = route.request().postDataJSON() as Record<string, unknown>;
      calls.push('create');
      return route.fulfill({ status: 201, json: envelope('proposal-1') });
    }
    if (path === '/api/v1/problems/proposal-1' && method === 'PUT') {
      content = route.request().postDataJSON() as Record<string, unknown>;
      status = 'DRAFT';
      calls.push('update');
      return route.fulfill({ json: envelope(null) });
    }
    if (path === '/api/v1/problems/proposal-1/submit-review' && method === 'POST') {
      status = 'PENDING_REVIEW'; calls.push('submit');
      return route.fulfill({ json: envelope(null) });
    }
    return route.fulfill({ status: 404, json: { message: 'Unknown problem request' } });
  });

  await page.goto(`${base}/teacher/public-problems`);
  await expect(page.getByRole('heading', { name: 'My proposals.' })).toBeVisible();
  await page.getByRole('link', { name: 'New proposal' }).click();
  await expect(page.getByRole('heading', { name: 'New proposal.' })).toBeVisible();
  if (process.env.CAPTURE_PROPOSAL_UI === '1') await page.screenshot({ path: '../docs/feature/problem-proposal-editor-after.png', fullPage: true });
  await page.getByLabel('Title', { exact: true }).fill('Two numbers');
  await page.getByLabel('Problem statement').fill('Read two integers and print their sum.');
  await page.getByLabel('Expected output').fill('3');
  await page.getByRole('button', { name: 'Case 2 Hidden' }).click();
  await page.getByLabel('Public sample').check();
  await page.getByLabel('Public sample').uncheck();
  await expect(page.getByLabel('Expected output')).toBeEmpty();
  await page.getByLabel('Expected output').fill('30');
  await page.getByRole('button', { name: 'Case 1 Sample' }).click();
  await expect(page.getByLabel('Expected output')).toHaveValue('3');
  await page.getByRole('button', { name: 'Add test case' }).click();
  await page.getByLabel('Input').fill('7 8');
  await page.getByLabel('Expected output').fill('15');
  await page.getByRole('button', { name: 'Case 2 Hidden' }).click();
  await expect(page.getByLabel('Expected output')).toHaveValue('30');
  await page.getByRole('button', { name: 'Case 3 Hidden' }).click();
  await page.getByRole('button', { name: 'Remove case' }).click();
  await expect(page.getByRole('button', { name: 'Case 3 Hidden' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page).toHaveURL(/\/teacher\/public-problems\/proposal-1$/);
  await expect(page.getByRole('button', { name: 'Submit for review' })).toBeVisible();
  await page.getByRole('button', { name: 'Submit for review' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Proposal submitted' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Case 2 Hidden' })).toBeEnabled();
  await page.getByRole('button', { name: 'Case 2 Hidden' }).click();
  await expect(page.getByLabel('Expected output')).toHaveValue('30');
  await expect(page.getByLabel('Expected output')).toBeDisabled();
  await page.goto(`${base}/teacher/public-problems`);
  await expect(page.getByText('Pending review')).toBeVisible();
  await expect(page.getByRole('link', { name: 'View proposal' })).toBeVisible();
  if (process.env.CAPTURE_PROPOSAL_UI === '1') await page.screenshot({ path: '../docs/feature/problem-proposals-after.png', fullPage: true });
  status = 'CHANGES_REQUESTED';
  reviewReason = 'Clarify the sample output.';
  await page.reload();
  await expect(page.getByRole('link', { name: 'Review changes' })).toBeVisible();
  if (process.env.CAPTURE_PROPOSAL_UI === '1') await page.screenshot({ path: '../docs/feature/problem-proposals-review-after.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  if (process.env.CAPTURE_PROPOSAL_UI === '1') await page.screenshot({ path: '../docs/feature/problem-proposals-mobile-after.png', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('link', { name: 'Review changes' }).click();
  await expect(page.getByText('Changes requested')).toBeVisible();
  await expect(page.getByText('Clarify the sample output.')).toBeVisible();
  if (process.env.CAPTURE_PROPOSAL_UI === '1') await page.screenshot({ path: '../docs/feature/problem-proposal-review-after.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  if (process.env.CAPTURE_PROPOSAL_UI === '1') await page.screenshot({ path: '../docs/feature/problem-proposal-mobile-after.png', fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
  await page.getByLabel('Title', { exact: true }).fill('Two numbers revised');
  await expect(page.getByRole('button', { name: 'Submit for review' })).toBeDisabled();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Draft saved' })).toBeVisible();
  await page.getByRole('button', { name: 'Submit for review' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Proposal submitted' })).toBeVisible();
  expect(calls).toEqual(['create', 'submit', 'update', 'submit']);
  expect((content?.testCases as Array<{ sample: boolean }>).map(item => item.sample)).toEqual([true, false]);
  expect((content?.testCases as Array<{ allowDetails: boolean }>).map(item => item.allowDetails)).toEqual([true, false]);
  expect((content?.testCases as Array<{ expectedOutput: string }>).map(item => item.expectedOutput)).toEqual(['3', '30']);
});

test('Admin can save a public problem without proposal review actions', async ({ page }) => {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-admin'));
  let created: Record<string, unknown> | null = null;
  await page.route('**/api/v1/admin/problems', route => {
    if (route.request().method() !== 'POST') return route.fallback();
    created = route.request().postDataJSON() as Record<string, unknown>;
    return route.fulfill({ status: 201, json: envelope('admin-problem-1') });
  });
  await page.goto(`${base}/admin/problems/new`);
  await expect(page.getByRole('heading', { name: 'Create public problem.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Submit for review' })).toHaveCount(0);
  await page.getByLabel('Title', { exact: true }).fill('Admin challenge');
  await page.getByLabel('Problem statement').fill('Read a number and print it.');
  await page.getByRole('button', { name: 'Case 2 Hidden' }).click();
  await page.getByLabel('Expected output').fill('42');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page).toHaveURL(/\/admin\/submissions\?tab=problems$/);
  expect(created?.title).toBe('Admin challenge');
  expect((created?.testCases as Array<{ expectedOutput: string }>)[1].expectedOutput).toBe('42');
});
