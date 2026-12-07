import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('public practice overview keeps statistics clear across populated and empty states', async ({ page }) => {
  let failStatistics = false;
  let statistics = {
    solved: 12,
    currentStreak: 4,
    highestStreak: 9,
    solvedByDifficulty: { EASY: 6, MEDIUM: 4, HARD: 2 },
    totalSubmissions: 24,
    acceptanceRate: 62.5,
  };
  await page.route('**/api/v1/problems/statistics/me', route => route.fulfill(failStatistics
    ? { status: 503, json: { success: false, errorCode: 'SERVICE_UNAVAILABLE', message: 'Statistics unavailable' } }
    : { json: { success: true, data: statistics } }));
  await page.goto('http://127.0.0.1:3100/login');
  await page.getByLabel('Username or email').fill('learner@example.test');
  await page.getByLabel('Password', { exact: true }).fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.goto('http://127.0.0.1:3100/practice?scope=public');

  const overview = page.getByRole('region', { name: 'My public practice statistics' });
  const streakPanel = overview.getByRole('group', { name: 'Current streak' });
  const progressPanel = overview.getByRole('group', { name: 'Practice progress' });
  await expect(streakPanel.getByText('4 days')).toBeVisible();
  await expect(streakPanel.getByText('Best streak: 9 days')).toBeVisible();
  await expect(streakPanel.getByText('Daily history unavailable')).toBeVisible();
  await expect(progressPanel.getByText('12', { exact: true })).toBeVisible();
  await expect(progressPanel.getByText('62.5%')).toBeVisible();
  await expect(progressPanel.getByText('24 official submissions')).toBeVisible();
  await expect(overview.getByRole('progressbar')).toHaveCount(0);
  expect((await streakPanel.boundingBox())?.y).toBe((await progressPanel.boundingBox())?.y);
  const accessibility = await new AxeBuilder({ page })
    .include('.public-practice-statistics')
    .include('.practice-unified-controls')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(accessibility.violations).toEqual([]);
  const searchBox = page.locator('.problem-gallery-toolbar .practice-search-box');
  const difficultyFilter = page.getByRole('button', { name: 'Difficulty filter' });
  expect(Math.abs((await searchBox.boundingBox())!.y - (await difficultyFilter.boundingBox())!.y)).toBeLessThan(4);
  await page.screenshot({ path: 'test-results/public-practice-overview-desktop.png', animations: 'disabled', fullPage: true });

  for (const width of [1024, 768]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await expect(streakPanel).toBeVisible();
    await expect(progressPanel).toBeVisible();
  }

  statistics = { solved: 0, currentStreak: 0, highestStreak: 0,
    solvedByDifficulty: { EASY: 0, MEDIUM: 0, HARD: 0 }, totalSubmissions: 0, acceptanceRate: 0 };
  await page.reload();
  await expect(overview.getByText('Your first accepted solution starts a streak.')).toBeVisible();
  await expect(progressPanel.getByText('0 official submissions')).toBeVisible();
  await expect(overview.getByText('0.0%')).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  expect((await progressPanel.boundingBox())?.y ?? 0).toBeGreaterThan((await streakPanel.boundingBox())?.y ?? 0);
  await page.screenshot({ path: 'test-results/public-practice-overview-mobile.png', animations: 'disabled', fullPage: true });
  await page.getByRole('button', { name: 'Index', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Gallery', exact: true })).toBeVisible();

  failStatistics = true;
  await page.reload();
  await expect(overview.getByRole('alert')).toBeVisible();
  failStatistics = false;
  await overview.getByRole('button', { name: 'Retry statistics' }).click();
  await expect(overview.getByText('Your first accepted solution starts a streak.')).toBeVisible();
});

test('public problem gallery discovery and return navigation', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('http://127.0.0.1:3100/login');
  await page.getByLabel('Username or email').fill('learner@example.test');
  await page.getByLabel('Password', { exact: true }).fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
  await page.goto('http://127.0.0.1:3100/practice?scope=public');
  await expect(page.getByRole('heading', { name: 'Public catalog.' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Disjoint Interval Consolidation' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Start solving/ }).first()).toBeInViewport();
  await page.screenshot({ path: '../docs/feature/problem-gallery-after.png' });

  await page.getByRole('button', { name: /02.*Unweighted Grid Shortest Path/ }).click();
  await expect(page.getByRole('heading', { name: 'Unweighted Grid Shortest Path' })).toBeVisible();

  await page.getByRole('button', { name: 'Read full statement' }).click();
  await expect(page.getByRole('dialog', { name: /Full statement/ })).toBeVisible();
  await expect(page.getByRole('dialog').getByText('3 3\n0 0 1\n1 0 0\n1 0 0')).toBeVisible();
  await expect(page.getByRole('dialog').getByText('1 6\n8 10\n15 18')).toHaveCount(0);
  await page.screenshot({ path: '../docs/feature/problem-folio-after.png', animations: 'disabled' });

  await page.getByRole('dialog').getByRole('button', { name: 'Previous' }).click();
  await expect(page.getByRole('dialog').getByText('1 6\n8 10\n15 18')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('dialog').getByText('3 3\n0 0 1\n1 0 0\n1 0 0')).toBeVisible();
  await page.getByRole('button', { name: 'Close full statement' }).click();
  await expect(page.getByRole('button', { name: 'Read full statement' })).toBeFocused();

  await page.getByRole('button', { name: 'Index', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Unweighted Grid Shortest Path' })).toBeVisible();
  await page.getByRole('button', { name: 'Gallery', exact: true }).click();

  await page.getByRole('link', { name: /Start solving/ }).first().click();
  await expect(page).toHaveURL(/\/practice\/problems\/pub-shortest-path/);
  await page.getByRole('link', { name: 'Public catalog' }).first().click();
  await expect(page).toHaveURL(/selected=pub-shortest-path|scope=public/);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('heading', { name: 'Public catalog.' })).toBeVisible();
  await page.screenshot({ path: '../docs/feature/problem-gallery-mobile-after.png' });
  await page.getByRole('button', { name: 'Read full statement' }).click();
  await page.screenshot({ path: '../docs/feature/problem-folio-mobile-after.png', animations: 'disabled' });
  await page.getByRole('button', { name: 'Close full statement' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test('public catalog filters, saved bookmarks, editorial tab, and report problem modal', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('http://127.0.0.1:3100/login');
  await page.getByLabel('Username or email').fill('learner@example.test');
  await page.getByLabel('Password', { exact: true }).fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.goto('http://127.0.0.1:3100/practice?scope=public');

  await expect(page.getByRole('heading', { name: 'Public catalog.' })).toBeVisible();
  await expect(page.getByText('42 solved').first()).toBeVisible();

  // Difficulty filter (HARD -> Unweighted Grid Shortest Path only)
  await page.getByRole('button', { name: 'Difficulty filter' }).click();
  await page.getByRole('option', { name: 'Hard', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Unweighted Grid Shortest Path' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Disjoint Interval Consolidation/ })).toHaveCount(0);

  // Reset filters restores both items
  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect(page.getByRole('heading', { name: 'Disjoint Interval Consolidation' })).toBeVisible();

  // Tag filter via tag chip on showcase
  await page.getByRole('button', { name: '#intervals', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Disjoint Interval Consolidation' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Unweighted Grid Shortest Path/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reset filters' }).click();

  // Optimistic Bookmark/Save toggle on Showcase + Saved tab
  const saveBtn = page.getByRole('button', { name: 'Save featured problem' });
  await saveBtn.click();
  await expect(page.getByRole('button', { name: 'Remove featured problem from saved list' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Switch to Saved tab and verify saved item appears
  await page.getByRole('button', { name: /^Saved/ }).click();
  await expect(page.getByRole('heading', { name: 'Disjoint Interval Consolidation' })).toBeVisible();
  await expect(page.getByText(/1 saved challenges/)).toBeVisible();

  // Switch to Index view in Saved tab and unsave from row
  await page.getByRole('button', { name: 'Index', exact: true }).click();
  await page.getByRole('button', { name: 'Remove problem 01 from saved' }).click();
  await expect(page.getByRole('heading', { name: 'No saved problems yet.' })).toBeVisible();

  // Back to All problems and open workspace for Unweighted Grid Shortest Path
  await page.getByRole('button', { name: 'Browse all problems' }).click();
  await page.getByRole('button', { name: 'Gallery', exact: true }).click();
  await page.getByRole('button', { name: /02.*Unweighted Grid Shortest Path/ }).click();
  await page.getByRole('link', { name: /Start solving/ }).first().click();
  await expect(page).toHaveURL(/\/practice\/problems\/pub-shortest-path/);

  // Workspace Editorial tab lazily fetches and renders Markdown + KaTeX
  const editorialTab = page.getByRole('tab', { name: 'Editorial' });
  await expect(editorialTab).toBeVisible();
  await editorialTab.click();
  await expect(page.getByText('Approach: Breadth-First Search (BFS)')).toBeVisible();

  // Workspace Editorial 404 EDITORIAL_NOT_FOUND empty state
  await page.route('**/api/v1/problems/pub-interval-merge/editorial', async route => {
    await route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({
        success: false,
        errorCode: 'EDITORIAL_NOT_FOUND',
        message: 'Problem request rejected',
        timestamp: new Date().toISOString(),
      }),
    });
  });
  await page.goto('http://127.0.0.1:3100/practice/problems/pub-interval-merge');
  await page.getByRole('tab', { name: 'Editorial' }).click();
  await expect(page.getByText('No official editorial available yet')).toBeVisible();

  // Workspace Bookmark toggle
  const wsSaveBtn = page.getByRole('button', { name: 'Save problem' });
  await wsSaveBtn.click();
  await expect(page.getByRole('button', { name: 'Remove problem from saved list' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Remove problem from saved list' }).click();

  // Keep report state local to this test when Playwright reuses the demo server.
  let reportOpen = false;
  await page.route('**/api/v1/problems/pub-interval-merge/reports', async route => {
    if (reportOpen) {
      await route.fulfill({
        status: 409,
        json: {
          success: false,
          errorCode: 'REPORT_ALREADY_OPEN',
          message: 'You already have an open report for this problem.',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    reportOpen = true;
    await route.fulfill({
      status: 201,
      json: { success: true, data: 'rep-public-catalog-test', timestamp: new Date().toISOString() },
    });
  });

  // Workspace Report Problem Modal: validation, success, 409, and 429
  await page.getByRole('button', { name: 'Report problem' }).click();
  const dialog = page.getByRole('dialog', { name: 'Report problem' });
  await expect(dialog).toBeVisible();

  // Empty description client validation
  await dialog.getByRole('button', { name: 'Submit report' }).click();
  await expect(dialog.getByRole('alert')).toContainText(/Please describe the issue/i);

  // Successful report submission
  await dialog.getByRole('combobox', { name: 'Report reason' }).click();
  await page.getByRole('option', { name: 'Incorrect description' }).click();
  await dialog.getByLabel('Report description').fill('Boundary condition for single-element interval is ambiguous.');
  const reportRequest = page.waitForRequest(request =>
    request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/problems/pub-interval-merge/reports',
  );
  await dialog.getByRole('button', { name: 'Submit report' }).click();
  expect((await reportRequest).postDataJSON()).toMatchObject({ reason: 'INCORRECT_DESCRIPTION' });
  await expect(dialog.getByText('Report submitted')).toBeVisible();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toHaveCount(0);

  // Duplicate submission -> 409 REPORT_ALREADY_OPEN
  await page.getByRole('button', { name: 'Report problem' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Report description').fill('Second report attempt for the same problem.');
  await dialog.getByRole('button', { name: 'Submit report' }).click();
  await expect(dialog.getByRole('alert')).toContainText(/already have an open report/i);

  // Rate limit -> 429 REPORT_RATE_LIMIT
  await page.route('**/api/v1/problems/pub-interval-merge/reports', async route => {
    await route.fulfill({
      status: 429,
      contentType: 'application/json',
      body: JSON.stringify({
        success: false,
        errorCode: 'REPORT_RATE_LIMIT',
        message: 'Problem request rejected',
        timestamp: new Date().toISOString(),
      }),
    });
  });
  await dialog.getByRole('button', { name: 'Submit report' }).click();
  await expect(dialog.getByRole('alert')).toContainText(/rate limit reached/i);

  // Escape key closes modal cleanly
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});
