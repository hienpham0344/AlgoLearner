import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  expect, test, type APIResponse, type Browser, type BrowserContext, type Page, type Response,
} from '@playwright/test';
import {
  ADVERSARIAL_CASES, attachBackendAndErrorMonitor, buildQaIdentifier, loadLiveQaEnv,
  recordCreatedQaEntity, registerAndVerifyUser,
} from './helpers/liveStackHelper';

const classrooms = '/api/v1/classrooms';
const utc = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const markup = ADVERSARIAL_CASES.xssPayloads[1];
const counter = '[aria-label^="Time remaining"]';

type Monitor = ReturnType<typeof attachBackendAndErrorMonitor>;
type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
type Identified = { id: string };
type Classroom = Identified & { name: string; classCode: string; createdAt: string; joinMode: string };
type Join = { classroomId: string; outcome: string; requestId: string };
type AssignmentAttempt = Identified & {
  status: string; attemptNumber: number; submittedAt: string; finalScore: number | null;
};
type QuizAnswer = { questionId: string; selectedOptionIds: string[]; version: number };
type QuizAttempt = Identified & { status: string; score: number; answers: QuizAnswer[]; cutoffAt: string };
type QuizOption = { id: string; text: string; correct: boolean };
type QuizQuestion = {
  id: string; prompt: string; type: 'SINGLE_CHOICE'; scoring: 'ALL_OR_NOTHING';
  points: number; options: readonly [QuizOption, QuizOption];
};
type Receipt = { accepted: boolean; attemptStatus: string; questionId: string; version: number };

interface Actor {
  page: Page;
  context: BrowserContext;
  monitor: Monitor;
  userId: string;
  username: string;
}

let baseUrl: string;
let qaPrefix: string;

function assertMonitor(monitor: Monitor) {
  expect.soft(() => monitor.assertBackendSourceOnly()).not.toThrow();
  expect.soft(() => monitor.assertNoServerOrPageErrors()).not.toThrow();
}

async function openActor(browser: Browser, role: 'TEACHER' | 'STUDENT', tag: string): Promise<Actor> {
  const context = await browser.newContext({ baseURL: baseUrl, acceptDownloads: true });
  try {
    const page = await context.newPage();
    const monitor = attachBackendAndErrorMonitor(page);
    try {
      const user = await registerAndVerifyUser(page, { role, tag });
      if (!user.userId || !user.accessToken) throw new Error(`QA session missing for ${tag}`);
      expect(user.username.startsWith(qaPrefix)).toBe(true);
      return { page, context, monitor, userId: user.userId, username: user.username };
    } finally {
      assertMonitor(monitor);
    }
  } catch (error) {
    await context.close();
    throw error;
  }
}

async function api(actor: Actor, method: Method, path: string, data?: unknown): Promise<APIResponse> {
  const token = await actor.page.evaluate(() => localStorage.getItem('algolearner_token'));
  if (!token) throw new Error(`QA session expired before ${method} ${path}`);
  const res = await actor.context.request.fetch(path, {
    method, data, maxRedirects: 0, headers: { Authorization: `Bearer ${token}` },
  });
  expect(res.headers()['x-algolearner-source'], `${method} ${path} source`).toBe('backend');
  return res;
}

function http(res: APIResponse | Response, status: number) {
  expect(res.status(), res.url()).toBe(status);
}

async function payload<T>(res: APIResponse | Response, status: number): Promise<T> {
  http(res, status);
  return ((await res.json()) as { data: T }).data;
}

function browserResponse(page: Page, method: Method, path: string) {
  return page.waitForResponse(res => res.request().method() === method && new URL(res.url()).pathname === path);
}

async function recordCreation<T extends Identified>(
  res: APIResponse | Response,
  entityType: 'classroom' | 'lesson' | 'assignment' | 'quiz' | 'other',
  identifier: string,
): Promise<T> {
  if (res.ok()) {
    const created = await payload<T>(res, res.status());
    recordCreatedQaEntity({ entityType, identifier, id: created.id });
    http(res, 201);
    return created;
  }
  return payload<T>(res, 201);
}

async function createClassroom(teacher: Actor) {
  const name = buildQaIdentifier('cls');
  return recordCreation<Classroom>(
    await api(teacher, 'POST', classrooms, { name, joinMode: 'REQUIRE_APPROVAL' }), 'classroom', name,
  );
}

async function join(learner: Actor, classroom: Classroom) {
  const pending = await payload<Join>(
    await api(learner, 'POST', `${classrooms}/join`, { classCode: classroom.classCode }), 200,
  );
  expect(pending).toMatchObject({ outcome: 'PENDING_APPROVAL', classroomId: classroom.id });
  return pending;
}

