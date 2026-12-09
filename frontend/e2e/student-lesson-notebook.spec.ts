import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { installBackendFixture } from './backendFixture';

const demoBase = 'http://127.0.0.1:3100';
const shotDir = process.env.NOTEBOOK_SHOT_DIR;

function maybeSaveShot(page: Page, fileName: string, fullPage = true) {
  if (!shotDir) return Promise.resolve();
  mkdirSync(shotDir, { recursive: true });
  return page.screenshot({ path: join(shotDir, fileName), fullPage });
}

async function openStudentLesson(page: Page, lessonSlug = 'les-algo-1') {
  await page.goto(`${demoBase}/login`);
  await page.getByLabel('Username or email').fill('learner@example.test');
  await page.getByLabel('Password', { exact: true }).fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const continueBtn = page.getByRole('button', { name: 'Continue to your workspace' });
  if (await continueBtn.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true).catch(() => false)) {
    await continueBtn.click();
  }
  await page.goto(`${demoBase}/student/classrooms/cls-algo-2026/lessons/${lessonSlug}`);
  await expect(page.getByRole('heading', { name: 'Asymptotic Complexity & Recursion Trees' })).toBeVisible();
}

async function expectWcag22AA(page: Page) {
  const results = await new AxeBuilder({ page })
    .include('.lesson-notebook')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
}

