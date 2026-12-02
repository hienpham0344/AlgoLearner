import { expect, test, type Page } from '@playwright/test';
import { installBackendFixture } from './backendFixture';

const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3101';
const demoBase = process.env.PLAYWRIGHT_DEMO_BASE_URL ?? 'http://127.0.0.1:3100';
const time = '2026-11-11T00:00:00Z';

async function installShellFixture(page: Page, role: 'TEACHER' | 'STUDENT') {
  await installBackendFixture(page);
  const token = role === 'TEACHER' ? 'fixture-teacher' : 'fixture-student';
  await page.addInitScript(value => localStorage.setItem('algolearner_token', value), token);
  const classroom = {
    id: 'class-shell',
    name: 'Algorithms & Data Structures',
    description: 'Unified classroom shell parity',
    status: 'ACTIVE',
    ownerId: 'test-teacher',
    ownerName: 'teacher',
    classCode: role === 'TEACHER' ? '2K2JVSVH' : null,
    joiningOpen: true,
    joinMode: 'AUTO_JOIN',
    codeLocked: false,
    codeExpiresAt: null,
    createdAt: time,
    updatedAt: time,
  };
  const lesson = {
    id: 'lesson-1',
    classroomId: 'class-shell',
    title: 'lesson test 1',
    status: 'PUBLISHED',
    completionMode: 'MANUAL',
    content: '# Intro\nUnified lesson view.',
    materialCount: 0,
    materials: [],
    linkedItems: [],
    isCompleted: false,
    createdAt: time,
    updatedAt: time,
    canDelete: true,
  };
  const assignment = {
    id: 'assignment-1',
    classroomId: 'class-shell',
    title: 'Two Sum',
    description: 'Solve in O(n).',
    type: 'GRADED',
    status: 'PUBLISHED',
    maxAttempts: 3,
    myRemainingAttempts: 3,
    myBestScore: null,
    durationMinutes: 30,
    deadline: null,
    startTime: null,
    allowLateSubmission: false,
    questions: [],
    createdAt: time,
    updatedAt: time,
  };
  const quiz = {
    id: 'quiz-1',
    classroomId: 'class-shell',
    title: 'Complexity Check',
    status: 'PUBLISHED',
    graded: true,
    opensAt: null,
    closesAt: null,
    durationSeconds: 600,
    maxAttempts: 1,
    allowLate: false,
    releasePolicy: 'IMMEDIATE',
  };
  const publishedPractice = {
    id: 'prac-1',
    classroomId: 'class-shell',
    lessonId: 'lesson-1',
    title: 'Prefix Sum Warmup',
    description: 'Compute range sums efficiently.',
    problemType: 'STANDARD_IO',
    status: 'PUBLISHED',
    available: true,
    allowedLanguages: ['JAVA', 'PYTHON'],
    starterCode: { JAVA: 'public class Main {}', PYTHON: 'pass' },
    timeLimitMs: 1500,
    memoryLimitMb: 256,
    testcaseVersion: 1,
    completionStatus: role === 'STUDENT' ? 'NOT_COMPLETED' : null,
    sampleTestcases: [{ id: 's-1', input: '3\n1 2 3', expectedOutput: '6', orderIndex: 0 }],
    createdAt: time,
    updatedAt: time,
  };
  const draftPractice = {
    ...publishedPractice,
    id: 'prac-draft',
    title: 'Hidden Draft Problem',
    status: 'DRAFT',
    available: false,
  };

  await page.route('**/api/v1/classrooms/class-shell', route =>
    route.fulfill({ json: { success: true, data: classroom } }),
  );
  await page.route('**/api/v1/classrooms/class-shell/lessons/capabilities', route =>
    route.fulfill({ json: { success: true, data: { uploadsAvailable: false, activityLinkingAvailable: false, allowedExtensions: [] } } }),
  );
  await page.route('**/api/v1/classrooms/class-shell/lessons/lesson-1', route =>
    route.fulfill({ json: { success: true, data: lesson } }),
  );
  await page.route('**/api/v1/classrooms/class-shell/lessons**', route =>
    route.fulfill({
      json: {
        success: true,
        data: {
          items: [lesson],
          pagination: { page: 0, size: 20, totalElements: 1, totalPages: 1, isFirst: true, isLast: true },
        },
      },
    }),
  );
  await page.route('**/api/v1/classrooms/class-shell/assignments/assignment-1', route =>
    route.fulfill({ json: { success: true, data: assignment } }),
  );
  await page.route('**/api/v1/classrooms/class-shell/assignments**', route =>
    route.fulfill({ json: { success: true, data: [assignment] } }),
  );
  await page.route('**/api/v1/classrooms/class-shell/quizzes/quiz-1', route =>
    route.fulfill({ json: { success: true, data: quiz } }),
  );
  await page.route('**/api/v1/classrooms/class-shell/quizzes**', route =>
    route.fulfill({
      json: {
        success: true,
        data: {
          items: [quiz],
          pagination: { page: 0, size: 20, totalElements: 1, totalPages: 1, isFirst: true, isLast: true },
        },
      },
    }),
  );
  await page.route('**/api/v1/classrooms/class-shell/practices/prac-1', route =>
    route.fulfill({ json: { success: true, data: publishedPractice } }),
  );
  await page.route('**/api/v1/classrooms/class-shell/practices**', route =>
    route.fulfill({
      json: {
        success: true,
        data: {
          items: role === 'TEACHER' ? [publishedPractice, draftPractice] : [publishedPractice],
          pagination: {
            page: 0,
            size: 20,
            totalElements: role === 'TEACHER' ? 2 : 1,
            totalPages: 1,
            isFirst: true,
            isLast: true,
          },
        },
      },
    }),
  );
  await page.route('**/api/v1/classrooms/class-shell/announcements**', route =>
    route.fulfill({
      json: {
        success: true,
        data: {
          items: [],
          pagination: { page: 0, size: 20, totalElements: 0, totalPages: 0, isFirst: true, isLast: true },
        },
      },
    }),
  );
  await page.route('**/api/v1/classrooms/class-shell/members**', route =>
    route.fulfill({
      json: {
        success: true,
        data: {
          items: [{ studentId: 'test-student', username: 'student', fullName: 'Student One', email: 'student@example.test', status: 'ACTIVE', joinedAt: time }],
          pagination: { page: 0, size: 20, totalElements: 1, totalPages: 1, isFirst: true, isLast: true },
        },
      },
    }),
  );
  await page.route('**/api/v1/classrooms/class-shell/join-requests**', route =>
    route.fulfill({
      json: {
        success: true,
        data: {
          items: [],
          pagination: { page: 0, size: 20, totalElements: 0, totalPages: 0, isFirst: true, isLast: true },
        },
      },
    }),
  );
}

