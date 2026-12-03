import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { installBackendFixture } from './backendFixture';

const base = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3101';
const timestamp = '2026-11-20T00:00:00Z';
const success = (data: unknown) => ({ success: true, data, timestamp });
const paged = (items: unknown[]) => ({ items, pagination: {
  page: 0, size: 20, totalElements: items.length, totalPages: items.length ? 1 : 0, isFirst: true, isLast: true,
} });

async function signIn(page: Page, role: string, origin = base) {
  await page.goto(`${origin}/login`);
  await page.getByLabel('Username or email').fill(`${role}@example.test`);
  await page.getByLabel('Password', { exact: true }).fill(origin === base ? 'ExamplePass123!' : 'DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Continue to your workspace' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function installClassroom(page: Page, failRemoval = false, options: { archived?: boolean; failUnarchive?: boolean; failDelete?: boolean } = {}) {
  await installBackendFixture(page);
  const calls: string[] = [];
  let removed = false;
  const classroom = { id: 'class-parity', name: 'Graph Algorithms', description: 'Explore paths and trees.',
    status: options.archived ? 'ARCHIVED' : 'ACTIVE', classCode: 'SECRET77', codeExpiresAt: null, codeLocked: false, joiningOpen: true,
    joinMode: 'AUTO_JOIN', ownerId: 'test-teacher', createdAt: timestamp, updatedAt: timestamp };
  await page.route('**/api/v1/classrooms**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    calls.push(`${request.method()} ${path}`);
    if (request.method() === 'GET') {
      if (path === '/api/v1/classrooms') return route.fulfill({ json: success(paged([classroom])) });
      if (path === '/api/v1/classrooms/class-parity') return route.fulfill({ json: success(classroom) });
      if (path.endsWith('/members')) return route.fulfill({ json: success(paged(removed ? [] : [{
        studentId: 'student-1', username: 'student1', email: 'student1@example.test', status: 'ACTIVE', joinedAt: timestamp,
      }])) });
      if (path.endsWith('/announcements')) return route.fulfill({ json: success(paged([{
        id: 'notice-1', classroomId: 'class-parity', authorId: 'test-teacher', authorName: 'Teacher',
        title: 'Instructor notice with a long title for the shared noticeboard',
        content: 'Read the lesson notes before the next classroom session. '.repeat(4),
        isPinned: true, pinnedAt: timestamp, createdAt: timestamp, updatedAt: timestamp,
      }])) });
      return route.fulfill({ json: success(paged([])) });
    }
    if (request.method() === 'DELETE' && path.endsWith('/members/student-1')) {
      if (failRemoval) {
        failRemoval = false;
        return route.fulfill({ status: 403, json: { message: 'Server refused removal.' } });
      }
      removed = true;
    }
    if (request.method() === 'POST' && path.endsWith('/archive')) classroom.status = 'ARCHIVED';
    if (request.method() === 'POST' && path.endsWith('/unarchive')) {
      if (options.failUnarchive) {
        options.failUnarchive = false;
        return route.fulfill({ status: 403, json: { message: 'Server refused unarchive.' } });
      }
      classroom.status = 'ACTIVE';
    }
    if (request.method() === 'DELETE' && path === '/api/v1/classrooms/class-parity' && options.failDelete) {
      return route.fulfill({ status: 409, json: { message: 'Archive this classroom to preserve related classroom data' } });
    }
    return route.fulfill({ status: 204 });
  });
  return calls;
}

test('overview class code can be copied with failure feedback and retry even when archived', async ({ page }) => {
  await installClassroom(page, false, { archived: true });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (text: string) => {
        if (sessionStorage.getItem('clipboard-fail') === 'yes') throw new Error('Clipboard unavailable');
        sessionStorage.setItem('copied-class-code', text);
      },
    } });
  });
  await signIn(page, 'teacher');
  await page.goto(`${base}/teacher/classrooms/class-parity`);
  const card = page.locator('.classroom-detail-rail .classroom-glass-card')
    .filter({ has: page.getByText('Class Code for Students', { exact: true }) });
  const copy = card.getByRole('button', { name: 'Copy class code to clipboard', exact: true });
  await expect(copy).toBeEnabled();
  await page.evaluate(() => sessionStorage.setItem('clipboard-fail', 'yes'));
  await copy.click();
  await expect(card.getByRole('alert')).toContainText('Could not copy');
  await expect(card.getByRole('status')).toHaveCount(0);
  await page.evaluate(() => sessionStorage.removeItem('clipboard-fail'));
  await copy.click();
  await expect(card.getByRole('status')).toHaveText('Class code copied.');
  expect(await page.evaluate(() => sessionStorage.getItem('copied-class-code'))).toBe('SECRET77');
  await expect(card.getByRole('alert')).toHaveCount(0);
});

