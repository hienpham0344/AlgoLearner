import { randomUUID } from 'node:crypto';
import { expect, test as base, type APIResponse, type Page, type Response } from '@playwright/test';
import type { AuthResponseData } from '../src/features/auth/types';
import {
  adminLogin, adminTotpSecret, rememberAdminTotpSecret, totp, totpStep, unusedAdminTotp,
} from './helpers/liveAdminAuth';
import {
  attachBackendAndErrorMonitor, buildQaIdentifier, loadLiveQaEnv, registerAndVerifyUser,
  recordCreatedQaEntity as appendCreatedQaEntity, type CreatedQaEntityRecord, type LiveQaEnv,
} from './helpers/liveStackHelper';

const API = '/api/v1';
const AUTH = `${API}/auth`;
const MFA = `${AUTH}/admin/mfa`;
const ADMIN = `${API}/admin`;
const PROBLEMS = `${API}/problems`;
const CLASSROOMS = `${API}/classrooms`;
const PROFILE = `${API}/users/me/profile`;
const NOTIFICATIONS = `${API}/notifications`;
const AUDIT = `${ADMIN}/audit-logs`;
const UPLOAD_POLICY = `${ADMIN}/settings/upload-policy`;
const LOGIN_URL = /\/login(?:[?#].*)?$/;
const WAIT = 25_000;
const MIB = 1024 * 1024;
const STATEMENT = 'Read two integers from standard input and print their sum.';
const SOLUTION = 'import sys; print(sum(map(int, sys.stdin.read().split())))';
const INPUT = '19 23\n';
const CASES = [
  { input: '2 3\n', expectedOutput: '5\n', sample: true, allowDetails: true },
  { input: '-10 24\n', expectedOutput: '14\n', sample: false, allowDetails: false },
];

type HttpResponse = APIResponse | Response;
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH';
type Actor = { page: Page; username: string };
type Items<T> = { items: T[]; pagination: { totalElements: number; isLast: boolean } };
type CatalogItem = { id: string; title: string; status: string };
type Contribution = { status: string; publicationStatus: string; content: { title: string } };
type Classmate = { username: string; publicProfile: boolean; bio: string | null };
type OfficialSubmission = { jobId: string; submissionId: string; status: string };
type JudgeResult = { verdict: string; cases: { input: string | null; actualOutput: string | null }[] };
type Notification = { id: string; title: string; targetId: string | null; readAt: string | null };
type UploadPolicy = {
  maxUploadBytes: number;
  allowedKinds: string[];
  allowedMimeTypes: string[];
  updatedBy: string | null;
  updatedAt: string | null;
  reason: string | null;
};

const test = base.extend<{
  qaPage: () => Promise<Page>;
  qaAdmin: Actor;
  qaEnv: LiveQaEnv;
}, { adminSession: AuthResponseData }>({
  qaEnv: async ({}, use) => {
    await use(loadLiveQaEnv());
  },
  qaPage: async ({ browser, qaEnv }, use) => {
    const pages: { page: Page; monitor: ReturnType<typeof attachBackendAndErrorMonitor> }[] = [];
    try {
      await use(async () => {
        const page = await browser.newPage({ baseURL: qaEnv.frontendBaseUrl, viewport: { width: 1440, height: 900 } });
        pages.push({ page, monitor: attachBackendAndErrorMonitor(page) });
        return page;
      });
    } finally {
      for (const { page, monitor } of pages) {
        try {
          expect.soft(() => monitor.assertNoServerOrPageErrors()).not.toThrow();
        } finally {
          monitor.detach();
          await page.close();
        }
      }
    }
  },
  adminSession: [async ({ playwright }, use) => {
    const request = await playwright.request.newContext();
    try {
      await use(await adminLogin(request, loadLiveQaEnv()));
    } finally {
      await request.dispose();
    }
  }, { scope: 'worker' }],
  qaAdmin: async ({ qaPage, adminSession }, use) => {
    expect(adminSession.user.role).toBe('ADMIN');
    const page = await qaPage();
    await page.goto('/login');
    await page.evaluate(({ token, user }) => {
      localStorage.setItem('algolearner_token', token);
      localStorage.setItem('algolearner_user', JSON.stringify(user));
    }, adminSession);
    await use({ page, username: adminSession.user.username });
  },
});

test.use({ trace: 'off', screenshot: 'off' });

function expectBackend(response: HttpResponse, status?: number): void {
  expect(response.headers()['x-algolearner-source'], response.url()).toBe('backend');
  expect(response.status(), response.url()).toBeLessThan(500);
  if (status !== undefined) expect(response.status(), response.url()).toBe(status);
}

async function data<T>(response: HttpResponse, status = 200): Promise<T> {
  expectBackend(response, status);
  const body = await response.json() as { success: boolean; data: T };
  expect(body.success, response.url()).toBe(true);
  return body.data;
}

function waitForApi(page: Page, path: string, method: Method, query?: Record<string, string>) {
  return page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === path && response.request().method() === method
      && Object.entries(query ?? {}).every(([key, value]) => url.searchParams.get(key) === value);
  }, { timeout: WAIT });
}