test.describe('Student Lesson Detail — Concept D Study Notebook', () => {
  test('desktop renders continuous white notebook, orange margin, 20-segment progress, TOC, collapsible course lessons, and unified resources', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openStudentLesson(page);

    // Simplified navigation: no redundant "Back to Lessons" bar or "Lesson detail" breadcrumb
    await expect(page.getByText('Back to Lessons')).toHaveCount(0);
    await expect(page.getByText('Lesson detail')).toHaveCount(0);
    await expect(page.locator('.nb-nav-row').getByRole('link', { name: 'All lessons' })).toBeVisible();
    await expect(page.locator('.nb-seq-pos')).toHaveText('Lesson 1 of 2');

    // No constellation card / circular progress SVG ring
    await expect(page.locator('.lesson-console-head, .lesson-ring, .dashboard-course-canvas')).toHaveCount(0);

    // Study Notebook visual tokens & proportions
    const audit = await page.evaluate(() => {
      const sheet = document.querySelector('.nb-sheet');
      const title = document.querySelector('.nb-title');
      const blockquote = document.querySelector('.nb-sheet blockquote');
      const mainCol = document.querySelector('.nb-main-col');
      const companion = document.querySelector('.nb-companion');
      const filledPct = document.querySelector('.nb-progress-pct');
      const tableWrap = document.querySelector('.nb-sheet .lesson-table-scroll');
      const h2 = document.querySelector('.nb-sheet .lesson-prose h2');
      const bodyP = document.querySelector('.nb-sheet .lesson-prose p');
      return {
        sheetBg: sheet ? getComputedStyle(sheet).backgroundColor : null,
        marginBg: sheet ? getComputedStyle(sheet, '::before').backgroundColor : null,
        titleSize: title ? parseFloat(getComputedStyle(title).fontSize) : 0,
        titleColor: title ? getComputedStyle(title).color : null,
        h2Size: h2 ? parseFloat(getComputedStyle(h2).fontSize) : 0,
        bodySize: bodyP ? parseFloat(getComputedStyle(bodyP).fontSize) : 0,
        blockquoteBg: blockquote ? getComputedStyle(blockquote).backgroundColor : null,
        blockquoteBorder: blockquote ? getComputedStyle(blockquote).borderLeftColor : null,
        pctColor: filledPct ? getComputedStyle(filledPct).color : null,
        hasTableWrapper: Boolean(tableWrap),
        mainRect: mainCol ? mainCol.getBoundingClientRect() : null,
        companionRect: companion ? companion.getBoundingClientRect() : null,
      };
    });

    expect(audit.sheetBg).toBe('rgb(255, 255, 255)');
    expect(audit.titleColor).toBe('rgb(25, 26, 27)');
    expect(audit.titleSize).toBeGreaterThanOrEqual(38);
    expect(audit.titleSize).toBeLessThanOrEqual(44);
    expect(audit.h2Size).toBeGreaterThanOrEqual(24);
    expect(audit.bodySize).toBeGreaterThanOrEqual(16);
    expect(audit.blockquoteBg).toBe('rgb(245, 239, 235)');
    expect(audit.blockquoteBorder).toBe('rgb(214, 69, 39)');
    expect(audit.pctColor).toBe('rgb(214, 69, 39)');
    expect(audit.hasTableWrapper).toBe(true);
    expect(audit.mainRect!.width / (audit.mainRect!.width + audit.companionRect!.width)).toBeGreaterThan(0.68);

    // 20 rectangular segments
    await expect(page.locator('.nb-companion .nb-segment')).toHaveCount(20);

    // Concept E — Course lessons Chapter Strip (header, equal-width tabs, colors, full title, prev/next)
    const chapterSection = page.locator('.nb-companion .nb-chapter-section');
    await expect(chapterSection.locator('.nb-chapter-heading')).toHaveText('Course lessons');
    await expect(chapterSection.locator('.nb-chapter-summary')).toHaveText('0 of 2 completed');

    const tabs = chapterSection.locator('.nb-chapter-tab');
    await expect(tabs).toHaveCount(2);
    const tab0Box = await tabs.nth(0).boundingBox();
    const tab1Box = await tabs.nth(1).boundingBox();
    expect(Math.abs(tab0Box!.width - tab1Box!.width)).toBeLessThanOrEqual(2);

    const chapterStyles = await chapterSection.evaluate(() => {
      const heading = document.querySelector('.nb-companion .nb-chapter-heading');
      const activeTab = document.querySelector('.nb-companion .nb-chapter-tab[data-current="true"]');
      const inactiveTab = document.querySelector('.nb-companion .nb-chapter-tab[data-current="false"]');
      return {
        headingSize: heading ? parseFloat(getComputedStyle(heading).fontSize) : 0,
        activeBg: activeTab ? getComputedStyle(activeTab).backgroundColor : null,
        activeColor: activeTab ? getComputedStyle(activeTab).color : null,
        activeBottom: activeTab ? getComputedStyle(activeTab).borderBottomColor : null,
        inactiveBg: inactiveTab ? getComputedStyle(inactiveTab).backgroundColor : null,
        inactiveColor: inactiveTab ? getComputedStyle(inactiveTab).color : null,
      };
    });
    expect(chapterStyles.headingSize).toBeGreaterThanOrEqual(16);
    expect(chapterStyles.headingSize).toBeLessThanOrEqual(18);
    expect(chapterStyles.activeBg).toBe('rgb(25, 26, 27)');
    expect(chapterStyles.activeColor).toBe('rgb(255, 255, 255)');
    expect(chapterStyles.activeBottom).toBe('rgb(214, 69, 39)');
    expect(chapterStyles.inactiveBg).toBe('rgb(229, 229, 226)');
    expect(chapterStyles.inactiveColor).toBe('rgb(85, 85, 85)');

    await expect(chapterSection.locator('.nb-chapter-reading-flag')).toHaveText('Currently reading');
    await expect(chapterSection.locator('.nb-chapter-title')).toHaveText('Asymptotic Complexity & Recursion Trees');
    await expect(chapterSection.locator('.nb-chapter-nav-link').nth(0)).toHaveAttribute('aria-disabled', 'true');
    await expect(chapterSection.locator('.nb-chapter-nav-link').nth(1)).toHaveAttribute('href', /les-algo-2/);

    // Unified end-of-lesson resources & completion
    await expect(page.locator('#lesson-materials-completion')).toContainText('lecture-01-recursion-trees-notes.pdf');
    await expect(page.locator('#lesson-materials-completion')).toContainText('No activities linked yet.');

    await expectWcag22AA(page);
    await maybeSaveShot(page, 'notebook-desktop-1440-fold.png', false);
    await maybeSaveShot(page, 'notebook-desktop-1440-full.png', true);

    // Clicking a Contents link navigates smoothly without completing lesson
    await page.locator('.nb-companion .nb-toc-link', { hasText: 'Master Theorem Summary' }).click();
    await page.waitForTimeout(350);
    await expect(page.locator('.nb-companion .nb-toc-link[data-active="true"]')).toContainText('Master Theorem Summary');

    // Completing lesson updates summary & checkmark independently of active selection
    await page.locator('.nb-companion').getByRole('button', { name: 'Complete lesson', exact: true }).click();
    await expect(page.locator('.lesson-completion')).toContainText('Completed');
    await expect(page.getByRole('button', { name: 'Complete lesson' })).toHaveCount(0);
    await expect(chapterSection.locator('.nb-chapter-summary')).toHaveText('1 of 2 completed');
    await expect(chapterSection.locator('.nb-chapter-completed-flag')).toHaveText('Completed');

    // Navigate to Lesson 2 via Chapter Strip Next control: Lesson 1 stays completed, Lesson 2 becomes active
    await chapterSection.locator('.nb-chapter-nav-link', { hasText: 'Next' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Shortest Paths: Dijkstra & Bellman-Ford' })).toBeVisible();
    await expect(chapterSection.locator('.nb-chapter-tab').nth(0)).toHaveAttribute('data-done', 'true');
    await expect(chapterSection.locator('.nb-chapter-tab').nth(0)).toHaveAttribute('data-current', 'false');
    await expect(chapterSection.locator('.nb-chapter-tab').nth(1)).toHaveAttribute('data-current', 'true');
    await expect(chapterSection.locator('.nb-chapter-completed-flag')).toHaveCount(0);
    await expect(chapterSection.locator('.nb-chapter-nav-link').nth(1)).toHaveAttribute('aria-disabled', 'true');
  });

  test('responsive matrix (1280, 1024, 768, 390, 360) has zero page horizontal overflow and accessible mobile Contents', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openStudentLesson(page);

    for (const vp of [
      { width: 1280, height: 800, shot: 'notebook-1280.png' },
      { width: 1024, height: 900, shot: 'notebook-1024.png' },
      { width: 768, height: 1024, shot: 'notebook-768.png' },
      { width: 390, height: 844, shot: 'notebook-390.png' },
      { width: 360, height: 800, shot: 'notebook-360.png' },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(200);
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflow.scrollWidth, `Viewport ${vp.width}px overflowed`).toBeLessThanOrEqual(overflow.innerWidth);
      await expectWcag22AA(page);
      await maybeSaveShot(page, vp.shot, true);
    }

    // Mobile Contents + Chapter Strip disclosure near top of lesson
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileContentsBtn = page.locator('.nb-mobile-bar').getByRole('button', { name: /Contents/i });
    await expect(mobileContentsBtn).toBeVisible();
    await mobileContentsBtn.click();
    await expect(page.locator('#nb-mobile-drawer')).toContainText('Master Theorem Summary');
    await expect(page.locator('#nb-mobile-drawer .nb-chapter-heading')).toHaveText('Course lessons');
    await expect(page.locator('#nb-mobile-drawer .nb-chapter-tab')).toHaveCount(2);
    await maybeSaveShot(page, 'notebook-390-contents-open.png', false);
  });

  test('scalable dropdown selector activates for courses with more than three lessons', async ({ page }) => {
    const liveBase = 'http://127.0.0.1:3101';
    const time = '2026-12-07T00:00:00Z';
    const fiveLessons = [1, 2, 3, 4, 5].map(num => ({
      id: `lesson-${num}`,
      classroomId: 'cls-5',
      title: `Chapter ${num}: Graph Algorithms Part ${num}`,
      content: `## Section ${num}\nStudy notes for chapter ${num}.`,
      codeExample: null,
      externalLinks: [],
      attachments: [],
      activities: [],
      requiredActivityIds: [],
      completionMode: 'MANUAL',
      status: 'PUBLISHED',
      orderIndex: num - 1,
      canDelete: false,
      progress: num === 1 ? { completed: true, completedAt: time } : null,
      createdAt: time,
      updatedAt: time,
    }));

    await installBackendFixture(page);
    await page.route('**/api/v1/classrooms/cls-5**', route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/v1/classrooms/cls-5') {
        return route.fulfill({ json: { success: true, data: {
          id: 'cls-5', name: 'Advanced Graph Theory', description: '', status: 'ACTIVE',
          classCode: null, codeLocked: false, ownerId: 'teacher-1', ownerName: 'Ada',
          createdAt: time, updatedAt: time,
        }, timestamp: time } });
      }
      if (path === '/api/v1/classrooms/cls-5/lessons') {
        return route.fulfill({ json: { success: true, data: {
          items: fiveLessons,
          pagination: { page: 0, size: 20, totalElements: 5, totalPages: 1, isFirst: true, isLast: true },
        }, timestamp: time } });
      }
      const match = path.match(/^\/api\/v1\/classrooms\/cls-5\/lessons\/([^/]+)$/);
      if (match) {
        const found = fiveLessons.find(item => item.id === match[1]) || fiveLessons[0];
        return route.fulfill({ json: { success: true, data: found, timestamp: time } });
      }
      return route.fulfill({ status: 404, json: { message: 'Not found' } });
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-student'));
    await page.goto(`${liveBase}/student/classrooms/cls-5/lessons/lesson-2`);
    await expect(page.getByRole('heading', { level: 1, name: 'Chapter 2: Graph Algorithms Part 2' })).toBeVisible();

    const chapterSection = page.locator('.nb-companion .nb-chapter-section');
    await expect(chapterSection.locator('.nb-chapter-summary')).toHaveText('1 of 5 completed');
    await expect(chapterSection.locator('.nb-chapter-tab')).toHaveCount(0);

    const selectorBtn = chapterSection.locator('.nb-chapter-selector-btn');
    await expect(selectorBtn).toHaveText('Lesson 2 of 5');
    await selectorBtn.click();
    await expect(chapterSection.locator('.nb-chapter-dropdown-link')).toHaveCount(5);
    await expect(chapterSection.locator('.nb-chapter-dropdown-link').nth(4)).toContainText('Chapter 5: Graph Algorithms Part 5');
    await chapterSection.locator('.nb-chapter-dropdown-link').nth(4).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Chapter 5: Graph Algorithms Part 5' })).toBeVisible();
    await expect(selectorBtn).toHaveText('Lesson 5 of 5');
  });
});

