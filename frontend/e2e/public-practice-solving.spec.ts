import { expect, test } from '@playwright/test';
import { installBackendFixture } from './backendFixture';

const base = 'http://127.0.0.1:3101';
const envelope = <T,>(data: T) => ({ success: true, data, timestamp: '2026-12-04T00:00:00Z' });

test('public submission history opens the owner source and rejudge history', async ({ page }) => {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-student'));
  await page.route('**/api/v1/problems**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === '/api/v1/problems/pub-1') return route.fulfill({ json: envelope({
      id: 'pub-1', revisionId: 'revision-1', title: 'Sum two numbers', statement: 'Read two integers and print their sum.',
      languages: ['JAVA', 'PYTHON'], status: 'PUBLISHED', limits: { compileSeconds: 10, runtimeMillis: 2000, outputBytes: 65536 },
      samples: [{ input: '1 2', expectedOutput: '3', sample: true, allowDetails: true }],
    }) });
    if (path === '/api/v1/problems/pub-1/submissions') return route.fulfill({ json: envelope({
      items: [{ jobId: 'job-2', submissionId: 'submission-1', status: 'ACCEPTED', submittedAt: '2026-12-03T18:15:00Z' }],
      pagination: { page: 0, size: 20, totalElements: 1, totalPages: 1, isFirst: true, isLast: true },
    }) });
    if (path === '/api/v1/problems/pub-1/submissions/submission-1') return route.fulfill({ json: envelope({
      id: 'submission-1', submittedAt: '2026-12-03T18:15:00Z', language: 'PYTHON', source: 'print(sum(map(int, input().split())))', revisionId: 'revision-1',
      judgements: [
        { jobId: 'job-1', generation: 1, status: 'WRONG_ANSWER', createdAt: '2026-12-03T18:15:01Z', testsPassed: 0, totalTests: 2, runtimeMs: 10, memoryUsedKb: 2048 },
        { jobId: 'job-2', generation: 2, status: 'ACCEPTED', createdAt: '2026-12-03T18:20:01Z', testsPassed: 2, totalTests: 2, runtimeMs: 12, memoryUsedKb: 2048 },
      ],
    }) });
    if (path === '/api/v1/problems/saved/me' || path === '/api/v1/problems') return route.fulfill({ json: envelope({ items: [], pagination: { page: 0, size: 100, totalElements: 0, totalPages: 0, isFirst: true, isLast: true } }) });
    return route.fulfill({ status: 404, json: { message: 'Unknown problem request' } });
  });
  await page.goto(`${base}/practice/problems/pub-1`);
  await expect(page.getByRole('heading', { name: 'Sum two numbers' }).first()).toBeVisible();
  await page.getByRole('tab', { name: 'Submissions' }).click();
  await page.getByRole('button', { name: /Accepted.*Official evaluation/i }).click();
  await expect(page.getByRole('region', { name: 'Historical source code' })).toContainText('print(sum(map(int, input().split())))');
  await expect(page.getByRole('heading', { name: 'Judgement history' })).toBeVisible();
  await expect(page.getByText('Generation 1')).toBeVisible();
  await expect(page.getByText('Generation 2')).toBeVisible();
});
