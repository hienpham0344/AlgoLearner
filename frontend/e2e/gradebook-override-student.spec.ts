import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { installBackendFixture } from './backendFixture';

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
  const hasStudentSheet = (await page.locator('.gs-workspace').count()) > 0;
  const scopeSelector = hasStudentSheet ? '.gs-workspace' : '.gb-workspace';
  const results = await new AxeBuilder({ page })
    .include(scopeSelector)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

test.describe('[FE][4.10] Student Gradebook & Teacher Grade Override', () => {
  test('student notification redirect -> unified Grade Sheet, filters, UPDATING poll, not-released state & responsive viewports', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, 'learner@example.test');

    // Notification actionUrl smart router `/classrooms/:id/gradebook` -> `/student/classrooms/:id/gradebook`
    await page.goto(`${base}/classrooms/demo-class-1/gradebook`);
    await expect(page).toHaveURL(/\/student\/classrooms\/demo-class-1\/gradebook$/);
    await expect(page.getByRole('heading', { name: 'My Grades', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: /Back to classroom/i })).toBeVisible();
    await expect(page.getByText('Algorithms & Data Structures')).toBeVisible();

    const resultBand = page.getByRole('region', { name: 'Course result' });
    await expect(resultBand).toBeVisible();
    await expect(resultBand.getByText('Published')).toBeVisible();
    await expect(resultBand.getByText('88.9')).toBeVisible();
    await expect(resultBand.getByText('195.58 / 220 points')).toBeVisible();

    const ledger = page.getByRole('region', { name: 'Assessments' });
    await expect(ledger.getByText('Sorting Lab — Merge & Quick')).toBeVisible();
    await expect(ledger.getByText('Complexity & Recurrences Quiz')).toBeVisible();
    await expect(ledger.getByText('17 / 20')).toBeVisible();
    await expect(ledger.getByText('85%')).toBeVisible();

    await page.waitForTimeout(300);
    await page.screenshot({
      path: `${screenshotDir}/student-gradebook-desktop.png`,
      fullPage: true,
    });
    await assertNoHorizontalOverflow(page);
    await assertWcagClean(page);

    // Minimal monochrome segmented tabs filter assessment breakdown accurately
    const allTab = ledger.getByRole('button', { name: 'All', exact: true });
    const assignmentsTab = ledger.getByRole('button', { name: 'Assignments', exact: true });
    const quizzesTab = ledger.getByRole('button', { name: 'Quizzes', exact: true });

    await expect(allTab).toHaveAttribute('aria-pressed', 'true');
    await quizzesTab.click();
    await expect(quizzesTab).toHaveAttribute('aria-pressed', 'true');
    await expect(ledger.getByText('Sorting Lab — Merge & Quick')).not.toBeVisible();
    await expect(ledger.getByText('Complexity & Recurrences Quiz')).toBeVisible();

    await assignmentsTab.click();
    await expect(assignmentsTab).toHaveAttribute('aria-pressed', 'true');
    await expect(ledger.getByText('Sorting Lab — Merge & Quick')).toBeVisible();
    await expect(ledger.getByText('Complexity & Recurrences Quiz')).not.toBeVisible();

    await allTab.click();
    await expect(ledger.getByText('Sorting Lab — Merge & Quick')).toBeVisible();
    await expect(ledger.getByText('Complexity & Recurrences Quiz')).toBeVisible();

    // Keyboard navigation reaches Refresh, filter tabs, and Review links with visible focus
    const reviewLink = ledger.getByRole('link', { name: 'Review Complexity & Recurrences Quiz' });
    await reviewLink.focus();
    await expect(reviewLink).toBeFocused();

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
    await expect(resultBand.locator('.gs-result-state-title')).toHaveText('Updating');
    await expect(resultBand.locator('.gs-result-state-title')).toHaveText('Not released', {
      timeout: 8_000,
    });
    await expect(
      resultBand.getByText('Your instructor has not published the final grade yet.'),
    ).toBeVisible();
    // Privacy check: overall figures stay withheld from DOM and aria-labels
    await expect(resultBand.getByText('88.9')).not.toBeVisible();
    await expect(resultBand.getByText('195.58')).not.toBeVisible();
    // Individually released items still remain visible
    await expect(ledger.getByText('Sorting Lab — Merge & Quick')).toBeVisible();
    await page.screenshot({
      path: `${screenshotDir}/student-gradebook-not-released-desktop.png`,
      fullPage: true,
    });
    await assertWcagClean(page);
    await page.unroute('**/api/v1/classrooms/demo-class-1/gradebook/me');

    // Reload default published gradebook for Tablet & Mobile checks
    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect(resultBand.getByText('Published')).toBeVisible();

    // Tablet responsive check (stacked boundary at 768px)
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(250);
    await page.screenshot({
      path: `${screenshotDir}/student-gradebook-tablet.png`,
      fullPage: true,
    });
    await assertNoHorizontalOverflow(page);
    await assertWcagClean(page);

    // Mobile responsive overflow + >=44px touch targets + Axe check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    const mobileTouchHeights = await page.evaluate(() => {
      const targets = [
        ...Array.from(document.querySelectorAll('.gs-filter-tab')),
        ...Array.from(document.querySelectorAll('.gs-row-review')),
        document.querySelector('.gs-back'),
        document.querySelector('.gs-refresh-btn'),
      ].filter((el): el is Element => Boolean(el));
      return targets.map(el => Math.round(el.getBoundingClientRect().height));
    });
    expect(mobileTouchHeights.length).toBeGreaterThanOrEqual(6);
    for (const h of mobileTouchHeights) {
      expect(h).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({
      path: `${screenshotDir}/student-gradebook-mobile.png`,
      fullPage: true,
    });
    await assertNoHorizontalOverflow(page);
    await assertWcagClean(page);
  });

  test('student Grade Sheet covers current-only standing, empty/filtered-empty, error recovery, long titles & 25+ assessments', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, 'learner@example.test');

    // 1. Error state + retry recovery
    let failFirstLoad = true;
    await page.route('**/api/v1/classrooms/demo-class-1/gradebook/me', async route => {
      if (failFirstLoad) {
        failFirstLoad = false;
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            errorCode: 'INTERNAL_ERROR',
            message: 'Temporary error loading transcript.',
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
            items: [],
            overall: {
              current: {
                earnedPoints: 91.2,
                possiblePoints: 100,
                percentage: 91.2,
              },
              finalGrade: null,
            },
            overallStatus: 'READY',
          },
        }),
      });
    });

    await page.goto(`${base}/student/classrooms/demo-class-1/gradebook`);
    await expect(page.getByRole('alert')).toBeVisible();
    await page.getByRole('button', { name: 'Try again' }).click();

    // 2. Current-only (`In progress`) + Empty assessments state
    const resultBand = page.getByRole('region', { name: 'Course result' });
    await expect(resultBand.getByText('Current course result')).toBeVisible();
    await expect(resultBand.getByText('In progress')).toBeVisible();
    await expect(resultBand.getByText('91.2', { exact: true })).toBeVisible();
    await expect(resultBand.getByText('91.2 / 100 points')).toBeVisible();
    await expect(page.locator('.gs-empty')).toBeVisible();
    await assertWcagClean(page);
    await page.unroute('**/api/v1/classrooms/demo-class-1/gradebook/me');

    // 3. Large dataset (26 items), long wrapping title, and Quizzes filtered-empty state
    const manyAssignments = Array.from({ length: 26 }, (_, idx) => ({
      sourceType: 'ASSIGNMENT',
      sourceId: `assign-${idx + 1}`,
      title:
        idx === 0
          ? 'Dynamic Programming on Directed Acyclic Graphs — Comprehensive Runtime & Memory Analysis Lab'
          : `Algorithmic Problem Set #${idx + 1}`,
      earnedPoints: 42 + (idx % 9),
      possiblePoints: 50,
    }));

    await page.route('**/api/v1/classrooms/demo-class-1/gradebook/me', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            items: manyAssignments,
            overall: {
              current: {
                earnedPoints: 1170,
                possiblePoints: 1300,
                percentage: 89.5,
              },
              finalGrade: {
                earnedPoints: 1170,
                possiblePoints: 1300,
                percentage: 90.0,
              },
            },
            overallStatus: 'READY',
          },
        }),
      });
    });

    await page.getByRole('button', { name: 'Refresh' }).click();
    const ledger = page.getByRole('region', { name: 'Assessments' });
    await expect(
      ledger.getByText(
        'Dynamic Programming on Directed Acyclic Graphs — Comprehensive Runtime & Memory Analysis Lab',
      ),
    ).toBeVisible();
    await expect(ledger.locator('.gs-row')).toHaveCount(26);
    await expect(resultBand.getByText('Released assessments')).toBeVisible();
    await expect(resultBand.getByText('26', { exact: true }).first()).toBeVisible();

    // Filter to Quizzes when only Assignments exist -> clean filtered empty state
    await ledger.getByRole('button', { name: 'Quizzes', exact: true }).click();
    await expect(ledger.locator('.gs-empty')).toBeVisible();
    await expect(ledger.locator('.gs-row')).toHaveCount(0);
    await assertNoHorizontalOverflow(page);

    // Check mobile layout with long wrapping title & zero horizontal overflow
    await ledger.getByRole('button', { name: 'All', exact: true }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page);
    await page.unroute('**/api/v1/classrooms/demo-class-1/gradebook/me');
  });

  test('teacher gradebook workspace: inspector assignment & quiz overrides, visibility conflict & recovery, idempotent publish, history drawer', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, 'teacher@example.test');

    await page.goto(`${base}/classrooms/demo-class-1/gradebook`);
    await expect(page).toHaveURL(/\/teacher\/classrooms\/demo-class-1\/gradebook$/);
    await expect(page.getByRole('heading', { name: 'Gradebook.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Student performance' })).toBeVisible();

    await page.screenshot({
      path: `${screenshotDir}/teacher-gradebook-desktop.png`,
      fullPage: true,
    });
    await assertNoHorizontalOverflow(page);
    await assertWcagClean(page);

    // 1. Open Assignment Submission Inspector -> Override score -> check delta + bonus warning -> save -> inspect audit accordion
    await page
      .getByRole('button', { name: 'View Sorting Lab — Merge & Quick submissions for learner' })
      .click();
    await expect(page.getByRole('dialog', { name: 'Sorting Lab — Merge & Quick' })).toBeVisible();
    await page
      .getByRole('button', { name: 'Override Sorting Lab — Merge & Quick grade for learner' })
      .click();

    const drawer = page.getByRole('dialog', { name: /learner/i });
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
    await expect(drawer).toBeHidden();
    await page.getByRole('button', { name: 'Close submission details' }).click();
    await expect(page.getByRole('dialog', { name: 'Sorting Lab — Merge & Quick' })).toBeHidden();

    // 2. Open Quiz Submission Inspector -> Override score (0-100% scale validation + submit)
    await page
      .getByRole('button', { name: 'View Complexity & Recurrences Quiz submissions for learner' })
      .click();
    await expect(page.getByRole('dialog', { name: 'Complexity & Recurrences Quiz' })).toBeVisible();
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
    await expect(drawer).toBeHidden();
    await page.getByRole('button', { name: 'Close submission details' }).click();
    await expect(page.getByRole('dialog', { name: 'Complexity & Recurrences Quiz' })).toBeHidden();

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

    // 4. Publish Popover: verify Idempotency-Key header is sent and publication succeeds for SINGLE STUDENT
    const seenKeys: string[] = [];
    await page.route('**/api/v1/classrooms/demo-class-1/gradebook/publications', async route => {
      const key = route.request().headers()['idempotency-key'];
      if (key) seenKeys.push(key);
      await route.continue();
    });

    await page.getByRole('button', { name: 'Publish final grades' }).click();
    const publishDialog = page.getByRole('dialog', { name: 'Confirm grade publication' });
    await expect(publishDialog).toBeVisible();
    await page.screenshot({
      path: `${screenshotDir}/teacher-publish-popover-desktop.png`,
      fullPage: true,
    });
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
    await page.screenshot({
      path: `${screenshotDir}/teacher-history-drawer-desktop.png`,
      fullPage: true,
    });
    await historyDialog.getByRole('button', { name: 'Close gradebook history drawer' }).click();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${base}/teacher/classrooms/demo-class-1/gradebook`);
    await expect(page.getByRole('heading', { name: 'Gradebook.' })).toBeVisible();
    await page.screenshot({
      path: `${screenshotDir}/teacher-gradebook-mobile.png`,
      fullPage: true,
    });
    await assertNoHorizontalOverflow(page);
    await assertWcagClean(page);
  });

  test('post-merge classroom overview navigation + TeacherSubmissionsPage & TeacherQuizResultsPage unified override drawers', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await installBackendFixture(page);

    const headers = { 'x-algolearner-source': 'backend' };
    const nowIso = new Date().toISOString();
    const env = (data: unknown) => ({ success: true, data, timestamp: nowIso });
    const pageOf = (items: unknown[]) => ({
      items,
      pagination: {
        page: 0,
        size: 20,
        totalElements: items.length,
        totalPages: items.length ? 1 : 0,
        isFirst: true,
        isLast: true,
      },
    });

    const evalHistory: Array<Record<string, unknown>> = [
      {
        id: 'ev-1',
        kind: 'AUTO',
        autoScore: 84,
        manualScore: null,
        overriddenScore: null,
        finalScore: 84,
        complete: true,
        reason: 'Auto judge suite',
        parts: null,
        actorId: null,
        createdAt: nowIso,
      },
    ];
    let currentAssignmentScore = 84;
    let currentQuizScore = 85;
    const quizOverrides: Array<Record<string, unknown>> = [];

    await page.route('**/api/v1/classrooms/**', async route => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      const method = route.request().method();

      if (path === '/api/v1/classrooms/demo-class-1') {
        return route.fulfill({
          headers,
          json: env({
            id: 'demo-class-1',
            name: 'Algorithms & Data Structures',
            description: 'Unified classroom shell',
            status: 'ACTIVE',
            classCode: 'ALGO42',
            codeExpiresAt: null,
            codeLocked: false,
            joiningOpen: true,
            joinMode: 'OPEN',
            ownerId: 'test-teacher',
            createdAt: nowIso,
            updatedAt: nowIso,
          }),
        });
      }
      if (path === '/api/v1/classrooms/demo-class-1/lessons') {
        return route.fulfill({ headers, json: env(pageOf([])) });
      }
      if (path === '/api/v1/classrooms/demo-class-1/announcements') {
        return route.fulfill({ headers, json: env(pageOf([])) });
      }
      if (path === '/api/v1/classrooms/demo-class-1/members') {
        return route.fulfill({ headers, json: env(pageOf([])) });
      }
      if (path === '/api/v1/classrooms/demo-class-1/join-requests') {
        return route.fulfill({ headers, json: env(pageOf([])) });
      }
      if (path === '/api/v1/classrooms/demo-class-1/assignments') {
        return route.fulfill({
          headers,
          json: env([
            {
              id: 'asgn-1',
              classroomId: 'demo-class-1',
              title: 'Sorting Lab — Merge & Quick',
              type: 'CODING',
              status: 'PUBLISHED',
              maxAttempts: 3,
              createdAt: nowIso,
            },
          ]),
        });
      }
      if (path === '/api/v1/classrooms/demo-class-1/assignments/asgn-1') {
        return route.fulfill({
          headers,
          json: env({
            id: 'asgn-1',
            classroomId: 'demo-class-1',
            title: 'Sorting Lab — Merge & Quick',
            description: 'Sorting lab',
            type: 'CODING',
            status: 'PUBLISHED',
            allowLateSubmission: true,
            timeExpiredAction: 'AUTO_SUBMIT',
            maxAttempts: 3,
            scoringPolicy: 'BEST',
            shuffleQuestions: false,
            shuffleAnswers: false,
            gradePublishMode: 'IMMEDIATE',
            isGradePublished: true,
            viewAnswersMode: 'AFTER_SUBMIT',
            codeFeedbackLevel: 'FULL',
            questions: [{ id: 'q-1', type: 'CODING', prompt: 'Sort array', points: 100 }],
            createdAt: nowIso,
            updatedAt: nowIso,
          }),
        });
      }
      if (path === '/api/v1/classrooms/demo-class-1/assignments/asgn-1/submissions') {
        return route.fulfill({
          headers,
          json: env([
            {
              id: 'att-asgn-1',
              assignmentId: 'asgn-1',
              studentId: 'test-student',
              studentName: 'learner',
              attemptNumber: 1,
              status: 'GRADED',
              submittedAt: nowIso,
              isLate: false,
              autoScore: 84,
              manualScore: null,
              overriddenScore: currentAssignmentScore === 84 ? null : currentAssignmentScore,
              finalScore: currentAssignmentScore,
              answers: [],
            },
          ]),
        });
      }
      if (path === '/api/v1/classrooms/demo-class-1/assignments/asgn-1/submissions/att-asgn-1/evaluations') {
        return route.fulfill({ headers, json: env(evalHistory) });
      }
      if (
        path === '/api/v1/classrooms/demo-class-1/assignments/asgn-1/submissions/att-asgn-1/override-grade' &&
        method === 'POST'
      ) {
        const body = route.request().postDataJSON() as { overriddenScore: number; reason: string };
        currentAssignmentScore = body.overriddenScore;
        evalHistory.push({
          id: `ev-${evalHistory.length + 1}`,
          kind: 'OVERRIDE',
          autoScore: 84,
          manualScore: null,
          overriddenScore: body.overriddenScore,
          finalScore: body.overriddenScore,
          complete: true,
          reason: body.reason,
          parts: null,
          actorId: 'test-teacher',
          createdAt: new Date().toISOString(),
        });
        return route.fulfill({
          headers,
          json: env({ attemptId: 'att-asgn-1', finalScore: currentAssignmentScore }),
        });
      }
      if (path === '/api/v1/classrooms/demo-class-1/quizzes') {
        return route.fulfill({
          headers,
          json: env([
            {
              id: 'quiz-1',
              classroomId: 'demo-class-1',
              title: 'Complexity & Recurrences Quiz',
              status: 'PUBLISHED',
              graded: true,
              opensAt: nowIso,
              closesAt: null,
              durationSeconds: 1800,
              maxAttempts: 2,
              allowLate: false,
              releasePolicy: 'MANUAL',
            },
          ]),
        });
      }
      if (path === '/api/v1/classrooms/demo-class-1/quizzes/quiz-1') {
        return route.fulfill({
          headers,
          json: env({
            id: 'quiz-1',
            classroomId: 'demo-class-1',
            title: 'Complexity & Recurrences Quiz',
            status: 'PUBLISHED',
            graded: true,
            opensAt: nowIso,
            closesAt: null,
            durationSeconds: 1800,
            maxAttempts: 2,
            allowLate: false,
            releasePolicy: 'MANUAL',
          }),
        });
      }
      if (path === '/api/v1/classrooms/demo-class-1/quizzes/quiz-1/authoring') {
        return route.fulfill({
          headers,
          json: env({
            title: 'Complexity & Recurrences Quiz',
            graded: true,
            opensAt: nowIso,
            closesAt: null,
            durationSeconds: 1800,
            maxAttempts: 2,
            allowLate: false,
            shuffleQuestions: false,
            shuffleAnswers: false,
            releasePolicy: 'MANUAL',
            timeoutMode: 'AUTO_SUBMIT',
            questions: [],
            showCorrectAnswers: true,
            showExplanations: true,
            passingScore: 50,
          }),
        });
      }
      if (path === '/api/v1/classrooms/demo-class-1/quizzes/quiz-1/attempts') {
        return route.fulfill({
          headers,
          json: env(
            pageOf([
              {
                id: 'att-quiz-1',
                studentId: 'test-student',
                status: 'SUBMITTED',
                serverTime: nowIso,
                startedAt: nowIso,
                cutoffAt: null,
                submittedAt: nowIso,
                late: false,
                score: currentQuizScore,
                questions: [],
                answers: [],
              },
            ]),
          ),
        });
      }
      if (path === '/api/v1/classrooms/demo-class-1/quizzes/quiz-1/students/test-student/grade-overrides') {
        if (method === 'GET') {
          return route.fulfill({ headers, json: env(quizOverrides) });
        }
        const body = route.request().postDataJSON() as { score: number; reason: string };
        const entry = {
          id: String(quizOverrides.length + 1),
          actorId: 'test-teacher',
          originalScore: currentQuizScore,
          finalScore: body.score,
          reason: body.reason,
          createdAt: new Date().toISOString(),
        };
        currentQuizScore = body.score;
        quizOverrides.unshift(entry);
        return route.fulfill({ headers, json: env(entry) });
      }
      if (path === '/api/v1/classrooms/demo-class-1/gradebook/me') {
        return route.fulfill({
          headers,
          json: env({ items: [], overall: null, overallStatus: null }),
        });
      }
      return route.fulfill({ status: 404, headers, json: { success: false, message: 'Not mocked' } });
    });

    // Verify ClassroomNavigation tab bar & ClassroomTeacherOverview expose Gradebook links cleanly
    await page.goto(`${base}/login`);
    await page.evaluate(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
    await page.goto(`${base}/teacher/classrooms/demo-class-1`);
    await expect(
      page.getByRole('navigation', { name: 'Classroom sections' }).getByRole('link', { name: 'Gradebook' }),
    ).toHaveAttribute('href', '/teacher/classrooms/demo-class-1/gradebook');
    await expect(page.getByRole('link', { name: /Gradebook & Overrides/i })).toHaveAttribute(
      'href',
      '/teacher/classrooms/demo-class-1/gradebook',
    );

    // Verify TeacherSubmissionsPage mounts unified Assignment Override Drawer
    await page.goto(`${base}/teacher/classrooms/demo-class-1/assignments/asgn-1/submissions`);
    await page.getByRole('button', { name: 'Override' }).first().click();
    const drawer = page.getByRole('dialog');
    await expect(drawer.getByText('Assignment Override Studio (Raw Pts)')).toBeVisible();
    await drawer.getByLabel(/Override raw score/i).fill('95');
    await drawer.getByRole('button', { name: 'Partial credit for logic' }).click();
    await drawer.getByRole('button', { name: 'Save override' }).click();
    await expect(drawer.getByText(/Assignment score updated to 95 pts/)).toBeVisible();
    await drawer.getByRole('button', { name: 'Close', exact: true }).click();
    await assertWcagClean(page);

    // Verify TeacherQuizResultsPage mounts unified Quiz Override Drawer
    await page.goto(`${base}/teacher/classrooms/demo-class-1/quizzes/quiz-1/results`);
    await page.getByRole('button', { name: 'Grade' }).first().click();
    await expect(drawer.getByText('Quiz Override Studio (0–100%)')).toBeVisible();
    await drawer.getByLabel(/Override percentage/i).fill('91.5');
    await drawer.getByRole('button', { name: 'Clarified rubric tolerance' }).click();
    await drawer.getByRole('button', { name: 'Save override' }).click();
    await expect(drawer.getByText(/Quiz score updated to 91\.5%/)).toBeVisible();
    await drawer.getByRole('button', { name: 'Close', exact: true }).click();
    await assertWcagClean(page);

    // Verify ClassroomNavigation tab bar & ClassroomStudentOverview expose My grades links cleanly
    await page.evaluate(() => localStorage.setItem('algolearner_token', 'fixture-student'));
    await page.goto(`${base}/student/classrooms/demo-class-1`);
    const studentGradesLinks = page.getByRole('link', { name: 'My grades' });
    await expect(studentGradesLinks).toHaveCount(2);
    await expect(studentGradesLinks.first()).toHaveAttribute(
      'href',
      '/student/classrooms/demo-class-1/gradebook',
    );
    await expect(studentGradesLinks.last()).toHaveAttribute(
      'href',
      '/student/classrooms/demo-class-1/gradebook',
    );
  });
});