async function approve(teacher: Actor, classroom: Classroom, requestId: string) {
  http(await api(teacher, 'POST', `${classrooms}/${classroom.id}/join-requests/${requestId}/approve`), 204);
}

async function expectNoScriptExecution(page: Page) {
  expect(await page.evaluate(() => Reflect.get(window, '__xssExecuted'))).toBeUndefined();
}

function essayQuestion(points: number | string) {
  return {
    questionType: 'ESSAY', title: 'Explain your reasoning', prompt: 'Explain how your solution works.',
    points, essayFormat: 'TEXT_ONLY', gradingPolicy: 'ALL_OR_NOTHING', questionWeight: 1,
  };
}

async function createAssignment(teacher: Actor, path: string, overrides: Record<string, unknown> = {}) {
  const title = buildQaIdentifier('assignment');
  const assignment = await recordCreation<Identified>(await api(teacher, 'POST', path, {
    type: 'GRADED', maxAttempts: 6, gradePublishMode: 'IMMEDIATE',
    deadline: new Date(Date.now() + 3_600_000).toISOString(), ...overrides, title,
  }), 'assignment', title);
  return { ...assignment, title, path: `${path}/${assignment.id}` };
}

async function publishEssay(teacher: Actor, assignments: string) {
  const assignment = await createAssignment(teacher, assignments, { gradePublishMode: 'MANUAL' });
  const question = await payload<Identified>(
    await api(teacher, 'POST', `${assignment.path}/questions`, essayQuestion(10)), 201,
  );
  http(await api(teacher, 'PATCH', `${assignment.path}/publish`), 200);
  return { ...assignment, questionId: question.id };
}

async function submitEssay(student: Actor, assignment: { path: string; questionId: string }, textAnswer: string) {
  const attempts = `${assignment.path}/attempts`;
  const { id } = await payload<Identified>(await api(student, 'POST', attempts), 201);
  const path = `${attempts}/${id}`;
  const saved = await payload<{ textAnswer: string }>(await api(student, 'PUT', `${path}/draft`, {
    questionId: assignment.questionId, textAnswer,
  }), 200);
  expect(saved.textAnswer).toBe(textAnswer);
  const submitted = await payload<AssignmentAttempt>(await api(student, 'POST', `${path}/submit`), 200);
  expect(submitted.id).toBe(id);
  expect(submitted.submittedAt).toMatch(utc);
  return submitted;
}

function quizQuestion(prompt: string, answer: string, distractor: string): QuizQuestion {
  return {
    id: randomUUID(), prompt, type: 'SINGLE_CHOICE', scoring: 'ALL_OR_NOTHING', points: 1,
    options: [
      { id: randomUUID(), text: answer, correct: true },
      { id: randomUUID(), text: distractor, correct: false },
    ],
  };
}

function quizConfig(title: string, durationSeconds: number, questions: QuizQuestion[]) {
  return {
    title, durationSeconds, questions, graded: true, maxAttempts: 1, allowLate: false,
    shuffleQuestions: false, shuffleAnswers: false, releasePolicy: 'IMMEDIATE', timeoutMode: 'AUTO_SUBMIT',
  };
}

async function publishQuiz(teacher: Actor, quizzes: string, durationSeconds: number, questions: QuizQuestion[]) {
  const title = buildQaIdentifier('quiz');
  const quiz = await recordCreation<Identified>(
    await api(teacher, 'POST', quizzes, quizConfig(title, durationSeconds, questions)), 'quiz', title,
  );
  const path = `${quizzes}/${quiz.id}`;
  http(await api(teacher, 'POST', `${path}/publish`), 200);
  return { ...quiz, title, path };
}

function quizAnswer(question: QuizQuestion, option: 0 | 1 = 0, expectedVersion = 0) {
  return {
    questionId: question.id, selectedOptionIds: [question.options[option].id],
    expectedVersion, idempotencyKey: randomUUID(),
  };
}

async function finishQuiz(
  student: Actor, quizPath: string, answers: readonly (readonly [QuizQuestion, 0 | 1])[], score: number,
) {
  const attempt = await payload<Identified>(await api(student, 'POST', `${quizPath}/attempts`), 201);
  const path = `${quizPath}/attempts/${attempt.id}`;
  for (const [question, option] of answers) {
    const saved = await payload<Receipt>(await api(student, 'PUT', `${path}/answers`, quizAnswer(question, option)), 200);
    expect(saved.accepted).toBe(true);
  }
  const result = await payload<QuizAttempt>(await api(student, 'POST', `${path}/submit`), 200);
  expect(result).toMatchObject({ status: 'SUBMITTED', score });
  return result;
}

function radio(page: Page, question: QuizQuestion, option: 0 | 1 = 0) {
  return page.locator(`input[type="radio"][name="question-${question.id}"][value="${question.options[option].id}"]`);
}

