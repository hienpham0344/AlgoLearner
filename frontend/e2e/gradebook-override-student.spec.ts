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

    // Verify ClassroomTeacherOverview exposes Gradebook & Overrides link cleanly
    await page.goto(`${base}/login`);
    await page.evaluate(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
    await page.goto(`${base}/teacher/classrooms/demo-class-1`);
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

    // Verify ClassroomStudentOverview exposes My grades link cleanly
    await page.evaluate(() => localStorage.setItem('algolearner_token', 'fixture-student'));
    await page.goto(`${base}/student/classrooms/demo-class-1`);
    await expect(page.getByRole('link', { name: 'My grades' })).toHaveAttribute(
      'href',
      '/student/classrooms/demo-class-1/gradebook',
    );
  });
});

