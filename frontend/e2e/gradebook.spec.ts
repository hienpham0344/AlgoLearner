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
  await expect(page.getByRole('heading', { name: 'Gradebook', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Student performance' })).toBeVisible();
  await expect(page.getByRole('cell', { name: /80%.*Final grade/ }).first()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('gradebook-desktop.png'), fullPage: true, animations: 'disabled' });
  const audit = await new AxeBuilder({ page }).include('.gb-page').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(audit.violations.flatMap(violation => violation.nodes.map(node => `${violation.id} ${node.target.join(' ')} ${node.failureSummary || ''}`))).toEqual([]);

  await page.getByRole('button', { name: 'Inspect alpha' }).click();
  await expect(page.getByRole('button', { name: 'Close student details' })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Assessment results' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('gradebook-student-inspector.png'), animations: 'disabled' });
  const studentAudit = await new AxeBuilder({ page }).include('.gb-inspector').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(studentAudit.violations.flatMap(violation => violation.nodes.map(node => `${violation.id} ${node.target.join(' ')} ${node.failureSummary || ''}`))).toEqual([]);
  await page.locator('.gb-student-assessments button').first().click();
  await expect(page.getByText('Breadth-first search.')).toBeVisible();
  await page.getByRole('button', { name: 'Student overview' }).click();
  await expect(page.getByRole('heading', { name: 'Assessment results' })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Columns' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Final grade' }).click();
  await expect(page.getByRole('columnheader', { name: 'Final grade' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Columns' }).click();
  await page.getByRole('menuitem', { name: 'Reset columns' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('columnheader', { name: 'Final grade' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Matrix', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Performance matrix' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'alpha, Graph Traversal Lab: 80%' })).toBeVisible();
  const matrixAudit = await new AxeBuilder({ page }).include('.gb-desktop-view').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(matrixAudit.violations.flatMap(violation => violation.nodes.map(node => `${violation.id} ${node.target.join(' ')} ${node.failureSummary || ''}`))).toEqual([]);
  await page.getByRole('button', { name: 'Table', exact: true }).click();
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
  await expect(page.getByRole('button', { name: 'Close submission details' })).toBeFocused();
  await expect(page.getByText('Breadth-first search.')).toBeVisible();
  await expect(page.getByText('print(42)')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('gradebook-inspector.png'), animations: 'disabled' });
  const inspectorAudit = await new AxeBuilder({ page }).include('.gb-inspector').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(inspectorAudit.violations.flatMap(violation => violation.nodes.map(node => `${violation.id} ${node.target.join(' ')} ${node.failureSummary || ''}`))).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'alpha' })).toBeHidden();
  await expect(cellButton).toBeFocused();

  await page.getByRole('button', { name: 'Settings' }).click();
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
  await expect(page.getByRole('button', { name: 'Matrix', exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Columns' })).toBeHidden();
  await expect(page.locator('.gb-mobile-card')).toHaveCount(1);
  await page.locator('.gb-mobile-card summary').click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath('gradebook-mobile.png'), fullPage: true, animations: 'disabled' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.locator('.gb-mobile-detail > button').click();
  await expect(page.getByRole('dialog', { name: 'alpha' })).toBeVisible();
});

test('large gradebook keeps pinned identity, readable headers and global search', async ({ page }) => {
  test.setTimeout(120_000);
  await installBackendFixture(page);
  const items = Array.from({ length: 50 }, (_, index) => ({
    id: `11111111-1111-4111-8111-${String(index + 1).padStart(12, '0')}`,
    classroomId: 'class-1', title: `Assessment ${String(index + 1).padStart(2, '0')} with a longer academic title`,
    type: 'GRADED', status: 'PUBLISHED', maxAttempts: 3, createdAt: timestamp,
  }));
  const students = Array.from({ length: 100 }, (_, index) => ({
    student: { studentId: `22222222-2222-4222-8222-${String(index + 1).padStart(12, '0')}`,
      username: `student_${String(index).padStart(3, '0')}` },
    grades: items.map((item, itemIndex) => ({ sourceType: 'ASSIGNMENT', sourceId: item.id,
      earnedPoints: itemIndex === 1 || itemIndex === 2 ? null : itemIndex === 0 ? 0 : 7.5,
      possiblePoints: itemIndex === 1 || itemIndex === 2 ? null : 10,
      status: itemIndex === 1 ? 'PENDING' : itemIndex === 2 ? 'NOT_SUBMITTED' : 'GRADED',
      published: false, rejudgePending: false, provenance: null,
      progress: { completed: itemIndex !== 1 && itemIndex !== 2, submissionCount: itemIndex === 2 ? 0 : 1,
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
  const scroll = page.locator('.gb-grid-scroll');
  const before = await page.locator('.gb-pin-student').first().boundingBox();
  await scroll.evaluate(element => { element.scrollLeft = element.scrollWidth; element.scrollTop = 280; });
  const after = await page.locator('.gb-pin-student').first().boundingBox();
  expect(Math.abs((before?.x ?? 0) - (after?.x ?? 0))).toBeLessThan(2);
  expect(Math.abs((before?.y ?? 0) - (after?.y ?? 0))).toBeLessThan(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  await page.getByRole('button', { name: 'Matrix', exact: true }).click();
  await expect(page.locator('.gb-matrix-button')).toHaveCount(1000);
  await expect(page.getByRole('button', { name: 'student_000, Assessment 01 with a longer academic title: 0%' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'student_000, Assessment 02 with a longer academic title: Pending' })).toBeVisible();
  await page.getByPlaceholder('Search students').fill('student_099');
  await expect(page.locator('.gb-data-table tbody tr')).toHaveCount(1);
  await expect(page.getByText('1 matching')).toBeVisible();
});