async function startQuizInUi(page: Page, url: string, apiPath: string) {
  await page.goto(url);
  const started = browserResponse(page, 'POST', `${apiPath}/attempts`);
  await page.getByRole('button', { name: /Start Quiz Attempt/ }).click();
  const attempt = await payload<Identified>(await started, 201);
  await expect(page).toHaveURL(/\/attempt$/);
  return attempt.id;
}

async function autosave(page: Page, attemptPath: string, question: QuizQuestion) {
  const saved = browserResponse(page, 'PUT', `${attemptPath}/answers`);
  await radio(page, question).check();
  const receipt = await payload<Receipt>(await saved, 200);
  expect(receipt.accepted).toBe(true);
  return receipt;
}

test.describe('Live teacher and student LMS', () => {
  // Playwright skips later tests in a serial group after a failure. Keep these flows independent.
  test.describe.configure({ mode: 'default' });
  const actors: Actor[] = [];
  let teacher: Actor;
  let otherTeacher: Actor;
  let studentA: Actor;
  let studentB: Actor;
  let classroom: Classroom;
  let classApi: string;
  let teacherUrl: string;
  let studentUrl: string;

  test.beforeAll(async ({ browser }, testInfo) => {
    testInfo.setTimeout(180_000);
    ({ frontendBaseUrl: baseUrl, qaPrefix } = loadLiveQaEnv());
    teacher = await openActor(browser, 'TEACHER', 'teacher_1');
    actors.push(teacher);
    otherTeacher = await openActor(browser, 'TEACHER', 'teacher_2');
    actors.push(otherTeacher);
    studentA = await openActor(browser, 'STUDENT', 'student_a');
    actors.push(studentA);
    studentB = await openActor(browser, 'STUDENT', 'student_b');
    actors.push(studentB);

    classroom = await createClassroom(teacher);
    classApi = `${classrooms}/${classroom.id}`;
    teacherUrl = `/teacher/classrooms/${classroom.id}`;
    studentUrl = `/student/classrooms/${classroom.id}`;
    // Enroll both fixture students independently of the join UI test's classroom.
    for (const student of [studentA, studentB]) {
      const pending = await join(student, classroom);
      await approve(teacher, classroom, pending.requestId);
    }
  });

  test.afterEach(() => {
    for (const { monitor } of actors) {
      assertMonitor(monitor);
      monitor.clear();
    }
  });

  test.afterAll(async () => {
    await Promise.all(actors.map(({ context }) => context.close()));
  });

  test('class creation validates length and required text and renders QA names literally', async () => {
    const { page } = teacher;
    await page.goto('/teacher/classrooms');
    await page.getByRole('button', { name: 'Create Class', exact: true }).click();
    const modal = page.getByRole('dialog', { name: 'Create New Classroom' });
    const nameInput = modal.locator('#class-name-input');
    const create = modal.getByRole('button', { name: 'Create Classroom', exact: true });
    await expect(nameInput).toHaveAttribute('maxlength', '150');
    await nameInput.fill(ADVERSARIAL_CASES.empty);
    await create.click();
    expect(await nameInput.evaluate(el => (el as HTMLInputElement).validity.valueMissing)).toBe(true);
    await nameInput.fill(ADVERSARIAL_CASES.whitespace);
    await create.click();
    await expect(modal.getByText('Classroom name is required.')).toBeVisible();
    await modal.getByRole('button', { name: 'Cancel' }).click();

    const tooLong = buildQaIdentifier('long') + ADVERSARIAL_CASES.long5500;
    const rejected = await api(teacher, 'POST', classrooms, { name: tooLong, joinMode: 'REQUIRE_APPROVAL' });
    if (rejected.ok()) await recordCreation<Classroom>(rejected, 'classroom', tooLong);
    expect.soft(rejected.status(), 'classroom name longer than 150 characters').toBe(400);

    for (const shortName of ['a', '1']) {
      const shortRes = await api(teacher, 'POST', classrooms, { name: shortName, joinMode: 'REQUIRE_APPROVAL' });
      if (shortRes.ok()) await recordCreation<Classroom>(shortRes, 'classroom', shortName);
      expect.soft(shortRes.status(), `short classroom name "${shortName}" must be rejected`).toBe(400);
    }

    for (const suffix of ['1', ADVERSARIAL_CASES.vague[3], markup]) {
      const name = `${buildQaIdentifier('class_name')} ${suffix}`;
      const response = await api(teacher, 'POST', classrooms, { name, joinMode: 'REQUIRE_APPROVAL' });
      if (response.status() === 400) continue;
      await recordCreation<Classroom>(response, 'classroom', name);
      await page.reload();
      await expect(page.getByText(name, { exact: true })).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('img[alt="QA markup"]')).toHaveCount(0);
      await expectNoScriptExecution(page);
    }
  });

  test('class code UI submits an approval request and the teacher approves both students', async () => {
    const classForApproval = await createClassroom(teacher);
    const { id, name, classCode } = classForApproval;
    expect(classForApproval.createdAt).toMatch(utc);
    expect(classForApproval.joinMode).toBe('REQUIRE_APPROVAL');
    expect(classCode).toMatch(/^[A-Z0-9]{8}$/);

    const { page } = studentA;
    await page.goto('/student/classrooms');
    await page.getByRole('button', { name: 'Join Class', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Join Classroom' });
    const joinButton = dialog.getByRole('button', { name: 'Join Class', exact: true });
    await expect(joinButton).toBeDisabled();
    for (const [index, digit] of [...ADVERSARIAL_CASES.vagueDigits].entries()) {
      await dialog.getByLabel(`Character ${index + 1} of 8`).fill(digit);
    }
    await expect(joinButton).toBeDisabled();

    for (const classCode of [ADVERSARIAL_CASES.empty, ADVERSARIAL_CASES.whitespace, '123', '%_\'"\\']) {
      const res = await api(studentA, 'POST', `${classrooms}/join`, { classCode });
      expect.soft([400, 404], `invalid class-code status for ${JSON.stringify(classCode)}`).toContain(res.status());
    }
    // Zero is excluded from the backend's class code alphabet.
    for (let i = 1; i <= 8; i++) await dialog.getByLabel(`Character ${i} of 8`).fill('0');
    const invalid = browserResponse(page, 'POST', `${classrooms}/join`);
    await joinButton.click();
    http(await invalid, 404);
    await expect(dialog.getByRole('alert')).toContainText('Unable to join classroom');

    for (const [index, digit] of [...classCode].entries()) {
      await dialog.getByLabel(`Character ${index + 1} of 8`).fill(digit);
    }
    const submitted = browserResponse(page, 'POST', `${classrooms}/join`);
    await joinButton.click();
    const pending = await payload<Join>(await submitted, 200);
    expect(pending).toMatchObject({ outcome: 'PENDING_APPROVAL', classroomId: id });
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('status').filter({ hasText: 'Request sent for teacher approval.' })).toBeVisible();
    const secondPending = await join(studentB, classForApproval);

    await teacher.page.goto(`/teacher/classrooms/${id}?tab=members`);
    await teacher.page.getByRole('tab', { name: /Join Requests/ }).click();
    for (const [student, requestId] of [[studentA, pending.requestId], [studentB, secondPending.requestId]] as const) {
      const reqRow = teacher.page.getByRole('listitem').filter({ hasText: `@${student.username}` });
      await expect(reqRow).toBeVisible({ timeout: 20_000 });
      const approved = browserResponse(teacher.page, 'POST', `${classrooms}/${id}/join-requests/${requestId}/approve`);
      await reqRow.getByRole('button', { name: /^Approve request from / }).click();
      http(await approved, 204);
    }
    await page.goto(`/student/classrooms/${id}`);
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    const duplicate = await api(studentA, 'POST', `${classrooms}/join`, { classCode });
    expect([400, 409]).toContain(duplicate.status());
  });

  test('a second teacher cannot open or mutate a QA classroom they do not own', async () => {
    const { id, name } = await createClassroom(teacher);
    const target = `${classrooms}/${id}`;
    const { page } = otherTeacher;
    const detail = browserResponse(page, 'GET', target);
    await page.goto(`/teacher/classrooms/${id}`);
    expect.soft([403, 404], 'teacher classroom detail authorization').toContain((await detail).status());
    await expect.soft(page.getByRole('heading', { name, exact: true })).toHaveCount(0);
    await expect.soft(page.getByRole('button', { name: /Edit (Class|Classroom)|Delete Classroom/ })).toHaveCount(0);
    for (const method of ['PATCH', 'DELETE'] as const) {
      const res = await api(otherTeacher, method, target, method === 'PATCH' ? { name } : undefined);
      expect.soft([403, 404], `${method} another teacher's QA classroom`).toContain(res.status());
    }
    http(await api(teacher, 'GET', target), 200);
  });

  test('announcement can be published, pinned, edited, unpinned and deleted', async () => {
    const { page } = teacher;
    const path = `${classApi}/announcements`;
    const title = buildQaIdentifier('announcement');
    await page.goto(`${teacherUrl}?tab=announcements`);
    await page.getByRole('button', { name: 'New Announcement' }).click();
    await page.locator('#announcement-title').fill(title);
    await page.locator('#announcement-content').fill('Original QA announcement');
    const posted = browserResponse(page, 'POST', path);
    await page.getByRole('button', { name: 'Publish Announcement' }).click();
    const { id } = await recordCreation<Identified>(await posted, 'other', title);
    const card = page.locator(`#announcement-${id}`);
    await card.getByRole('button', { name: 'Pin announcement', exact: true }).click();
    await expect(card).toHaveAttribute('data-pinned', 'true', { timeout: 20_000 });
    await card.getByRole('button', { name: 'Edit announcement', exact: true }).click();
    await page.locator('#announcement-content').fill('Edited QA announcement');
    await page.getByRole('button', { name: 'Save Changes' }).click();
    await expect(card).toContainText('Edited QA announcement', { timeout: 20_000 });

    const learner = studentA.page;
    await learner.goto(`${studentUrl}?tab=announcements`);
    const published = learner.locator(`#announcement-${id}`);
    await expect(published).toHaveAttribute('data-pinned', 'true', { timeout: 20_000 });
    await expect(published).toContainText('Edited QA announcement', { timeout: 20_000 });

    await card.getByRole('button', { name: 'Unpin announcement', exact: true }).click();
    await expect(card).toHaveAttribute('data-pinned', 'false', { timeout: 20_000 });
    await card.getByRole('button', { name: 'Delete announcement', exact: true }).click();
    const deleted = browserResponse(page, 'DELETE', `${path}/${id}`);
    await page.getByRole('dialog', { name: 'Delete Announcement' })
      .getByRole('button', { name: 'Delete Announcement', exact: true }).click();
    http(await deleted, 204);
    await expect(card).toHaveCount(0, { timeout: 20_000 });
    const listReloaded = browserResponse(learner, 'GET', path);
    await learner.reload();
    http(await listReloaded, 200);
    await expect(learner.locator(`#announcement-${id}`)).toHaveCount(0);
  });

  test('published lesson renders Markdown and KaTeX and persists manual completion', async () => {
    const path = `${classApi}/lessons`;
    const title = buildQaIdentifier('lesson');
    const content = [
      '## Complexity notes', '\`\`\`python\nprint(5)\n\`\`\`',
      'Inline math $O(n \\log n)$.', '$$\\sum_{i=1}^{n} i$$',
      ADVERSARIAL_CASES.xssPayloads[0], markup,
      `[QA link](${ADVERSARIAL_CASES.xssPayloads[3]})`,
    ].join('\n\n');
    const { id } = await recordCreation<Identified>(await api(teacher, 'POST', path, {
      title, content, completionMode: 'MANUAL',
    }), 'lesson', title);
    http(await api(teacher, 'PATCH', `${path}/${id}/publish`), 200);
    const { page } = studentA;
    await page.goto(`${studentUrl}/lessons/${id}`);
    const prose = page.locator('.lesson-prose');
    await expect(prose.getByRole('heading', { name: 'Complexity notes', exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(prose.locator('pre code')).toHaveText('print(5)');
    await expect(prose.locator('.katex')).toHaveCount(2);
    await expect(prose.locator('.lesson-math-block .katex')).toHaveCount(1);
    await expect(prose.locator('script, [onerror], [onload], [href^="javascript:" i]')).toHaveCount(0);
    await expectNoScriptExecution(page);
    const completed = browserResponse(page, 'POST', `${path}/${id}/complete`);
    await page.getByRole('button', { name: 'Mark as completed' }).click();
    http(await completed, 204);
    const completion = page.getByText(/Completed · .* · UTC\+7/);
    await expect(completion).toBeVisible({ timeout: 20_000 });
    await page.reload();
    await expect(completion).toBeVisible({ timeout: 20_000 });
  });

  test('assignment validates inverted deadlines and question points and closes past-deadline entry', async () => {
    const path = `${classApi}/assignments`;
    const title = buildQaIdentifier('bad_deadline');
    const deadline = new Date(Date.now() - 60_000).toISOString();
    const reversed = await api(teacher, 'POST', path, {
      title, type: 'GRADED', startTime: new Date().toISOString(), deadline,
    });
    if (reversed.ok()) await recordCreation<Identified>(reversed, 'assignment', title);
    expect.soft(reversed.status(), 'deadline before the start time').toBe(422);
    if (reversed.status() === 422) {
      expect(await reversed.json()).toMatchObject({ errorCode: 'INVALID_ASSIGNMENT_CONFIGURATION' });
    }

    const assignment = await createAssignment(teacher, path, { deadline, allowLateSubmission: false });
    const questions = `${assignment.path}/questions`;
    for (const points of [ADVERSARIAL_CASES.numbers.negative, ADVERSARIAL_CASES.numbers.nanString]) {
      const res = await api(teacher, 'POST', questions, essayQuestion(points));
      expect.soft(res.status(), `invalid question points: ${points}`).toBe(400);
    }
    const zero = await payload<{ points: number }>(await api(teacher, 'POST', questions, essayQuestion(0)), 201);
    expect(zero.points).toBe(0);
    http(await api(teacher, 'POST', questions, essayQuestion(10)), 201);
    http(await api(teacher, 'PATCH', `${assignment.path}/publish`), 200);
    const pastStart = await api(studentA, 'POST', `${assignment.path}/attempts`);
    http(pastStart, 400);
    expect(await pastStart.json()).toMatchObject({ errorCode: 'ASSIGNMENT_CLOSED' });
  });

  test('essay submissions retain revisions and review queue grades the selected attempt', async () => {
    test.setTimeout(360_000);
    const assignment = await publishEssay(teacher, `${classApi}/assignments`);
    for (const [i, text] of [ADVERSARIAL_CASES.empty, ADVERSARIAL_CASES.whitespace, '...'].entries()) {
      const att = await submitEssay(studentA, assignment, text);
      expect(att).toMatchObject({ attemptNumber: i + 1, status: 'SUBMITTED' });
    }
    const first = await submitEssay(studentA, assignment, 'Attempt 1: iterate over all input values.');
    const revised = await submitEssay(studentA, assignment, 'Attempt 2: sum the values once, using constant space.');
    expect(revised.attemptNumber).toBe(first.attemptNumber + 1);
    await submitEssay(studentB, assignment, 'Student B: accumulate the sum in one pass.');

    const { page } = teacher;
    await page.goto('/teacher/review-queue');
    const classFilter = page.getByRole('combobox', { name: 'Filter by classroom' });
    await expect(classFilter).toBeEnabled({ timeout: 20_000 });
    await classFilter.click();
    await page.getByRole('option', { name: classroom.name, exact: true }).click();
    await page.getByRole('searchbox', { name: 'Search by student or assignment' }).fill(assignment.title);
    const row = page.locator(`tr[data-attempt-id="${revised.id}"]`);
    await expect(row).toContainText(studentA.username, { timeout: 20_000 });
    await row.getByRole('link', { name: /Grade submission by/ }).click();
    const selected = page.locator(`[data-selected-attempt-id="${revised.id}"]`);
    await selected.getByRole('button', { name: 'Grade Essay', exact: true }).click();

    const score = page.locator('#essay-score');
    const scorePath = `${assignment.path}/submissions/${revised.id}/grade-essay`;
    for (const invalid of [-5, 9999, ADVERSARIAL_CASES.numbers.nanString]) {
      const res = await api(teacher, 'POST', scorePath, { questionId: assignment.questionId, score: invalid });
      expect.soft(res.status(), `invalid essay score: ${invalid}`).toBe(400);
    }
    const feedback = ADVERSARIAL_CASES.xssPayloads[2];
    await score.fill('8');
    await page.locator('#essay-feedback').fill(feedback);
    const graded = browserResponse(page, 'POST', scorePath);
    await page.getByRole('button', { name: 'Submit Grade' }).click();
    http(await graded, 204);
    http(await api(teacher, 'POST', `${assignment.path}/publish-grades`), 204);

    const learner = studentA.page;
    await learner.goto(`${studentUrl}/assignments/${assignment.id}/attempts`);
    await learner.getByRole('button', { name: new RegExp(`Attempt #${revised.attemptNumber}\\b`) }).click();
    await expect(learner.getByText(feedback, { exact: true })).toBeVisible();
    await expect(learner.locator('svg[onload]')).toHaveCount(0);
    await expectNoScriptExecution(learner);
    const result = await payload<AssignmentAttempt>(
      await api(studentA, 'GET', `${assignment.path}/attempts/${revised.id}`), 200,
    );
    expect(result.finalScore).toBe(8);
  });

  test('quiz authoring rejects invalid duration, missing key, and duplicate option text', async () => {
    const path = `${classApi}/quizzes`;
    const question = quizQuestion('What is 1 + 1?', '2', '3');
    const noKey: QuizQuestion = { ...question, options: [{ ...question.options[0], correct: false }, question.options[1]] };
    for (const [duration, item] of [[0, question], [-1, question], [300, noKey]] as const) {
      const title = buildQaIdentifier('invalid_quiz');
      const res = await api(teacher, 'POST', path, quizConfig(title, duration, [item]));
      if (res.ok()) await recordCreation<Identified>(res, 'quiz', title);
      expect.soft(res.status(), `duration=${duration}, correct=${item.options[0].correct}`).toBe(400);
    }
    const duplicate: QuizQuestion = { ...question, options: [
      question.options[0], { ...question.options[1], text: question.options[0].text },
    ] };
    const title = buildQaIdentifier('duplicate_options');
    const dupRes = await api(teacher, 'POST', path, quizConfig(title, 300, [duplicate]));
    if (dupRes.ok()) await recordCreation<Identified>(dupRes, 'quiz', title);
    expect.soft(dupRes.status(), 'BUG (SRS 4.7): duplicate quiz option text must be rejected with 400').toBe(400);
  });

  test('timed quiz autosaves across reload and grades submitted answers', async () => {
    const first = quizQuestion('What is 2 + 3?', '5', '6');
    const second = quizQuestion('What is 4 + 1?', '5', '7');
    const quiz = await publishQuiz(teacher, `${classApi}/quizzes`, 300, [first, second]);
    const { page } = studentA;
    const id = await startQuizInUi(page, `${studentUrl}/quizzes/${quiz.id}`, quiz.path);
    const attemptPath = `${quiz.path}/attempts/${id}`;
    await autosave(page, attemptPath, first);
    await expect(page.locator(counter)).toBeVisible();
    const before = await payload<QuizAttempt>(await api(studentA, 'GET', attemptPath), 200);
    expect(before.cutoffAt).toMatch(utc);
    await page.reload();
    await expect(radio(page, first)).toBeChecked({ timeout: 25_000 });
    await expect(page.locator(counter)).toBeVisible({ timeout: 20_000 });
    const after = await payload<QuizAttempt>(await api(studentA, 'GET', attemptPath), 200);
    expect(after.cutoffAt).toBe(before.cutoffAt);
    await page.getByRole('button', { name: /^Question 2,/ }).click();
    await autosave(page, attemptPath, second);
    await page.getByRole('button', { name: 'Finish & Submit' }).click();
    const submitted = browserResponse(page, 'POST', `${attemptPath}/submit`);
    await page.getByRole('button', { name: 'Confirm Submission' }).click();
    expect(await payload<QuizAttempt>(await submitted, 200)).toMatchObject({ id, status: 'SUBMITTED', score: 100 });
    await expect(page).toHaveURL(/\/result$/, { timeout: 25_000 });
    await expect(page.getByText('100.00%', { exact: true })).toBeVisible({ timeout: 25_000 });
    await finishQuiz(studentB, quiz.path, [[first, 0], [second, 1]], 50);
  });

  test('12-second quiz auto-grades the saved answer and rejects a fresh mutation after expiry', async () => {
    const question = quizQuestion('What is 8 + 1?', '9', '8');
    const quiz = await publishQuiz(teacher, `${classApi}/quizzes`, 20, [question]);
    const { page } = studentA;
    const id = await startQuizInUi(page, `${studentUrl}/quizzes/${quiz.id}`, quiz.path);
    const path = `${quiz.path}/attempts/${id}`;
    const saved = await autosave(page, path, question);
    await expect(page).toHaveURL(/\/result$/, { timeout: 35_000 });
    // The result endpoint reads the official grade without expiring the attempt as a side effect.
    const resultPath = `${quiz.path}/students/${studentA.userId}/result`;
    await expect.poll(async () => payload<{ submitted: boolean; finalScore: number | null }>(
      await api(studentA, 'GET', resultPath), 200,
    ), { timeout: 35_000 }).toMatchObject({ submitted: true, finalScore: 100 });
    const rejected = await payload<Receipt>(
      await api(studentA, 'PUT', `${path}/answers`, quizAnswer(question, 1, saved.version)), 200,
    );
    expect(rejected).toMatchObject({
      accepted: false, attemptStatus: 'SUBMITTED', questionId: question.id, version: saved.version,
    });
    const final = await payload<QuizAttempt>(await api(studentA, 'GET', path), 200);
    expect(final).toMatchObject({
      status: 'SUBMITTED', score: 100,
      answers: [{ questionId: question.id, selectedOptionIds: [question.options[0].id], version: saved.version }],
    });
    await expect(
      page.getByText('100.00%', { exact: true }),
      'BUG: the result page must show the auto-published score after timeout without a reload',
    ).toBeVisible({ timeout: 15_000 });
  });

  test('gradebook validates weights and an audit reason, persists an override and exports CSV', async () => {
    test.setTimeout(240_000);
    const question = quizQuestion('What is 5 + 5?', '10', '11');
    const quiz = await publishQuiz(teacher, `${classApi}/quizzes`, 300, [question]);
    const essay = await publishEssay(teacher, `${classApi}/assignments`);
    await finishQuiz(studentA, quiz.path, [[question, 0]], 100);
    const { page } = teacher;
    await page.goto(`${teacherUrl}/gradebook`);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const scheme = page.getByRole('dialog', { name: 'Grade scheme' });
    await scheme.getByRole('button', { name: /Weighted Percent allocation/ }).click();
    await scheme.getByRole('checkbox', { name: new RegExp(quiz.title) }).check();
    await scheme.getByRole('checkbox', { name: new RegExp(essay.title) }).check();
    const weight = scheme.getByLabel(`Weight for ${quiz.title}`);
    await scheme.getByLabel(`Weight for ${essay.title}`).fill('40');
    const reason = scheme.getByPlaceholder('Explain this grade structure change');
    const review = scheme.getByRole('button', { name: 'Review changes' });
    await weight.fill('60');
    await expect(review).toBeDisabled();
    await reason.fill('QA weighted grade scheme');
    for (const invalid of ['-1', '59']) {
      await weight.fill(invalid);
      await expect(review).toBeDisabled();
    }
    await weight.fill('60');
    await review.click();
    const applied = browserResponse(page, 'PUT', `${classApi}/gradebook/scheme`);
    await page.getByRole('button', { name: 'Confirm and apply' }).click();
    http(await applied, 200);
    await expect(scheme).toBeHidden({ timeout: 25_000 });

    const scoreCell = page.getByRole('button', { name: `View ${quiz.title} submissions for ${studentA.username}` });
    await scoreCell.click();
    await page.getByRole('button', { name: `Override ${quiz.title} grade for ${studentA.username}` }).click();
    const override = page.getByRole('dialog', { name: studentA.username, exact: true });
    await override.getByLabel('Override percentage').fill('87');
    const save = override.getByRole('button', { name: 'Save override' });
    await expect(save).toBeDisabled();
    await override.getByRole('textbox', { name: /^Audit reason\b/ }).fill('QA verification of an audited override');
    await save.click();
    await expect(page.getByText(/Quiz score updated to 87(?:\.\d+)?%/).first()).toBeVisible({ timeout: 25_000 });
    if (await override.isVisible()) {
      await override.getByRole('button', { name: 'Close grade override drawer' }).dispatchEvent('click');
    }
    await page.getByRole('button', { name: 'Close submission details' }).click();
    await expect(scoreCell).toContainText('87 / 100', { timeout: 15_000 });

    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const downloading = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: 'Download CSV' }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe(`gradebook-${classroom.id}.csv`);
    const csv = await readFile(await download.path(), 'utf8');
    const [header, ...rows] = csv.replace(/^\uFEFF/, '').split(/\r?\n/);
    expect(header).toMatch(/Student ID.*Username.*Current percentage.*Final percentage/i);
    expect(rows.some(row => row.includes(studentA.username) && row.includes(studentA.userId))).toBe(true);
    http(await api(teacher, 'GET', `${classApi}/analytics`), 200);
  });

  test('student grade sheet and private resource routes isolate two enrolled QA students', async () => {
    test.setTimeout(180_000);
    const question = quizQuestion('What is 3 + 3?', '6', '7');
    const quiz = await publishQuiz(teacher, `${classApi}/quizzes`, 300, [question]);
    await finishQuiz(studentA, quiz.path, [[question, 0]], 100);
    const quizB = await finishQuiz(studentB, quiz.path, [[question, 1]], 0);
    const assignment = await publishEssay(teacher, `${classApi}/assignments`);
    const assignmentA = await submitEssay(studentA, assignment, 'Student A explains their own solution.');
    const assignmentB = await submitEssay(studentB, assignment, 'Student B explains their own solution.');
    for (const [attempt, score] of [[assignmentA, 8], [assignmentB, 2]] as const) {
      http(await api(teacher, 'POST', `${assignment.path}/submissions/${attempt.id}/grade-essay`, {
        questionId: assignment.questionId, score,
      }), 204);
    }
    http(await api(teacher, 'POST', `${assignment.path}/publish-grades`), 204);

    for (const path of [
      `${classApi}/gradebook/students/${studentB.userId}`,
      `${quiz.path}/students/${studentB.userId}/result`,
      `${quiz.path}/attempts/${quizB.id}`,
      `${assignment.path}/attempts/${assignmentB.id}`,
      `${assignment.path}/submissions`,
    ]) {
      const res = await api(studentA, 'GET', path);
      expect.soft([403, 404], `student privacy: ${path}`).toContain(res.status());
    }
    const { page } = studentA;
    await page.goto(`${studentUrl}/gradebook`);
    const sheet = page.getByRole('article', { name: 'Student grade sheet' });
    await expect(sheet).toBeVisible({ timeout: 20_000 });
    const quizRow = sheet.getByRole('listitem').filter({ hasText: quiz.title });
    const essayRow = sheet.getByRole('listitem').filter({ hasText: assignment.title });
    await expect(quizRow).toHaveCount(1);
    await expect(quizRow.getByText('100%', { exact: true })).toBeVisible();
    await expect(essayRow).toHaveCount(1);
    await expect(essayRow.getByText('8 / 10', { exact: true })).toBeVisible();
    await expect(essayRow.getByText('2 / 10', { exact: true })).toHaveCount(0);
    await expect(sheet).not.toContainText(studentB.username);
  });
});
