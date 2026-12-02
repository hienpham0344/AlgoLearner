import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { installBackendFixture } from './backendFixture';

const base = 'http://127.0.0.1:3101';
const timestamp = '2026-12-01T00:00:00Z';
const envelope = (data: unknown) => ({ success: true, data, timestamp });
const paged = (items: unknown[], total = items.length) => ({ items, pagination: {
  page: 0, size: 20, totalElements: total, totalPages: total ? 1 : 0, isFirst: true, isLast: true,
} });
const assignmentId = '11111111-1111-4111-8111-111111111111';
const studentId = '22222222-2222-4222-8222-222222222222';
const questionId = '33333333-3333-4333-8333-333333333333';

async function installGradebook(page: Page) {
  await installBackendFixture(page);
  let applied = false;
  const searches: string[] = [];
  const row = { student: { studentId, username: 'alpha' }, grades: [{ sourceType: 'ASSIGNMENT', sourceId: assignmentId,
    earnedPoints: 8, possiblePoints: 10, status: 'GRADED', published: false, rejudgePending: false,
    provenance: null, progress: { completed: true, submissionCount: 1, lateSubmissionCount: 0 } }],
    overall: { current: { earnedPoints: 8, possiblePoints: 10, percentage: 80 },
      finalGrade: { earnedPoints: 8, possiblePoints: 10, percentage: 80 } } };
  await page.route('**/api/v1/classrooms/**', route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === '/api/v1/classrooms/class-1') return route.fulfill({ json: envelope({ id: 'class-1', name: 'Advanced Algorithms',
      description: '', status: 'ACTIVE', classCode: 'ALG123', codeExpiresAt: null, codeLocked: false,
      joiningOpen: true, joinMode: 'AUTO_JOIN', ownerId: 'test-teacher', createdAt: timestamp, updatedAt: timestamp }) });
    if (path === '/api/v1/classrooms/class-1/assignments') return route.fulfill({ json: envelope([{
      id: assignmentId, classroomId: 'class-1', title: 'Graph Traversal Lab', type: 'GRADED', status: 'PUBLISHED',
      maxAttempts: 3, createdAt: timestamp,
    }]) });
    if (path === '/api/v1/classrooms/class-1/quizzes') return route.fulfill({ json: envelope([]) });
    if (path === '/api/v1/classrooms/class-1/gradebook/summary') return route.fulfill({ json: envelope({
      students: 1, items: 1, gradedCells: 1, completedCells: 1, submissions: 1, lateSubmissions: 0,
      averageCurrentPercentage: 80,
    }) });
    if (path === '/api/v1/classrooms/class-1/gradebook/scheme') {
      if (route.request().method() === 'PUT') {
        const body = route.request().postDataJSON();
        expect(body.expectedVersion).toBe(1);
        expect(body.items[0].weight).toBe(100);
        applied = true;
      }
      return route.fulfill({ json: envelope({ revisionId: 'scheme-1', revisionNumber: applied ? 2 : 1,
        mode: 'WEIGHTED', version: applied ? 2 : 1, items: [{ sourceType: 'ASSIGNMENT', sourceId: assignmentId,
          weight: 100, required: true }], reason: 'Initial scheme', createdBy: 'test-teacher', createdAt: timestamp }) });
    }
    if (path === '/api/v1/classrooms/class-1/gradebook/scheme-preview') return route.fulfill({ json: envelope([
      { sourceType: 'ASSIGNMENT', sourceId: assignmentId, weight: 100, required: true },
    ]) });
    if (path === '/api/v1/classrooms/class-1/gradebook/export') return route.fulfill({
      headers: { 'content-type': 'text/csv' }, body: 'username,current\nalpha,80\n',
    });
    if (path === `/api/v1/classrooms/class-1/assignments/${assignmentId}`) return route.fulfill({ json: envelope({
      id: assignmentId, title: 'Graph Traversal Lab', questions: [{ id: questionId, title: 'Explain your algorithm' }],
    }) });
    if (path === `/api/v1/classrooms/class-1/gradebook/items/${assignmentId}/submissions`) {
      expect(url.searchParams.get('studentId')).toBe(studentId);
      return route.fulfill({ json: envelope(paged([{ attemptId: 'attempt-1', studentId, submittedAt: timestamp,
        late: false, status: 'SUBMITTED', answers: [{ questionId, selectedOptionIds: null,
          essay: 'Breadth-first search.', fileUrl: null, code: 'print(42)' }] }])) });
    }
    if (path === `/api/v1/classrooms/class-1/gradebook/students/${studentId}`) {
      return route.fulfill({ json: envelope(row) });
    }
    if (path === '/api/v1/classrooms/class-1/gradebook') {
      searches.push(url.searchParams.get('search') || '');
      return route.fulfill({ json: envelope(paged(url.searchParams.get('search') === 'nobody' ? [] : [row])) });
    }
    return route.fulfill({ status: 404, body: path });
  });
  return { searches, wasApplied: () => applied };
}

