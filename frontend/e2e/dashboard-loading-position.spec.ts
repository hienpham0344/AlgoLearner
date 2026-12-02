import { expect, test, type Locator } from '@playwright/test';
import { installBackendFixture } from './backendFixture';

const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3101';
const time = '2026-11-29T00:00:00Z';
const empty = { items: [], totalElements: 0, hasMore: false };
const classrooms = { items: [{ classroomId: 'class-one', name: 'Graphs' }], totalElements: 1, hasMore: false };
const fixtures = {
  teacher: { path: '/dashboards/teacher', data: {
    role: 'TEACHER', generatedAt: time, displayTimeZone: 'Asia/Ho_Chi_Minh', classrooms,
    classroomStatistics: { items: [{ classroomId: 'class-one', name: 'Graphs', activeStudentCount: 5, ungradedWorkCount: 2, publishedAssignmentCount: 3, publishedQuizCount: 1 }], totalElements: 1, hasMore: false },
    openOrUpcomingAssignments: empty, ungradedSubmissions: empty, recentSubmissions: empty,
    recentNotifications: empty, pendingContributions: { courseCount: 1, problemCount: 2 },
  } },
  admin: { path: '/admin/dashboard', data: {
    role: 'ADMIN', generatedAt: time, displayTimeZone: 'Asia/Ho_Chi_Minh',
    totals: { studentCount: 5, teacherCount: 2, classroomCount: 3, publicCourseCount: 1, publicProblemCount: 4, officialSubmissionCount: 8 },
    pendingTeacherContributions: { courseCount: 1, problemCount: 2 },
    accountModeration: { lockedAccountCount: 1, suspendedAccountCount: 0, confirmedViolationAccountCount: 0 },
    recentActivities: empty, importantAuditEvents: empty, configurationShortcuts: [],
    charts: { from: time, to: time, interval: 'DAY', timeZone: 'Asia/Ho_Chi_Minh', items: [] },
  } },
  student: { path: '/dashboards/student', data: {
    role: 'STUDENT', generatedAt: time, displayTimeZone: 'Asia/Ho_Chi_Minh', classrooms: empty,
    upcomingAssignments: empty, upcomingQuizzes: empty,
    enrolledCourses: { items: [{ courseId: 'course-one', title: 'Graphs', completedUnits: 2, totalUnits: 4, progressPercent: 50 }], totalElements: 1, hasMore: false },
    publicPracticeStatistics: { solved: 8 }, streak: { currentStreak: 4, highestStreak: 6 }, recentNotifications: empty,
  } },
};

async function firstTextBox(locator: Locator) {
  return locator.evaluate(element => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = Array.from(range.getClientRects()).find(box => box.width > 0 && box.height > 0);
      if (rect) return { x: rect.x, y: rect.y, height: rect.height };
    }
    throw new Error('Expected a visible text line');
  });
}

for (const width of [1280, 390]) {
  for (const role of ['teacher', 'admin', 'student'] as const) {
    test(`${role} dashboard skeleton shares the real text anchors at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await installBackendFixture(page);
      await page.addInitScript(identity => localStorage.setItem('algolearner_token', `fixture-${identity}`), role);
      let release: () => void = () => {};
      const pending = new Promise<void>(resolve => { release = resolve; });
      const fixture = fixtures[role];
      await page.route(`**/api/v1${fixture.path}`, async route => {
        await pending;
        await route.fulfill({ headers: { 'x-algolearner-source': 'backend' }, json: { data: fixture.data } });
      });
      try {
        await page.goto(`${base}/dashboard`);
        await expect(page.getByRole('status', { name: `Loading ${role} dashboard` })).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        const title = page.locator('.dashboard-learning-content h3');
        const titleBone = title.locator('.loading-bone').first();
        await expect(titleBone).toBeVisible();
        const before = await titleBone.boundingBox();
        const sideValue = page.locator('.dashboard-streak-number').first();
        const sideBone = await sideValue.locator('.loading-bone').first().boundingBox();
        const sideBlockBefore = await page.locator('.dashboard-streak-block').first().boundingBox();
        const staticSelectors = ['.dashboard-intro h1', '.dashboard-learning-section .dashboard-section-heading h2'];
        const headings = await Promise.all(staticSelectors.map(selector => page.locator(selector).first().boundingBox()));
        if (role === 'teacher' && width === 1280) await page.screenshot({ path: '/tmp/algolearner-dashboard-aligned-pending.png', fullPage: true });
        release();
        await expect(page.getByRole('status', { name: `Loading ${role} dashboard` })).toHaveCount(0);
        const after = await firstTextBox(title);
        expect(Math.abs(before!.x - after.x), 'visible bone and real text start at the same x').toBeLessThanOrEqual(1);
        expect(Math.abs(before!.y + before!.height / 2 - (after.y + after.height / 2)), 'visible bone is centered on the same text line').toBeLessThanOrEqual(2);
        if (sideBone) {
          const sideText = await firstTextBox(sideValue);
          const sideBlockAfter = await page.locator('.dashboard-streak-block').first().boundingBox();
          expect(Math.abs(sideBone.x - sideText.x), 'sidebar statistic text x').toBeLessThanOrEqual(1);
          // On mobile the sidebar follows lists whose unknown row count changes its page y.
          // Compare the actual text slot inside the same stat block, not unrelated preceding rows.
          expect(Math.abs((sideBone.y + sideBone.height / 2 - sideBlockBefore!.y) - (sideText.y + sideText.height / 2 - sideBlockAfter!.y)), 'sidebar statistic text line within its block').toBeLessThanOrEqual(2);
        }
        for (const [index, selector] of staticSelectors.entries()) {
          const current = await page.locator(selector).first().boundingBox();
          expect(Math.abs(headings[index]!.x - current!.x), `${selector} x`).toBeLessThanOrEqual(1);
          expect(Math.abs(headings[index]!.y - current!.y), `${selector} y`).toBeLessThanOrEqual(1);
        }
        if (role === 'teacher' && width === 1280) await page.screenshot({ path: '/tmp/algolearner-dashboard-aligned-ready.png', fullPage: true });
      } finally {
        release();
      }
    });
  }
}
