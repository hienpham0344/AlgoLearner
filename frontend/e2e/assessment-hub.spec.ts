import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { installBackendFixture } from './backendFixture';

const base = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3101';
const pythonClass = {
  id: 'class-one', name: 'Python Basics', ownerId: 'test-teacher', status: 'ACTIVE',
  classCode: 'PYTHON01', description: '', joinMode: 'AUTO_JOIN', joiningOpen: true,
  codeLocked: false, codeExpiresAt: null, createdAt: '2026-11-11T00:00:00Z', updatedAt: '2026-11-11T00:00:00Z',
};
const algorithmsClass = { ...pythonClass, id: 'class-two', name: 'Algorithms 101', classCode: 'ALGO0001' };
const archivedClass = { ...pythonClass, id: 'class-archived', name: 'Archived Classroom', status: 'ARCHIVED' };
const classrooms = [pythonClass, algorithmsClass, archivedClass];
const assignment = (classroomId: string, id: string, title: string, status: string) => ({
  id, classroomId, title, status, type: 'GRADED', maxAttempts: 1,
  startTime: null, deadline: '2026-12-05T16:00:00Z', createdAt: '2026-11-11T00:00:00Z', questions: [],
});
const quiz = (classroomId: string, id: string, title: string, status = 'DRAFT') => ({
  id, classroomId, title, status, graded: true, opensAt: null, closesAt: '2026-12-05T16:00:00Z',
  durationSeconds: 1800, maxAttempts: 1, allowLate: false, releasePolicy: 'MANUAL',
});

async function installAssessments(page: Page, failures: { classrooms?: boolean; assignments?: boolean } = {}) {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
  const assignments: Record<string, ReturnType<typeof assignment>[]> = {
    'class-one': [assignment('class-one', 'assignment-one', 'Arrays and loops', 'DRAFT')],
    'class-two': [assignment('class-two', 'assignment-two', 'Sorting challenge', 'PUBLISHED')],
    'class-archived': [assignment('class-archived', 'assignment-old', 'Archived homework', 'CLOSED')],
  };
  const quizzes: Record<string, ReturnType<typeof quiz>[]> = {
    'class-one': Array.from({ length: 25 }, (_, index) => quiz('class-one', `quiz-${index + 1}`, `Python Quiz ${index + 1}`)),
    'class-two': [quiz('class-two', 'quiz-algorithms', 'Algorithms Check', 'PUBLISHED')],
    'class-archived': [],
  };
  const requestedClassroomPages: number[] = [];
  const createdIn: string[] = [];
  const requestedKinds: string[] = [];
  let failClassrooms = Boolean(failures.classrooms);
  let failAssignments = Boolean(failures.assignments);

  await page.route(url => url.pathname === '/api/v1/classrooms', route => {
    if (failClassrooms) {
      return route.fulfill({ status: 503, json: { message: 'Classroom list unavailable.' } });
    }
    const pageNumber = Number(new URL(route.request().url()).searchParams.get('page'));
    requestedClassroomPages.push(pageNumber);
    return route.fulfill({ json: { success: true, data: {
      items: pageNumber === 0 ? [pythonClass, archivedClass] : [algorithmsClass],
      pagination: { page: pageNumber, size: 20, totalElements: 3, totalPages: 2, isFirst: pageNumber === 0, isLast: pageNumber === 1 },
    } } });
  });
  await page.route(
    url => /^\/api\/v1\/classrooms\/[^/]+\/quizzes\/[^/]+\/authoring$/.test(url.pathname),
    route => {
      expect(route.request().method()).toBe('GET');
      const [, , , , classId, , quizId] = new URL(route.request().url()).pathname.split('/');
      const item = quizzes[classId]?.find(value => value.id === quizId);
      if (!item) return route.fulfill({ status: 404, json: { message: 'Quiz not found.' } });
      return route.fulfill({ json: { success: true, data: {
        ...item,
        shuffleQuestions: false, shuffleAnswers: false, timeoutMode: 'AUTO_SUBMIT',
        showCorrectAnswers: false, showExplanations: false, passingScore: null,
        questions: [],
      } } });
    },
  );
  await page.route(url => /^\/api\/v1\/classrooms\/[^/]+(?:\/(assignments|quizzes)(?:\/[^/]+\/(publish|close))?)?$/.test(url.pathname), async route => {
    const [, , , , classId, kind, resourceId, action] = new URL(route.request().url()).pathname.split('/');
    if (!kind) {
      return route.fulfill({ json: { success: true, data: classrooms.find(item => item.id === classId) } });
    }
    requestedKinds.push(kind);
    if (kind === 'quizzes') {
      if (action) {
        expect(route.request().method()).toBe('POST');
        const item = quizzes[classId].find(value => value.id === resourceId)!;
        item.status = action === 'publish' ? 'PUBLISHED' : 'CLOSED';
        return route.fulfill({ json: { success: true, data: item } });
      }
      return route.fulfill({ json: { success: true, data: quizzes[classId] || [] } });
    }
    if (failAssignments) {
      return route.fulfill({ status: 503, json: { message: 'Assignments unavailable.' } });
    }
    if (action) {
      const item = assignments[classId].find(value => value.id === resourceId)!;
      item.status = action === 'publish' ? 'PUBLISHED' : 'CLOSED';
      return route.fulfill({ json: { success: true, data: item } });
    }
    if (route.request().method() === 'POST') {
      createdIn.push(classId);
      const body = route.request().postDataJSON() as { title: string };
      const created = assignment(classId, 'new-assignment', body.title, 'DRAFT');
      assignments[classId].push(created);
      return route.fulfill({ status: 201, json: { success: true, data: created } });
    }
    return route.fulfill({ json: { success: true, data: assignments[classId] || [] } });
  });
  return {
    requestedClassroomPages, createdIn, requestedKinds,
    recover() { failClassrooms = false; failAssignments = false; },
  };
}