async function signIn(page: Page) {
  await page.goto(`${base}/login`);
  await page.getByLabel('Username or email').fill('teacher@example.test');
  await page.getByLabel('Password', { exact: true }).fill('ExamplePass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Continue to your workspace' }).click();
}

test('teacher can inspect submissions, apply a scheme, search the class and export', async ({ page }, testInfo) => {
  const fixture = await installGradebook(page);
  await signIn(page);
  await page.goto(`${base}/teacher/classrooms/class-1/gradebook`);
  await expect(page.getByRole('heading', { name: 'Gradebook.' })).toBeVisible();
  await expect(page.locator('.gb-hero-meta')).toHaveText('1 assessment');
  await expect(page.getByRole('heading', { name: 'Student performance' })).toBeVisible();
  await expect(page.getByRole('cell', { name: /80%.*Final grade/ }).first()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('gradebook-desktop.png'), fullPage: true, animations: 'disabled' });
  const audit = await new AxeBuilder({ page }).include('.gb-page').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(audit.violations.flatMap(violation => violation.nodes.map(node => `${violation.id} ${node.target.join(' ')} ${node.failureSummary || ''}`))).toEqual([]);

  await page.getByRole('button', { name: 'Inspect alpha' }).click();
  await expect(page.getByRole('button', { name: 'Close student details' })).toBeFocused();
  await expect(page.getByRole('dialog', { name: 'alpha' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Assessment results' })).toBeVisible();
  const zeroLateStat = page.locator('.gb-inspector-progress-stat').nth(1);
  await expect(zeroLateStat).toContainText('0');
  await expect(zeroLateStat).toContainText('Late submission');
  await expect(zeroLateStat.locator('.gb-inspector-stat-value')).toHaveCSS('color', 'rgb(23, 23, 23)');
  await expect(zeroLateStat.locator('.gb-inspector-stat-label')).toHaveCSS('color', 'rgb(102, 102, 102)');
  await page.screenshot({ path: testInfo.outputPath('gradebook-student-inspector.png'), animations: 'disabled' });
  const studentAudit = await new AxeBuilder({ page }).include('.gb-inspector').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(studentAudit.violations.flatMap(violation => violation.nodes.map(node => `${violation.id} ${node.target.join(' ')} ${node.failureSummary || ''}`))).toEqual([]);
  await page.locator('.gb-inspector-assessment-row').first().click();
  await expect(page.getByRole('dialog', { name: 'Graph Traversal Lab' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Student record' })).toBeFocused();
  await expect(page.getByText('Breadth-first search.')).toBeVisible();
  await page.getByRole('button', { name: 'Student record' }).click();
  await expect(page.getByRole('heading', { name: 'Assessment results' })).toBeVisible();
  await expect(page.locator('.gb-inspector-assessment-row').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'alpha' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Inspect alpha' })).toBeFocused();

  await page.getByRole('button', { name: 'Columns' }).click();
  await page.screenshot({ path: testInfo.outputPath('gradebook-columns.png'), animations: 'disabled' });
  await page.getByRole('menuitemcheckbox', { name: 'Final grade' }).click();
  await expect(page.getByRole('columnheader', { name: 'Final grade' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Columns' }).click();
  await page.getByRole('menuitem', { name: 'Reset columns' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('columnheader', { name: 'Final grade' })).toHaveCount(0);

  await page.getByRole('tab', { name: 'Performance matrix' }).click();
  await expect(page.getByRole('region', { name: 'Performance matrix' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'alpha, Graph Traversal Lab: 80%' })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath('gradebook-matrix.png'), fullPage: true, animations: 'disabled' });
  const matrixAudit = await new AxeBuilder({ page }).include('.gb-desktop-view').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(matrixAudit.violations.flatMap(violation => violation.nodes.map(node => `${violation.id} ${node.target.join(' ')} ${node.failureSummary || ''}`))).toEqual([]);
  await page.getByRole('tab', { name: 'Grade table' }).click();
  await page.getByRole('button', { name: 'All activities' }).click();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitemradio', { name: 'Assignments' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitemradio', { name: 'Quizzes' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('No assessments match this filter.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();

  const cellButton = page.getByRole('button', { name: 'View Graph Traversal Lab submissions for alpha' });
  await cellButton.click();
  await expect(page.getByRole('dialog', { name: 'Graph Traversal Lab' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close submission details' })).toBeFocused();
  await expect(page.locator('.gb-inspector-back')).toHaveCount(0);
  await expect(page.locator('.gb-inspector-eyebrow')).toHaveText('Submission record');
  await expect(page.getByText('Breadth-first search.')).toBeVisible();
  await expect(page.getByText('print(42)')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('gradebook-inspector.png'), animations: 'disabled' });
  const inspectorAudit = await new AxeBuilder({ page }).include('.gb-inspector').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(inspectorAudit.violations.flatMap(violation => violation.nodes.map(node => `${violation.id} ${node.target.join(' ')} ${node.failureSummary || ''}`))).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Graph Traversal Lab' })).toBeHidden();
  await expect(cellButton).toBeFocused();

  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.locator('.gb-scheme-panel')).toContainText('REVISION 1');
  await expect(page.getByRole('button', { name: 'Weighted Percent allocation' })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: testInfo.outputPath('gradebook-scheme.png'), animations: 'disabled' });
  const schemeAudit = await new AxeBuilder({ page }).include('.gb-scheme-panel').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(schemeAudit.violations.flatMap(violation => violation.nodes.map(node => `${violation.id} ${node.target.join(' ')} ${node.failureSummary || ''}`))).toEqual([]);
  await page.getByPlaceholder('Explain this grade structure change').fill('Adjust grading policy');
  await page.getByRole('button', { name: 'Review changes' }).click();
  await page.getByRole('button', { name: 'Confirm and apply' }).click();
  await expect.poll(fixture.wasApplied).toBe(true);

  await page.getByPlaceholder('Search students').fill('nobody');
  await expect(page.getByText('No matching students')).toBeVisible();
  expect(fixture.searches).toContain('nobody');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  await page.getByRole('menuitem', { name: 'Download CSV' }).click();
  expect((await download).suggestedFilename()).toBe('gradebook-class-1.csv');
});

test('mobile gradebook uses readable student cards and item details', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installGradebook(page);
  await signIn(page);
  await page.goto(`${base}/teacher/classrooms/class-1/gradebook`);
  await expect(page.getByRole('heading', { name: 'Student performance' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Performance matrix' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Columns' })).toBeHidden();
  await expect(page.locator('.gb-mobile-card')).toHaveCount(1);
  expect((await page.locator('.gb-mobile-card').first().boundingBox())?.y).toBeLessThan(844);
  await page.locator('.gb-mobile-card summary').click();
  await expect(page.locator('.gb-mobile-result .gb-assessment-status')).toHaveText('Graded');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath('gradebook-mobile.png'), fullPage: true, animations: 'disabled' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.locator('.gb-mobile-detail > button').click();
  await expect(page.getByRole('dialog', { name: 'Graph Traversal Lab' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath('gradebook-mobile-inspector.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Graph Traversal Lab' })).toBeHidden();
  await page.getByRole('tab', { name: 'Performance matrix' }).click();
  await expect(page.getByRole('region', { name: 'Performance matrix' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'alpha, Graph Traversal Lab: 80%' })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath('gradebook-mobile-matrix.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('tab', { name: 'Grade table' }).focus();
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Performance matrix' })).toBeFocused();
});

test('large gradebook keeps pinned identity, readable headers and global search', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await installBackendFixture(page);
  const items = Array.from({ length: 50 }, (_, index) => ({
    id: `11111111-1111-4111-8111-${String(index + 1).padStart(12, '0')}`,
    classroomId: 'class-1', title: `Assessment ${String(index + 1).padStart(2, '0')} with a longer academic title`,
    type: 'GRADED', status: 'PUBLISHED', maxAttempts: 3, createdAt: timestamp,
  }));
  const students = Array.from({ length: 100 }, (_, index) => ({
    student: { studentId: `22222222-2222-4222-8222-${String(index + 1).padStart(12, '0')}`,
      username: index === 1 ? 'student_001_with_a_very_long_identifier' : `student_${String(index).padStart(3, '0')}` },
    grades: items.map((item, itemIndex) => ({ sourceType: 'ASSIGNMENT', sourceId: item.id,
      earnedPoints: itemIndex === 1 || itemIndex === 2 || itemIndex === 4 ? null : itemIndex === 0 ? 0 : itemIndex === 3 ? 10 : 7.5,
      possiblePoints: itemIndex === 1 || itemIndex === 2 || itemIndex === 4 ? null : 10,
      status: itemIndex === 1 ? 'PENDING' : itemIndex === 2 ? 'NOT_SUBMITTED' : itemIndex === 4 ? 'UNGRADED' : 'GRADED',
      published: false, rejudgePending: false, provenance: null,
      progress: { completed: itemIndex !== 1 && itemIndex !== 2 && itemIndex !== 4, submissionCount: itemIndex === 2 || itemIndex === 4 ? 0 : 1,
        lateSubmissionCount: 0 },
    })),
    overall: { current: { earnedPoints: 75, possiblePoints: 100, percentage: 75 }, finalGrade: null },
  }));
  await page.route('**/api/v1/classrooms/**', route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === '/api/v1/classrooms/class-1') return route.fulfill({ json: envelope({ id: 'class-1', name: 'Large Algorithms Class',
      description: '', status: 'ACTIVE', classCode: 'ALG123', codeExpiresAt: null, codeLocked: false,
      joiningOpen: true, joinMode: 'AUTO_JOIN', ownerId: 'test-teacher', createdAt: timestamp, updatedAt: timestamp }) });
    if (path === '/api/v1/classrooms/class-1/assignments') return route.fulfill({ json: envelope(items) });
    if (path === '/api/v1/classrooms/class-1/quizzes') return route.fulfill({ json: envelope([]) });
    if (path === '/api/v1/classrooms/class-1/gradebook/summary') return route.fulfill({ json: envelope({
      students: 100, items: 50, gradedCells: 4800, completedCells: 4800, submissions: 4900,
      lateSubmissions: 0, averageCurrentPercentage: 75,
    }) });
    if (path === '/api/v1/classrooms/class-1/gradebook/scheme') return route.fulfill({ json: envelope({
      revisionId: 'scheme-1', revisionNumber: 1, mode: 'WEIGHTED', version: 1, items: [],
      reason: 'Initial scheme', createdBy: 'test-teacher', createdAt: timestamp,
    }) });
    if (path === '/api/v1/classrooms/class-1/gradebook') {
      const query = url.searchParams.get('search')?.toLowerCase() || '';
      const filtered = students.filter(student => student.student.username.includes(query));
      const currentPage = Number(url.searchParams.get('page') || 0);
      return route.fulfill({ json: envelope({ items: filtered.slice(currentPage * 20, currentPage * 20 + 20),
        pagination: { page: currentPage, size: 20, totalElements: filtered.length,
          totalPages: Math.ceil(filtered.length / 20), isFirst: currentPage === 0,
          isLast: currentPage >= Math.ceil(filtered.length / 20) - 1 },
      }) });
    }
    return route.fulfill({ status: 404, body: path });
  });
  await signIn(page);
  await page.goto(`${base}/teacher/classrooms/class-1/gradebook`);
  await expect(page.locator('.gb-data-table tbody tr')).toHaveCount(20);
  await expect(page.getByText('Page 1 of 5')).toBeVisible();
  for (const width of [1920, 1440, 1280, 1024, 768, 430, 390, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('tab', { name: 'Grade table' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `page overflow at ${width}px`).toBeLessThanOrEqual(width);
    if (width === 1440 || width === 1024) {
      await page.screenshot({ path: testInfo.outputPath(`gradebook-workbook-${width}.png`), fullPage: true, animations: 'disabled' });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const scroll = page.locator('.gb-grid-scroll');
  const before = await page.locator('.gb-pin-student').first().boundingBox();
  await scroll.evaluate(element => { element.scrollLeft = element.scrollWidth; element.scrollTop = 280; });
  const after = await page.locator('.gb-pin-student').first().boundingBox();
  expect(Math.abs((before?.x ?? 0) - (after?.x ?? 0))).toBeLessThan(2);
  expect(Math.abs((before?.y ?? 0) - (after?.y ?? 0))).toBeLessThan(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  await page.getByRole('tab', { name: 'Performance matrix' }).click();
  await expect(page.locator('.gb-matrix-button')).toHaveCount(1000);
  await expect(page.locator('.gb-matrix-table thead .gb-pin-student')).toHaveCSS('background-color', 'rgb(38, 38, 38)');
  await expect(page.locator('.gb-matrix-table thead .gb-pin-grade')).toHaveCSS('background-color', 'rgb(38, 38, 38)');
  const firstMatrixRow = page.locator('.gb-matrix-table tbody tr').first();
  const matrixCells = firstMatrixRow.locator('.gb-matrix-button');
  const colors = async () => Promise.all([0, 1, 2, 3, 4, 5].map(index => matrixCells.nth(index).evaluate(element => {
    const style = getComputedStyle(element);
    return { background: style.backgroundColor, foreground: style.color, opacity: style.opacity };
  })));
  const beforeHover = await colors();
  await firstMatrixRow.locator('.gb-student-button').hover();
  expect(await colors()).toEqual(beforeHover);
  await matrixCells.nth(3).hover();
  expect(await colors()).toEqual(beforeHover);
  await expect(matrixCells.nth(3)).not.toHaveCSS('box-shadow', 'none');
  await expect(matrixCells.nth(3)).not.toHaveAttribute('title', /.+/);
  const scoreTooltip = page.getByRole('tooltip');
  await expect(scoreTooltip).toHaveText('10 / 10');
  await expect(scoreTooltip).toHaveCSS('pointer-events', 'none');
  const tooltipBounds = await scoreTooltip.boundingBox();
  expect(tooltipBounds?.x).toBeGreaterThanOrEqual(0);
  expect((tooltipBounds?.x ?? 0) + (tooltipBounds?.width ?? 0)).toBeLessThanOrEqual(1440);
  await page.screenshot({ path: testInfo.outputPath('gradebook-matrix-hover.png'), animations: 'disabled' });
  await expect(page.getByRole('button', { name: 'student_000, Assessment 01 with a longer academic title: 0%' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'student_000, Assessment 02 with a longer academic title: Pending' })).toBeVisible();
  await page.getByPlaceholder('Search students').fill('student_099');
  await expect(page.locator('.gb-data-table tbody tr')).toHaveCount(1);
  await expect(page.getByText('1 matching')).toBeVisible();
});

test('inspector drawers preserve Concept A layout, states, direct matrix entry, and keyboard navigation', async ({ page }, testInfo) => {
  await installBackendFixture(page);
  const asgLongId = '44444444-4444-4444-8444-444444444441';
  const asgPendingId = '44444444-4444-4444-8444-444444444442';
  const asgUngradedId = '44444444-4444-4444-8444-444444444443';
  const quizId = '55555555-5555-4555-8555-555555555551';
  const longStudentId = '66666666-6666-4666-8666-666666666661';
  const qCodeId = '77777777-7777-4777-8777-777777777771';
  const qQuizId = '77777777-7777-4777-8777-777777777772';
  const optCorrectId = '88888888-8888-4888-8888-888888888881';

  const longTitle = 'Graph Traversal and Disconnected Component Shortest Path Verification Laboratory';
  const longUsername = 'maria_garcia_very_long_academic_identifier_2026';
  const longCodeLine = 'const result = await shortestPathTraversalWithDisconnectedComponentsAndMemoizedQueue(adjacencyList, sourceVertex, destinationVertex, { includeWeights: true, strictValidation: true });';
  let failStudentOnce = true;

  const mariaRow = {
    student: { studentId: longStudentId, username: longUsername },
    grades: [
      {
        sourceType: 'ASSIGNMENT',
        sourceId: asgLongId,
        earnedPoints: 7.5,
        possiblePoints: 10,
        status: 'GRADED',
        published: true,
        rejudgePending: true,
        provenance: { attemptId: 'att-1', evaluationId: 'eval-1', quizOverrideId: null, assignmentRevisionId: 'rev-1', snapshotKind: 'ASSIGNMENT_ATTEMPT' },
        progress: { completed: true, submissionCount: 2, lateSubmissionCount: 1 },
      },
      {
        sourceType: 'ASSIGNMENT',
        sourceId: asgPendingId,
        earnedPoints: null,
        possiblePoints: 10,
        status: 'PENDING',
        published: false,
        rejudgePending: false,
        provenance: null,
        progress: { completed: true, submissionCount: 1, lateSubmissionCount: 0 },
      },
      {
        sourceType: 'ASSIGNMENT',
        sourceId: asgUngradedId,
        earnedPoints: null,
        possiblePoints: null,
        status: 'UNGRADED',
        published: false,
        rejudgePending: false,
        provenance: null,
        progress: { completed: false, submissionCount: 0, lateSubmissionCount: 0 },
      },
      {
        sourceType: 'QUIZ',
        sourceId: quizId,
        earnedPoints: 9,
        possiblePoints: 10,
        status: 'GRADED',
        published: true,
        rejudgePending: false,
        provenance: { attemptId: 'att-q1', evaluationId: null, quizOverrideId: 42, assignmentRevisionId: null, snapshotKind: 'QUIZ_ATTEMPT' },
        progress: { completed: true, submissionCount: 1, lateSubmissionCount: 0 },
      },
    ],
    overall: {
      current: { earnedPoints: 52.5, possiblePoints: 65, percentage: 80.77 },
      finalGrade: null,
    },
  };

  await page.route('**/api/v1/classrooms/**', route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === '/api/v1/classrooms/class-1') return route.fulfill({ json: envelope({ id: 'class-1', name: 'Advanced Algorithms',
      description: '', status: 'ACTIVE', classCode: 'ALG123', codeExpiresAt: null, codeLocked: false,
      joiningOpen: true, joinMode: 'AUTO_JOIN', ownerId: 'test-teacher', createdAt: timestamp, updatedAt: timestamp }) });
    if (path === '/api/v1/classrooms/class-1/assignments') return route.fulfill({ json: envelope([
      { id: asgLongId, classroomId: 'class-1', title: longTitle, type: 'GRADED', status: 'PUBLISHED', maxAttempts: 3, createdAt: timestamp },
      { id: asgPendingId, classroomId: 'class-1', title: 'Dynamic Programming Contest', type: 'GRADED', status: 'PUBLISHED', maxAttempts: 3, createdAt: timestamp },
      { id: asgUngradedId, classroomId: 'class-1', title: 'Warmup Complexity Checklist', type: 'UNGRADED', status: 'PUBLISHED', maxAttempts: 0, createdAt: timestamp },
    ]) });
    if (path === '/api/v1/classrooms/class-1/quizzes') return route.fulfill({ json: envelope([
      { id: quizId, classroomId: 'class-1', title: 'Midterm Complexity Quiz', status: 'PUBLISHED', graded: true, maxAttempts: 1, allowLate: false, opensAt: null, closesAt: null, durationSeconds: 1800 },
    ]) });
    if (path === `/api/v1/classrooms/class-1/quizzes/${quizId}`) return route.fulfill({ json: envelope({
      id: quizId, classroomId: 'class-1', title: 'Midterm Complexity Quiz', status: 'PUBLISHED', graded: true, maxAttempts: 1, allowLate: false, opensAt: null, closesAt: null, durationSeconds: 1800,
    }) });
    if (path === `/api/v1/classrooms/class-1/quizzes/${quizId}/authoring`) return route.fulfill({ json: envelope({
      title: 'Midterm Complexity Quiz', graded: true, opensAt: null, closesAt: null, durationSeconds: 1800, maxAttempts: 1, allowLate: false,
      shuffleQuestions: false, shuffleAnswers: false, releasePolicy: 'IMMEDIATE', timeoutMode: 'AUTO_SUBMIT', showCorrectAnswers: true, showExplanations: true, passingScore: 5,
      questions: [{ id: qQuizId, prompt: 'Hash lookup complexity?', type: 'SINGLE_CHOICE', scoring: 'ALL_OR_NOTHING', points: 10, explanation: null, options: [{ id: optCorrectId, text: 'O(1) amortized', correct: true, weight: null }] }],
    }) });
    if (path === `/api/v1/classrooms/class-1/assignments/${asgLongId}`) return route.fulfill({ json: envelope({
      id: asgLongId, title: longTitle, questions: [{ id: qCodeId, title: 'Implement BFS shortest path with complexity notes.' }],
    }) });
    if (path === `/api/v1/classrooms/class-1/assignments/${asgPendingId}`) return route.fulfill({ json: envelope({
      id: asgPendingId, title: 'Dynamic Programming Contest', questions: [],
    }) });
    if (path === `/api/v1/classrooms/class-1/assignments/${asgUngradedId}`) return route.fulfill({ json: envelope({
      id: asgUngradedId, title: 'Warmup Complexity Checklist', questions: [],
    }) });
    if (path === '/api/v1/classrooms/class-1/gradebook/summary') return route.fulfill({ json: envelope({
      students: 1, items: 4, gradedCells: 2, completedCells: 3, submissions: 4, lateSubmissions: 1, averageCurrentPercentage: 80.77,
    }) });
    if (path === '/api/v1/classrooms/class-1/gradebook/scheme') return route.fulfill({ json: envelope({
      revisionId: 'scheme-1', revisionNumber: 1, mode: 'WEIGHTED', version: 1,
      items: [
        { sourceType: 'ASSIGNMENT', sourceId: asgLongId, weight: 40, required: true },
        { sourceType: 'ASSIGNMENT', sourceId: asgPendingId, weight: 35, required: true },
        { sourceType: 'QUIZ', sourceId: quizId, weight: 25, required: false },
      ],
      reason: 'Initial scheme', createdBy: 'test-teacher', createdAt: timestamp,
    }) });
    if (path === `/api/v1/classrooms/class-1/gradebook/students/${longStudentId}`) {
      if (failStudentOnce) {
        failStudentOnce = false;
        return route.fulfill({ status: 503, json: { message: 'Temporary gradebook error' } });
      }
      return route.fulfill({ json: envelope(mariaRow) });
    }
    if (path === `/api/v1/classrooms/class-1/gradebook/items/${asgLongId}/submissions`) {
      return route.fulfill({ json: envelope(paged([
        {
          attemptId: 'att-2', studentId: longStudentId, submittedAt: '2026-11-30T19:45:00Z', late: true, status: 'SUBMITTED',
          answers: [{ questionId: qCodeId, selectedOptionIds: null, essay: 'Handled disconnected components via outer loop with careful visited tracking.', fileUrl: null, code: `from collections import deque\n${longCodeLine}` }],
        },
        {
          attemptId: 'att-1', studentId: longStudentId, submittedAt: '2026-11-29T10:15:00Z', late: false, status: 'GRADED',
          answers: [{ questionId: qCodeId, selectedOptionIds: null, essay: 'Initial draft implementation.', fileUrl: null, code: 'q = deque([start])' }],
        },
      ], 2)) });
    }
    if (path === `/api/v1/classrooms/class-1/gradebook/items/${asgUngradedId}/submissions`) {
      return route.fulfill({ json: envelope(paged([], 0)) });
    }
    if (path === '/api/v1/classrooms/class-1/gradebook') {
      return route.fulfill({ json: envelope(paged([mariaRow])) });
    }
    return route.fulfill({ status: 404, body: path });
  });

  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${base}/teacher/classrooms/class-1/gradebook`);

  // Error + retry recovery in Student Record
  const studentTrigger = page.getByRole('button', { name: `Inspect ${longUsername}` });
  await studentTrigger.click();
  const inspector = page.locator('.gb-inspector');
  await expect(inspector).toBeVisible();
  await expect(page.locator('.gb-inspector-header')).toHaveCSS('background-color', 'rgb(32, 32, 32)');
  const studentBox = await inspector.boundingBox();
  expect(studentBox?.width).toBeCloseTo(480, 1);
  await expect(page.getByRole('alert')).toContainText('Temporary gradebook error');
  await page.getByRole('button', { name: 'Retry' }).click();

  // Verify Student Record grade overview, progress, and assessment rows
  await expect(page.getByRole('heading', { name: 'Assessment results' })).toBeVisible();
  await expect(page.locator('.gb-inspector-overview')).toContainText('80.77%');
  await expect(page.locator('.gb-inspector-overview')).toContainText('Pending');
  await expect(page.locator('.gb-inspector-progress')).toContainText('3/4');
  const submissionsStat = page.locator('.gb-inspector-progress-stat').nth(0);
  const lateStat = page.locator('.gb-inspector-progress-stat').nth(1);
  await expect(submissionsStat).toContainText('4');
  await expect(submissionsStat).toContainText('Submissions');
  await expect(lateStat).toContainText('1');
  await expect(lateStat).toContainText('Late submission');
  await expect(lateStat.locator('.gb-inspector-stat-value')).toHaveCSS('color', 'rgb(161, 106, 38)');
  await expect(lateStat.locator('.gb-inspector-stat-label')).toHaveCSS('color', 'rgb(161, 106, 38)');
  const overviewCol2Box = await page.locator('.gb-inspector-metric').nth(1).boundingBox();
  const lateStatBox = await lateStat.boundingBox();
  expect(Math.abs((overviewCol2Box?.x ?? 0) - (lateStatBox?.x ?? 0))).toBeLessThanOrEqual(1);
  await expect(page.locator('.gb-inspector-assessment-row')).toHaveCount(4);

  // Check long assessment row wrapping without overlapping score and full opacity on hover
  const longRow = page.locator('.gb-inspector-assessment-row', { hasText: longTitle });
  await longRow.hover();
  await expect(longRow).toHaveCSS('background-color', 'rgb(244, 244, 244)');
  await expect(longRow).toHaveCSS('opacity', '1');
  await expect(longRow.locator('.gb-inspector-row-score')).toHaveCSS('opacity', '1');
  const titleBox = await longRow.locator('.gb-inspector-row-title').boundingBox();
  const scoreBox = await longRow.locator('.gb-inspector-row-score').boundingBox();
  expect((titleBox?.x ?? 0) + (titleBox?.width ?? 0)).toBeLessThanOrEqual((scoreBox?.x ?? 0) + 1);
  expect(await inspector.evaluate(async el => {
    await Promise.allSettled(el.getAnimations({ subtree: true }).map(anim => anim.finished));
    return el.scrollWidth <= el.clientWidth;
  })).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('concept-a-student-record.png'), animations: 'disabled' });
  const studentAudit = await new AxeBuilder({ page }).include('.gb-inspector').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(studentAudit.violations).toEqual([]);

  // Navigate to Submission Record from Student Record -> Back button must be present & drawer width consistent
  await longRow.click();
  await expect(page.getByRole('dialog', { name: longTitle })).toBeVisible();
  const submissionBox = await inspector.boundingBox();
  expect(submissionBox?.width).toBeCloseTo(480, 1);
  await expect(page.getByRole('button', { name: 'Student record' })).toBeVisible();
  await expect(page.locator('.gb-inspector-notice')).toContainText('Rejudge in progress');
  await expect(page.locator('.gb-inspector-attempt')).toHaveCount(2);
  await expect(page.locator('.gb-inspector-attempt-late').first()).toHaveText('Late');

  // Long code line scrolls horizontally inside code block without expanding drawer width
  const codeBlock = page.locator('.gb-inspector-code').first();
  expect(await codeBlock.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  expect(await inspector.evaluate(async el => {
    await Promise.allSettled(el.getAnimations({ subtree: true }).map(anim => anim.finished));
    return el.scrollWidth <= el.clientWidth;
  })).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  await page.screenshot({ path: testInfo.outputPath('concept-a-submission-record.png'), animations: 'disabled' });
  const submissionAudit = await new AxeBuilder({ page }).include('.gb-inspector').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(submissionAudit.violations).toEqual([]);

  // Back returns to Student Record & restores focus to originating assessment row; Escape restores focus to studentTrigger
  await page.getByRole('button', { name: 'Student record' }).click();
  await expect(page.getByRole('heading', { name: 'Assessment results' })).toBeVisible();
  await expect(longRow).toBeFocused();

  // Check empty submissions state on ungraded item, then return Back and close via Escape
  const ungradedRow = page.locator('.gb-inspector-assessment-row', { hasText: 'Warmup Complexity Checklist' });
  await ungradedRow.click();
  await expect(page.getByText('No official submissions for this item yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Student record' }).click();
  await expect(ungradedRow).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(inspector).toBeHidden();
  await expect(studentTrigger).toBeFocused();

  // Direct navigation from Performance Matrix -> must NOT show misleading Back action in header
  await page.getByRole('tab', { name: 'Performance matrix' }).click();
  const matrixCell = page.getByRole('button', { name: `${longUsername}, ${longTitle}: 75%, rejudge pending` });
  await matrixCell.click();
  await expect(page.getByRole('dialog', { name: longTitle })).toBeVisible();
  await expect(page.locator('.gb-inspector-back')).toHaveCount(0);
  await expect(page.locator('.gb-inspector-eyebrow')).toHaveText('Submission record');
  await expect(page.getByRole('button', { name: 'Student record' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Open assignment submissions/ })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('concept-a-direct-matrix-record.png'), animations: 'disabled' });

  // Focus trap keeps Tab within drawer, Escape returns to Performance Matrix cell without resetting view
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('link', { name: /Open assignment submissions/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(inspector).toBeHidden();
  await expect(page.getByRole('region', { name: 'Performance matrix' })).toBeVisible();
  await expect(matrixCell).toBeFocused();

  // Verify Student Record statistics readability at small mobile viewport (375px)
  await page.getByRole('tab', { name: 'Grade table' }).click();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('button', { name: longUsername }).click();
  await expect(inspector).toBeVisible();
  await expect(page.locator('.gb-inspector-progress-stat').nth(1)).toContainText('Late submission');
  expect(await inspector.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('concept-a-mobile-student-record.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await expect(inspector).toBeHidden();
});