async function uiResponse(
  page: Page, path: string, method: Method, action: () => Promise<unknown>, query?: Record<string, string>,
) {
  const [response] = await Promise.all([waitForApi(page, path, method, query), action()]);
  return response;
}

async function request(actor: Actor, path: string, method: Method = 'GET', body?: unknown) {
  const { page } = actor;
  const token = await page.evaluate(() => localStorage.getItem('algolearner_token'));
  if (!token) throw new Error(`No authenticated session for ${method} ${path}`);
  return page.request.fetch(path, { method, data: body, headers: { Authorization: `Bearer ${token}` } });
}

async function register(page: Page, role: 'STUDENT' | 'TEACHER', tag: string): Promise<Actor> {
  const user = await registerAndVerifyUser(page, { role, tag });
  expect(Boolean(user.accessToken)).toBe(true);
  return { page, username: user.username };
}

function recordDependent(id: string, tag: string, parentId: string) {
  appendCreatedQaEntity({ entityType: 'other', identifier: buildQaIdentifier(tag), id, tag, extra: { parentId } });
}

async function createNamed(
  response: HttpResponse, entityType: CreatedQaEntityRecord['entityType'], identifier: string,
) {
  const created = await data<{ id: string }>(response, 201);
  appendCreatedQaEntity({ entityType, identifier, id: created.id });
  return created;
}

async function checkCourseRedirect(page: Page, role: 'student' | 'teacher' | 'admin') {
  await page.goto('/courses');
  await expect(page).toHaveURL(new RegExp(`/${role}/courses(?:[?#].*)?$`));
}