async function chooseClass(page: Page, name: string, label = 'Classroom') {
  await page.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name, exact: true }).click();
}

test('hub aggregates every classroom page and filters by class, status, and title', async ({ page }) => {
  const fixture = await installAssessments(page);
  await page.goto(`${base}/teacher/assessments`);
  await expect(page.getByRole('link', { name: 'Arrays and loops', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sorting challenge', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Archived homework', exact: true })).toBeVisible();
  expect(fixture.requestedClassroomPages).toContain(1);
  await chooseClass(page, algorithmsClass.name);
  await expect(page.getByRole('link', { name: 'Arrays and loops', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Sorting challenge', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Draft \d+$/ }).click();
  await expect(page.getByRole('link', { name: 'Sorting challenge', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /^Published \d+$/ }).click();
  await page.getByPlaceholder('Search assignment title...').fill('missing title');
  await expect(page.getByRole('link', { name: 'Sorting challenge', exact: true })).toHaveCount(0);
  await page.getByPlaceholder('Search assignment title...').fill(' sorting ');
  await expect(page.getByRole('link', { name: 'Sorting challenge', exact: true })).toBeVisible();
});

test('quiz tab loads all quizzes beyond the first 20 and preserves its URL on reload', async ({ page }) => {
  await installAssessments(page);
  await page.goto(`${base}/teacher/assessments`);
  await page.getByRole('navigation', { name: 'Assessment types' }).getByRole('link', { name: 'Quizzes', exact: true }).click();
  await expect(page).toHaveURL(/type=quizzes/);
  await page.getByPlaceholder('Search quiz title...').fill('Python Quiz 25');
  await expect(page.getByRole('link', { name: 'Python Quiz 25', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Scheduled(?: \d+)?$/ })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Assessment types' }).getByRole('link', { name: 'Quizzes', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.getByPlaceholder('Search quiz title...').fill('');
  await chooseClass(page, algorithmsClass.name);
  await page.getByRole('button', { name: /^Published \d+$/ }).click();
  await expect(page.getByRole('link', { name: 'Algorithms Check', exact: true })).toBeVisible();
});

for (const failure of ['classrooms', 'assignments'] as const) {
  test(`${failure} failure shows a retry instead of an empty list`, async ({ page }) => {
    const fixture = await installAssessments(page, { [failure]: true });
    await page.goto(`${base}/teacher/assessments`);
    await expect(page.getByRole('alert').first()).toBeVisible();
    await expect(page.getByText('No assignments found', { exact: true })).toHaveCount(0);
    await expect(page.getByText('No classrooms yet', { exact: true })).toHaveCount(0);
    fixture.recover();
    await page.getByRole('button', { name: /^Retry/ }).first().click();
    await expect(page.getByRole('link', { name: 'Sorting challenge', exact: true })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
}

test('quick assignment creation binds the selected active classroom and refreshes the hub', async ({ page }) => {
  const fixture = await installAssessments(page);
  await page.goto(`${base}/teacher/assessments`);
  await page.getByRole('button', { name: 'Create Assignment', exact: true }).first().click();
  const picker = page.getByRole('dialog', { name: 'Create assignment', exact: true });
  await expect(picker).toBeVisible();
  await picker.getByRole('combobox', { name: 'Classroom for new assignment', exact: true }).click();
  await expect(page.getByRole('option', { name: archivedClass.name, exact: true })).toHaveCount(0);
  await page.getByRole('option', { name: algorithmsClass.name, exact: true }).click();
  await picker.getByRole('button', { name: 'Continue', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Create New Assignment', exact: true });
  await form.getByLabel('Assignment Title').fill('New graph worksheet');
  await form.getByRole('button', { name: 'Create Assignment', exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'New graph worksheet', exact: true })).toBeVisible();
  expect(fixture.createdIn).toEqual([algorithmsClass.id]);
});

test('assignment creation shows retryable errors in its dialog and clears filters that would hide the new draft', async ({ page }) => {
  const fixture = await installAssessments(page);
  let submissions = 0;
  await page.route(url => url.pathname === '/api/v1/classrooms/class-two/assignments', route => {
    if (route.request().method() === 'POST') {
      submissions++;
      if (submissions === 1) {
        return route.fulfill({ status: 422, json: { message: 'Assignment creation temporarily unavailable.' } });
      }
    }
    return route.fallback();
  });
  await page.goto(`${base}/teacher/assessments?classroom=class-one&status=PUBLISHED&q=obsolete&page=3`);
  await page.getByRole('button', { name: 'Create Assignment', exact: true }).first().click();
  const picker = page.getByRole('dialog', { name: 'Create assignment', exact: true });
  await picker.getByRole('combobox', { name: 'Classroom for new assignment', exact: true }).click();
  await page.getByRole('option', { name: algorithmsClass.name, exact: true }).click();
  await picker.getByRole('button', { name: 'Continue', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Create New Assignment', exact: true });
  const title = form.getByLabel(/Assignment Title/);
  const submit = form.getByRole('button', { name: 'Create Assignment', exact: true });
  await expect(form.getByText(/Algorithms 101 · Configure assignment scope/)).toBeVisible();
  await title.fill('New graph worksheet');
  await submit.click();
  await expect(form.getByRole('alert')).toContainText('Assignment creation temporarily unavailable.');
  await expect(title).toHaveValue('New graph worksheet');
  await expect(form.getByText(/Algorithms 101 · Configure assignment scope/)).toBeVisible();
  await expect(submit).toBeEnabled();
  await expect(page).toHaveURL(/classroom=class-one&status=PUBLISHED&q=obsolete&page=3/);
  await submit.click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'New graph worksheet', exact: true })).toBeVisible();
  const params = new URL(page.url()).searchParams;
  expect(params.get('type')).toBe('assignments');
  expect(params.get('classroom')).toBe(algorithmsClass.id);
  for (const key of ['status', 'q', 'page']) expect(params.has(key)).toBe(false);
  await expect(page.getByRole('combobox', { name: 'Classroom', exact: true })).toHaveText(algorithmsClass.name);
  expect(submissions).toBe(2);
  expect(fixture.createdIn).toEqual([algorithmsClass.id]);
});

test('quick quiz creation selects a class before opening its authoring page', async ({ page }) => {
  await installAssessments(page);
  await page.goto(`${base}/teacher/assessments?type=quizzes`);
  await page.getByRole('button', { name: 'Create Quiz', exact: true }).first().click();
  const picker = page.getByRole('dialog', { name: 'Create quiz', exact: true });
  await picker.getByRole('combobox', { name: 'Classroom for new quiz', exact: true }).click();
  await expect(page.getByRole('option', { name: archivedClass.name, exact: true })).toHaveCount(0);
  await page.getByRole('option', { name: algorithmsClass.name, exact: true }).click();
  await picker.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page).toHaveURL(/\/teacher\/classrooms\/class-two\/quizzes\/new(?:\?|$)/);
});

test('hub assignment actions update the status without leaving the global list', async ({ page }) => {
  await installAssessments(page);
  await page.goto(`${base}/teacher/assessments`);
  await page.getByRole('button', { name: 'Publish assignment Arrays and loops', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  await page.getByRole('button', { name: /^Published \d+$/ }).click();
  await expect(page.getByRole('link', { name: 'Arrays and loops', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close assignment Arrays and loops', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Arrays and loops', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /^Closed \d+$/ }).click();
  await expect(page.getByRole('link', { name: 'Arrays and loops', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/teacher\/assessments/);
});

for (const kind of ['assignments', 'quizzes'] as const) {
  test(`${kind} hub actions use compact right-aligned rows with direct review links across statuses`, async ({ page }) => {
    await installAssessments(page);
    const statuses = ['DRAFT', 'PUBLISHED', 'CLOSED'];
    await page.route(url => url.pathname === `/api/v1/classrooms/class-one/${kind}`, route => route.fulfill({ json: {
      success: true, data: statuses.map((status, index) => kind === 'assignments'
        ? assignment('class-one', `aligned-${index}`, `Aligned item ${index}`, status)
        : quiz('class-one', `aligned-${index}`, `Aligned item ${index}`, status)),
    } }));
    await page.goto(`${base}/teacher/assessments?type=${kind}&classroom=class-one`);
    const rightEdges: number[] = [];
    for (const [index, label] of ['Publish', 'Close', 'Reopen'].entries()) {
      const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: `Aligned item ${index}`, exact: true }) });
      const manage = row.getByRole('link', { name: /^Manage / });
      const action = row.getByRole('button', { name: new RegExp(`^${label} `) });
      await expect(action).toBeVisible();
      const first = (await manage.boundingBox())!;
      const second = (await action.boundingBox())!;
      const review = row.getByRole('link', { name: `${kind === 'assignments' ? 'Submissions for assignment' : 'Results for quiz'} Aligned item ${index}`, exact: true });
      await expect(review).toHaveAttribute('href', `/teacher/classrooms/class-one/${kind}/aligned-${index}/${kind === 'assignments' ? 'submissions' : 'results'}`);
      const middle = (await review.boundingBox())!;
      expect(first.x + first.width).toBeLessThan(middle.x);
      expect(middle.x + middle.width).toBeLessThan(second.x);
      expect(Math.abs(first.y - second.y), 'vertically centered actions').toBeLessThanOrEqual(1);
      expect(Math.abs(first.height - second.height), 'matching button heights').toBeLessThanOrEqual(1);
      expect(await manage.locator('..').evaluate(element => getComputedStyle(element).display)).toBe('flex');
      rightEdges.push(second.x + second.width);
    }
    for (const edge of rightEdges) expect(Math.abs(edge - rightEdges[0])).toBeLessThanOrEqual(1);
    if (kind === 'assignments') await page.getByRole('table').screenshot({ path: '/tmp/algolearner-assignment-actions-aligned.png' });
  });
}

test('hub quiz actions publish and close the selected quiz in its classroom', async ({ page }) => {
  await installAssessments(page);
  await page.goto(`${base}/teacher/assessments?type=quizzes`);
  const dialog = page.getByRole('dialog');
  const quizLink = page.getByRole('link', { name: 'Python Quiz 1', exact: true });
  const row = page.getByRole('row').filter({ has: quizLink });
  await page.getByRole('button', { name: 'Publish quiz Python Quiz 1', exact: true }).click();
  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row.getByText('Published', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Published \d+$/ }).click();
  await expect(quizLink).toBeVisible();
  await expect(page.getByRole('link', { name: 'Algorithms Check', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close quiz Python Quiz 1', exact: true }).click();
  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(quizLink).toHaveCount(0);
  const closedFilter = page.getByRole('button', { name: 'Closed 1', exact: true });
  await expect(closedFilter).toBeVisible();
  await closedFilter.click();
  await expect(row.getByText('Closed', { exact: true })).toBeVisible();
  await expect(quizLink).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close quiz Python Quiz 1', exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/\/teacher\/assessments\?type=quizzes/);
});

test('classroom picker focuses its selector and handles Escape before restoring focus', async ({ page }) => {
  await installAssessments(page);
  await page.goto(`${base}/teacher/assessments`);
  const create = page.getByRole('button', { name: 'Create Assignment', exact: true }).first();
  await create.click();
  const dialog = page.getByRole('dialog', { name: 'Create assignment', exact: true });
  const selector = dialog.getByRole('combobox', { name: 'Classroom for new assignment', exact: true });
  await expect(selector).toBeFocused();
  await selector.click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(create).toBeFocused();
});

test('class assignments and quizzes keep classroom identity and a direct way back', async ({ page }) => {
  await installAssessments(page);
  await page.goto(`${base}/teacher/classrooms/class-one/assignments`);
  await expect(page.getByRole('heading', { name: pythonClass.name, exact: true })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Classroom sections' });
  await expect(nav.getByRole('link', { name: 'Class assignments', exact: true })).toHaveAttribute('aria-current', 'page');
  await nav.getByRole('link', { name: 'Class quizzes', exact: true }).click();
  await expect(page).toHaveURL(/\/teacher\/classrooms\/class-one\/quizzes$/);
  await expect(nav.getByRole('link', { name: 'Class quizzes', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: pythonClass.name, exact: true })).toBeVisible();
  await nav.getByRole('link', { name: 'Overview & Modules', exact: true }).click();
  await expect(page).toHaveURL(/\/teacher\/classrooms\/class-one$/);
});

test('hub filters, tabs, and creation remain usable on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await installAssessments(page);
  await page.goto(`${base}/teacher/assessments`);
  await expect(page.getByRole('link', { name: 'Sorting challenge', exact: true })).toBeVisible();
  await chooseClass(page, algorithmsClass.name);
  await page.getByPlaceholder('Search assignment title...').fill('Sorting');
  await expect(page.getByRole('link', { name: 'Sorting challenge', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Create Assignment', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Create assignment', exact: true });
  await expect(dialog).toBeVisible();
  const box = await dialog.getByRole('button', { name: 'Continue', exact: true }).boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});


test('legacy assignments bookmarks redirect with query parameters intact', async ({ page }) => {
  await installAssessments(page);
  await page.goto(`${base}/teacher/assignments?type=quizzes&classroom=class-one`);
  await expect(page).toHaveURL(`${base}/teacher/assessments?type=quizzes&classroom=class-one`);
  await expect(page.getByRole('heading', { level: 1, name: 'Assessments', exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Classroom', exact: true })).toHaveText(pythonClass.name);
  await expect(page.getByRole('navigation', { name: 'Assessment types' }).getByRole('link', { name: 'Quizzes', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('editorial header, scoped counts, metadata and filters stay consistent without fetching inactive types', async ({ page }) => {
  const fixture = await installAssessments(page);
  await page.goto(`${base}/teacher/assessments`);
  const tabs = page.getByRole('navigation', { name: 'Assessment types' });
  const filters = page.getByRole('group', { name: 'Filter by status' });
  await expect(page.getByText('INSTRUCTOR WORKSPACE', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Assessments', exact: true })).toBeVisible();
  await expect(page.getByText('Create, schedule, and review assignments and quizzes across your classrooms.', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Assessments', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(tabs.getByRole('link', { name: 'Assignments', exact: true })).toHaveText('Assignments3');
  await expect(filters.getByRole('button', { name: 'All 3', exact: true })).toBeVisible();
  expect(fixture.requestedKinds).not.toContain('quizzes');
  await chooseClass(page, pythonClass.name);
  await expect(tabs.getByRole('link', { name: 'Assignments', exact: true })).toHaveText('Assignments1');
  await expect(filters.getByRole('button', { name: 'Draft 1', exact: true })).toBeVisible();
  await expect(filters.getByRole('button', { name: 'Published 0', exact: true })).toBeVisible();
  await page.getByPlaceholder('Search assignment title...').fill('absent');
  await expect(filters.getByRole('button', { name: 'All 1', exact: true })).toBeVisible();
  await page.getByPlaceholder('Search assignment title...').fill('');
  await expect(page.getByRole('row').filter({ hasText: 'Arrays and loops' })).toContainText('Graded assignment · 1 attempt');
  await tabs.getByRole('link', { name: 'Quizzes', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Assessments', exact: true })).toBeVisible();
  await expect(tabs.getByRole('link', { name: 'Quizzes', exact: true })).toHaveText('Quizzes25');
  await expect(page.getByRole('row').filter({ has: page.getByRole('link', { name: 'Python Quiz 1', exact: true }) })).toContainText('Graded quiz · 30 min · 1 attempt');
  await expect(page.getByText('Page 1 of 2 · 25 quizzes', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Page 2 of 2 · 25 quizzes', { exact: true })).toBeVisible();
  for (const control of [
    page.getByRole('combobox', { name: 'Classroom', exact: true }),
    page.getByRole('combobox', { name: 'Sort assessments', exact: true }),
    page.getByRole('searchbox'),
    ...await filters.getByRole('button').all(),
  ]) {
    expect((await control.boundingBox())!.height).toBe(36);
  }
});

for (const kind of ['assignments', 'quizzes'] as const) {
  test(`${kind} sort by soonest deadline then undated items and support persistent title sorting`, async ({ page }) => {
    await installAssessments(page);
    const items = [
      { id: 'undated', title: 'Alpha undated', deadline: null },
      { id: 'later', title: 'Beta later', deadline: '2026-12-10T16:00:00Z' },
      { id: 'soon', title: 'Zulu soon', deadline: '2026-12-01T16:00:00Z' },
    ];
    await page.route(url => url.pathname === `/api/v1/classrooms/class-one/${kind}`, route => route.fulfill({ json: {
      success: true, data: items.map(item => kind === 'assignments'
        ? { ...assignment('class-one', item.id, item.title, 'DRAFT'), deadline: item.deadline, durationMinutes: 45, maxAttempts: 0 }
        : { ...quiz('class-one', item.id, item.title), closesAt: item.deadline }),
    } }));
    await page.goto(`${base}/teacher/assessments?type=${kind}&classroom=class-one`);
    const titles = page.locator('tbody tr td:first-child a');
    await expect(titles).toHaveText(['Zulu soon', 'Beta later', 'Alpha undated']);
    expect(new URL(page.url()).searchParams.has('sort')).toBe(false);
    if (kind === 'assignments') await expect(page.getByRole('row').filter({ hasText: 'Zulu soon' })).toContainText('45 min · Unlimited attempts');
    await chooseClass(page, 'Title (A–Z)', 'Sort assessments');
    await expect(titles).toHaveText(['Alpha undated', 'Beta later', 'Zulu soon']);
    await expect(page).toHaveURL(/sort=title/);
    await page.reload();
    await expect(titles).toHaveText(['Alpha undated', 'Beta later', 'Zulu soon']);
    await chooseClass(page, 'Deadline (soonest first)', 'Sort assessments');
    await expect(titles).toHaveText(['Zulu soon', 'Beta later', 'Alpha undated']);
    expect(new URL(page.url()).searchParams.has('sort')).toBe(false);
  });

  test(`${kind} hub passes axe accessibility checks including compact select keyboard use`, async ({ page }) => {
    await installAssessments(page);
    await page.goto(`${base}/teacher/assessments?type=${kind}&classroom=class-one`);
    await expect(page.getByRole('table')).toBeVisible();
    const select = page.getByRole('combobox', { name: 'Sort assessments', exact: true });
    await select.focus();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await expect(select).toHaveText('Title (A–Z)');
    const accessibility = await new AxeBuilder({ page }).include('.classroom-workspace')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(accessibility.violations).toEqual([]);
  });
}

test('assessment hub uses Elastic Ink underline and progress bar on Assessment types while keeping status filters plain', async ({ page }) => {
  await installAssessments(page);

  let releaseQuizzes!: () => void;
  const quizzesGate = new Promise<void>(resolve => {
    releaseQuizzes = resolve;
  });
  let heldQuizRequest = false;

  await page.route('**/api/v1/classrooms/class-one/quizzes**', async route => {
    if (!heldQuizRequest) {
      heldQuizRequest = true;
      await quizzesGate;
    }
    await route.fallback();
  });

  await page.goto(`${base}/teacher/assessments`);
  const tabs = page.getByRole('navigation', { name: 'Assessment types' });
  const filters = page.getByRole('group', { name: 'Filter by status' });
  const progress = page.locator('.elastic-tab-wrap > .elastic-nav-progress');

  await expect(tabs).toHaveAttribute('data-elastic-ink', 'true');
  await expect(progress).toHaveAttribute('data-loading', 'false');
  await expect(page.locator('.elastic-ink-pill')).toHaveCount(0);
  await expect(filters).not.toHaveAttribute('data-elastic-ink', 'true');

  const readMetrics = (selector: string) =>
    page.evaluate(sel => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) return null;
      const style = window.getComputedStyle(el);
      const matrix = style.transform && style.transform !== 'none' ? new DOMMatrix(style.transform) : null;
      const rect = el.getBoundingClientRect();
      return { width: rect.width, height: rect.height, translateX: matrix ? matrix.m41 : 0, transform: style.transform };
    }, selector);

  await expect.poll(async () => (await readMetrics('nav[aria-label="Assessment types"] .elastic-ink-underline'))?.width ?? 0).toBeGreaterThan(20);
  const assignInk = await readMetrics('nav[aria-label="Assessment types"] .elastic-ink-underline');
  expect(assignInk).not.toBeNull();

  // Switch Assignments -> Quizzes: progress bar activates while delayed, ink underline translates right.
  await tabs.getByRole('link', { name: 'Quizzes', exact: true }).click();
  await expect(page).toHaveURL(/type=quizzes/);
  await expect(progress).toHaveAttribute('data-loading', 'true');

  await expect.poll(async () => (await readMetrics('nav[aria-label="Assessment types"] .elastic-ink-underline'))?.translateX ?? 0)
    .toBeGreaterThan(assignInk!.translateX);

  releaseQuizzes();
  await expect(progress).toHaveAttribute('data-loading', 'false');
  await expect(page.getByRole('row').filter({ hasText: 'Python Quiz 1' }).first()).toBeVisible();

  // Switch back Quizzes -> Assignments: ink underline translates back left.
  const quizInk = await readMetrics('nav[aria-label="Assessment types"] .elastic-ink-underline');
  await tabs.getByRole('link', { name: 'Assignments', exact: true }).click();
  await expect.poll(async () => (await readMetrics('nav[aria-label="Assessment types"] .elastic-ink-underline'))?.translateX ?? 9999)
    .toBeLessThan(quizInk!.translateX);

  // Status filter buttons behave as normal buttons with zero sliding ink pill.
  await filters.getByRole('button', { name: /^Draft(?: \d+)?$/ }).click();
  await expect(filters.getByRole('button', { name: /^Draft(?: \d+)?$/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.elastic-ink-pill')).toHaveCount(0);
});