test('teacher Level 1 sections share one full banner and full nav, and Level 2 uses unified back-bar', async ({ page }) => {
  await installShellFixture(page, 'TEACHER');
  await page.goto(`${base}/teacher/classrooms/class-shell`);

  const nav = page.getByRole('navigation', { name: 'Classroom sections' });
  const summary = page.locator('.classroom-summary-card');

  await expect(summary).toHaveCount(1);
  await expect(nav).toHaveCount(1);
  await expect(nav.getByRole('link', { name: 'Overview & Modules', exact: true })).toHaveAttribute('aria-current', 'page');

  const tabs: Array<[string, RegExp]> = [
    ['Class lessons', /\/teacher\/classrooms\/class-shell\/lessons$/],
    ['Class assignments', /\/teacher\/classrooms\/class-shell\/assignments$/],
    ['Class quizzes', /\/teacher\/classrooms\/class-shell\/quizzes$/],
    ['Practice', /\/teacher\/classrooms\/class-shell\/practice$/],
    ['Announcements', /\/teacher\/classrooms\/class-shell\?tab=announcements$/],
    ['Members & Access', /\/teacher\/classrooms\/class-shell\?tab=members$/],
  ];

  for (const [label, urlPattern] of tabs) {
    await nav.getByRole('link', { name: new RegExp(`^${label}`) }).click();
    await expect(page).toHaveURL(urlPattern);
    await expect(summary).toHaveCount(1);
    await expect(summary).toBeVisible();
    await expect(nav).toHaveCount(1);
    await expect(nav.getByRole('link', { name: new RegExp(`^${label}`) })).toHaveAttribute('aria-current', 'page');
  }

  // Reload & Back/Forward preserve section
  await page.reload();
  await expect(nav.getByRole('link', { name: /Members & Access/ })).toHaveAttribute('aria-current', 'page');
  await page.goBack();
  await expect(page).toHaveURL(/tab=announcements$/);
  await expect(nav.getByRole('link', { name: /Announcements/ })).toHaveAttribute('aria-current', 'page');

  // Cross-section Teacher Preview keeps ?preview=student and hides management tabs/actions
  await page.goto(`${base}/teacher/classrooms/class-shell/lessons?preview=student`);
  await expect(page.getByText('Student preview', { exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: /Members & Access/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toHaveCount(0);
  await nav.getByRole('link', { name: /Class assignments/ }).click();
  await expect(page).toHaveURL(/\/teacher\/classrooms\/class-shell\/assignments\?preview=student$/);
  await nav.getByRole('link', { name: /^Practice$/ }).click();
  await expect(page).toHaveURL(/\/teacher\/classrooms\/class-shell\/practice\?preview=student$/);
  await expect(summary).toHaveCount(1);
  await expect(page.getByText('Prefix Sum Warmup')).toBeVisible();
  await expect(page.getByText('Hidden Draft Problem')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New practice' })).toHaveCount(0);

  // Level 2 Detail hides summary/nav and renders unified ClassroomBackBar preserving preview
  await page.goto(`${base}/teacher/classrooms/class-shell/lessons/lesson-1?preview=student`);
  await expect(summary).toHaveCount(0);
  await expect(nav).toHaveCount(0);
  const backLink = page.getByRole('link', { name: 'Back to Lessons', exact: true });
  await expect(backLink).toHaveAttribute('href', /\/teacher\/classrooms\/class-shell\/lessons\?preview=student$/);
  await backLink.click();
  await expect(page).toHaveURL(/\/teacher\/classrooms\/class-shell\/lessons\?preview=student$/);
  await expect(summary).toHaveCount(1);
});

test('student Level 1, Classmates reload/back, and Level 3 Focus Mode have no classroom chrome', async ({ page }) => {
  await installShellFixture(page, 'STUDENT');
  await page.goto(`${base}/student/classrooms/class-shell`);
  const nav = page.getByRole('navigation', { name: 'Classroom sections' });
  await expect(page.locator('.classroom-summary-card')).toHaveCount(1);
  await expect(nav.getByRole('link', { name: /Classmates/ })).toBeVisible();
  await expect(nav.getByRole('link', { name: /Settings/ })).toHaveCount(0);

  await nav.getByRole('link', { name: /Classmates/ }).click();
  await expect(page).toHaveURL(/tab=classmates$/);
  await page.reload();
  await expect(nav.getByRole('link', { name: /Classmates/ })).toHaveAttribute('aria-current', 'page');
  await nav.getByRole('link', { name: /Class assignments/ }).click();
  await expect(page).toHaveURL(/\/student\/classrooms\/class-shell\/assignments$/);
  await nav.getByRole('link', { name: /^Practice$/ }).click();
  await expect(page).toHaveURL(/\/student\/classrooms\/class-shell\/practice$/);
  await expect(page.locator('.classroom-summary-card')).toHaveCount(1);
  await expect(nav.getByRole('link', { name: /^Practice$/ })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('region', { name: 'Class problem library' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/student\/classrooms\/class-shell\/assignments$/);
  await page.goBack();
  await expect(page).toHaveURL(/tab=classmates$/);

  // Narrow viewport 320px keeps shell free of horizontal page overflow
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // Level 3 Focus Mode (Quiz attempt) omits ClassroomShell chrome completely
  await page.route('**/api/v1/classrooms/class-shell/quizzes/quiz-1/attempts/start', route =>
    route.fulfill({ json: { success: true, data: { attemptId: 'att-1', quizId: 'quiz-1', status: 'IN_PROGRESS', questions: [], answers: {} } } }),
  );
  await page.goto(`${base}/student/classrooms/class-shell/quizzes/quiz-1/attempt`);
  await expect(page.locator('.classroom-summary-card')).toHaveCount(0);
  await expect(nav).toHaveCount(0);
});

test('prototype demo student Classmates keeps URL sync on reload and back', async ({ page }) => {
  await page.goto(`${demoBase}/login`);
  await page.evaluate(() => localStorage.setItem('algolearner_demo_role', 'STUDENT'));
  await page.goto(`${demoBase}/student/classrooms`);
  await page.getByRole('link', { name: 'Open Classroom', exact: true }).first().click();
  const nav = page.getByRole('navigation', { name: 'Classroom sections' });
  await nav.getByRole('link', { name: /Classmates/ }).click();
  await expect(page).toHaveURL(/tab=classmates$/);
  await page.reload();
  await expect(nav.getByRole('link', { name: /Classmates/ })).toHaveAttribute('aria-current', 'page');
});

async function readInkMetrics(page: Page) {
  return page.evaluate(() => {
    const ink = document.querySelector<HTMLElement>('.classroom-subnav-ink');
    if (!ink) return null;
    const style = window.getComputedStyle(ink);
    const matrix = style.transform && style.transform !== 'none' ? new DOMMatrix(style.transform) : null;
    return {
      width: ink.getBoundingClientRect().width,
      transform: style.transform,
      translateX: matrix ? matrix.m41 : 0,
      opacity: Number.parseFloat(style.opacity || '0'),
      transitionDuration: style.transitionDuration,
    };
  });
}

test('Level 1 tab clicks preserve exact shell DOM nodes and translate Elastic Ink horizontally', async ({ page }) => {
  await installShellFixture(page, 'TEACHER');
  await page.goto(`${base}/teacher/classrooms/class-shell`);

  const nav = page.getByRole('navigation', { name: 'Classroom sections' });
  await expect(page.locator('.classroom-summary-card')).toBeVisible();
  await expect(nav).toHaveAttribute('data-elastic-ink', 'true');

  // Tag exact DOM nodes before switching tabs to prove zero unmount/remount.
  const tagged = await page.evaluate(() => {
    const summary = document.querySelector('.classroom-summary-card');
    const subnav = document.querySelector('.classroom-subnav');
    (window as unknown as { __shellRef?: { summary: Element | null; nav: Element | null } }).__shellRef = {
      summary,
      nav: subnav,
    };
    return Boolean(summary && subnav);
  });
  expect(tagged).toBe(true);

  await expect.poll(async () => (await readInkMetrics(page))?.width ?? 0).toBeGreaterThan(20);
  const overviewInk = await readInkMetrics(page);
  expect(overviewInk).not.toBeNull();
  const overviewX = overviewInk!.translateX;

  const transitions: Array<[string, RegExp]> = [
    ['Class lessons', /\/teacher\/classrooms\/class-shell\/lessons$/],
    ['Class assignments', /\/teacher\/classrooms\/class-shell\/assignments$/],
    ['Class quizzes', /\/teacher\/classrooms\/class-shell\/quizzes$/],
    ['Practice', /\/teacher\/classrooms\/class-shell\/practice$/],
  ];

  let previousX = overviewX;
  for (const [label, urlPattern] of transitions) {
    await nav.getByRole('link', { name: new RegExp(`^${label}`) }).click();
    await expect(page).toHaveURL(urlPattern);
    await expect(nav.getByRole('link', { name: new RegExp(`^${label}`) })).toHaveAttribute('aria-current', 'page');

    const identity = await page.evaluate(() => {
      const ref = (window as unknown as { __shellRef?: { summary: Element | null; nav: Element | null } }).__shellRef;
      const summary = document.querySelector('.classroom-summary-card');
      const subnav = document.querySelector('.classroom-subnav');
      return {
        sameSummary: Boolean(ref?.summary && ref.summary === summary && ref.summary.isConnected),
        sameNav: Boolean(ref?.nav && ref.nav === subnav && ref.nav.isConnected),
      };
    });
    expect(identity).toEqual({ sameSummary: true, sameNav: true });

    await expect.poll(async () => {
      const metrics = await readInkMetrics(page);
      return metrics && metrics.width > 20 ? metrics.translateX : -1;
    }).toBeGreaterThan(previousX);

    const nextInk = await readInkMetrics(page);
    expect(nextInk!.width).toBeGreaterThan(20);
    expect(nextInk!.transform).not.toBe('none');
    previousX = nextInk!.translateX;
  }
});

test('subnav 2px progress bar activates while tab data request is delayed and clears on settle', async ({ page }) => {
  await installShellFixture(page, 'TEACHER');

  let delayLessons = false;
  let releaseLessons!: () => void;
  const lessonsGate = new Promise<void>(resolve => {
    releaseLessons = resolve;
  });

  await page.route('**/api/v1/classrooms/class-shell/lessons**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/lessons') && delayLessons) {
      await lessonsGate;
    }
    await route.fulfill({
      json: {
        success: true,
        data: {
          items: [
            {
              id: 'lesson-1',
              classroomId: 'class-shell',
              title: 'lesson test 1',
              status: 'PUBLISHED',
              completionMode: 'MANUAL',
              content: '# Intro\nUnified lesson view.',
              materialCount: 0,
              materials: [],
              linkedItems: [],
              isCompleted: false,
              createdAt: time,
              updatedAt: time,
              canDelete: true,
            },
          ],
          pagination: { page: 0, size: 20, totalElements: 1, totalPages: 1, isFirst: true, isLast: true },
        },
      },
    });
  });

  await page.goto(`${base}/teacher/classrooms/class-shell`);
  const nav = page.getByRole('navigation', { name: 'Classroom sections' });
  const progress = page.locator('.classroom-subnav-progress');
  await expect(page.locator('.classroom-summary-card')).toBeVisible();
  await expect(progress).toHaveAttribute('data-loading', 'false');

  await page.evaluate(() => {
    (window as unknown as { __shellRef?: { summary: Element | null; nav: Element | null } }).__shellRef = {
      summary: document.querySelector('.classroom-summary-card'),
      nav: document.querySelector('.classroom-subnav'),
    };
  });

  delayLessons = true;
  await nav.getByRole('link', { name: /Class lessons/ }).click();
  await expect(page).toHaveURL(/\/teacher\/classrooms\/class-shell\/lessons$/);
  await expect(progress).toHaveAttribute('data-loading', 'true');

  const stillSameShell = await page.evaluate(() => {
    const ref = (window as unknown as { __shellRef?: { summary: Element | null; nav: Element | null } }).__shellRef;
    return ref?.summary === document.querySelector('.classroom-summary-card')
      && ref?.nav === document.querySelector('.classroom-subnav');
  });
  expect(stillSameShell).toBe(true);

  releaseLessons();
  await expect(progress).toHaveAttribute('data-loading', 'false');
  await expect(page.getByText('lesson test 1')).toBeVisible();
});

test('reduced motion and 320px viewport keep Elastic Ink functional with zero horizontal overflow', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await installShellFixture(page, 'TEACHER');
  await page.goto(`${base}/teacher/classrooms/class-shell`);

  const nav = page.getByRole('navigation', { name: 'Classroom sections' });
  await expect(nav).toHaveAttribute('data-elastic-ink', 'true');

  const overviewInk = await readInkMetrics(page);
  expect(overviewInk).not.toBeNull();
  expect(overviewInk!.width).toBeGreaterThan(20);
  expect(overviewInk!.transitionDuration).toBe('0s');

  const progressAnim = await page.evaluate(() => {
    const bar = document.querySelector<HTMLElement>('.classroom-subnav-progress-bar');
    return bar ? window.getComputedStyle(bar).animationName : null;
  });
  expect(progressAnim).toBe('none');

  await nav.getByRole('link', { name: /Class lessons/ }).click();
  await expect(page).toHaveURL(/\/teacher\/classrooms\/class-shell\/lessons$/);
  await expect.poll(async () => (await readInkMetrics(page))?.translateX ?? 0).toBeGreaterThan(overviewInk!.translateX);

  await page.setViewportSize({ width: 320, height: 800 });
  for (const label of ['Overview & Modules', 'Class lessons', 'Class assignments']) {
    await nav.getByRole('link', { name: new RegExp(`^${label}`) }).click();
    await expect(nav.getByRole('link', { name: new RegExp(`^${label}`) })).toHaveAttribute('aria-current', 'page');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  }
});
