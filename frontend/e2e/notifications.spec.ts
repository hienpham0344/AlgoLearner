import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { installBackendFixture } from './backendFixture';

const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3101';
const time = '2026-11-29T00:00:00Z';
const paged = (items: unknown[]) => ({ items, pagination: { page: 0, size: 20, totalElements: items.length, totalPages: 1, isFirst: true, isLast: true } });

async function notifications(page: Page) {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-student'));
  let items = [
    { id: 'notice-one', title: 'New lesson notes', message: 'Read the updated notes before class.', readAt: null as string | null,
      actionUrl: '/classrooms/class-one/announcements/notice-one' },
    { id: 'notice-two', title: 'Assignment feedback is available', message: 'Your instructor reviewed the assignment.', readAt: time as string | null,
      actionUrl: '/classrooms/class-one/assignments/assignment-one' },
    { id: 'notice-three', title: 'Graph practice is open', message: 'Continue the graph exercises.', readAt: null as string | null,
      actionUrl: '/classrooms/class-one/assignments/assignment-two' },
  ].map(item => ({ ...item, type: 'CLASSROOM_UPDATE', targetType: 'CLASSROOM', targetId: 'class-one', invitationId: null,
    classroomId: 'class-one', classroomName: 'Algorithms', status: 'INFO', expiresAt: null, createdAt: time }));
  let gets = 0;
  let dashboards = 0;
  let classGets = 0;
  page.on('request', request => { if (request.url().includes('/api/v1/dashboards/')) dashboards++; });
  await page.route(url => url.pathname === '/api/v1/classrooms', route => {
    classGets++;
    return route.fulfill({ json: { data: paged([]) } });
  });
  await page.route(url => url.pathname === '/api/v1/notifications', route => {
    gets++;
    return route.fulfill({ json: { data: paged(items) } });
  });
  return {
    get gets() { return gets; }, get dashboards() { return dashboards; }, get classGets() { return classGets; },
    read(id: string) { items = items.map(item => item.id === id ? { ...item, readAt: time } : item); },
  };
}

test('student bell reuses its prefetched feed and read state updates before the request completes', async ({ page }) => {
  const fixture = await notifications(page);
  let release: () => void = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/notifications/notice-one/read', async route => {
    await pending;
    fixture.read('notice-one');
    await route.fulfill({ status: 204 });
  });
  try {
    await page.goto(`${base}/student/classrooms`);
    const row = page.locator('.classroom-notification-item[data-notification-id="notice-one"]');
    await expect(row).toHaveAttribute('data-unread', 'true');
    await expect(page.locator('.classroom-notification-item[data-notification-id="notice-two"]')).toHaveAttribute('data-unread', 'false');
    expect(fixture.gets).toBe(1);
    expect(fixture.dashboards).toBe(0);
    const classGets = fixture.classGets;
    const bell = page.locator('.notification-dropdown > button');
    await bell.click();
    const panel = page.getByRole('dialog', { name: 'Notifications', exact: true });
    const menuRow = panel.locator('[data-notification-id="notice-one"]');
    await expect(menuRow).toBeVisible();
    await expect(panel.locator('[role="status"]')).toHaveCount(0);
    expect(fixture.gets).toBe(1);
    await expect(panel.getByRole('link', { name: /Assignment feedback is available/ })).toHaveAttribute('href', '/student/classrooms/class-one/assignments/assignment-one');
    await panel.screenshot({ path: '/tmp/algolearner-notification-dropdown.png' });
    await panel.getByRole('button', { name: 'Mark New lesson notes as read', exact: true }).click();
    await expect(menuRow).toHaveAttribute('data-unread', 'false');
    await expect(row).toHaveAttribute('data-unread', 'false');
    await expect(bell).toHaveAttribute('aria-label', '1 unread notifications');
    expect(fixture.gets).toBe(1);
    release();
    await expect.poll(() => fixture.gets).toBe(2);
    expect(fixture.classGets).toBe(classGets);
    expect(fixture.dashboards).toBe(0);
    await page.keyboard.press('Escape');
    await expect(bell).toBeFocused();
    await bell.click();
    await expect(panel.locator('[role="status"]')).toHaveCount(0);
    expect(fixture.gets).toBe(2);
    await panel.getByRole('link', { name: /View all notifications/ }).click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(page.locator('.notification-page-row[data-notification-id="notice-one"]')).toHaveAttribute('data-unread', 'false');
    expect(fixture.gets).toBe(2);
  } finally { release(); }
});

