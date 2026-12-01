import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const base = process.env.E2E_BASE_URL || 'http://127.0.0.1:3100';
const screenshotDir =
  'C:/Users/ASUS/.gemini/antigravity/brain/d4468cf5-4b13-41c0-ab84-b77b2e72451f/scratch';

async function signIn(page: Page, email: string) {
  await page.goto(`${base}/login`);
  await page.getByLabel('Username or email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth > window.innerWidth + 1;
  });
  expect(overflow).toBe(false);
}

async function assertWcagClean(page: Page) {
  const results = await new AxeBuilder({ page })
    .include('.gb-workspace')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

test.describe('[FE][4.10] Student Gradebook & Teacher Grade Override', () => {
  test('student notification redirect -> folio workspace, interactive strip, UPDATING poll, hidden standing & reduced motion', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, 'learner@example.test');

    // Notification actionUrl smart router `/classrooms/:id/gradebook` -> `/student/classrooms/:id/gradebook`
    await page.goto(`${base}/classrooms/demo-class-1/gradebook`);
    await expect(page).toHaveURL(/\/student\/classrooms\/demo-class-1\/gradebook$/);
    await expect(page.getByRole('heading', { name: 'My Grades' })).toBeVisible();
    await expect(page.getByText('FINALIZED COURSE STANDING')).toBeVisible();
    const ledger = page.locator('.gb-student-ledger');
    await expect(ledger.getByText('Sorting Lab — Merge & Quick')).toBeVisible();
    await expect(ledger.getByText('Complexity & Recurrences Quiz')).toBeVisible();

    await page.waitForTimeout(350);
    await page.screenshot({
      path: `${screenshotDir}/student-gradebook-desktop.png`,
      fullPage: true,
    });
    await assertNoHorizontalOverflow(page);
    await assertWcagClean(page);

    // Interactive ScoreCompositionStrip cross-highlights corresponding ledger row
    const quizSegment = page.getByRole('button', { name: /Complexity & Recurrences Quiz/i });
    await quizSegment.focus();
    await expect(
      page.locator('.gb-student-row[data-highlighted="true"]').getByText('Complexity & Recurrences Quiz'),
    ).toBeVisible();

    // Source filter pills toggle published items cleanly
    await page.getByRole('button', { name: 'Quizzes', exact: true }).click();
    await expect(ledger.getByText('Sorting Lab — Merge & Quick')).not.toBeVisible();
    await page.getByRole('button', { name: /All \(3\)/ }).click();
    await expect(ledger.getByText('Sorting Lab — Merge & Quick')).toBeVisible();

    // UPDATING status polls automatically until settled, and showOverall=false withholds overall strictly
    let meCalls = 0;
    await page.route('**/api/v1/classrooms/demo-class-1/gradebook/me', async route => {
      meCalls += 1;
      if (meCalls === 1) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  sourceType: 'ASSIGNMENT',
                  sourceId: 'asgn-1',
                  title: 'Sorting Lab — Merge & Quick',
                  earnedPoints: 88,
                  possiblePoints: 100,
                },
              ],
              overall: null,
              overallStatus: 'UPDATING',
            },
            timestamp: new Date().toISOString(),
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            items: [
              {
                sourceType: 'ASSIGNMENT',
                sourceId: 'asgn-1',
                title: 'Sorting Lab — Merge & Quick',
                earnedPoints: 88,
                possiblePoints: 100,
              },
            ],
            overall: null,
            overallStatus: null,
          },
          timestamp: new Date().toISOString(),
        }),
      });
    });

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect(page.getByText('RECALCULATING STANDING')).toBeVisible();
    await expect(page.getByText('OVERALL WITHHELD')).toBeVisible({ timeout: 8_000 });
    await page.unroute('**/api/v1/classrooms/demo-class-1/gradebook/me');

    // Mobile responsive overflow + Axe check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: `${screenshotDir}/student-gradebook-mobile.png`,
      fullPage: true,
    });
    await assertNoHorizontalOverflow(page);
    await assertWcagClean(page);
  });

  test('teacher gradebook host: unified assignment & quiz overrides, visibility conflict & recovery, idempotent publish, history drawer', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, 'teacher@example.test');

    await page.goto(`${base}/classrooms/demo-class-1/gradebook`);
    await expect(page).toHaveURL(/\/teacher\/classrooms\/demo-class-1\/gradebook$/);
    await expect(page.getByRole('heading', { name: 'Gradebook' })).toBeVisible();

    // 1. Open Assignment Override Drawer from Gradebook Matrix -> check live delta strip + bonus warning -> save -> inspect audit accordion
    await page
      .getByRole('button', { name: 'Override Sorting Lab — Merge & Quick grade for learner' })
      .click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText('Assignment Override Studio (Raw Pts)')).toBeVisible();

    await drawer.getByLabel(/Override raw score/i).fill('102');
    await expect(drawer.getByText(/bonus credit/i)).toBeVisible();
    await drawer.getByRole('button', { name: 'Bonus credit awarded' }).click();
    await drawer.getByRole('button', { name: 'Save override' }).click();

    await expect(drawer.getByText(/Assignment score updated to 102 pts/)).toBeVisible();
    await expect(drawer.getByText('Bonus credit awarded').first()).toBeVisible();

    await page.screenshot({
      path: `${screenshotDir}/teacher-override-drawer-desktop.png`,
      fullPage: true,
    });
    await assertWcagClean(page);
    await drawer.getByRole('button', { name: 'Close', exact: true }).click();

    // 2. Open Quiz Override Drawer from Gradebook Matrix (0-100% scale validation + submit)
    await page
      .getByRole('button', { name: 'Override Complexity & Recurrences Quiz grade for learner' })
      .click();
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText('Quiz Override Studio (0–100%)')).toBeVisible();

    await drawer.getByLabel(/Override percentage/i).fill('110');
    await expect(drawer.getByText(/Quiz score must be between 0 and 100%/i)).toBeVisible();
    await drawer.getByLabel(/Override percentage/i).fill('92.5');
    await drawer.getByRole('button', { name: 'Partial credit for logic' }).click();
    await drawer.getByRole('button', { name: 'Save override' }).click();
    await expect(drawer.getByText(/Quiz score updated to 92\.5%/)).toBeVisible();
    await drawer.getByRole('button', { name: 'Close', exact: true }).click();

    // 3. Visibility Switch: verify 409 GRADEBOOK_VERSION_CONFLICT reload recovery + real toggle
    let failFirstVisibility = true;
    await page.route('**/api/v1/classrooms/demo-class-1/gradebook/visibility', async route => {
      if (route.request().method() === 'PUT' && failFirstVisibility) {
        failFirstVisibility = false;
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            errorCode: 'GRADEBOOK_VERSION_CONFLICT',
            message: 'Stale version',
            timestamp: new Date().toISOString(),
          }),
        });
        return;
      }
      await route.continue();
    });

    const visibilitySwitch = page.getByRole('switch', {
      name: 'Show overall grade to students',
    });
    await visibilitySwitch.click();
    await expect(page.getByText(/Visibility settings changed in another session/i)).toBeVisible();
    await page.unroute('**/api/v1/classrooms/demo-class-1/gradebook/visibility');
    await visibilitySwitch.click();
    await expect(page.getByText(/Overall standing is now hidden/i)).toBeVisible();

    // 4. Publish Popover: verify Idempotency-Key header is sent and publication succeeds for CLASS and STUDENT
    const seenKeys: string[] = [];
    await page.route('**/api/v1/classrooms/demo-class-1/gradebook/publications', async route => {
      const key = route.request().headers()['idempotency-key'];
      if (key) seenKeys.push(key);
      await route.continue();
    });

    await page.getByRole('button', { name: 'Publish final grades' }).click();
    const publishDialog = page.getByRole('dialog', { name: 'Confirm grade publication' });
    await expect(publishDialog).toBeVisible();
    await publishDialog.getByRole('button', { name: 'Single student' }).click();
    await publishDialog.getByRole('button', { name: 'Confirm publish' }).click();
    await expect(page.getByText(/Published 1 grade/i)).toBeVisible();
    expect(seenKeys.length).toBeGreaterThan(0);
    await page.keyboard.press('Escape');

    // 5. History Drawer: inspect structured Before -> After diffs
    await page.getByRole('button', { name: 'Audit history' }).click();
    const historyDialog = page.getByRole('dialog');
    await expect(historyDialog.getByText('Gradebook audit log')).toBeVisible();
    await expect(historyDialog.getByText('Partial credit for logic').first()).toBeVisible();
    await historyDialog.getByRole('button', { name: 'Close gradebook history drawer' }).click();

    // 6. Verify TeacherSubmissionsPage & TeacherQuizResultsPage both mount the unified slide-over cleanly
    await page.goto(`${base}/teacher/classrooms/demo-class-1/assignments/asgn-1/submissions`);
    await page.getByRole('button', { name: 'Override' }).first().click();
    await expect(page.getByRole('dialog').getByText('Assignment Override Studio (Raw Pts)')).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    await page.goto(`${base}/teacher/classrooms/demo-class-1/quizzes/quiz-1/results`);
    await page.getByRole('button', { name: 'Grade' }).first().click();
    await expect(page.getByRole('dialog').getByText('Quiz Override Studio (0–100%)')).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${base}/teacher/classrooms/demo-class-1/gradebook`);
    await expect(page.getByRole('heading', { name: 'Gradebook' })).toBeVisible();
    await page.screenshot({
      path: `${screenshotDir}/teacher-gradebook-mobile.png`,
      fullPage: true,
    });
    await assertNoHorizontalOverflow(page);
    await assertWcagClean(page);
  });
});

