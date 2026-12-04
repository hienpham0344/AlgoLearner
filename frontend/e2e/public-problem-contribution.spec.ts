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
  const calls: string[] = [];
  await page.route('**/api/v1/problems**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    if (path === '/api/v1/problems/contributions/me' && method === 'GET') return route.fulfill({ json: pageData(content ? [{ id: 'proposal-1', title: content.title, status, createdAt: '2026-12-04T00:00:00Z' }] : []) });
    if (path === '/api/v1/problems/proposal-1/contribution' && method === 'GET') return route.fulfill({ json: envelope({ id: 'proposal-1', status, reviewReason: null, publicationStatus: 'DRAFT', content: { revisionId: 'revision-1', ...content } }) });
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
  await expect(page.getByRole('heading', { name: 'My problem proposals' })).toBeVisible();
  await page.getByRole('link', { name: 'New proposal' }).click();
  await page.getByLabel('Title', { exact: true }).fill('Two numbers');
  await page.getByLabel('Problem statement').fill('Read two integers and print their sum.');
  await page.getByLabel('Expected output').nth(0).fill('3');
  await page.getByLabel('Expected output').nth(1).fill('30');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page).toHaveURL(/\/teacher\/public-problems\/proposal-1$/);
  await expect(page.getByRole('button', { name: 'Submit for review' })).toBeVisible();
  await page.getByRole('button', { name: 'Submit for review' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Proposal submitted' })).toBeVisible();
  status = 'CHANGES_REQUESTED';
  await page.reload();
  await expect(page.getByText('CHANGES REQUESTED')).toBeVisible();
  await page.getByLabel('Title', { exact: true }).fill('Two numbers revised');
  await expect(page.getByRole('button', { name: 'Submit for review' })).toBeDisabled();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Draft saved' })).toBeVisible();
  await page.getByRole('button', { name: 'Submit for review' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Proposal submitted' })).toBeVisible();
  expect(calls).toEqual(['create', 'submit', 'update', 'submit']);
  expect((content?.testCases as Array<{ sample: boolean }>).map(item => item.sample)).toEqual([true, false]);
});