for (const failDelete of [false, true]) {
  test(`teacher classroom deletion requires confirmation and ${failDelete ? 'preserves retained data on refusal' : 'returns to the list on success'}`, async ({ page }) => {
    const calls = await installClassroom(page, false, { failDelete });
    await signIn(page, 'teacher');
    await page.goto(`${base}/teacher/classrooms/class-parity?tab=settings`);
    const settings = page.getByRole('dialog', { name: 'Classroom Settings' });
    const remove = settings.getByRole('button', { name: 'Delete classroom', exact: true });
    await expect(remove).toBeVisible();
    await remove.click();
    const dialog = page.getByRole('dialog', { name: 'Permanently Delete Classroom?' });
    await expect(dialog).toContainText('Permanently Delete Classroom?');
    expect(calls.some(call => call === 'DELETE /api/v1/classrooms/class-parity')).toBe(false);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(calls.some(call => call === 'DELETE /api/v1/classrooms/class-parity')).toBe(false);
    await remove.click();
    await dialog.getByRole('button', { name: 'Delete Classroom', exact: true }).click();
    if (failDelete) {
      await expect(dialog.getByRole('alert')).toContainText('Archive this classroom');
      await expect(page).toHaveURL(/class-parity/);
    } else {
      await expect(page).toHaveURL(`${base}/teacher/classrooms`);
    }
    expect(calls.filter(call => call === 'DELETE /api/v1/classrooms/class-parity')).toHaveLength(1);
  });
}

test('classroom action labels keep readable contrast on light cards and dialogs', async ({ page }) => {
  await installClassroom(page, false, { archived: true });
  await signIn(page, 'teacher');
  await page.goto(`${base}/teacher/classrooms/class-parity`);
  await expect(page.locator('.classroom-summary-card')).toBeVisible();
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    const result = await new AxeBuilder({ page }).include('.classroom-workspace button')
      .withRules(['color-contrast']).analyze();
    expect(result.violations).toEqual([]);
  }
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Classroom Settings' });
  const unarchive = settings.getByRole('button', { name: 'Unarchive classroom', exact: true });
  await expect(unarchive).toBeEnabled();
  await unarchive.hover();
  const hovered = await new AxeBuilder({ page }).include('[role="dialog"] button')
    .withRules(['color-contrast']).analyze();
  expect(hovered.violations).toEqual([]);
  await unarchive.click();
  const confirm = page.getByRole('dialog', { name: 'Unarchive Classroom?' });
  await expect(confirm).toBeVisible();
  const dialog = await new AxeBuilder({ page }).include('[role="dialog"] button')
    .withRules(['color-contrast']).analyze();
  expect(dialog.violations).toEqual([]);
  await page.screenshot({ path: '/tmp/algolearner-classroom-button-contrast.png' });
});