test('notification dropdown stays in the viewport with clear read styles at all widths', async ({ page }) => {
  await notifications(page);
  await page.goto(`${base}/student/classrooms`);
  await expect(page.locator('.classroom-notification-item').first()).toBeVisible();
  const bell = page.locator('.notification-dropdown > button');
  await bell.click();
  const panel = page.getByRole('dialog', { name: 'Notifications', exact: true });
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(async () => (await panel.boundingBox())!.x).toBeGreaterThanOrEqual(11);
    const rect = (await panel.boundingBox())!;
    expect(rect.x + rect.width).toBeLessThanOrEqual(width - 11);
    const unread = panel.locator('[data-notification-id="notice-one"]');
    const read = panel.locator('[data-notification-id="notice-two"]');
    expect(await unread.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(await read.evaluate(element => getComputedStyle(element).backgroundColor));
    expect(await unread.locator('strong').evaluate(element => getComputedStyle(element).fontWeight)).not.toBe(await read.locator('strong').evaluate(element => getComputedStyle(element).fontWeight));
    if (width === 390) await panel.screenshot({ path: '/tmp/algolearner-notification-dropdown-mobile.png' });
  }
  expect((await new AxeBuilder({ page }).include('.notification-dropdown').analyze()).violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(bell).toBeFocused();
});

test('a failed mark-read rolls back only that item while another read succeeds', async ({ page }) => {
  const fixture = await notifications(page);
  let fail: () => void = () => {};
  let succeed: () => void = () => {};
  const failure = new Promise<void>(resolve => { fail = resolve; });
  const success = new Promise<void>(resolve => { succeed = resolve; });
  await page.route('**/api/v1/notifications/*/read', async route => {
    const first = route.request().url().includes('/notice-one/');
    await (first ? failure : success);
    if (first) await route.fulfill({ status: 500, json: { message: 'Could not update notification.' } });
    else { fixture.read('notice-three'); await route.fulfill({ status: 204 }); }
  });
  try {
    await page.goto(`${base}/student/classrooms`);
    await expect(page.locator('.classroom-notification-item').first()).toBeVisible();
    await page.locator('.notification-dropdown > button').click();
    const panel = page.getByRole('dialog', { name: 'Notifications', exact: true });
    await panel.getByRole('button', { name: 'Mark New lesson notes as read' }).click();
    await panel.getByRole('button', { name: 'Mark Graph practice is open as read' }).click();
    const first = panel.locator('[data-notification-id="notice-one"]');
    const third = panel.locator('[data-notification-id="notice-three"]');
    await expect(first).toHaveAttribute('data-unread', 'false');
    await expect(third).toHaveAttribute('data-unread', 'false');
    const succeeded = page.waitForResponse(response => response.url().includes('/notice-three/read'));
    succeed();
    await succeeded;
    fail();
    await expect(first).toHaveAttribute('data-unread', 'true');
    await expect(third).toHaveAttribute('data-unread', 'false');
    await expect(page.locator('.classroom-notification-item[data-notification-id="notice-one"]')).toHaveAttribute('data-unread', 'true');
    await expect(page.locator('.classroom-notification-item[data-notification-id="notice-three"]')).toHaveAttribute('data-unread', 'false');
  } finally { fail(); succeed(); }
});

test('teacher notifications use the unified notifications feed and support individual and mark-all read', async ({ page }) => {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
  let items = [
    {
      id: 'teacher-notice-1',
      title: 'New student submission',
      message: 'Alice submitted Algorithms Homework 1.',
      readAt: null as string | null,
      actionUrl: '/classrooms/class-one/assignments/assignment-one',
    },
    {
      id: 'teacher-notice-2',
      title: 'Essay pending review',
      message: 'Bob submitted an essay awaiting grading.',
      readAt: null as string | null,
      actionUrl: '/classrooms/class-one/assignments/assignment-two',
    },
    {
      id: 'teacher-notice-3',
      title: 'Course review approved',
      message: 'Your public course contribution is published.',
      readAt: null as string | null,
      actionUrl: '/courses/course-one',
    },
  ].map(item => ({
    ...item,
    type: 'CLASSROOM_UPDATE',
    targetType: 'CLASSROOM',
    targetId: 'class-one',
    invitationId: null,
    classroomId: 'class-one',
    classroomName: 'Algorithms',
    status: 'INFO',
    expiresAt: null,
    createdAt: time,
  }));

  let feeds = 0;
  let teacherDashboardCalls = 0;
  let singleReads = 0;
  let markAllCalls = 0;

  page.on('request', request => {
    if (request.url().includes('/api/v1/dashboards/teacher')) teacherDashboardCalls++;
  });
  await page.route(url => url.pathname === '/api/v1/classrooms', route => route.fulfill({ json: { data: paged([]) } }));
  await page.route(url => url.pathname === '/api/v1/notifications', route => {
    feeds++;
    return route.fulfill({ json: { data: paged(items) } });
  });
  await page.route('**/api/v1/notifications/*/read', async route => {
    singleReads++;
    const match = route.request().url().match(/\/notifications\/([^/]+)\/read/);
    const targetId = match?.[1];
    if (targetId) {
      items = items.map(item => (item.id === targetId ? { ...item, readAt: time } : item));
    }
    await route.fulfill({ status: 204 });
  });
  await page.route('**/api/v1/notifications/read-all', async route => {
    markAllCalls++;
    const updatedCount = items.filter(item => item.readAt === null).length;
    items = items.map(item => ({ ...item, readAt: item.readAt ?? time }));
    await route.fulfill({ json: { success: true, data: { updatedCount } } });
  });

  await page.goto(`${base}/teacher/classrooms`);
  await expect.poll(() => feeds).toBe(1);
  expect(teacherDashboardCalls).toBe(0);

  const bell = page.locator('.notification-dropdown > button');
  await expect(bell).toHaveAttribute('aria-label', '3 unread notifications');
  await bell.click();

  const panel = page.getByRole('dialog', { name: 'Notifications', exact: true });
  await expect(panel.getByRole('link', { name: /New student submission/ })).toHaveAttribute(
    'href',
    '/teacher/classrooms/class-one/assignments/assignment-one',
  );
  const markAllDropdownBtn = panel.getByRole('button', { name: 'Mark all as read', exact: true });
  await expect(markAllDropdownBtn).toBeEnabled();

  await panel.getByRole('button', { name: 'Mark New student submission as read', exact: true }).click();
  await expect(panel.locator('[data-notification-id="teacher-notice-1"]')).toHaveAttribute('data-unread', 'false');
  await expect.poll(() => singleReads).toBe(1);
  await expect(bell).toHaveAttribute('aria-label', '2 unread notifications');

  await markAllDropdownBtn.click();
  await expect(panel.locator('[data-notification-id="teacher-notice-2"]')).toHaveAttribute('data-unread', 'false');
  await expect(panel.locator('[data-notification-id="teacher-notice-3"]')).toHaveAttribute('data-unread', 'false');
  await expect.poll(() => markAllCalls).toBe(1);
  await expect(markAllDropdownBtn).toBeDisabled();
  await expect(bell).toHaveAttribute('aria-label', 'Notifications');

  await panel.getByRole('link', { name: /View all notifications/ }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.locator('.notification-page-row[data-notification-id="teacher-notice-2"]')).toHaveAttribute('data-unread', 'false');
  await expect(page.getByRole('button', { name: 'Mark all as read', exact: true })).toBeDisabled();
  expect(teacherDashboardCalls).toBe(0);
});

test('student notifications paginate the complete feed and reuse the previous page cache', async ({ page }) => {
  await notifications(page);
  const pages: number[] = [];
  const items = Array.from({ length: 21 }, (_, index) => ({ id: `paged-${index}`, title: `Class update ${index + 1}`,
    message: '', readAt: null, createdAt: time, actionUrl: '/classrooms/class-one', status: 'INFO' }));
  await page.route(url => url.pathname === '/api/v1/notifications', route => {
    const current = Number(new URL(route.request().url()).searchParams.get('page'));
    pages.push(current);
    return route.fulfill({ json: { data: { items: items.slice(current * 20, current * 20 + 20),
      pagination: { page: current, size: 20, totalElements: 21, totalPages: 2, isFirst: current === 0, isLast: current === 1 } } } });
  });
  await page.goto(`${base}/notifications`);
  const pagination = page.getByRole('navigation', { name: 'Notification pages' });
  await expect(page.getByRole('link', { name: /Class update 1$/ })).toBeVisible();
  await pagination.getByRole('button', { name: 'Next notification page', exact: true }).click();
  await expect(page.getByRole('link', { name: /Class update 21$/ })).toBeVisible();
  await expect(pagination).toContainText('Page 2 of 2');
  await pagination.getByRole('button', { name: 'Previous notification page', exact: true }).click();
  await expect(page.getByRole('link', { name: /Class update 1$/ })).toBeVisible();
  expect(pages).toEqual([0, 1]);
});
