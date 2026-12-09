import { randomUUID } from 'node:crypto';
import {
  test,
  expect,
  type APIResponse,
  type Download,
  type Page,
} from '@playwright/test';
import { adminLogin } from './helpers/liveAdminAuth';
import type { AuthResponseData } from '../src/features/auth/types';
import {
  attachBackendAndErrorMonitor,
  buildQaIdentifier,
  loadLiveQaEnv,
  recordCreatedQaEntity,
  registerAndVerifyUser,
  type RegisteredQaUser,
} from './helpers/liveStackHelper';

const BASE_URL = 'http://127.0.0.1:3000';
const API = '/api/v1';
const AUTH = `${API}/auth`;
const ADMIN = `${API}/admin`;
const COURSES = `${API}/courses`;
const ADMIN_COURSES = `${ADMIN}/courses`;
const ADMIN_REPORTS = `${ADMIN}/reports`;
const CLASSROOMS = `${API}/classrooms`;
const WAIT = 20_000;
const LOGIN_URL = /\/login(?:[?#].*)?$/;
const DASHBOARD_URL = /\/dashboard(?:[?#].*)?$/;
const ADMIN_UNAVAILABLE =
  'Admin credentials unavailable: pre-existing non-e2e ADMIN; see live-qa-env.json reason';
const XLSX_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

interface CourseSummary {
  id: string;
  title: string;
  publicationStatus: string;
  lessonCount: number;
  quizCount: number;
}

interface ContributionSummary {
  revisionId: string;
  courseId: string;
  revisionNo: number;
  title: string;
  status: string;
  publicationStatus: string;
}

interface CourseDetailDto {
  course: CourseSummary;
  lessons: Array<{ id: string; title: string; preview: boolean; completed: boolean }>;
  quizzes: Array<{ id: string; title: string; mandatory: boolean; completed: boolean }>;
  progress: {
    status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
    progressPercent: number;
    completedUnits: number;
    totalUnits: number;
  } | null;
  contentAccessible: boolean;
}

const browserTest = test.extend<{ livePage: Page }>({
  livePage: async ({ page }, use) => {
    const monitor = attachBackendAndErrorMonitor(page);
    try {
      await use(page);
    } finally {
      try {
        monitor.assertNoServerOrPageErrors();
      } finally {
        monitor.detach();
      }
    }
  },
});

function expectBackend(response: Pick<APIResponse, 'headers' | 'status' | 'url'>): void {
  expect(response.headers()['x-algolearner-source'], response.url()).toBe('backend');
  expect(response.status(), response.url()).toBeLessThan(500);
}

async function apiData<T>(
  response: Pick<APIResponse, 'headers' | 'status' | 'url' | 'json'>,
  expectedStatus = 200,
): Promise<T> {
  expectBackend(response);
  expect(response.status(), response.url()).toBe(expectedStatus);
  const body = (await response.json()) as { success: boolean; data: T };
  expect(body.success, response.url()).toBe(true);
  return body.data;
}

function apiAuth(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

function tokenOf(user: RegisteredQaUser): string {
  if (!user.accessToken) {
    throw new Error(`Verified QA user ${user.username} has no access token`);
  }
  return user.accessToken;
}

function waitApi(page: Page, pathname: string, method = 'GET') {
  return page.waitForResponse(
    (res) => new URL(res.url()).pathname === pathname && res.request().method() === method,
    { timeout: WAIT },
  );
}

async function uiLogin(page: Page, identity: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Username or email').fill(identity);
  await page.getByLabel('Password', { exact: true }).fill(password);
  const [response] = await Promise.all([
    waitApi(page, `${AUTH}/login`, 'POST'),
    page.getByRole('button', { name: 'Sign in', exact: true }).click(),
  ]);
  expectBackend(response);
  expect(response.status()).toBe(200);
  await expect(page).toHaveURL(DASHBOARD_URL, { timeout: WAIT });
}

async function seedBrowserSession(page: Page, session: AuthResponseData): Promise<void> {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible({
    timeout: WAIT,
  });
  await page.evaluate(({ token, user }) => {
    localStorage.setItem('algolearner_token', token);
    localStorage.setItem('algolearner_user', JSON.stringify(user));
  }, session);
}

async function readDownloadBytes(download: Download): Promise<Buffer> {
  const stream = await download.createReadStream();
  if (!stream) {
    throw new Error(`Download ${download.suggestedFilename()} returned no readable stream`);
  }
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function assertCsvBytes(bytes: Buffer, requiredHeaderTokens: string[]): string {
  expect(bytes.length, 'CSV export must be non-empty').toBeGreaterThan(0);
  const text = bytes.toString('utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter((line) => line.length > 0);
  expect(lines.length, 'CSV export must contain at least a header row').toBeGreaterThanOrEqual(1);
  const headerLower = lines[0].toLowerCase();
  for (const token of requiredHeaderTokens) {
    expect(headerLower, `CSV header "${lines[0]}" missing "${token}"`).toContain(
      token.toLowerCase(),
    );
  }
  for (const forbidden of ['password', 'otp', 'secret', 'token']) {
    expect(headerLower, `CSV header leaked sensitive column "${forbidden}"`).not.toContain(
      forbidden,
    );
  }
  return text;
}

function assertXlsxMagicBytes(bytes: Buffer): void {
  expect(bytes.length, 'XLSX export must be non-empty').toBeGreaterThan(64);
  expect(
    bytes.subarray(0, 4).equals(XLSX_MAGIC),
    `Expected XLSX ZIP magic bytes PK\\x03\\x04, got ${bytes.subarray(0, 4).toString('hex')}`,
  ).toBe(true);
}

browserTest(
  'Public Courses 4.11: Teacher authors & validates blocks, Admin approves, Guest is denied, and Student completes lessons & mandatory quiz',
  async ({ livePage: teacherPage, browser, request }) => {
    const env = loadLiveQaEnv();
    test.skip(!env.adminAvailable, ADMIN_UNAVAILABLE);
    test.setTimeout(300_000);

    const adminSession = await adminLogin(request, env);
    const adminHeaders = apiAuth(adminSession.token);

    const teacher = await registerAndVerifyUser(request, { role: 'TEACHER', tag: 'pcrs_author' });
    const otherTeacher = await registerAndVerifyUser(request, {
      role: 'TEACHER',
      tag: 'pcrs_other',
    });
    const student = await registerAndVerifyUser(request, {
      role: 'STUDENT',
      tag: 'pcrs_learner',
    });
    const teacherHeaders = apiAuth(tokenOf(teacher));
    const otherTeacherHeaders = apiAuth(tokenOf(otherTeacher));
    const studentHeaders = apiAuth(tokenOf(student));

    const courseTitle = buildQaIdentifier('course_411');
    const lesson1Title = `${buildQaIdentifier('lesson_bfs', 36)} Preview`;
    const lesson2Title = `${buildQaIdentifier('lesson_dijkstra', 36)} Locked`;
    const quizTitle = `${buildQaIdentifier('quiz_bfs', 36)} Check`;
    const xssPayload =
      '## Graph Traversal\nBreadth-first search visits vertices layer by layer. <img src=x onerror="window.__qaCourseXss=1"><script>window.__qaCourseXss=1</script>';

    let courseId = '';
    let revisionId = '';

    await test.step('Teacher creates course draft via UI and rejects empty/vague/XSS/IDOR authoring inputs', async () => {
      // Student RBAC: cannot create course draft
      const studentCreate = await request.post(COURSES, {
        headers: studentHeaders,
        data: { title: buildQaIdentifier('forbidden_student_course'), level: 'BEGINNER' },
      });
      expectBackend(studentCreate);
      expect(studentCreate.status()).toBe(403);

      await uiLogin(teacherPage, teacher.username, teacher.password);
      await teacherPage.getByRole('link', { name: 'Course authoring', exact: true }).click();
      await expect(teacherPage).toHaveURL(/\/teacher\/courses$/, { timeout: WAIT });
      await teacherPage.getByRole('button', { name: 'New course draft' }).click();

      const createForm = teacherPage
        .locator('form')
        .filter({ hasText: 'Create Public Course Draft' });
      await expect(createForm).toBeVisible({ timeout: WAIT });
      await createForm.locator('input[type="text"][maxlength="255"]').fill(courseTitle);
      await createForm
        .locator('textarea')
        .fill('Live E2E verification course for SRS 4.11 Public Courses.');
      await createForm.locator('select').selectOption('INTERMEDIATE');
      await createForm.locator('input[type="text"][maxlength="80"]').fill('Graphs');
      await createForm.locator('input[type="number"]').fill('45');

      const [createRes] = await Promise.all([
        waitApi(teacherPage, COURSES, 'POST'),
        createForm.getByRole('button', { name: 'Create draft' }).click(),
      ]);
      const created = await apiData<CourseSummary>(createRes, 201);
      courseId = created.id;
      recordCreatedQaEntity({
        entityType: 'course',
        identifier: courseTitle,
        id: courseId,
        tag: 'course_411',
      });

      await expect(teacherPage).toHaveURL(new RegExp(`/teacher/courses/${courseId}/edit$`), {
        timeout: WAIT,
      });

      // Boundary 1: Submitting an empty course with 0 lessons is rejected (422 COURSE_EMPTY)
      const [emptySubmitRes] = await Promise.all([
        waitApi(teacherPage, `${COURSES}/${courseId}/review-requests`, 'POST'),
        teacherPage.getByRole('button', { name: 'Submit for review' }).click(),
      ]);
      expectBackend(emptySubmitRes);
      expect(emptySubmitRes.status()).toBe(422);
      await expect(teacherPage.getByRole('alert')).toBeVisible({ timeout: WAIT });

      // Boundary 2: Lesson with whitespace-only TEXT block is rejected via UI Save revision (400)
      await teacherPage.getByRole('tab', { name: /Lessons/i }).click();
      await teacherPage.getByRole('button', { name: 'Add lesson' }).click();
      await teacherPage.getByPlaceholder('Markdown content...').fill('   ');
      const [blankBlockRes] = await Promise.all([
        waitApi(teacherPage, `${COURSES}/${courseId}/contribution`, 'PUT'),
        teacherPage.getByRole('button', { name: 'Save revision' }).click(),
      ]);
      expectBackend(blankBlockRes);
      expect(blankBlockRes.status()).toBe(400);
      await expect(teacherPage.getByRole('alert')).toContainText(/empty/i, { timeout: WAIT });

      // Boundary 3: Unsafe IMAGE URLs (javascript: XSS, plain http://, non-image extension) & invalid quiz options rejected
      for (const badImageUrl of [
        'javascript:alert(1)',
        'http://example.com/diagram.png',
        'https://example.com/payload.exe',
      ]) {
        const badImageRes = await request.put(`${COURSES}/${courseId}/contribution`, {
          headers: teacherHeaders,
          data: {
            title: courseTitle,
            description: 'Validation check',
            level: 'INTERMEDIATE',
            topic: 'Graphs',
            estimatedMinutes: 45,
            lessons: [
              {
                title: 'Unsafe Image Lesson',
                estimatedMinutes: 10,
                preview: false,
                blocks: [{ type: 'IMAGE', imageUrl: badImageUrl, alt: 'bad' }],
              },
            ],
            quizzes: [],
          },
        });
        expectBackend(badImageRes);
        expect(badImageRes.status(), `Unsafe image URL ${badImageUrl} must return 400`).toBe(400);
      }

      const invalidQuizRes = await request.put(`${COURSES}/${courseId}/contribution`, {
        headers: teacherHeaders,
        data: {
          title: courseTitle,
          description: 'Invalid quiz check',
          level: 'INTERMEDIATE',
          topic: 'Graphs',
          estimatedMinutes: 45,
          lessons: [
            {
              title: 'Valid Lesson',
              estimatedMinutes: 10,
              preview: true,
              blocks: [{ type: 'TEXT', text: 'Valid markdown paragraph.' }],
            },
          ],
          quizzes: [
            {
              title: 'Broken Quiz',
              mandatory: true,
              completionRule: 'SINGLE_CHOICE' as unknown as string,
              questions: [],
            },
          ],
        },
      });
      expectBackend(invalidQuizRes);
      expect(invalidQuizRes.status()).toBe(400);

      // Cross-teacher IDOR: another Teacher cannot read, overwrite, or submit author's contribution
      const idorRead = await request.get(`${COURSES}/${courseId}/contribution`, {
        headers: otherTeacherHeaders,
      });
      expectBackend(idorRead);
      expect([403, 404]).toContain(idorRead.status());

      const idorWrite = await request.put(`${COURSES}/${courseId}/contribution`, {
        headers: otherTeacherHeaders,
        data: {
          title: 'Hijacked Title',
          level: 'BEGINNER',
          lessons: [
            {
              title: 'Hijack',
              estimatedMinutes: 5,
              preview: true,
              blocks: [{ type: 'TEXT', text: 'Hijacked' }],
            },
          ],
          quizzes: [],
        },
      });
      expectBackend(idorWrite);
      expect([403, 404]).toContain(idorWrite.status());
    });

    await test.step('Teacher authors 2 lessons (with XSS probe & code block) + mandatory quiz and submits for review', async () => {
      // Lesson 1 (already added on Lessons tab): Free preview + XSS probe in Markdown + Python CODE block
      const lessonCards = teacherPage
        .locator('form')
        .locator('div')
        .filter({ hasText: 'Content Blocks' });
      const lessonTitleInputs = teacherPage.locator(
        'label:has-text("Title *") + input, label:has-text("Title *") input',
      );
      await lessonTitleInputs.first().fill(lesson1Title);
      await teacherPage.getByLabel('Free preview lesson').first().check();
      await teacherPage.getByPlaceholder('Markdown content...').first().fill(xssPayload);

      await teacherPage.getByRole('button', { name: 'Add block' }).first().click();
      const blockTypeSelects = teacherPage.locator('select').filter({ hasText: 'TEXT (Markdown)' });
      await blockTypeSelects.nth(1).selectOption('CODE');
      await teacherPage.getByPlaceholder('Language (e.g. java, python)').fill('python');
      await teacherPage
        .getByPlaceholder('Code snippet...')
        .fill('from collections import deque\nqueue = deque([0])');

      // Lesson 2: Locked lesson (preview unchecked) with prerequisite note
      await teacherPage.getByRole('button', { name: 'Add lesson' }).click();
      await lessonTitleInputs.nth(1).fill(lesson2Title);
      await teacherPage
        .getByPlaceholder('Prerequisite note (optional)')
        .nth(1)
        .fill('Complete the BFS preview lesson first');
      await teacherPage
        .getByPlaceholder('Markdown content...')
        .nth(1)
        .fill("Dijkstra's shortest-path algorithm maintains tentative distances in a min-heap.");
      expect(await lessonCards.count()).toBeGreaterThanOrEqual(2);

      // Quizzes tab: add 1 mandatory PASSING_SCORE (70%) single-choice quiz
      await teacherPage.getByRole('tab', { name: /Quizzes/i }).click();
      await teacherPage.getByRole('button', { name: 'Add quiz' }).click();
      await teacherPage
        .locator('label:has-text("Quiz Title *") + input, label:has-text("Quiz Title *") input')
        .first()
        .fill(quizTitle);
      await teacherPage
        .getByPlaceholder('Question prompt...')
        .fill('Which data structure gives standard BFS its FIFO layer order?');
      await teacherPage.getByLabel('Quiz 1 question 1 option 1 text').fill('Queue (FIFO)');
      await teacherPage.getByLabel('Quiz 1 question 1 option 2 text').fill('Stack (LIFO)');

      const [saveRes] = await Promise.all([
        waitApi(teacherPage, `${COURSES}/${courseId}/contribution`, 'PUT'),
        teacherPage.getByRole('button', { name: 'Save revision' }).click(),
      ]);
      expectBackend(saveRes);
      expect(saveRes.status()).toBe(200);
      await expect(teacherPage.getByRole('status')).toContainText(/Revision saved/i, {
        timeout: WAIT,
      });

      const [submitRes] = await Promise.all([
        waitApi(teacherPage, `${COURSES}/${courseId}/review-requests`, 'POST'),
        teacherPage.getByRole('button', { name: 'Submit for review' }).click(),
      ]);
      const submitted = await apiData<ContributionSummary>(submitRes, 200);
      expect(submitted.status).toBe('PENDING_REVIEW');
      revisionId = submitted.revisionId;

      await expect(
        teacherPage.getByText(
          'This revision is currently pending admin review and cannot be edited until reviewed.',
        ),
      ).toBeVisible({ timeout: WAIT });

      // Editing while PENDING_REVIEW returns 409 COURSE_REVIEW_PENDING
      const editWhilePending = await request.put(`${COURSES}/${courseId}/contribution`, {
        headers: teacherHeaders,
        data: {
          title: courseTitle,
          level: 'INTERMEDIATE',
          lessons: [
            {
              title: lesson1Title,
              estimatedMinutes: 15,
              preview: true,
              blocks: [{ type: 'TEXT', text: 'Locked edit attempt' }],
            },
          ],
          quizzes: [],
        },
      });
      expectBackend(editWhilePending);
      expect(editWhilePending.status()).toBe(409);
    });

    await test.step('Admin inspects pending revision in UI, rejects blank-reason changes request, then approves & publishes', async () => {
      const adminContext = await browser.newContext({ baseURL: BASE_URL });
      const adminPage = await adminContext.newPage();
      const adminMonitor = attachBackendAndErrorMonitor(adminPage);
      try {
        await seedBrowserSession(adminPage, adminSession);
        const [queueRes] = await Promise.all([
          waitApi(adminPage, `${ADMIN_COURSES}/reviews`, 'GET'),
          adminPage.goto('/admin/courses'),
        ]);
        expectBackend(queueRes);
        expect(queueRes.status()).toBe(200);

        const inspectLink = adminPage.locator(`a[href="/admin/courses/reviews/${revisionId}"]`);
        await expect(adminPage.getByText(courseTitle, { exact: true }).first()).toBeVisible({
          timeout: WAIT,
        });
        await expect(inspectLink).toBeVisible({ timeout: WAIT });
        await inspectLink.click();
        await expect(adminPage).toHaveURL(
          new RegExp(`/admin/courses/reviews/${revisionId}$`),
          { timeout: WAIT },
        );

        // Request changes without reason must be rejected both in UI (alert) and on Backend API (400)
        await adminPage.getByRole('button', { name: 'Request changes' }).click();
        await expect(adminPage.getByRole('alert')).toContainText(/reason is required/i, {
          timeout: WAIT,
        });
        const missingReasonRes = await request.post(`${ADMIN_COURSES}/${courseId}/reviews`, {
          headers: adminHeaders,
          data: { decision: 'CHANGES_REQUESTED', reason: '   ' },
        });
        expectBackend(missingReasonRes);
        expect(missingReasonRes.status()).toBe(400);

        // Approve & publish
        await adminPage
          .locator('textarea')
          .fill('Approved & published by live QA after verifying lesson blocks and quiz.');
        const publishCheckbox = adminPage.getByLabel('Publish course upon approval');
        if (!(await publishCheckbox.isChecked())) {
          await publishCheckbox.check();
        }
        const [approveRes] = await Promise.all([
          waitApi(adminPage, `${ADMIN_COURSES}/${courseId}/reviews`, 'POST'),
          adminPage.getByRole('button', { name: 'Approve' }).click(),
        ]);
        const approved = await apiData<ContributionSummary>(approveRes, 200);
        expect(approved.status).toBe('APPROVED');
        expect(approved.publicationStatus).toBe('PUBLISHED');

        await expect(adminPage).toHaveURL(/\/admin\/courses$/, { timeout: WAIT });
        await adminPage
          .getByRole('tablist', { name: 'Admin course views' })
          .getByRole('tab', { name: 'All Courses' })
          .click();
        await adminPage.getByRole('searchbox', { name: 'Search courses' }).fill(courseTitle);
        await expect(adminPage.getByText(courseTitle, { exact: true }).first()).toBeVisible({
          timeout: WAIT,
        });
        adminMonitor.assertNoServerOrPageErrors();
      } finally {
        adminMonitor.detach();
        await adminContext.close();
      }
    });

    let lesson1Id = '';
    let lesson2Id = '';
    let quizId = '';

    await test.step('Guest is redirected from courses and denied catalog and detail API access', async () => {
      const guestContext = await browser.newContext({ baseURL: BASE_URL });
      const guestPage = await guestContext.newPage();
      const guestMonitor = attachBackendAndErrorMonitor(guestPage);
      try {
        await guestPage.goto('/courses');
        await expect(guestPage).toHaveURL(LOGIN_URL, { timeout: WAIT });

        for (const path of [COURSES, `${COURSES}/${courseId}`]) {
          const response = await request.get(path);
          expectBackend(response);
          expect(response.status()).toBe(401);
        }

        const detail = await apiData<CourseDetailDto>(
          await request.get(`${COURSES}/${courseId}`, { headers: studentHeaders }),
          200,
        );
        expect(detail.course.title).toBe(courseTitle);
        expect(detail.lessons).toHaveLength(2);
        expect(detail.quizzes).toHaveLength(1);
        lesson1Id = detail.lessons.find((l) => l.preview)?.id ?? detail.lessons[0].id;
        lesson2Id = detail.lessons.find((l) => !l.preview)?.id ?? detail.lessons[1].id;
        quizId = detail.quizzes[0].id;

        // Guest cannot enroll or open learner workspace routes without signing in
        const guestEnroll = await request.post(`${COURSES}/${courseId}/enrollments`);
        expectBackend(guestEnroll);
        expect(guestEnroll.status()).toBe(401);

        for (const protectedPath of [
          `/student/courses/${courseId}`,
          `/student/courses/${courseId}/lessons/${lesson1Id}`,
          `/student/courses/${courseId}/quizzes/${quizId}`,
        ]) {
          await guestPage.goto(protectedPath);
          await expect(guestPage).toHaveURL(LOGIN_URL, { timeout: WAIT });
        }

        guestMonitor.assertNoServerOrPageErrors();
      } finally {
        guestMonitor.detach();
        await guestContext.close();
      }
    });

    await test.step('Student browses catalog, previews Lesson 1 with sanitized XSS, enrolls, completes lessons & mandatory quiz to 100%', async () => {
      const studentContext = await browser.newContext({ baseURL: BASE_URL });
      const studentPage = await studentContext.newPage();
      const studentMonitor = attachBackendAndErrorMonitor(studentPage);
      try {
        await uiLogin(studentPage, student.username, student.password);
        await studentPage.goto('/courses');
        await expect(studentPage).toHaveURL(/\/student\/courses(?:[?#].*)?$/, { timeout: WAIT });

        // Adversarial fuzz search on catalog UI
        const searchBox = studentPage.getByRole('searchbox', {
          name: 'Search courses by title',
        });
        await searchBox.fill(`%_'"><script>window.__qaCatalogXss=1</script>`);
        await expect(studentPage.getByText(/No courses match/i)).toBeVisible({ timeout: WAIT });
        expect(
          await studentPage.evaluate(() => Reflect.get(window, '__qaCatalogXss')),
        ).toBeUndefined();

        // Filter to our exact newly published course
        await studentPage.getByRole('button', { name: 'Clear filters' }).first().click();
        await searchBox.fill(courseTitle);
        await studentPage.getByLabel('Filter by topic').fill('Graphs');
        await expect(studentPage.getByRole('link', { name: courseTitle })).toBeVisible({
          timeout: WAIT,
        });
        await studentPage.getByRole('link', { name: courseTitle }).click();
        await expect(studentPage).toHaveURL(new RegExp(`/student/courses/${courseId}$`), {
          timeout: WAIT,
        });

        // Unenrolled CourseDetailPage: Lesson 1 has "Preview", Lesson 2 is "Locked", Quiz requires enrollment
        await expect(studentPage.getByRole('link', { name: 'Preview' })).toBeVisible({
          timeout: WAIT,
        });
        await expect(studentPage.getByText('Locked', { exact: true })).toBeVisible();
        await expect(studentPage.getByText('Enroll to take quiz', { exact: true })).toBeVisible();

        // Unenrolled Student cannot read locked Lesson 2 via API
        const lockedLessonRes = await request.get(
          `${COURSES}/${courseId}/lessons/${lesson2Id}`,
          { headers: studentHeaders },
        );
        expectBackend(lockedLessonRes);
        expect(lockedLessonRes.status()).toBe(403);

        // Open free preview Lesson 1 and verify DOMPurify strips <script> & onerror XSS
        await studentPage.getByRole('link', { name: 'Preview' }).click();
        await expect(studentPage).toHaveURL(
          new RegExp(`/student/courses/${courseId}/lessons/${lesson1Id}$`),
          { timeout: WAIT },
        );
        await expect(
          studentPage.getByText(/You are viewing a free preview lesson/i),
        ).toBeVisible({ timeout: WAIT });
        await expect(
          studentPage.getByText('Breadth-first search visits vertices layer by layer.'),
        ).toBeVisible();
        expect(
          await studentPage.evaluate(() => Reflect.get(window, '__qaCourseXss')),
        ).toBeUndefined();
        expect(await studentPage.locator('main script').count()).toBe(0);

        // Return to CourseDetailPage via breadcrumb link and Enroll
        await studentPage.getByRole('link', { name: 'Course overview' }).click();
        await expect(studentPage).toHaveURL(new RegExp(`/student/courses/${courseId}$`), {
          timeout: WAIT,
        });
        const [enrollRes] = await Promise.all([
          waitApi(studentPage, `${COURSES}/${courseId}/enrollments`, 'POST'),
          studentPage.getByRole('button', { name: 'Enroll in course' }).click(),
        ]);
        expectBackend(enrollRes);
        expect(enrollRes.status()).toBe(200);
        await expect(studentPage.getByRole('progressbar')).toBeVisible({ timeout: WAIT });

        // Complete Lesson 1 & Lesson 2 via CourseLearningPage
        await studentPage.getByRole('link', { name: 'Open' }).first().click();
        await expect(studentPage).toHaveURL(
          new RegExp(`/student/courses/${courseId}/lessons/${lesson1Id}$`),
          { timeout: WAIT },
        );
        const [completeL1] = await Promise.all([
          waitApi(studentPage, `${COURSES}/${courseId}/lessons/${lesson1Id}/completion`, 'POST'),
          studentPage.getByRole('button', { name: 'Mark as completed' }).click(),
        ]);
        expectBackend(completeL1);
        expect(completeL1.status()).toBe(200);
        await expect(studentPage.getByRole('button', { name: 'Completed' })).toBeDisabled({
          timeout: WAIT,
        });

        // Once started, unenroll is blocked with 409 COURSE_ALREADY_STARTED
        const unenrollAfterStart = await request.delete(
          `${COURSES}/${courseId}/enrollments/me`,
          { headers: studentHeaders },
        );
        expectBackend(unenrollAfterStart);
        expect(unenrollAfterStart.status()).toBe(409);

        // Navigate to Lesson 2 via Next button and complete it
        await studentPage.getByRole('button', { name: 'Next' }).click();
        await expect(studentPage).toHaveURL(
          new RegExp(`/student/courses/${courseId}/lessons/${lesson2Id}$`),
          { timeout: WAIT },
        );
        const [completeL2] = await Promise.all([
          waitApi(studentPage, `${COURSES}/${courseId}/lessons/${lesson2Id}/completion`, 'POST'),
          studentPage.getByRole('button', { name: 'Mark as completed' }).click(),
        ]);
        const progressAfterLessons = await apiData<{
          status: string;
          progressPercent: number;
        }>(completeL2, 200);
        expect(progressAfterLessons.status).toBe('IN_PROGRESS');
        expect(progressAfterLessons.progressPercent).toBeLessThan(100);

        // Take mandatory course quiz: Attempt #1 wrong answer (0% -> NOT completed), Attempt #2 right answer (100% -> COMPLETED)
        await studentPage.getByRole('link', { name: 'Course overview' }).click();
        await expect(studentPage).toHaveURL(new RegExp(`/student/courses/${courseId}$`), {
          timeout: WAIT,
        });
        await studentPage.getByRole('link', { name: /View quiz & attempts/i }).click();
        await expect(studentPage).toHaveURL(
          new RegExp(`/student/courses/${courseId}/quizzes/${quizId}$`),
          { timeout: WAIT },
        );

        // Attempt 1: wrong option
        await studentPage.getByRole('button', { name: 'Start new attempt' }).click();
        await studentPage.getByLabel('Stack (LIFO)').check();
        await studentPage.getByRole('button', { name: 'Submit quiz' }).click();
        await studentPage.getByRole('button', { name: 'Confirm submit' }).click();
        await expect(studentPage.getByText('0%').first()).toBeVisible({ timeout: WAIT });

        const progressAfterFailedQuiz = await apiData<{
          status: string;
          progressPercent: number;
        }>(await request.get(`${COURSES}/${courseId}/progress`, { headers: studentHeaders }), 200);
        expect(progressAfterFailedQuiz.status).toBe('IN_PROGRESS');

        // Attempt 2: correct option
        await studentPage.getByRole('button', { name: 'Back to quiz overview' }).click();
        await studentPage.getByRole('button', { name: 'Start new attempt' }).click();
        await studentPage.getByLabel('Queue (FIFO)').check();
        await studentPage.getByRole('button', { name: 'Submit quiz' }).click();
        await studentPage.getByRole('button', { name: 'Confirm submit' }).click();
        await expect(studentPage.getByText('100%').first()).toBeVisible({ timeout: WAIT });

        // Verify 100% COMPLETED on CourseDetailPage and My Learning tab via SPA navigation
        await studentPage.getByRole('link', { name: 'Back to course' }).click();
        await expect(studentPage).toHaveURL(new RegExp(`/student/courses/${courseId}$`), {
          timeout: WAIT,
        });
        const finalProgress = await apiData<{
          status: string;
          progressPercent: number;
          completedMandatoryQuizzes: number;
        }>(await request.get(`${COURSES}/${courseId}/progress`, { headers: studentHeaders }), 200);
        expect(finalProgress).toMatchObject({
          status: 'COMPLETED',
          progressPercent: 100,
          completedMandatoryQuizzes: 1,
        });
        await expect(studentPage.getByText('100%').first()).toBeVisible({ timeout: WAIT });

        await studentPage.getByRole('link', { name: 'Public courses', exact: true }).click();
        await studentPage
          .getByRole('tablist', { name: 'Course views' })
          .getByRole('tab', { name: 'My Learning' })
          .click();
        await expect(studentPage).toHaveURL(/tab=my-learning/, { timeout: WAIT });
        await expect(studentPage.getByRole('link', { name: courseTitle }).first()).toBeVisible({
          timeout: WAIT,
        });

        // Admin hard-delete guard: course with learner history returns 409 COURSE_HAS_LEARNING_DATA
        const deleteWithHistory = await request.delete(`${ADMIN_COURSES}/${courseId}`, {
          headers: adminHeaders,
        });
        expectBackend(deleteWithHistory);
        expect(deleteWithHistory.status()).toBe(409);

        studentMonitor.assertNoServerOrPageErrors();
      } finally {
        studentMonitor.detach();
        await studentContext.close();
      }
    });
  },
);

browserTest(
  'Reports & Exports 4.15: Teacher classroom analytics/exports and Admin system reports enforce RBAC, IDOR, date boundaries, fuzz safety, and valid CSV/XLSX downloads',
  async ({ livePage: teacherPage, browser, request }) => {
    const env = loadLiveQaEnv();
    test.skip(!env.adminAvailable, ADMIN_UNAVAILABLE);
    test.setTimeout(300_000);

    const adminSession = await adminLogin(request, env);
    const adminHeaders = apiAuth(adminSession.token);

    const teacher = await registerAndVerifyUser(request, { role: 'TEACHER', tag: 'rpt_owner' });
    const otherTeacher = await registerAndVerifyUser(request, {
      role: 'TEACHER',
      tag: 'rpt_other',
    });
    const student = await registerAndVerifyUser(request, {
      role: 'STUDENT',
      tag: 'rpt_student',
    });
    const teacherHeaders = apiAuth(tokenOf(teacher));
    const otherTeacherHeaders = apiAuth(tokenOf(otherTeacher));
    const studentHeaders = apiAuth(tokenOf(student));

    let classroomId = '';

    await test.step('Seed QA classroom activity (lesson completion + graded quiz submission) for live analytics & exports', async () => {
      const className = buildQaIdentifier('rpt_classroom');
      const createdClass = await apiData<{ id: string; classCode: string }>(
        await request.post(CLASSROOMS, {
          headers: teacherHeaders,
          data: {
            name: className,
            description: 'Live QA 4.15 analytics classroom',
            joinMode: 'AUTO_JOIN',
          },
        }),
        201,
      );
      classroomId = createdClass.id;
      recordCreatedQaEntity({
        entityType: 'classroom',
        identifier: className,
        id: classroomId,
        tag: 'rpt_classroom',
      });

      const joinRes = await request.post(`${CLASSROOMS}/join`, {
        headers: studentHeaders,
        data: { classCode: createdClass.classCode },
      });
      expectBackend(joinRes);
      expect([200, 201]).toContain(joinRes.status());

      // Publish a classroom lesson & mark completed by Student
      const lessonTitle = buildQaIdentifier('rpt_lesson');
      const lesson = await apiData<{ id: string }>(
        await request.post(`${CLASSROOMS}/${classroomId}/lessons`, {
          headers: teacherHeaders,
          data: {
            title: lessonTitle,
            content: 'Analytics verification lesson content.',
          },
        }),
        201,
      );
      recordCreatedQaEntity({
        entityType: 'lesson',
        identifier: lessonTitle,
        id: lesson.id,
        tag: 'rpt_lesson',
      });
      const pubLesson = await request.patch(
        `${CLASSROOMS}/${classroomId}/lessons/${lesson.id}/publish`,
        { headers: teacherHeaders },
      );
      expectBackend(pubLesson);
      expect([200, 204]).toContain(pubLesson.status());

      const completeLesson = await request.post(
        `${CLASSROOMS}/${classroomId}/lessons/${lesson.id}/complete`,
        { headers: studentHeaders },
      );
      expectBackend(completeLesson);
      expect([200, 204]).toContain(completeLesson.status());

      // Publish a graded classroom quiz & submit 100% attempt by Student
      const questionId = randomUUID();
      const optCorrect = randomUUID();
      const optWrong = randomUUID();
      const quizTitle = buildQaIdentifier('rpt_quiz');
      const quiz = await apiData<{ id: string }>(
        await request.post(`${CLASSROOMS}/${classroomId}/quizzes`, {
          headers: teacherHeaders,
          data: {
            title: quizTitle,
            durationSeconds: 600,
            graded: true,
            maxAttempts: 1,
            allowLate: false,
            shuffleQuestions: false,
            shuffleAnswers: false,
            releasePolicy: 'IMMEDIATE',
            timeoutMode: 'AUTO_SUBMIT',
            questions: [
              {
                id: questionId,
                prompt: 'Time complexity of binary search?',
                type: 'SINGLE_CHOICE',
                scoring: 'ALL_OR_NOTHING',
                points: 10,
                options: [
                  { id: optCorrect, text: 'O(log n)', correct: true },
                  { id: optWrong, text: 'O(n^2)', correct: false },
                ],
              },
            ],
          },
        }),
        201,
      );
      recordCreatedQaEntity({
        entityType: 'quiz',
        identifier: quizTitle,
        id: quiz.id,
        tag: 'rpt_quiz',
      });
      const pubQuiz = await request.post(
        `${CLASSROOMS}/${classroomId}/quizzes/${quiz.id}/publish`,
        { headers: teacherHeaders },
      );
      expectBackend(pubQuiz);
      expect(pubQuiz.status()).toBe(200);

      const attempt = await apiData<{ id: string }>(
        await request.post(`${CLASSROOMS}/${classroomId}/quizzes/${quiz.id}/attempts`, {
          headers: studentHeaders,
        }),
        201,
      );
      await apiData(
        await request.put(
          `${CLASSROOMS}/${classroomId}/quizzes/${quiz.id}/attempts/${attempt.id}/answers`,
          {
            headers: studentHeaders,
            data: {
              questionId,
              selectedOptionIds: [optCorrect],
              expectedVersion: 0,
              idempotencyKey: randomUUID(),
            },
          },
        ),
        200,
      );
      await apiData(
        await request.post(
          `${CLASSROOMS}/${classroomId}/quizzes/${quiz.id}/attempts/${attempt.id}/submit`,
          { headers: studentHeaders },
        ),
        200,
      );
    });

    await test.step('TeacherReportsPage renders live classroom analytics, validates date bounds, exports valid CSV & XLSX, and enforces cross-teacher 403 IDOR', async () => {
      // API boundary & IDOR checks on /api/v1/classrooms/{classId}/reports/analytics and gradebook/export
      const analyticsPath = `${CLASSROOMS}/${classroomId}/reports/analytics`;
      const gradebookExportPath = `${CLASSROOMS}/${classroomId}/gradebook/export`;

      for (const badParams of [
        { from: '2026-12-05', to: '2026-12-05' },
        { from: '2026-12-08', to: '2026-12-05' },
        { from: 'invalid-date', to: '2026-12-05' },
      ]) {
        const badRes = await request.get(analyticsPath, {
          headers: teacherHeaders,
          params: badParams,
        });
        expectBackend(badRes);
        expect(badRes.status(), `Analytics must reject ${JSON.stringify(badParams)}`).toBe(400);
      }

      for (const unauthorizedHeaders of [otherTeacherHeaders, studentHeaders, adminHeaders]) {
        const deniedAnalytics = await request.get(analyticsPath, {
          headers: unauthorizedHeaders,
        });
        expectBackend(deniedAnalytics);
        expect(deniedAnalytics.status()).toBe(403);
      }

      const idorExport = await request.get(gradebookExportPath, {
        headers: otherTeacherHeaders,
        params: { format: 'csv' },
      });
      expectBackend(idorExport);
      expect(idorExport.status()).toBe(403);

      // Navigate as owning Teacher from Classroom Overview -> Reports & Export
      await uiLogin(teacherPage, teacher.username, teacher.password);
      await teacherPage.goto(`/teacher/classrooms/${classroomId}`);
      const reportsLink = teacherPage.getByRole('link', { name: /Reports & Export/i });
      await expect(reportsLink).toBeVisible({ timeout: WAIT });
      await reportsLink.click();
      await expect(teacherPage).toHaveURL(
        new RegExp(`/teacher/classrooms/${classroomId}/reports$`),
        { timeout: WAIT },
      );

      await expect(
        teacherPage.getByRole('heading', { name: 'Classroom Reports & Export' }),
      ).toBeVisible({ timeout: WAIT });
      await expect(teacherPage.getByText(student.username).first()).toBeVisible({ timeout: WAIT });

      // Inverted date range (from > to) in UI shows validation alert & disables Apply
      const fromInput = teacherPage.locator('#report-from-date');
      const toInput = teacherPage.locator('#report-to-date');
      await fromInput.fill('2026-12-20');
      await toInput.fill('2026-12-01');
      await expect(
        teacherPage.getByRole('form', { name: 'Report filters' }).getByRole('alert'),
      ).toContainText(/after end date/i, { timeout: WAIT });
      await expect(teacherPage.getByRole('button', { name: 'Apply' })).toBeDisabled();

      // Reset to valid range and verify XSS/SQLi keyword filter safety if search input is shown
      await teacherPage.getByRole('button', { name: 'Reset' }).click();
      const searchInput = teacherPage.locator('#report-search-query');
      if ((await searchInput.count()) > 0) {
        await searchInput.fill(`%_'"><script>window.__qaRptXss=1</script>`);
        await teacherPage.getByRole('button', { name: 'Apply' }).click();
        expect(
          await teacherPage.evaluate(() => Reflect.get(window, '__qaRptXss')),
        ).toBeUndefined();
        await teacherPage.getByRole('button', { name: 'Reset' }).click();
        await expect(teacherPage.getByText(student.username).first()).toBeVisible({
          timeout: WAIT,
        });
      }

      // Trigger CSV download via UI button & verify non-empty CSV headers + student row
      const [teacherCsvDownload] = await Promise.all([
        teacherPage.waitForEvent('download', { timeout: WAIT }),
        teacherPage.getByRole('button', { name: /Export CSV/i }).click(),
      ]);
      expect(teacherCsvDownload.suggestedFilename().toLowerCase()).toMatch(/\.csv$/);
      const teacherCsvBytes = await readDownloadBytes(teacherCsvDownload);
      const teacherCsvText = assertCsvBytes(teacherCsvBytes, ['username']);
      expect(teacherCsvText).toContain(student.username);

      // Trigger XLSX download via UI button & verify PK\x03\x04 magic bytes
      const [teacherXlsxDownload] = await Promise.all([
        teacherPage.waitForEvent('download', { timeout: WAIT }),
        teacherPage.getByRole('button', { name: /Export Excel/i }).click(),
      ]);
      expect(teacherXlsxDownload.suggestedFilename().toLowerCase()).toMatch(/\.xlsx$/);
      const teacherXlsxBytes = await readDownloadBytes(teacherXlsxDownload);
      assertXlsxMagicBytes(teacherXlsxBytes);

      // Cross-teacher browser IDOR check: otherTeacher visiting /teacher/classrooms/:id/reports never sees student data
      const otherContext = await browser.newContext({ baseURL: BASE_URL });
      const otherPage = await otherContext.newPage();
      const otherMonitor = attachBackendAndErrorMonitor(otherPage);
      try {
        await uiLogin(otherPage, otherTeacher.username, otherTeacher.password);
        await otherPage.goto(`/teacher/classrooms/${classroomId}/reports`);
        await expect(otherPage.getByText(student.username)).toBeHidden();
        otherMonitor.assertNoServerOrPageErrors();
      } finally {
        otherMonitor.detach();
        await otherContext.close();
      }
    });

    await test.step('AdminReportsPage (/admin/reports/system) exports valid CSV & XLSX, enforces 403 RBAC for Student/Teacher, and handles fuzz params without 5xx', async () => {
      // RBAC: Guest -> 401, Student & Teacher -> 403 on all system report preview & export endpoints
      for (const reportType of ['users', 'classrooms', 'content', 'judge']) {
        const guestPreview = await request.get(`${ADMIN_REPORTS}/${reportType}`);
        expectBackend(guestPreview);
        expect(guestPreview.status()).toBe(401);

        for (const nonAdminHeaders of [studentHeaders, teacherHeaders]) {
          const deniedPreview = await request.get(`${ADMIN_REPORTS}/${reportType}`, {
            headers: nonAdminHeaders,
          });
          expectBackend(deniedPreview);
          expect(deniedPreview.status()).toBe(403);

          const deniedExport = await request.get(`${ADMIN_REPORTS}/${reportType}/export`, {
            headers: nonAdminHeaders,
            params: { format: 'csv' },
          });
          expectBackend(deniedExport);
          expect(deniedExport.status()).toBe(403);
        }
      }

      // Fuzz & boundary validation on SystemReportController
      const badRequests: Array<{ path: string; params: Record<string, string> }> = [
        { path: `${ADMIN_REPORTS}/unknown_type`, params: {} },
        { path: `${ADMIN_REPORTS}/users`, params: { from: '2026-12-10', to: '2026-12-05' } },
        { path: `${ADMIN_REPORTS}/users`, params: { from: '2026-12-05', to: '2026-12-05' } },
        { path: `${ADMIN_REPORTS}/users`, params: { sort: 'passwordHash,asc' } },
        { path: `${ADMIN_REPORTS}/users`, params: { role: '<script>alert(1)</script>' } },
        { path: `${ADMIN_REPORTS}/users`, params: { page: '-1' } },
        { path: `${ADMIN_REPORTS}/users`, params: { size: '99999' } },
        { path: `${ADMIN_REPORTS}/judge`, params: { period: "bad_period'--" } },
        { path: `${ADMIN_REPORTS}/users/export`, params: { format: 'pdf' } },
      ];
      for (const badReq of badRequests) {
        const res = await request.get(badReq.path, {
          headers: adminHeaders,
          params: badReq.params,
        });
        expectBackend(res);
        expect(res.status(), `Expected 400 for ${badReq.path} ${JSON.stringify(badReq.params)}`).toBe(
          400,
        );
      }

      // Fuzz unknown query param q=%_'<script> across all 4 reportTypes -> 0 5xx
      for (const reportType of ['users', 'classrooms', 'content', 'judge']) {
        const fuzzed = await request.get(`${ADMIN_REPORTS}/${reportType}`, {
          headers: adminHeaders,
          params: { q: "%_'<script>alert(1)</script>" },
        });
        expectBackend(fuzzed);
        expect([200, 400]).toContain(fuzzed.status());
      }

      // Verify all 4 backend reportType CSV + XLSX exports return valid headers & PK\x03\x04
      const expectedColumns: Record<string, string[]> = {
        users: ['role', 'username', 'email', 'status', 'createdAt'],
        classrooms: ['status', 'name', 'classCode', 'joinMode', 'createdAt'],
        content: ['contentType', 'title', 'author', 'publicationStatus'],
        judge: ['period', 'startsAt', 'endsAt', 'officialSubmissionCount'],
      };
      for (const [reportType, cols] of Object.entries(expectedColumns)) {
        const csvRes = await request.get(`${ADMIN_REPORTS}/${reportType}/export`, {
          headers: adminHeaders,
          params: { format: 'csv' },
        });
        expectBackend(csvRes);
        expect(csvRes.status()).toBe(200);
        assertCsvBytes(Buffer.from(await csvRes.body()), cols);

        const xlsxRes = await request.get(`${ADMIN_REPORTS}/${reportType}/export`, {
          headers: adminHeaders,
          params: { format: 'xlsx' },
        });
        expectBackend(xlsxRes);
        expect(xlsxRes.status()).toBe(200);
        assertXlsxMagicBytes(Buffer.from(await xlsxRes.body()));
      }

      // UI verification on /admin/reports -> System reports (/admin/reports/system)
      const adminContext = await browser.newContext({ baseURL: BASE_URL });
      const adminPage = await adminContext.newPage();
      const adminMonitor = attachBackendAndErrorMonitor(adminPage);
      try {
        await seedBrowserSession(adminPage, adminSession);
        await adminPage.goto('/admin/reports');
        const systemReportsLink = adminPage.getByRole('link', { name: 'System reports' });
        await expect(systemReportsLink).toBeVisible({ timeout: WAIT });
        await systemReportsLink.click();
        await expect(adminPage).toHaveURL(/\/admin\/reports\/system$/, { timeout: WAIT });
        await expect(
          adminPage.getByRole('heading', { name: 'System Reports & Export' }),
        ).toBeVisible({ timeout: WAIT });

        // Wait for initial live report dataset to load without error alert
        await expect(adminPage.getByText('Loading system report...')).toBeHidden({
          timeout: WAIT,
        });
        await expect(
          adminPage.getByRole('button', { name: /Export CSV/i }),
        ).toBeEnabled({ timeout: WAIT });

        // Inverted date range validation on Admin UI
        await adminPage.locator('#report-from-date').fill('2026-12-25');
        await adminPage.locator('#report-to-date').fill('2026-12-01');
        await expect(
          adminPage.getByRole('form', { name: 'Report filters' }).getByRole('alert'),
        ).toContainText(/after end date/i, { timeout: WAIT });
        await expect(adminPage.getByRole('button', { name: 'Apply' })).toBeDisabled();
        await adminPage.getByRole('button', { name: 'Reset' }).click();
        await expect(
          adminPage.getByRole('button', { name: /Export CSV/i }),
        ).toBeEnabled({ timeout: WAIT });

        // Keyword fuzz input in Admin UI if rendered
        const adminSearch = adminPage.locator('#report-search-query');
        if ((await adminSearch.count()) > 0) {
          await adminSearch.fill(`%_'<script>window.__qaAdminRptXss=1</script>`);
          await adminPage.getByRole('button', { name: 'Apply' }).click();
          expect(
            await adminPage.evaluate(() => Reflect.get(window, '__qaAdminRptXss')),
          ).toBeUndefined();
          await adminPage.getByRole('button', { name: 'Reset' }).click();
        }

        // Download CSV & XLSX from AdminReportsPage UI
        const [adminCsvDownload] = await Promise.all([
          adminPage.waitForEvent('download', { timeout: WAIT }),
          adminPage.getByRole('button', { name: /Export CSV/i }).click(),
        ]);
        expect(adminCsvDownload.suggestedFilename().toLowerCase()).toMatch(/\.csv$/);
        const adminCsvBytes = await readDownloadBytes(adminCsvDownload);
        assertCsvBytes(adminCsvBytes, ['role', 'username', 'email', 'status', 'createdAt']);

        const [adminXlsxDownload] = await Promise.all([
          adminPage.waitForEvent('download', { timeout: WAIT }),
          adminPage.getByRole('button', { name: /Export Excel/i }).click(),
        ]);
        expect(adminXlsxDownload.suggestedFilename().toLowerCase()).toMatch(/\.xlsx$/);
        const adminXlsxBytes = await readDownloadBytes(adminXlsxDownload);
        assertXlsxMagicBytes(adminXlsxBytes);

        adminMonitor.assertNoServerOrPageErrors();
      } finally {
        adminMonitor.detach();
        await adminContext.close();
      }
    });
  },
);