for (const role of ['teacher', 'admin']) {
  test(`${role} can unarchive from classroom ${role === 'admin' ? 'header' : 'settings'} after confirmation`, async ({ page }) => {
    const calls = await installClassroom(page, false, { archived: role === 'admin' });
    await signIn(page, role);
    if (role === 'teacher') {
      await page.goto(`${base}/${role}/classrooms/class-parity`);
      await page.getByRole('button', { name: 'Archive', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Archive Classroom', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Unarchive', exact: true })).toBeVisible();
    }
    await page.goto(`${base}/${role}/classrooms/class-parity${role === 'teacher' ? '?tab=settings' : ''}`);
    const actions = role === 'admin' ? page : page.getByRole('dialog', { name: 'Classroom Settings' });
    const unarchive = actions.getByRole('button', { name: role === 'admin' ? 'Unarchive' : 'Unarchive classroom', exact: true });
    const archive = actions.getByRole('button', { name: role === 'admin' ? 'Archive' : 'Archive classroom', exact: true });
    await expect(unarchive).toBeVisible();
    await unarchive.click();
    const dialog = page.getByRole('dialog', { name: 'Unarchive Classroom?' });
    await expect(dialog).toContainText('Unarchive Classroom?');
    expect(calls.some(call => call.endsWith('/unarchive'))).toBe(false);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(calls.some(call => call.endsWith('/unarchive'))).toBe(false);
    await unarchive.click();
    await dialog.getByRole('button', { name: 'Unarchive Classroom', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(archive).toBeVisible();
    expect(calls.filter(call => call === 'POST /api/v1/classrooms/class-parity/unarchive')).toHaveLength(1);
    await page.reload();
    if (role === 'teacher') await page.getByRole('button', { name: /Settings/i }).click();
    await expect(archive).toBeVisible();
  });
}

test('unarchive failure keeps the classroom archived and allows retry', async ({ page }) => {
  await installClassroom(page, false, { archived: true, failUnarchive: true });
  await signIn(page, 'teacher');
  await page.goto(`${base}/teacher/classrooms/class-parity`);
  await page.getByRole('button', { name: 'Unarchive', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Unarchive Classroom', exact: true }).click();
  await expect(dialog).toContainText('Server refused unarchive.');
  await expect(page.getByRole('button', { name: 'Unarchive', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Unarchive Classroom', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Archive', exact: true })).toBeVisible();
});

test('student cannot unarchive a classroom', async ({ page }) => {
  await installClassroom(page, false, { archived: true });
  await signIn(page, 'student');
  await page.goto(`${base}/student/classrooms/class-parity`);
  await expect(page.getByRole('heading', { name: 'Graph Algorithms', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /unarchive/i })).toHaveCount(0);
});

test('prototype keeps the shared classroom cards, summary and profile links', async ({ page }) => {
  const origin = process.env.PLAYWRIGHT_DEMO_BASE_URL || 'http://127.0.0.1:3100';
  await signIn(page, 'teacher', origin);
  await page.goto(`${origin}/teacher/classrooms`);
  const cards = page.locator('.classroom-card');
  await expect(cards.first()).toBeVisible();
  await cards.first().getByRole('link', { name: 'Open Classroom', exact: true }).click();
  await expect(page.locator('.classroom-summary-card')).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Classroom sections' });
  await nav.getByRole('link', { name: /Members & Access/i }).click();
  await expect(page.getByRole('list', { name: 'Classroom members' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^View profile of / }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Classroom Settings' });
  await expect(settings).toBeVisible();
  await expect(settings.getByRole('heading', { name: 'Edit classroom', exact: true })).toBeVisible();
  await expect(settings.getByRole('heading', { name: 'Class access', exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Class Code & Security', exact: true })).toHaveCount(0);
  const classroomUrl = new URL(page.url());
  await page.goto(`${classroomUrl.origin}${classroomUrl.pathname}?tab=code`);
  await expect(settings).toBeVisible();
  await expect(settings.getByRole('heading', { name: 'Class access', exact: true })).toBeVisible();
  await settings.getByRole('button', { name: /Close/i }).click();
  await nav.getByRole('link', { name: 'Overview & Modules', exact: true }).click();
  await expect(nav.getByRole('link', { name: 'Overview & Modules', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.screenshot({ path: test.info().outputPath('demo-classroom.png'), fullPage: true });
});

test('backend uses shared cards and roster, and keeps failed removals in confirmation', async ({ page }) => {
  const calls = await installClassroom(page, true);
  await signIn(page, 'teacher');
  await page.goto(`${base}/teacher/classrooms`);
  await expect(page.locator('.classroom-card')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Classrooms & Teaching Spaces' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('backend-classroom-list.png'), fullPage: true });
  await page.getByRole('link', { name: 'Open Classroom', exact: true }).click();
  await expect(page.locator('.classroom-summary-card')).toContainText('Graph Algorithms');
  await expect(page.getByRole('heading', { name: 'Teaching & Evaluation Hub' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Announcements Noticeboard' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Classroom sections' }).getByRole('link', { name: /Members & Access/i }).click();
  const roster = page.getByRole('list', { name: 'Classroom members' });
  await expect(roster).toContainText('student1@example.test');
  await expect(page.getByRole('textbox', { name: 'Filter students by name or email' })).toBeVisible();
  await expect(page.getByRole('button', { name: /All Records/ })).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('backend-classroom-members.png'), fullPage: true });
  await page.getByRole('button', { name: 'Remove student student1', exact: true }).click();
  expect(calls.some(call => call.startsWith('DELETE'))).toBe(false);
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Remove Student', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Server refused removal.');
  await expect(roster).toContainText('student1');
  await dialog.getByRole('button', { name: 'Remove Student', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'No students found' })).toBeVisible();
  expect(calls.filter(call => call.startsWith('DELETE'))).toHaveLength(2);
});

test('student shares the summary while teacher-only data and controls remain hidden', async ({ page }) => {
  const calls = await installClassroom(page);
  await signIn(page, 'student');
  await page.goto(`${base}/student/classrooms/class-parity?tab=members`);
  await expect(page.locator('.classroom-summary-card')).toContainText('Graph Algorithms');
  await expect(page.getByText('SECRET77', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Classroom sections' }).getByRole('link', { name: /Members|Settings|Class Code/i })).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Classroom members' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Instructor Announcements' })).toBeVisible();
  expect(calls.some(call => /\/(members|join-requests|invitations)$/.test(call))).toBe(false);
  await page.getByRole('button', { name: 'Leave Classroom', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(calls.some(call => call.endsWith('/leave'))).toBe(false);
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: test.info().outputPath('student-classroom-mobile.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: /Instructor notice with a long title/ }).click();
  await expect(page).toHaveURL(/tab=announcements.*announcementId=notice-1/);
});

test('admin audits enrollment records without teacher enrollment mutations', async ({ page }) => {
  const calls = await installClassroom(page);
  await signIn(page, 'admin');
  await page.goto(`${base}/admin/classrooms/class-parity`);
  await expect(page.locator('.classroom-summary-card')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Classroom Policy & Access Overview' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Classroom sections' });
  await nav.getByRole('link', { name: 'Members Audit', exact: true }).click();
  await expect(page.getByText('Read-only Enrollment Audit', { exact: true })).toBeVisible();
  const records = page.getByRole('region', { name: 'Enrollment records table' }).getByRole('table');
  const student = records.getByRole('row').filter({ has: page.getByRole('link', { name: 'student1', exact: true }) });
  await expect(student.getByRole('link', { name: 'student1', exact: true })).toHaveAttribute('href', '/u/student1');
  await expect(student.getByRole('cell', { name: 'student1@example.test', exact: true })).toBeVisible();
  await expect(student.getByRole('cell', { name: 'ACTIVE', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Remove student|Direct Add|Send Invitation/i })).toHaveCount(0);
  await expect(records.getByRole('button')).toHaveCount(0);
  await page.goto(`${base}/admin/classrooms/class-parity?tab=settings`);
  await expect(page).toHaveURL(`${base}/admin/classrooms/class-parity`);
  await expect(page.getByRole('heading', { name: 'Classroom Policy & Access Overview' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Security & Access Settings' })).toHaveCount(0);
  await expect(page.locator('.class-access-form')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Regenerate', exact: true })).toHaveCount(0);
  await expect(page.getByRole('radiogroup', { name: 'Enrollment Mode', exact: true })).toHaveCount(0);
  expect(calls.filter(call => !call.startsWith('GET'))).toHaveLength(0);
});

test('teacher settings includes classroom information and enrollment controls with legacy links', async ({ page }) => {
  const calls = await installClassroom(page);
  await signIn(page, 'teacher');
  const nav = page.getByRole('navigation', { name: 'Classroom sections' });
  const settings = page.getByRole('dialog', { name: 'Classroom Settings' });
  for (const tab of ['settings', 'code', 'security']) {
    await page.goto(`${base}/teacher/classrooms/class-parity?tab=${tab}`);
    await expect(settings).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Class Code & Security', exact: true })).toHaveCount(0);
    await expect(settings.getByRole('heading', { name: 'Edit classroom', exact: true })).toBeVisible();
    await expect(settings.getByRole('heading', { name: 'Class access', exact: true })).toBeVisible();
    await expect(settings.getByRole('radiogroup', { name: 'Enrollment Mode', exact: true })).toBeVisible();
  }
  await settings.getByRole('button', { name: 'Regenerate', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: 'Regenerate Class Code?' });
  await expect(confirmation).toContainText('Regenerate Class Code?');
  expect(calls.some(call => call.endsWith('/regenerate'))).toBe(false);
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(confirmation).toBeHidden();
  await settings.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect.poll(() => calls.filter(call => call === 'PATCH /api/v1/classrooms/class-parity/join-configuration').length).toBe(1);
  await settings.getByRole('button', { name: /Close/i }).click();
  await nav.getByRole('link', { name: 'Overview & Modules', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Class access', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(settings).toBeVisible();
  await expect(settings.getByRole('heading', { name: 'Class access', exact: true })).toBeVisible();
});

test('class access keeps the dark code strip and saves the compact enrollment controls', async ({ page }) => {
  await installClassroom(page);
  await page.addInitScript(() => {
    localStorage.setItem('algolearner_token', 'fixture-teacher');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (value: string) => sessionStorage.setItem('copied-access-code', value),
    } });
  });
  const payloads: unknown[] = [];
  page.on('request', request => {
    if (request.method() === 'PATCH' && request.url().endsWith('/class-parity/join-configuration')) {
      payloads.push(request.postDataJSON());
    }
  });
  await page.goto(`${base}/teacher/classrooms/class-parity?tab=settings`);
  const panel = page.getByRole('region', { name: 'Class access', exact: true });
  await expect(panel).toBeVisible();
  await expect(panel.locator('.class-access-code')).toHaveCSS('background-color', 'rgb(17, 18, 21)');
  await expect(panel).toHaveCSS('box-shadow', 'none');
  await panel.getByRole('button', { name: 'Copy code to clipboard' }).click();
  expect(await page.evaluate(() => sessionStorage.getItem('copied-access-code'))).toBe('SECRET77');

  await panel.getByRole('radio', { name: 'Auto join', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(panel.getByRole('radio', { name: 'Require approval', exact: true })).toBeChecked();
  await panel.getByRole('switch', { name: 'Lock class code', exact: true }).check();
  await panel.getByRole('switch', { name: 'Accept new students', exact: true }).uncheck();
  await panel.getByLabel('Expires on', { exact: true }).fill('2027-01-05');
  await expect(panel.getByRole('list', { name: 'Current access status' })).toHaveText('Joining openCode activeNo expiry');
  await panel.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect.poll(() => payloads.length).toBe(1);
  expect(payloads[0]).toEqual({ joinMode: 'REQUIRE_APPROVAL', codeLocked: true, joiningOpen: false, codeExpiresAt: '2027-01-05T16:59:59.000Z' });

  for (const width of [1440, 768, 320, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect(panel.getByRole('button', { name: 'Save changes', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    if (width === 1440 || width === 390) await panel.screenshot({ path: `/tmp/algolearner-class-access-${width}.png` });
  }
  const accessibility = await new AxeBuilder({ page }).include('.class-access-panel').analyze();
  expect(accessibility.violations).toEqual([]);
});

test('archived class access is read-only and retains the copy action', async ({ page }) => {
  await installClassroom(page, false, { archived: true });
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
  await page.goto(`${base}/teacher/classrooms/class-parity?tab=settings`);
  const panel = page.getByRole('region', { name: 'Class access', exact: true });
  await expect(panel.getByRole('button', { name: 'Copy code to clipboard' })).toBeEnabled();
  await expect(panel.getByRole('button', { name: 'Regenerate', exact: true })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Save changes', exact: true })).toBeDisabled();
  await expect(panel.getByRole('radio', { name: 'Auto join', exact: true })).toBeDisabled();
  await expect(panel.getByRole('switch', { name: 'Lock class code', exact: true })).toBeDisabled();
});