async function checkNotifications(actor: Actor, requiredTargetId?: string) {
  const { page } = actor;
  await page.goto('/dashboard');
  const bell = page.getByRole('banner').getByRole('button', { name: /^(?:(?:\d+ )?unread )?notifications$/i });
  await expect(bell).toBeVisible({ timeout: WAIT });
  await bell.click();
  const dropdown = page.getByRole('dialog', { name: 'Notifications' });
  await expect(dropdown).toBeVisible();
  const response = await uiResponse(page, NOTIFICATIONS, 'GET', () =>
    dropdown.getByRole('link', { name: 'View all notifications' }).click());
  const feed = await data<Items<Notification>>(response);
  await expect(page).toHaveURL(/\/notifications(?:[?#].*)?$/);
  const inbox = page.getByRole('region', { name: 'All notifications' });
  await expect(inbox).toBeVisible();

  const unread = feed.items.find(item => item.readAt === null
    && (requiredTargetId === undefined || item.targetId === requiredTargetId));
  if (requiredTargetId !== undefined) {
    expect(unread, 'QA classroom or moderation action must produce an unread notification').toBeDefined();
  }
  if (unread) {
    if (requiredTargetId !== undefined) recordDependent(unread.id, 'notification', requiredTargetId);
    const row = inbox.locator(`[data-notification-id="${unread.id}"]`);
    expectBackend(await uiResponse(page, `${NOTIFICATIONS}/${unread.id}/read`, 'PATCH',
      () => row.getByRole('button', { name: `Mark as read: ${unread.title}`, exact: true }).click()), 204);
    await expect(row).toHaveAttribute('data-unread', 'false');
    const persisted = await data<Items<Notification>>(await request(actor, NOTIFICATIONS));
    expect(persisted.items.find(item => item.id === unread.id)?.readAt).toEqual(expect.any(String));
  } else {
    // A freshly seeded Admin may have an empty inbox. Exercise the supported idempotent read operation.
    const count = await data<{ count: number }>(await request(actor, `${NOTIFICATIONS}/unread-count`));
    if (count.count > 0) {
      expectBackend(await uiResponse(page, `${NOTIFICATIONS}/read-all`, 'POST',
        () => page.getByRole('button', { name: 'Mark all as read' }).click()), 200);
    } else {
      await expect(page.getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
      expect(await data(await request(actor, `${NOTIFICATIONS}/read-all`, 'POST'))).toMatchObject({ updatedCount: 0 });
    }
    expect(await data(await request(actor, `${NOTIFICATIONS}/unread-count`))).toMatchObject({ count: 0 });
  }
}

test('register aligns password inputs at desktop width and redirects guests from courses', async ({ qaPage }) => {
  const page = await qaPage();
  await page.goto('/register');
  const password = page.locator('#reg-password');
  const confirmation = page.locator('#reg-confirm-password');
  await expect(password).toBeVisible();
  await expect(confirmation).toBeVisible();
  const [pwBox, confirmBox] = await Promise.all([password.boundingBox(), confirmation.boundingBox()]);
  if (!pwBox || !confirmBox) throw new Error('Registration password input bounds are unavailable');
  expect(Math.abs(pwBox.y - confirmBox.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(pwBox.height - confirmBox.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(pwBox.height - 44)).toBeLessThanOrEqual(1);

  await page.goto('/courses');
  await expect(page).toHaveURL(LOGIN_URL);
  expectBackend(await page.request.get(`${API}/courses`), 401);
});

test('UC-PUB-10 proposal approval, role redirects, normalized catalog search and custom RUN', async ({ qaPage, qaAdmin }) => {
  test.setTimeout(180_000);
  const teacher = await register(await qaPage(), 'TEACHER', 'proposal');
  const student = await register(await qaPage(), 'STUDENT', 'public_run');
  await checkCourseRedirect(teacher.page, 'teacher');
  await checkCourseRedirect(student.page, 'student');
  await checkCourseRedirect(qaAdmin.page, 'admin');

  const hiddenTitle = buildQaIdentifier('hidden_prefix');
  const hiddenId = await data<string>(await request(qaAdmin, `${ADMIN}/problems`, 'POST', {
    title: hiddenTitle, statement: STATEMENT, testCases: CASES, difficulty: 'EASY',
    languages: ['PYTHON'], feedback: 'FULL_DETAILS', tags: ['e2e_qa'],
    limits: { compileSeconds: 5, runtimeMillis: 2000, outputBytes: 16384, memoryLimitMb: 256 },
  }), 201);
  appendCreatedQaEntity({ entityType: 'problem', identifier: hiddenTitle, id: hiddenId });
  expectBackend(await request(qaAdmin, `${ADMIN}/problems/${hiddenId}/publication?status=PUBLISHED`, 'PUT'), 200);

  const title = `Two Sum — Tìm Hai Phần Tử Có Tổng Bằng Target [${buildQaIdentifier('prop')}]`;
  const teacherPage = teacher.page;
  await teacherPage.goto('/teacher/problems');
  await teacherPage.getByRole('main').locator('header').getByRole('link', { name: 'Propose problem', exact: true }).click();
  await expect(teacherPage).toHaveURL(/\/teacher\/problems\/new$/);
  await teacherPage.getByRole('textbox', { name: 'Title', exact: true }).fill(title);
  await teacherPage.getByRole('textbox', { name: 'Problem Statement', exact: true }).fill(STATEMENT);
  for (const [index, testCase] of CASES.entries()) {
    const group = teacherPage.getByRole('group', { name: index === 0 ? 'Sample 1' : 'Hidden 1', exact: true });
    await group.getByRole('textbox', { name: 'Input', exact: true }).fill(testCase.input);
    await group.getByRole('textbox', { name: 'Expected output', exact: true }).fill(testCase.expectedOutput);
  }
  const proposalId = await data<string>(await uiResponse(teacherPage, PROBLEMS, 'POST',
    () => teacherPage.getByRole('button', { name: 'Save draft' }).click()), 201);
  appendCreatedQaEntity({ entityType: 'problem', identifier: title, id: proposalId, username: teacher.username });
  await expect(teacherPage).toHaveURL(new RegExp(`/teacher/problems/${proposalId}/edit$`));
  const contribution = `${PROBLEMS}/${proposalId}/contribution`;
  expect(await data<Contribution>(await request(teacher, contribution))).toMatchObject({ status: 'DRAFT', content: { title } });
  expectBackend(await uiResponse(teacherPage, `${PROBLEMS}/${proposalId}/submit-review`, 'POST',
    () => teacherPage.getByRole('button', { name: 'Submit for review' }).click()), 200);
  await expect(teacherPage).toHaveURL(/\/teacher\/problems$/);
  await expect(teacherPage.getByRole('listitem').filter({ hasText: title }).getByText('Pending review', { exact: true })).toBeVisible();
  expect(await data<Contribution>(await request(teacher, contribution))).toMatchObject({ status: 'PENDING_REVIEW' });

  const adminPage = qaAdmin.page;
  await adminPage.goto('/admin/submissions');
  await adminPage.getByRole('tab', { name: 'Public Problems' }).click();
  await adminPage.getByRole('searchbox', { name: 'Search public problems' }).fill(title);
  await adminPage.getByRole('button')
    .filter({ has: adminPage.getByText(title, { exact: true }) })
    .filter({ has: adminPage.getByText('EASY', { exact: true }) }).click();
  const review = adminPage.getByRole('dialog', { name: title, exact: true });
  await review.getByRole('textbox', { name: 'Review Reason' }).fill('Wave 2 QA verified the Sum of Two Integers proposal.');
  expectBackend(await uiResponse(adminPage, `${ADMIN}/problems/${proposalId}/review`, 'POST',
    () => review.getByRole('button', { name: 'Approve & Publish', exact: true }).click()), 200);
  await expect(review.getByRole('status').filter({ hasText: 'Approved and published' })).toBeVisible();
  expect(await data<Contribution>(await request(teacher, contribution))).toMatchObject({
    status: 'APPROVED', publicationStatus: 'PUBLISHED', content: { title },
  });

  const page = student.page;
  await page.goto('/practice');
  const catalogResponse = await uiResponse(page, PROBLEMS, 'GET', () => page
    .getByRole('navigation', { name: 'Practice source' }).getByRole('button', { name: 'Public catalog' }).click());
  expect(new URL(catalogResponse.url()).searchParams.get('q') ?? '').toBe('');
  const catalog = await data<Items<CatalogItem>>(catalogResponse);
  expect(catalog.items.some(item => item.id === hiddenId || item.title === hiddenTitle)).toBe(false);
  expect(catalog.items).toContainEqual(expect.objectContaining({ id: proposalId, title, status: 'PUBLISHED' }));
  const explicit = await data<Items<CatalogItem>>(await request(student, `${PROBLEMS}?q=${encodeURIComponent(hiddenTitle)}`));
  expect(explicit.items).toContainEqual(expect.objectContaining({ id: hiddenId, title: hiddenTitle, status: 'PUBLISHED' }));

  const q = 'two sum - Tìm hai phần tử';
  const library = page.getByRole('region', { name: 'Public problem library' });
  const results = await data<Items<CatalogItem>>(await uiResponse(page, PROBLEMS, 'GET',
    () => library.getByRole('searchbox', { name: 'Search public problems' }).fill(q), { q }));
  expect(results.items).toContainEqual(expect.objectContaining({ id: proposalId, title }));
  await library.getByRole('button', { name: new RegExp(escapeRegExp(title)) }).click();
  await library.getByRole('region', { name: `Featured problem: ${title}` })
    .getByRole('link', { name: 'Start solving' }).click();
  await expect(page).toHaveURL(new RegExp(`/practice/problems/${proposalId}(?:[?#].*)?$`));
  await enterPython(page);

  const problemApi = `${PROBLEMS}/${proposalId}`;
  const history = `${problemApi}/submissions`;
  const before = await data<Items<OfficialSubmission>>(await request(student, history));
  const console = page.getByRole('region', { name: 'Execution console' });
  await console.getByRole('tab', { name: 'Custom input', exact: true }).click();
  await console.getByRole('textbox', { name: 'Custom input', exact: true }).fill(INPUT);
  const run = await uiResponse(page, `${problemApi}/run`, 'POST',
    () => page.getByRole('button', { name: /^Run code(?: Ctrl\+Enter)?$/ }).click());
  const runId = await data<string>(run);
  recordDependent(runId, 'public_run_job', proposalId);
  expect(run.request().postDataJSON()).toMatchObject({ language: 'PYTHON', source: SOLUTION, customInput: INPUT });
  await expect(console.getByText('Custom input trial run', { exact: true })).toBeVisible({ timeout: 45_000 });
  await expect(console.locator('.practice-io-box').filter({ hasText: 'Your output' }).locator('pre')).toHaveText('42', { timeout: 45_000 });
  const result = await data<JudgeResult>(await request(student, `${problemApi}/jobs/${runId}`));
  expect(result.verdict).toBe('ACCEPTED');
  expect(result.cases).toHaveLength(1);
  expect(result.cases[0]?.input).toBe(INPUT);
  expect(result.cases[0]?.actualOutput?.trim()).toBe('42');
  const afterRun = await data<Items<OfficialSubmission>>(await request(student, history));
  expect(afterRun.pagination.totalElements).toBe(before.pagination.totalElements);
  expect(afterRun.items.some(item => item.jobId === runId)).toBe(false);

  const submitted = await uiResponse(page, history, 'POST',
    () => page.getByRole('button', { name: 'Submit solution', exact: true }).click());
  const jobId = await data<string>(submitted, 201);
  recordDependent(jobId, 'public_submit_job', proposalId);
  expect(submitted.request().postDataJSON()).toMatchObject({ language: 'PYTHON', source: SOLUTION });
  expect(submitted.request().postDataJSON()).not.toHaveProperty('customInput');
  await expect(console.getByRole('status', { name: 'All test cases passed', exact: true })).toBeVisible({ timeout: 45_000 });
  const afterSubmit = await data<Items<OfficialSubmission>>(await request(student, history));
  expect(afterSubmit.pagination.totalElements).toBe(before.pagination.totalElements + 1);
  const submission = afterSubmit.items.find(item => item.jobId === jobId);
  if (!submission?.submissionId) throw new Error('Accepted judge job is missing its official submission');
  recordDependent(submission.submissionId, 'public_submission', proposalId);
  expect(submission.status).toBe('ACCEPTED');

  await checkNotifications(teacher, proposalId);
});

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function enterPython(page: Page) {
  await page.getByRole('button', { name: /Programming language:/ }).click();
  await page.getByRole('option', { name: 'Python 3', exact: true }).click();
  const editor = page.getByRole('region', { name: 'Code editor' }).locator('.monaco-editor');
  await editor.locator('.view-lines').click({ position: { x: 10, y: 10 } });
  await expect(editor.getByRole('textbox', { name: 'Editor content' })).toBeFocused();
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText(SOLUTION);
  await expect(editor.locator('.view-lines')).toHaveText(SOLUTION);
}

async function setProfile(actor: Actor, isPublic: boolean, bio?: string) {
  const { page } = actor;
  await uiResponse(page, PROFILE, 'GET', () => page.goto('/profile'));
  await page.getByRole('tab', { name: 'Privacy', exact: true }).click();
  const switchLabel = page.locator('label[aria-label="Toggle public profile visibility"]');
  const toggle = switchLabel.getByRole('checkbox');
  await expect(toggle).toBeEnabled();
  if (await toggle.isChecked() !== isPublic) {
    expect(await data(await uiResponse(page, `${PROFILE}/privacy`, 'PATCH',
      () => switchLabel.click()))).toMatchObject({ isPublic });
  }
  expect(await data(await request(actor, PROFILE))).toMatchObject({ isPublic });
  if (bio) {
    await page.getByRole('tab', { name: 'Profile', exact: true }).click();
    await page.getByRole('textbox', { name: /Short bio/ }).fill(bio);
    expect(await data(await uiResponse(page, PROFILE, 'PATCH',
      () => page.getByRole('button', { name: 'Save changes', exact: true }).click()))).toMatchObject({ isPublic, shortBio: bio });
  }
}

function containsEmailField(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsEmailField);
  if (typeof value !== 'object' || value === null) return false;
  return Object.entries(value).some(([key, entry]) => key.toLowerCase() === 'email' || containsEmailField(entry));
}

test('classmate privacy, CODE assignment custom RUN and classroom audit link', async ({ qaPage, qaAdmin }) => {
  test.setTimeout(180_000);
  const teacher = await register(await qaPage(), 'TEACHER', 'classmates');
  const studentPublic = await register(await qaPage(), 'STUDENT', 'public_profile');
  const studentPrivate = await register(await qaPage(), 'STUDENT', 'private_profile');
  const privateBio = buildQaIdentifier('private_bio');
  await setProfile(studentPublic, true);
  await setProfile(studentPrivate, false, privateBio);

  const name = buildQaIdentifier('classmates');
  const classroom = await data<{ id: string; classCode: string }>(await request(teacher, CLASSROOMS, 'POST', {
    name, joinMode: 'REQUIRE_APPROVAL',
  }), 201);
  appendCreatedQaEntity({ entityType: 'classroom', identifier: name, id: classroom.id });
  const classroomApi = `${CLASSROOMS}/${classroom.id}`;
  for (const learner of [studentPublic, studentPrivate]) {
    const join = await data<{ outcome: string; classroomId: string; requestId: string }>(
      await request(learner, `${CLASSROOMS}/join`, 'POST', { classCode: classroom.classCode }),
    );
    recordDependent(join.requestId, 'class_join_request', classroom.id);
    expect(join).toMatchObject({ outcome: 'PENDING_APPROVAL', classroomId: classroom.id });
    expectBackend(await request(teacher, `${classroomApi}/join-requests/${join.requestId}/approve`, 'POST'), 204);
  }

  const page = studentPublic.page;
  const classroomUrl = `/student/classrooms/${classroom.id}`;
  const directoryResponse = await uiResponse(page, `${classroomApi}/classmates`, 'GET',
    () => page.goto(`${classroomUrl}?tab=classmates`));
  const directory = await data<Items<Classmate>>(directoryResponse);
  expect(containsEmailField(await directoryResponse.json())).toBe(false);
  expect(directory.items).toEqual(expect.arrayContaining([
    expect.objectContaining({ username: studentPublic.username, publicProfile: true }),
    expect.objectContaining({ username: studentPrivate.username, publicProfile: false, bio: null }),
  ]));
  const panel = page.getByRole('region', { name: 'Enrolled Classmates', exact: true });
  const publicRow = panel.getByRole('listitem').filter({ hasText: `@${studentPublic.username}` });
  const privateRow = panel.getByRole('listitem').filter({ hasText: `@${studentPrivate.username}` });
  await expect(publicRow.getByRole('link', { name: 'View profile', exact: true }))
    .toHaveAttribute('href', `/u/${studentPublic.username}`);
  await expect(privateRow.getByText('Private profile', { exact: true })).toBeVisible();
  await expect(privateRow.getByRole('link', { name: 'View profile', exact: true })).toHaveCount(0);
  await expect(panel).not.toContainText(privateBio);
  await expect(panel).not.toContainText(/[\w.%+-]+@[\w.-]+\.[a-z]{2,}/i);
  await expect(panel.locator('a[href^="mailto:"]')).toHaveCount(0);

  const title = buildQaIdentifier('code_assignment');
  const assignments = `${classroomApi}/assignments`;
  const assignment = await createNamed(await request(teacher, assignments, 'POST', {
    title, type: 'GRADED', maxAttempts: 2, gradePublishMode: 'IMMEDIATE',
    deadline: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  }), 'assignment', title);
  const assignmentApi = `${assignments}/${assignment.id}`;
  const questionTitle = buildQaIdentifier('code_question');
  const question = await createNamed(await request(teacher, `${assignmentApi}/questions`, 'POST', {
    questionType: 'CODE', title: questionTitle, prompt: STATEMENT, points: 10,
    codeLanguage: 'PYTHON', codeTemplate: SOLUTION, testCases: CASES,
  }), 'other', questionTitle);
  expectBackend(await request(teacher, `${assignmentApi}/publish`, 'PATCH'), 200);
  const attempt = await data<{ id: string }>(await request(studentPublic, `${assignmentApi}/attempts`, 'POST'), 201);
  recordDependent(attempt.id, 'assignment_attempt', assignment.id);
  const attemptApi = `${assignmentApi}/attempts/${attempt.id}`;
  const active = await data<{ id: string }>(await uiResponse(page, `${assignmentApi}/attempts/active`, 'GET',
    () => page.goto(`${classroomUrl}/assignments/${assignment.id}/workspace`)));
  expect(active.id).toBe(attempt.id);
  await page.getByRole('group', { name: 'Run input mode' }).getByRole('button', { name: 'Custom input', exact: true }).click();
  await page.getByRole('textbox', { name: 'Custom input', exact: true }).fill(INPUT);
  const run = await uiResponse(page, `${attemptApi}/runs`, 'POST',
    () => page.getByRole('button', { name: 'Run Custom Input', exact: true }).click());
  const jobId = await data<string>(run, 202);
  recordDependent(jobId, 'assignment_run_job', assignment.id);
  expect(run.request().postDataJSON()).toMatchObject({ questionId: question.id, source: SOLUTION, customInput: INPUT });
  await expect(page.getByText('Custom input trial run', { exact: true })).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText('Actual Output:', { exact: true }).locator('..').locator('pre')).toHaveText('42');
  const runResult = await data<JudgeResult>(await request(studentPublic, `${attemptApi}/jobs/${jobId}`));
  expect(runResult.verdict).toBe('ACCEPTED');
  expect(runResult.cases).toHaveLength(1);
  expect(runResult.cases[0]?.input).toBe(INPUT);
  expect(runResult.cases[0]?.actualOutput?.trim()).toBe('42');

  await checkNotifications(studentPublic, classroom.id);
  await checkNotifications(qaAdmin);

  await test.step('Live classroom audit link opens Security Audit', async () => {
    await qaAdmin.page.goto(`/admin/classrooms/${classroom.id}`);
    const audit = qaAdmin.page.getByRole('link', { name: 'View audit logs', exact: true });
    await expect(audit).toHaveAttribute('href', /^\/admin\/security-audit(?:[?#].*)?$/);
    await audit.click();
    await expect(qaAdmin.page).toHaveURL(/\/admin\/security-audit(?:[?#].*)?$/);
  });
});

async function checkTechnicalLogs(page: Page) {
  const logApi = `${ADMIN}/system-logs`;
  const response = await uiResponse(page, logApi, 'GET', () => page.goto('/admin/system-logs'));
  const { items } = await data<Items<{ id: string; event: string; message: string }>>(response);
  expect(items.length).toBeGreaterThan(0);
  const tab = page.getByRole('tab', { name: 'Technical Logs', exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Server-Side Only', { exact: false })).toHaveCount(0);
  const table = page.getByRole('table', { name: 'Technical log events', exact: true });
  const first = items[0];
  const row = table.getByRole('row').filter({ hasText: first.message })
    .filter({ has: page.getByRole('button', { name: `Inspect technical log ${first.event || first.id}`, exact: true }) }).first();
  await row.getByRole('button', { name: /^Inspect technical log/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Technical log details', exact: true });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText(first.message, { exact: true })).toBeVisible();
}

async function checkUploadPolicy(admin: Actor) {
  const { page } = admin;
  const baseline = await data<UploadPolicy>(await uiResponse(page, UPLOAD_POLICY, 'GET', () => page.goto('/admin/settings')));
  const newBytes = baseline.maxUploadBytes !== 2 * MIB ? 2 * MIB : 3 * MIB;
  const reason = `Wave 2 parity ${buildQaIdentifier('upload_policy')}`;
  const size = page.getByRole('spinbutton', { name: 'Maximum File Size (MB)', exact: true });
  let saveAttempted = false;
  try {
    await size.fill(String(newBytes / MIB));
    await page.getByLabel(/Audit Reason \(at least 6 characters\)/).fill(reason);
    await page.getByRole('button', { name: 'Save policy changes', exact: true }).click();
    const confirmation = page.getByRole('dialog', { name: 'Confirm upload policy changes', exact: true });
    saveAttempted = true;
    const saved = await data<UploadPolicy>(await uiResponse(page, UPLOAD_POLICY, 'PUT',
      () => confirmation.getByRole('button', { name: 'Confirm Save', exact: true }).click()));
    expect(saved).toMatchObject({ maxUploadBytes: newBytes, allowedKinds: baseline.allowedKinds, reason });
    expect(saved.updatedBy).toBe(admin.username);
    expect(Number.isFinite(Date.parse(saved.updatedAt ?? ''))).toBe(true);

    const reloaded = await data<UploadPolicy>(await uiResponse(page, UPLOAD_POLICY, 'GET', () => page.reload()));
    expect({ ...reloaded, updatedAt: null }).toEqual({ ...saved, updatedAt: null });
    expect(Math.abs(Date.parse(reloaded.updatedAt ?? '') - Date.parse(saved.updatedAt ?? ''))).toBeLessThan(10);
    await expect(size).toHaveValue(String(newBytes / MIB));
    const snapshot = page.getByRole('complementary', { name: 'Active Policy Snapshot' });
    await expect(snapshot.getByText('Updated By', { exact: true }).locator('..').locator('dd')).toHaveText(admin.username);
    await expect(snapshot.getByText('Last Updated (UTC+7)', { exact: true }).locator('..').locator('time'))
      .toHaveAttribute('datetime', reloaded.updatedAt ?? '');
  } finally {
    if (saveAttempted) {
      const values = {
        maxUploadBytes: baseline.maxUploadBytes,
        allowedKinds: baseline.allowedKinds,
        allowedMimeTypes: baseline.allowedMimeTypes,
      };
      const restored = await data<UploadPolicy>(await request(admin, UPLOAD_POLICY, 'PUT', {
        ...values,
        reason: (baseline.reason?.trim().length ?? 0) >= 6
          ? baseline.reason : 'Restore upload policy after Wave 2 QA verification',
      }));
      expect(restored).toMatchObject(values);
      expect(await data<UploadPolicy>(await request(admin, UPLOAD_POLICY))).toMatchObject(values);
    }
  }
}

async function checkPassword(admin: Actor, original: string) {
  const { page } = admin;
  const temporary = `QaWave2!${randomUUID()}`;
  const form = page.getByRole('region', { name: 'Change password', exact: true });
  const path = `${AUTH}/change-password`;
  await page.goto('/account/security');

  let response: Response | undefined;
  let changeAttempted = false;
  try {
    await form.getByLabel('Current password', { exact: true }).fill(original);
    await form.getByLabel('New password', { exact: true }).fill(temporary);
    await form.getByLabel('Confirm new password', { exact: true }).fill(temporary);
    changeAttempted = true;
    response = await uiResponse(page, path, 'POST',
      () => form.getByRole('button', { name: 'Change password', exact: true }).click());
    expectBackend(response, 200);
    await expect(form.getByText('Password updated. Other sessions have been signed out.', { exact: true })).toBeVisible();
  } finally {
    if (changeAttempted) {
      const restored = await request(admin, path, 'POST', {
        currentPassword: temporary, newPassword: original, confirmPassword: original,
      });
      expectBackend(restored);
      if (response?.ok() || restored.status() !== 400) expect(restored.status()).toBe(200);

      const originalLogin = await page.request.post(`${AUTH}/login`, {
        data: { usernameOrEmail: admin.username, password: original, rememberMe: false },
      });
      expectBackend(originalLogin);
      if (originalLogin.status() === 403) {
        expect(await originalLogin.json()).toMatchObject({ errorCode: 'MFA_REQUIRED' });
      } else {
        expect(originalLogin.status(), 'Original QA Admin password must be restored').toBe(200);
      }
    }
  }
}

function wrongTotp(secret: string) {
  const step = totpStep();
  const nearbyCodes = new Set([-2, -1, 0, 1, 2].map(offset => totp(secret, step + offset)));
  for (let n = 0; n <= nearbyCodes.size; n++) {
    const candidate = String(n).padStart(6, '0');
    if (!nearbyCodes.has(candidate)) return candidate;
  }
  throw new Error('A deliberately incorrect six-digit TOTP code was unavailable');
}

async function checkMfa(admin: Actor, env: LiveQaEnv, password: string) {
  const { page } = admin;
  const card = page.getByRole('region', { name: 'Two-Factor Authentication (TOTP MFA)', exact: true });
  const passwordInput = card.getByLabel('Current password for MFA setup');
  await passwordInput.fill(password);
  const setup = await data<{ enrollmentRequired: boolean }>(await uiResponse(page, `${MFA}/challenge`, 'POST',
    () => card.getByRole('button', { name: 'Verify status / Start TOTP setup', exact: true }).click()));
  if (!setup.enrollmentRequired) {
    const currentSecret = adminTotpSecret(env);
    if (!currentSecret) throw new Error('Active QA Admin MFA requires the current QA TOTP seed');
    await expect(card.getByRole('status')).toHaveText('Enrolled · TOTP Active');
    await card.getByRole('button', { name: 'Rotate TOTP key & regenerate recovery codes', exact: true }).click();
    await passwordInput.fill(password);
    await card.getByLabel('Current TOTP or recovery code').fill(await unusedAdminTotp(currentSecret));
    const rotation = await data<{ enrollmentRequired: boolean }>(await uiResponse(page, `${MFA}/change`, 'POST',
      () => card.getByRole('button', { name: 'Start TOTP key rotation', exact: true }).click()));
    expect(rotation.enrollmentRequired).toBe(true);
  }

  const details = card.getByRole('region', { name: 'Authenticator setup' });
  await expect(details).toBeVisible();
  const [secret, provisioning] = await details.locator('code').allTextContents();
  expect(/^[A-Z2-7]{32}$/.test(secret ?? ''), 'Setup key is a Base32 secret').toBe(true);
  const uri = URL.canParse(provisioning ?? '') ? new URL(provisioning) : null;
  expect(uri?.protocol).toBe('otpauth:');
  expect(uri?.hostname).toBe('totp');
  expect(uri?.searchParams.get('secret') === secret, 'Provisioning URI contains the setup key').toBe(true);
  expect(uri?.searchParams.get('digits')).toBe('6');
  expect(uri?.searchParams.get('period')).toBe('30');

  const code = card.getByLabel('Six-digit TOTP confirmation code');
  const confirm = card.getByRole('button', { name: 'Confirm TOTP setup', exact: true });
  const failedAt = Date.now();
  await code.fill(wrongTotp(secret));
  const rejected = await uiResponse(page, `${MFA}/verify`, 'POST', () => confirm.click());
  expectBackend(rejected, 401);
  expect(await rejected.json()).toMatchObject({ errorCode: 'MFA_VERIFICATION_FAILED' });
  await expect(card.getByRole('alert')).toContainText('The code is incorrect');
  const confirmationStep = totpStep();
  await code.fill(totp(secret, confirmationStep));
  const verified = await uiResponse(page, `${MFA}/verify`, 'POST', () => confirm.click());
  if (verified.ok()) rememberAdminTotpSecret(secret, confirmationStep);
  expectBackend(verified, 200);
  await expect(card.getByRole('status')).toHaveText('TOTP MFA Active');
  const recovery = card.getByRole('region', { name: 'Recovery codes', exact: true }).getByRole('listitem');
  await expect(recovery).toHaveCount(10);
  const recoveryCodes = await recovery.allTextContents();
  expect(recoveryCodes.every(value => /^[A-Za-z0-9_-]{43}$/.test(value)), 'Recovery code format').toBe(true);

  const mfaLoginCtx = await page.context().browser()!.newContext({ baseURL: env.frontendBaseUrl });
  const mfaLoginPage = await mfaLoginCtx.newPage();
  try {
    await mfaLoginPage.goto('/login');
    await mfaLoginPage.locator('#login-username').fill(admin.username);
    await mfaLoginPage.locator('#login-password').fill(password);
    const [mfaGateRes] = await Promise.all([
      uiResponse(mfaLoginPage, `${MFA}/challenge`, 'POST', () => mfaLoginPage.getByRole('button', { name: 'Sign in' }).click()),
    ]);
    expectBackend(mfaGateRes, 200);
    await expect(mfaLoginPage.getByRole('heading', { name: 'Two-factor authentication' })).toBeVisible();
    await mfaLoginPage.getByRole('button', { name: 'Recovery Code', exact: true }).click();
    await mfaLoginPage.locator('#login-mfa-code').fill(recoveryCodes[0]!);
    const recoveryRes = await uiResponse(mfaLoginPage, `${MFA}/recovery`, 'POST', () =>
      mfaLoginPage.getByRole('button', { name: 'Verify code', exact: true }).click());
    expectBackend(recoveryRes, 200);
    await expect(mfaLoginPage).toHaveURL(/\/dashboard$/, { timeout: WAIT });
  } finally {
    await mfaLoginCtx.close();
  }

  const filters = { action: 'ADMIN_MFA_FAILED', outcome: 'FAILURE' };
  const query = new URLSearchParams(filters);
  const audit = await data<Items<{ actorUsername: string; action: string; outcome: string; createdAt: string }>>(
    await uiResponse(page, AUDIT, 'GET', () => page.goto(`/admin/security-audit?${query}`), filters),
  );
  expect(audit.items.some(entry => entry.actorUsername === admin.username && entry.action === filters.action
    && entry.outcome === filters.outcome && Date.parse(entry.createdAt) >= failedAt - 5000)).toBe(true);
  const ledger = page.getByRole('table', { name: 'Security audit events', exact: true });
  const row = ledger.getByRole('row').filter({ hasText: admin.username }).filter({
    has: page.getByRole('button', { name: /^Inspect ADMIN_MFA_FAILED on ACCOUNT/ }),
  }).first();
  await expect(row.getByText('FAILURE', { exact: true })).toBeVisible();
}

test('Admin technical logs, upload policy, password change and TOTP security audit', async ({ qaAdmin, qaEnv }) => {
  test.setTimeout(180_000);
  const { adminUsername, adminPassword } = qaEnv;
  if (qaAdmin.username !== adminUsername || !adminPassword || !qaEnv.adminCreatedByQa) {
    throw new Error('Account security changes require the dedicated QA Admin username and password');
  }
  await test.step('Technical logs are live and have an inspectable detail row', () => checkTechnicalLogs(qaAdmin.page));
  await test.step('Upload policy updates persist after reload and baseline values are restored', () => checkUploadPolicy(qaAdmin));
  await test.step('Password changes through Account Security and is restored', () => checkPassword(qaAdmin, adminPassword));
  await test.step('TOTP rejects an incorrect code, activates on a valid code and records the failed audit outcome',
    () => checkMfa(qaAdmin, qaEnv, adminPassword));
});
