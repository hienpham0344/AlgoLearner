import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type {
  CreatePracticeInput,
  PracticeDetail,
  PracticeStatus,
  ProgressView,
  SubmissionView,
  TeacherTestcase,
  TestcaseInput,
  UpdatePracticeInput,
} from '../src/features/classroom/practice/types';

const base = 'http://127.0.0.1:3101';
const classroomId = 'class-tp-1';
const teacherId = 'teacher-owner-1';
const nowTs = '2026-11-28T09:00:00Z';

const pageEnvelope = <T,>(items: T[], page = 0) => ({
  items: items.slice(page * 20, page * 20 + 20),
  pagination: {
    page,
    size: 20,
    totalElements: items.length,
    totalPages: Math.max(1, Math.ceil(items.length / 20)),
    isFirst: page === 0,
    isLast: (page + 1) * 20 >= items.length,
  },
});

interface MockRecord {
  detail: PracticeDetail;
  testcasesByVersion: Record<number, TeacherTestcase[]>;
  progress: ProgressView[];
  submissions: SubmissionView[];
}

async function setupTeacherPracticeFixture(
  page: Page,
  options: { role?: 'TEACHER' | 'STUDENT'; ownerId?: string } = {},
) {
  const role = options.role ?? 'TEACHER';
  const user = {
    id: role === 'TEACHER' ? teacherId : 'student-1',
    username: role === 'TEACHER' ? 'prof_linh' : 'learner_an',
    fullName: role === 'TEACHER' ? 'Prof. Linh' : 'Learner An',
    email: `${role.toLowerCase()}@example.test`,
    role,
    lifecycleStatus: 'ACTIVE',
  };

  const p1Id = 'prac-interval-merge';
  const p2Id = 'prac-draft-parens';
  const records: MockRecord[] = [
    {
      detail: {
        id: p1Id,
        classroomId,
        lessonId: 'lesson-1',
        title: 'Disjoint Interval Consolidation',
        description:
          'Merge all overlapping intervals `[l_i, r_i]` for $1 \\le n \\le 10^5$.\n\n### Constraints\n- $0 \\le l_i \\le r_i \\le 10^9$',
        problemType: 'STANDARD_IO',
        allowedLanguages: ['JAVA', 'PYTHON'],
        starterCode: {
          JAVA: 'public class Main {\n  public static void main(String[] args) {}\n}\n',
          PYTHON: 'def main():\n    pass\n',
        },
        timeLimitMs: 2000,
        memoryLimitMb: 256,
        status: 'PUBLISHED',
        available: true,
        testcaseVersion: 1,
        completionStatus: null,
        sampleTestcases: [
          { id: 'tc-1', input: '4\n1 3\n2 6\n8 10\n15 18', expectedOutput: '1 6\n8 10\n15 18', orderIndex: 0 },
        ],
        createdAt: nowTs,
        updatedAt: nowTs,
      },
      testcasesByVersion: {
        1: [
          {
            id: 'tc-1',
            version: 1,
            input: '4\n1 3\n2 6\n8 10\n15 18',
            expectedOutput: '1 6\n8 10\n15 18',
            sample: true,
            orderIndex: 0,
          },
          {
            id: 'tc-2',
            version: 1,
            input: '2\n1 4\n4 5',
            expectedOutput: '1 5',
            sample: false,
            orderIndex: 1,
          },
        ],
      },
      progress: [
        { studentId: 'stu-1', username: 'minh_anh', status: 'COMPLETED', completedAt: '2026-11-28T10:20:00Z' },
        { studentId: 'stu-2', username: 'quoc_bao', status: 'NOT_COMPLETED', completedAt: null },
      ],
      submissions: [
        {
          id: 'sub-1',
          practiceId: p1Id,
          studentId: 'stu-1',
          studentUsername: 'minh_anh',
          language: 'JAVA',
          code: 'public class Main { public static void main(String[] a) { System.out.println("1 6"); } }',
          testcaseVersion: 1,
          verdict: 'ACCEPTED',
          testsPassed: 2,
          totalTests: 2,
          runtimeMs: 42,
          memoryKb: 19200,
          rejudgeStatus: null,
          submittedAt: '2026-11-28T10:20:00Z',
        },
        {
          id: 'sub-2',
          practiceId: p1Id,
          studentId: 'stu-2',
          studentUsername: 'quoc_bao',
          language: 'PYTHON',
          code: 'print("wrong")',
          testcaseVersion: 1,
          verdict: 'WRONG_ANSWER',
          testsPassed: 1,
          totalTests: 2,
          runtimeMs: 31,
          memoryKb: 8400,
          rejudgeStatus: null,
          submittedAt: '2026-11-28T10:35:00Z',
        },
      ],
    },
    {
      detail: {
        id: p2Id,
        classroomId,
        lessonId: null,
        title: 'Balanced Delimiter Depth',
        description: 'Return maximum bracket depth or `-1`.',
        problemType: 'FUNCTION_METHOD',
        allowedLanguages: ['JAVA', 'PYTHON'],
        starterCode: {
          JAVA: 'class Solution { int maxDepth(String s) { return 0; } }',
          PYTHON: 'def max_depth(s: str) -> int:\n    return 0',
        },
        timeLimitMs: 1000,
        memoryLimitMb: 256,
        status: 'DRAFT',
        available: false,
        testcaseVersion: 1,
        completionStatus: null,
        sampleTestcases: [{ id: 'tc-d1', input: '{[()]}', expectedOutput: '3', orderIndex: 0 }],
        createdAt: nowTs,
        updatedAt: nowTs,
      },
      testcasesByVersion: {
        1: [{ id: 'tc-d1', version: 1, input: '{[()]}', expectedOutput: '3', sample: true, orderIndex: 0 }],
      },
      progress: [
        { studentId: 'stu-1', username: 'minh_anh', status: 'NOT_COMPLETED', completedAt: null },
      ],
      submissions: [],
    },
  ];

  let nextId = 100;
  const headers = { 'x-algolearner-source': 'backend' };

  await page.addInitScript(({ seededUser }) => {
    localStorage.setItem('algolearner_token', 'tp-e2e-token');
    localStorage.setItem('algolearner_user', JSON.stringify(seededUser));
  }, { seededUser: user });

  await page.route('**/api/v1/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace('/api/v1', '');
    const method = req.method();
    const ok = (data: unknown, status = 200) =>
      route.fulfill({ status, headers, json: { success: true, data, timestamp: nowTs } });
    const fail = (status: number, message: string, errorCode = 'VALIDATION_FAILED') =>
      route.fulfill({ status, headers, json: { success: false, errorCode, message, timestamp: nowTs, path } });

    const classroomRecord = {
      id: classroomId,
      name: 'Data Structures & Algorithms',
      description: 'Weekly problem-solving and sandbox practice',
      status: 'ACTIVE',
      classCode: 'DSA2026A',
      codeExpiresAt: null,
      codeLocked: false,
      joiningOpen: true,
      joinMode: 'AUTO_JOIN',
      ownerId: options.ownerId ?? teacherId,
      createdAt: nowTs,
      updatedAt: nowTs,
    };

    if (path === '/status') return ok({ source: 'backend' });
    if (path === '/auth/me') return ok(user);
    if (path === '/classrooms' && method === 'GET') {
      return ok(pageEnvelope([classroomRecord]));
    }
    if (path === `/classrooms/${classroomId}`) {
      return ok(classroomRecord);
    }
    if (path === `/classrooms/${classroomId}/members`) return ok(pageEnvelope([]));
    if (path === `/classrooms/${classroomId}/requests` || path === `/classrooms/${classroomId}/join-requests`) {
      return ok(pageEnvelope([]));
    }
    if (path === `/classrooms/${classroomId}/invitations`) return ok(pageEnvelope([]));
    if (path === `/classrooms/${classroomId}/announcements`) return ok(pageEnvelope([]));
    if (path === `/classrooms/${classroomId}/assignments`) return ok([]);
    if (path === `/classrooms/${classroomId}/quizzes`) return ok(pageEnvelope([]));
    if (path === `/classrooms/${classroomId}/lessons/capabilities`) {
      return ok({ uploadsAvailable: false, activityLinkingAvailable: false, allowedExtensions: [] });
    }
    if (path === `/classrooms/${classroomId}/lessons`) {
      return ok(pageEnvelope([{ id: 'lesson-1', classroomId, title: 'Week 1: Sliding Window & Intervals', status: 'PUBLISHED' }]));
    }

    const pracPrefix = `/classrooms/${classroomId}/practices`;
    if (path === pracPrefix && method === 'GET') {
      return ok(pageEnvelope(records.map(r => r.detail)));
    }

    if (role !== 'TEACHER') {
      return fail(403, 'Only owning Teacher can manage classroom practices.', 'FORBIDDEN');
    }

    if (path === pracPrefix && method === 'POST') {
      const body = req.postDataJSON() as CreatePracticeInput;
      const id = `prac-new-${++nextId}`;
      const tcList: TeacherTestcase[] = (body.testcases ?? []).map((tc, i) => ({
        id: `tc-new-${++nextId}`,
        version: 1,
        input: tc.input,
        expectedOutput: tc.expectedOutput,
        sample: tc.sample,
        orderIndex: tc.orderIndex ?? i,
      }));
      const status: PracticeStatus = body.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT';
      const detail: PracticeDetail = {
        id,
        classroomId,
        lessonId: body.lessonId ?? null,
        title: body.title,
        description: body.description ?? '',
        problemType: body.problemType,
        allowedLanguages: body.allowedLanguages,
        starterCode: body.starterCode ?? {},
        timeLimitMs: body.timeLimitMs ?? 2000,
        memoryLimitMb: body.memoryLimitMb ?? 256,
        status,
        available: status === 'PUBLISHED',
        testcaseVersion: 1,
        completionStatus: null,
        sampleTestcases: tcList.filter(t => t.sample),
        createdAt: nowTs,
        updatedAt: nowTs,
      };
      records.unshift({
        detail,
        testcasesByVersion: { 1: tcList },
        progress: [{ studentId: 'stu-1', username: 'minh_anh', status: 'NOT_COMPLETED', completedAt: null }],
        submissions: [],
      });
      return ok(detail, 201);
    }

    const match = path.match(/^\/classrooms\/[^/]+\/practices\/([^/]+)(?:\/(status|testcases|progress|submissions)(?:\/([^/]+)(?:\/(rejudge))?)?)?$/);
    if (!match) return fail(404, 'Not found', 'RESOURCE_NOT_FOUND');

    const [, pId, sub, subId, action] = match;
    const record = records.find(r => r.detail.id === pId);
    if (!record) return fail(404, 'Practice not found', 'RESOURCE_NOT_FOUND');

    if (!sub && method === 'GET') return ok(record.detail);
    if (!sub && method === 'PATCH') {
      const patch = req.postDataJSON() as UpdatePracticeInput;
      if (patch.title) record.detail.title = patch.title;
      if (patch.description !== undefined) record.detail.description = patch.description;
      return ok(record.detail);
    }
    if (!sub && method === 'DELETE') {
      const idx = records.findIndex(r => r.detail.id === pId);
      if (idx >= 0) records.splice(idx, 1);
      return route.fulfill({ status: 204, headers });
    }
    if (sub === 'status' && method === 'POST') {
      const { status } = req.postDataJSON() as { status: PracticeStatus };
      record.detail.status = status;
      record.detail.available = status === 'PUBLISHED';
      return ok(record.detail);
    }
    if (sub === 'testcases') {
      const rejudge = url.searchParams.get('rejudge') === 'true';
      if (method === 'GET') {
        return ok(record.testcasesByVersion[record.detail.testcaseVersion] ?? []);
      }
      if (method === 'POST') {
        const body = req.postDataJSON() as TestcaseInput;
        const currVer = record.detail.testcaseVersion;
        if (record.submissions.some(s => s.testcaseVersion === currVer)) {
          const nextVer = currVer + 1;
          record.testcasesByVersion[nextVer] = (record.testcasesByVersion[currVer] ?? []).map(tc => ({
            ...tc,
            id: `tc-copy-${++nextId}`,
            version: nextVer,
          }));
          record.detail.testcaseVersion = nextVer;
        }
        if (rejudge) {
          record.submissions = record.submissions.map(s => ({ ...s, rejudgeStatus: 'PENDING_REJUDGE' }));
        }
        const v = record.detail.testcaseVersion;
        const list = (record.testcasesByVersion[v] ??= []);
        const created: TeacherTestcase = {
          id: `tc-added-${++nextId}`,
          version: v,
          input: body.input,
          expectedOutput: body.expectedOutput,
          sample: body.sample,
          orderIndex: list.length,
        };
        list.push(created);
        return ok(created, 201);
      }
      if (subId && method === 'PUT') {
        const body = req.postDataJSON() as TestcaseInput;
        const v = record.detail.testcaseVersion;
        const list = record.testcasesByVersion[v] ?? [];
        const existing = list.find(tc => tc.id === subId);
        if (!existing) return fail(404, 'Testcase not found', 'RESOURCE_NOT_FOUND');
        existing.input = body.input;
        existing.expectedOutput = body.expectedOutput;
        existing.sample = body.sample;
        return ok(existing);
      }
      if (subId && method === 'DELETE') {
        const v = record.detail.testcaseVersion;
        record.testcasesByVersion[v] = (record.testcasesByVersion[v] ?? []).filter(tc => tc.id !== subId);
        return route.fulfill({ status: 204, headers });
      }
    }
    if (sub === 'progress' && method === 'GET') return ok(pageEnvelope(record.progress));
    if (sub === 'submissions' && subId && action === 'rejudge' && method === 'POST') {
      const target = record.submissions.find(s => s.id === subId);
      if (!target) return fail(404, 'Submission not found', 'RESOURCE_NOT_FOUND');
      const currentTotal = (record.testcasesByVersion[record.detail.testcaseVersion] ?? []).length || target.totalTests;
      target.verdict = 'ACCEPTED';
      target.testsPassed = currentTotal;
      target.totalTests = currentTotal;
      target.testcaseVersion = record.detail.testcaseVersion;
      target.runtimeMs = 28;
      target.memoryKb = 10240;
      target.rejudgeStatus = null;
      const prog = record.progress.find(p => p.studentId === target.studentId);
      if (prog) {
        prog.status = 'COMPLETED';
        prog.completedAt = nowTs;
      }
      return ok(target);
    }
    if (sub === 'submissions' && method === 'GET') {
      const stu = url.searchParams.get('studentId');
      const filtered = stu ? record.submissions.filter(s => s.studentId === stu) : record.submissions;
      return ok(pageEnvelope(filtered));
    }

    return fail(404, 'Unhandled mock route');
  });

  return { records };
}

test('TP-E2E-01: Classroom Practice Studio Library, Switcher, Editorial Overview, Testcases, Progress, Inspector & Authoring', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await setupTeacherPracticeFixture(page, { role: 'TEACHER' });

  // 1. Classroom Detail -> Practice nav link -> Practice Studio (Library Screen A)
  await page.goto(`${base}/teacher/classrooms/${classroomId}`);
  const practiceLink = page.getByRole('navigation', { name: 'Classroom sections' }).getByRole('link', { name: 'Practice', exact: true });
  await expect(practiceLink).toBeVisible();
  await practiceLink.click();

  await expect(page).toHaveURL(new RegExp(`/teacher/classrooms/${classroomId}/practice$`));
  await expect(page.locator('.classroom-summary-card')).toHaveCount(1);
  await expect(
    page.getByRole('navigation', { name: 'Classroom sections' }).getByRole('link', { name: 'Practice', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'Practice Studio' })).toBeVisible();
  // Confirm duplicate breadcrumb eliminated (only topbar hierarchy remains)
  await expect(page.locator('.ps-studio .ps-crumb-trail')).toHaveCount(0);
  // Confirm root-cause fix: segmented filter rail has no vertical overflow/arrows
  const tabMetrics = await page.evaluate(() => {
    const el = document.querySelector('.ps-segmented-tabs');
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { scrollH: el.scrollHeight, clientH: el.clientHeight, overflowY: cs.overflowY };
  });
  expect(tabMetrics).toBeTruthy();
  expect(tabMetrics!.scrollH).toBeLessThanOrEqual(tabMetrics!.clientH);
  expect(tabMetrics!.overflowY).toBe('visible');

  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Disjoint Interval Consolidation' })).toBeVisible();
  await page.mouse.move(10, 10);
  await page.screenshot({ path: '../docs/feature/teacher-practice-library-after.png', animations: 'disabled' });

  // Differentiated empty filter state ("No archived exercises.")
  await page.getByRole('tab', { name: /Archived/ }).click();
  await expect(page.getByRole('heading', { name: 'No archived exercises.' })).toBeVisible();
  await page.getByRole('button', { name: 'View all exercises' }).click();

  // Optional Section 11 Quick Preview Drawer (Statement + Public Sample only, Escape close)
  await page.getByRole('button', { name: 'Quick preview Disjoint Interval Consolidation' }).click({ force: true });
  const quickPreview = page.getByRole('dialog', { name: 'Disjoint Interval Consolidation' });
  await expect(quickPreview).toBeVisible();
  await expect(quickPreview.locator('.katex').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(quickPreview).toHaveCount(0);

  // Filter Library by search, open Draft item, verify Back preserves filters
  await page.getByPlaceholder('Search exercises…').fill('Balanced');
  await expect(page.getByRole('link', { name: 'Balanced Delimiter Depth' })).toBeVisible();
  await page.getByRole('link', { name: 'Balanced Delimiter Depth' }).click();

  await expect(page).toHaveURL(new RegExp(`/teacher/classrooms/${classroomId}/practice/prac-draft-parens$`));
  await expect(page.locator('.classroom-summary-card')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Back to Practice', exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Classroom breadcrumb' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Balanced Delimiter Depth', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeDisabled();

  // Verify returning to Library preserves search filter ("Balanced")
  await page.getByRole('link', { name: 'Practice Library' }).click();
  await expect(page).toHaveURL(/q=Balanced/);
  await expect(page.getByPlaceholder('Search exercises…')).toHaveValue('Balanced');
  await page.getByRole('button', { name: 'Clear exercise search' }).click();

  // 2. Open Disjoint Interval Consolidation -> Screen B + Editorial Screen C
  await page.getByRole('link', { name: 'Disjoint Interval Consolidation' }).click();
  await expect(page).toHaveURL(new RegExp(`/teacher/classrooms/${classroomId}/practice/prac-interval-merge$`));
  await expect(page.locator('.katex').first()).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Exercise configuration' })).toBeVisible();
  await page.screenshot({ path: '../docs/feature/teacher-practice-detail-overview-after.png', animations: 'disabled' });

  // Adaptive Practice Switcher test (keyboard Escape & jump)
  await page.getByRole('button', { name: 'Switch exercise' }).click();
  await expect(page.getByRole('dialog', { name: /Switch from Disjoint Interval Consolidation/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // 3. Screen E Student Progress -> Verify hero & hover transitions -> Click student row -> Screen F Submissions
  await page.getByRole('tab', { name: 'Student Progress' }).click();
  await expect(page.getByText('50%')).toBeVisible();
  await expect(page.getByText('1 of 2 students completed')).toBeVisible();

  const progressHeroFeaturedBg = await page
    .locator('.ps-progress-hero-featured')
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(progressHeroFeaturedBg).toBe('rgb(24, 24, 24)');

  await page.screenshot({ path: '../docs/feature/teacher-practice-progress-after.png', animations: 'disabled' });

  const quocBaoRow = page.locator('.ps-progress-table tbody tr', { hasText: 'quoc_bao' });
  await quocBaoRow.hover();
  await expect
    .poll(async () =>
      quocBaoRow.evaluate((row) => {
        const firstTd = row.querySelector('td');
        const avatar = row.querySelector('.ps-avatar-badge');
        return {
          tdBg: firstTd ? getComputedStyle(firstTd).backgroundColor : '',
          tdRailWidth: firstTd ? getComputedStyle(firstTd).backgroundSize.split(' ')[0] : '',
          avatarBg: avatar ? getComputedStyle(avatar).backgroundColor : '',
          avatarColor: avatar ? getComputedStyle(avatar).color : '',
        };
      }),
    )
    .toEqual({
      tdBg: 'rgb(246, 246, 244)',
      tdRailWidth: '3px',
      avatarBg: 'rgb(23, 23, 23)',
      avatarColor: 'rgb(255, 255, 255)',
    });

  await page.screenshot({ path: '../docs/feature/teacher-practice-progress-hover.png' });

  await page.getByRole('button', { name: 'quoc_bao', exact: true }).click();

  await expect(page).toHaveURL(/tab=submissions.*studentId=stu-2/);
  const submissionRowBtn = page.getByRole('button', { name: 'quoc_bao', exact: true }).first();
  await expect(submissionRowBtn).toBeVisible();

  // Section 11: Contextual Right Submission Inspector + Source Code + Expand + Escape
  await submissionRowBtn.click();
  const inspector = page.getByRole('dialog', { name: 'quoc_bao' });
  await expect(inspector).toBeVisible();
  await expect(inspector.getByRole('region', { name: 'Submitted source code' })).toContainText('print("wrong")', { timeout: 15000 });
  await page.screenshot({ path: '../docs/feature/teacher-practice-inspector-after.png', animations: 'disabled' });

  await inspector.getByRole('button', { name: 'Expand', exact: true }).click();
  await expect(inspector).toHaveAttribute('data-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(inspector).toHaveAttribute('data-expanded', 'false');
  await page.keyboard.press('Escape');
  await expect(inspector).toHaveCount(0);

  // Browser Back returns cleanly to Student Progress tab
  await page.goBack();
  await expect(page).toHaveURL(/tab=progress/);

  // 4. Screen D Testcases Workspace + Versioned Testcase Guard & ?rejudge=true
  await page.getByRole('tab', { name: /Testcases/ }).click();
  await expect(page.getByText(/Versioned Testcases \(v1\)/)).toBeVisible();
  await page.getByLabel('Flag older submissions as Pending Rejudge').check();
  await page.getByRole('button', { name: 'Add testcase' }).click();
  await page.getByLabel('Visible (Sample)', { exact: false }).count();
  await page.getByLabel('Standard Input / Arguments').fill('1\n5 10');
  await page.getByLabel('Expected Output').fill('5 10');
  await page.locator('.ps-tc-composer button[type="submit"]').click();
  await expect(page.getByText('Testcases v2')).toBeVisible();
  await page.getByRole('tab', { name: /Submissions/ }).click();
  await expect(page.getByText('Pending rejudge').first()).toBeVisible();

  // Rejudge single submission via SubmissionInspector and verify verdict + progress sync
  await page.getByRole('button', { name: 'quoc_bao', exact: true }).first().click();
  const rejudgeInspector = page.getByRole('dialog', { name: 'quoc_bao' });
  await expect(rejudgeInspector.getByText('Pending rejudge')).toBeVisible();
  await rejudgeInspector.getByRole('button', { name: 'Rejudge submission', exact: true }).click();
  await expect(rejudgeInspector.getByText('Submission rejudged against current testcases.')).toBeVisible();
  await expect(rejudgeInspector.getByText('Accepted')).toBeVisible();
  await expect(rejudgeInspector.getByText('Pending rejudge')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Student Progress' }).click();
  await expect(page.getByText('100%')).toBeVisible();
  await expect(page.getByText('2 of 2 students completed')).toBeVisible();

  // 5. Create Focus Workspace -> Switch Sections -> Live KaTeX Preview -> Create & Publish -> Lands on Detail Workspace
  await page.getByRole('link', { name: 'Practice Library' }).click();
  await page.getByRole('button', { name: 'New practice' }).click();
  await expect(page).toHaveURL(new RegExp(`/teacher/classrooms/${classroomId}/practice/new$`));
  await page.getByLabel('Exercise title *').fill('Matrix Prefix Sum');
  await page.getByRole('tablist', { name: 'Exercise workspace sections' }).getByRole('tab', { name: /Statement/ }).click();
  await page.getByLabel('Problem statement Markdown').fill('Compute 2D sum for $N \\times M$ grid.');
  await expect(page.getByRole('complementary', { name: 'Live student view preview' }).locator('.katex').first()).toBeVisible();
  await page.getByRole('button', { name: 'Create & Publish' }).click();

  await expect(page).toHaveURL(new RegExp(`/teacher/classrooms/${classroomId}/practice/prac-new-`));
  await expect(page.getByRole('heading', { name: 'Matrix Prefix Sum', level: 1 })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Matrix Prefix Sum', level: 1 })).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.ps-studio .monaco-editor .line-numbers').first()).toBeVisible({ timeout: 15000 });

  // 6. Axe Accessibility Audit (WCAG 2.2 AA including color-contrast!) & Multi-Viewport Overflow QA
  const axeResult = await new AxeBuilder({ page })
    .include('.ps-studio')
    .analyze();
  expect(axeResult.violations.filter(v => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);

  for (const width of [1920, 1440, 1280, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(fits).toBeTruthy();
  }
  await page.screenshot({ path: '../docs/feature/teacher-practice-mobile-after.png', animations: 'disabled' });
});

test('TP-E2E-02: Student role cannot access Teacher Practice authoring routes', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await setupTeacherPracticeFixture(page, { role: 'STUDENT' });

  await page.goto(`${base}/teacher/classrooms/${classroomId}/practice`);
  await expect(page).toHaveURL(/\/dashboard/);
});

test('TP-E2E-03: Realistic stress QA — long title, long KaTeX math, 300-line code & no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { records } = await setupTeacherPracticeFixture(page, { role: 'TEACHER' });
  records[0].detail.title =
    'Extremely Long Dynamic Programming Optimization Exercise Title With Segment Trees And Convex Hull Trick Across Arbitrary Dimensions';
  records[0].detail.description =
    '### Formulation\n$$\n\\sum_{i=1}^{n} \\sum_{j=i}^{n} \\left( a_i \\cdot b_j + c_{i,j} \\cdot d_{j,i} + \\frac{x_i^2 + y_j^2}{\\sqrt{i + j + 1}} \\right)\n$$\n\n' +
    '### Long Unbroken Constraints\nCheck interval containment for $1 \\le l_i \\le r_i \\le 10^9$.\n';
  records[0].submissions[0].code = Array.from({ length: 240 }, (_, i) => `int value_${i} = ${i} * 2;`).join('\n');

  await page.goto(`${base}/teacher/classrooms/${classroomId}/practice/${records[0].detail.id}`);
  await expect(page.getByRole('heading', { name: /Extremely Long Dynamic Programming/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();

  await page.getByRole('tab', { name: /Submissions/ }).click();
  await page.getByRole('button', { name: 'minh_anh', exact: true }).first().click();
  await expect(page.getByRole('dialog', { name: 'minh_anh' })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();

  // Verify 125% & 150% zoom levels produce zero horizontal page overflow on Library
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${base}/teacher/classrooms/${classroomId}/practice`);
  for (const zoom of ['1.25', '1.5']) {
    await page.evaluate(z => {
      document.documentElement.style.zoom = z;
    }, zoom);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  }
  await page.evaluate(() => {
    document.documentElement.style.zoom = '';
  });
});

test('TP-E2E-04: Practice Studio overflow, portal menus, Quick Preview drawer & responsive layout contract', async ({ page }) => {
  const baseUrl = base;
  const classId = 'tp-refactor-e2e-class';

  const makeList = (count: number) =>
    Array.from({ length: count }, (_, idx) => {
      const i = idx + 1;
      return {
        id: `prac-ref-${i}`,
        classroomId: classId,
        lessonId: i % 2 === 1 ? 'lesson-ref-1' : null,
        title:
          i === 1 && count === 2
            ? 'Disjoint Interval Consolidation With Supercalifragilisticexpialidocious Boundary Edge Cases'
            : `Exercise ${String(i).padStart(2, '0')}: Shortest Path & Dynamic State Transition`,
        problemType: i % 2 === 1 ? 'STANDARD_IO' : 'FUNCTION_METHOD',
        status: i === 2 ? 'DRAFT' : i === count && count > 5 ? 'ARCHIVED' : 'PUBLISHED',
        available: i !== 2,
        allowedLanguages: i % 2 === 1 ? ['JAVA', 'PYTHON'] : ['PYTHON'],
        timeLimitMs: 1000 + i * 50,
        memoryLimitMb: 256,
        completionStatus: null,
        createdAt: `2026-11-28T${String(10 + (i % 12)).padStart(2, '0')}:00:00Z`,
        updatedAt: `2026-11-29T${String(10 + (i % 12)).padStart(2, '0')}:30:00Z`,
      };
    });

  const statementMd = [
    'Given $N$ closed intervals $[l_i, r_i]$, merge overlapping intervals.',
    '',
    'UnbrokenIdentifierCheck: `disjoint_interval_consolidation_super_long_token_without_spaces_1234567890_abcdef`',
    '',
    ...Array.from({ length: 14 }, (_, idx) => `${idx + 1}. Verify merged invariant on step ${idx + 1}.`),
  ].join('\n');

  let activeCount = 2;

  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const headers = { 'x-algolearner-source': 'backend' };

    if (path === '/api/v1/status') {
      return route.fulfill({ status: 200, headers, json: { success: true, data: { source: 'backend' } } });
    }
    if (path === '/api/v1/auth/me') {
      return route.fulfill({
        status: 200,
        headers,
        json: {
          data: {
            id: 'teacher-e2e-4',
            username: 'teacher',
            email: 'teacher@algolearn.edu',
            fullName: 'Dr. Nguyen Minh',
            role: 'TEACHER',
            lifecycleStatus: 'ACTIVE',
          },
        },
      });
    }
    if (path === '/api/v1/auth/refresh-token') {
      return route.fulfill({ status: 401, headers, json: { message: 'No refresh' } });
    }
    if (path === `/api/v1/classrooms/${classId}`) {
      return route.fulfill({
        status: 200,
        headers,
        json: {
          data: {
            id: classId,
            name: 'Algorithms & Data Structures',
            description: 'Refactor verification classroom',
            status: 'ACTIVE',
            classCode: 'ALG26R',
            codeExpiresAt: null,
            codeLocked: false,
            joiningOpen: true,
            joinMode: 'OPEN',
            ownerId: 'teacher-e2e-4',
            createdAt: '2026-10-01T00:00:00Z',
            updatedAt: '2026-11-29T10:00:00Z',
          },
        },
      });
    }
    if (path === `/api/v1/classrooms/${classId}/lessons`) {
      return route.fulfill({
        status: 200,
        headers,
        json: {
          data: {
            items: [
              { id: 'lesson-ref-1', title: 'Sweep Line Fundamentals', status: 'PUBLISHED', updatedAt: '2026-11-28T09:00:00Z' },
            ],
            pagination: { page: 0, size: 20, totalElements: 1, totalPages: 1 },
          },
        },
      });
    }
    if (
      path === `/api/v1/classrooms/${classId}/members` ||
      path === `/api/v1/classrooms/${classId}/join-requests` ||
      path === `/api/v1/classrooms/${classId}/announcements` ||
      path === `/api/v1/classrooms/${classId}/quizzes`
    ) {
      return route.fulfill({
        status: 200,
        headers,
        json: {
          data: {
            items: [],
            pagination: { page: 0, size: 20, totalElements: 0, totalPages: 0 },
          },
        },
      });
    }
    if (path === `/api/v1/classrooms/${classId}/assignments`) {
      return route.fulfill({ status: 200, headers, json: { data: [] } });
    }
    if (path === `/api/v1/classrooms/${classId}/practices`) {
      const items = makeList(activeCount);
      return route.fulfill({
        status: 200,
        headers,
        json: {
          data: {
            items,
            pagination: { page: 0, size: 50, totalElements: items.length, totalPages: 1 },
          },
        },
      });
    }
    const detailMatch = path.match(/^\/api\/v1\/classrooms\/[^/]+\/practices\/([^/]+)$/);
    if (detailMatch) {
      const items = makeList(activeCount);
      const found = items.find(x => x.id === detailMatch[1]) || items[0];
      return route.fulfill({
        status: 200,
        headers,
        json: {
          data: {
            ...found,
            description: statementMd,
            starterCode: { PYTHON: 'def solve():\n    pass\n' },
            testcaseVersion: 2,
            sampleTestcases: [
              { id: 's1', input: '4\n1 3\n2 6', expectedOutput: '1 6', orderIndex: 0 },
              {
                id: 's2',
                input: '9'.repeat(64),
                expectedOutput: '1'.repeat(64),
                orderIndex: 1,
              },
            ],
          },
        },
      });
    }
    return route.fulfill({ status: 404, headers, json: { message: `Unhandled: ${path}` } });
  });

  await page.addInitScript(() => {
    window.localStorage.setItem('algolearner_token', 'tp-e2e-4-token');
    window.localStorage.setItem(
      'algolearner_user',
      JSON.stringify({
        id: 'teacher-e2e-4',
        username: 'teacher',
        email: 'teacher@algolearn.edu',
        fullName: 'Dr. Nguyen Minh',
        role: 'TEACHER',
        lifecycleStatus: 'ACTIVE',
      }),
    );
  });

  // 1) Two exercises at 1440x900 & 1280x800: zero internal scrollbars, no forced page scroll for footer
  for (const vp of [
    { width: 1440, height: 900 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(vp);
    await page.goto(`${baseUrl}/teacher/classrooms/${classId}/practice`);
    await expect(page.locator('.ps-library-row')).toHaveCount(2);

    const layoutCheck = await page.evaluate(() => {
      const col = document.querySelector('.ps-collection-surface') as HTMLElement;
      const cs = getComputedStyle(col);
      const footer = document.querySelector('.dashboard-footer') as HTMLElement;
      const actionCells = Array.from(document.querySelectorAll('.ps-col-actions'));
      const actionsUnclipped = actionCells.every(td => {
        const tdR = td.getBoundingClientRect();
        return Array.from(td.querySelectorAll('button')).every(
          b => b.getBoundingClientRect().left >= tdR.left - 1 && b.getBoundingClientRect().right <= tdR.right + 1,
        );
      });
      return {
        docOverflowX: document.documentElement.scrollWidth > window.innerWidth,
        docSH: document.documentElement.scrollHeight,
        innerH: window.innerHeight,
        footerBottom: Math.round(footer.getBoundingClientRect().bottom),
        colOverflowX: cs.overflowX,
        colOverflowY: cs.overflowY,
        colSW: col.scrollWidth,
        colCW: col.clientWidth,
        colSH: col.scrollHeight,
        colCH: col.clientHeight,
        actionsUnclipped,
      };
    });

    expect(layoutCheck.docOverflowX).toBe(false);
    expect(layoutCheck.colOverflowX).toBe('visible');
    expect(layoutCheck.colOverflowY).toBe('visible');
    expect(layoutCheck.colSW).toBeLessThanOrEqual(layoutCheck.colCW);
    expect(layoutCheck.colSH).toBeLessThanOrEqual(layoutCheck.colCH);
    expect(layoutCheck.actionsUnclipped).toBe(true);
  }

  // 2) Portal ActionMenu & Sort Listbox: document.body children, opaque surface, no table height growth
  await page.setViewportSize({ width: 1440, height: 900 });
  const preMenuColHeight = await page.locator('.ps-collection-surface').evaluate(el => el.scrollHeight);
  const row2ActionBtn = page.locator('.ps-library-row').nth(1).getByRole('button', { name: /Actions for/i });
  await row2ActionBtn.click();

  const portalMenu = page.locator('.ps-floating-portal-menu[role="menu"]');
  await expect(portalMenu).toBeVisible();
  await expect(portalMenu).toHaveCSS('opacity', '1');
  const menuState = await portalMenu.evaluate(el => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      isBodyChild: el.parentElement === document.body,
      bg: cs.backgroundColor,
      opacity: cs.opacity,
      insideViewport: r.top >= 12 && r.bottom <= window.innerHeight - 12 && r.right <= window.innerWidth - 12,
    };
  });
  expect(menuState).toEqual({
    isBodyChild: true,
    bg: 'rgb(255, 255, 255)',
    opacity: '1',
    insideViewport: true,
  });
  expect(await page.locator('.ps-collection-surface').evaluate(el => el.scrollHeight)).toBe(preMenuColHeight);
  await page.keyboard.press('Escape');
  await expect(portalMenu).toHaveCount(0);
  await expect(row2ActionBtn).toBeFocused();

  const sortBtn = page.locator('.ps-sort-trigger');
  await sortBtn.click();
  const sortMenu = page.locator('.ps-floating-portal-menu[role="listbox"]');
  await expect(sortMenu).toBeVisible();
  expect(await sortMenu.evaluate(el => el.parentElement === document.body)).toBe(true);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(sortMenu).toHaveCount(0);
  await expect(sortBtn).toContainText('Newest created');

  // 3) Quick Preview wide drawer: width clamp, opaque surface, scroll lock, fixed header/footer, Tab focus trap, Escape focus restore
  const eyeBtn = page.locator('.ps-library-row').first().getByRole('button', { name: /Quick preview/i });
  await eyeBtn.click();
  const drawer = page.locator('.ps-preview-drawer');
  const backdrop = page.locator('.ps-preview-backdrop');
  await expect(drawer).toBeVisible();
  await page.waitForTimeout(260);

  const drawerMetrics = await page.evaluate(() => {
    const d = document.querySelector('.ps-preview-drawer') as HTMLElement;
    const b = document.querySelector('.ps-preview-backdrop') as HTMLElement;
    const body = document.querySelector('.ps-preview-body') as HTMLElement;
    const header = document.querySelector('.ps-preview-header') as HTMLElement;
    const footer = document.querySelector('.ps-preview-footer') as HTMLElement;
    const ds = getComputedStyle(d);
    const bs = getComputedStyle(b);
    body.scrollTop = 220;
    return {
      isBodyChild: d.parentElement === document.body,
      backdropBeforeDrawer: b.nextElementSibling === d,
      width: Math.round(d.getBoundingClientRect().width),
      bg: ds.backgroundColor,
      opacity: ds.opacity,
      z: Number(ds.zIndex),
      backdropZ: Number(bs.zIndex),
      bodyOverflow: document.body.style.overflow,
      headerTopAfterScroll: Math.round(header.getBoundingClientRect().top),
      footerBottomAfterScroll: Math.round(footer.getBoundingClientRect().bottom),
      previewBodyNoHorizOverflow: body.scrollWidth <= body.clientWidth,
    };
  });
  expect(drawerMetrics.isBodyChild).toBe(true);
  expect(drawerMetrics.backdropBeforeDrawer).toBe(true);
  expect(drawerMetrics.width).toBeGreaterThanOrEqual(600);
  expect(drawerMetrics.width).toBeLessThanOrEqual(800);
  expect(drawerMetrics.bg).toBe('rgb(255, 255, 255)');
  expect(drawerMetrics.opacity).toBe('1');
  expect(drawerMetrics.z).toBeGreaterThan(drawerMetrics.backdropZ);
  expect(drawerMetrics.bodyOverflow).toBe('hidden');
  expect(drawerMetrics.headerTopAfterScroll).toBe(0);
  expect(drawerMetrics.footerBottomAfterScroll).toBe(900);
  expect(drawerMetrics.previewBodyNoHorizOverflow).toBe(true);

  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest('.ps-preview-drawer')))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  await expect(eyeBtn).toBeFocused();

  // 4) 20 rows, bottom-edge Portal collision flip, responsive consolidation
  activeCount = 20;
  await page.goto(`${baseUrl}/teacher/classrooms/${classId}/practice`);
  await expect(page.locator('.ps-library-row')).toHaveCount(20);
  expect(
    await page.locator('.ps-collection-surface').evaluate(el => el.scrollHeight === el.clientHeight && el.scrollWidth === el.clientWidth),
  ).toBe(true);

  await page.evaluate(() => {
    const btn = document.querySelectorAll('.ps-library-row')[19].querySelector('button[aria-label^="Actions for"]') as HTMLElement;
    const r = btn.getBoundingClientRect();
    window.scrollBy(0, r.bottom - window.innerHeight + 28);
  });
  await page.locator('.ps-library-row').nth(19).getByRole('button', { name: /Actions for/i }).click();
  await expect(portalMenu).toHaveAttribute('data-side', 'top');
  const flipRect = await portalMenu.evaluate(el => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, vh: window.innerHeight };
  });
  expect(flipRect.top).toBeGreaterThanOrEqual(12);
  expect(flipRect.bottom).toBeLessThanOrEqual(flipRect.vh - 12);
  await page.keyboard.press('Escape');

  for (const vp of [
    { width: 1920, height: 1080 },
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(vp);
    const resp = await page.evaluate(() => ({
      docOverflowX: document.documentElement.scrollWidth > window.innerWidth,
      colOverflowX:
        (document.querySelector('.ps-collection-surface') as HTMLElement).scrollWidth >
        (document.querySelector('.ps-collection-surface') as HTMLElement).clientWidth,
      lessonHidden: getComputedStyle(document.querySelector('.ps-col-lesson')!).display === 'none',
      statusHidden: getComputedStyle(document.querySelector('.ps-col-status')!).display === 'none',
      metaVisible: getComputedStyle(document.querySelector('.ps-row-responsive-meta')!).display !== 'none',
    }));
    expect(resp.docOverflowX).toBe(false);
    expect(resp.colOverflowX).toBe(false);
    if (vp.width <= 920) {
      expect(resp.lessonHidden).toBe(true);
      expect(resp.metaVisible).toBe(true);
    }
    if (vp.width <= 680) {
      expect(resp.statusHidden).toBe(true);
    }
  }

  // Mobile Quick Preview drawer must occupy 100% viewport width
  await page.locator('.ps-library-row').first().getByRole('button', { name: /Quick preview/i }).click();
  await expect(drawer).toBeVisible();
  expect(Math.round(await drawer.evaluate(el => el.getBoundingClientRect().width))).toBe(390);
});

test('TP-E2E-05: Focus Workspace New & Edit IDE authoring, section navigator, markdown tools, master-detail testcases, resizable preview & responsive modes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await setupTeacherPracticeFixture(page, { role: 'TEACHER' });

  // 1. Open New Exercise -> Focus Workspace Command Header & IDE Viewport
  await page.goto(`${base}/teacher/classrooms/${classroomId}/practice/new`);
  await expect(page.locator('.ps-focus-cmd-header')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Untitled exercise' })).toBeVisible();
  await expect(page.locator('.ps-focus-state-badge')).toHaveText('Unsaved draft');
  await expect(page.locator('.dashboard-page > .dashboard-topbar-path, .dashboard-topbar-path')).not.toContainText('New exercise');

  // Verify zero vertical viewport overflow in desktop IDE split mode & capture baseline
  const initialLayout = await page.evaluate(() => ({
    docOverflowX: document.documentElement.scrollWidth > window.innerWidth,
    docSH: document.documentElement.scrollHeight,
    innerH: window.innerHeight,
  }));
  expect(initialLayout.docOverflowX).toBe(false);
  expect(initialLayout.docSH).toBeLessThanOrEqual(initialLayout.innerH + 1);

  // 2. Overview: Document-style title + Portal FieldDropdowns
  const titleInput = page.getByLabel('Exercise title *');
  await titleInput.fill('Maximum Subarray Divide & Conquer');
  await expect(page.getByRole('heading', { level: 1, name: 'Maximum Subarray Divide & Conquer' })).toBeVisible();
  await expect(page.locator('.ps-focus-state-badge')).toHaveText('Unsaved changes');

  const preview = page.getByRole('complementary', { name: 'Live student view preview' });
  await expect(preview).toContainText('Maximum Subarray Divide & Conquer');

  const formatDropdown = page.getByRole('button', { name: /Problem format/i });
  await formatDropdown.click();
  const portalList = page.locator('.ps-floating-portal-menu[role="listbox"]');
  await expect(portalList).toBeVisible();
  await expect(portalList).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.getByRole('option', { name: /Function \/ Method/i }).click();
  await expect(portalList).toHaveCount(0);

  // 3. Statement Section: Formatting Toolbar, Math Portal Popover, Line Numbers Toggle & KaTeX Render
  const secTabs = page.getByRole('tablist', { name: 'Exercise workspace sections' });
  await secTabs.getByRole('tab', { name: /Statement/ }).click();
  const stmtBox = page.getByLabel('Problem statement Markdown');
  await expect(stmtBox).toBeVisible();
  await stmtBox.fill('Find max contiguous sum in array $A$ of length ');
  await page.getByRole('button', { name: 'Insert math expression' }).click();
  await page.getByRole('menuitem', { name: /Constraint range/i }).click();
  await expect(stmtBox).toHaveValue(/1 \\le n \\le 10\^5/);
  await expect(preview.locator('.katex').nth(1)).toBeVisible();
  await expect(preview.locator('.katex-html').nth(1)).toContainText('1≤n≤105');
  await expect(preview.locator('.ps-preview-markdown')).not.toContainText('$');

  // Toggle line numbers off and on cleanly
  const linesBtn = page.getByRole('button', { name: 'Lines' });
  await expect(page.locator('.ps-md-gutter')).toBeVisible();
  await linesBtn.click();
  await expect(page.locator('.ps-md-gutter')).toHaveCount(0);
  await linesBtn.click();
  await expect(page.locator('.ps-md-gutter')).toBeVisible();

  // 4. Configuration + Publish/Validation Navigation Guard (§18)
  await secTabs.getByRole('tab', { name: /Configuration/ }).click();
  const timeInput = page.locator('#ps-focus-time-input');
  await timeInput.fill('99999');

  // Switching to Overview & attempting Save as Draft must auto-navigate to Configuration & focus Time input
  await secTabs.getByRole('tab', { name: /Overview/ }).click();
  await page.getByRole('button', { name: 'Save as Draft' }).click();
  await expect(secTabs.getByRole('tab', { name: /Configuration/ })).toHaveAttribute('aria-selected', 'true');
  await expect(timeInput).toBeFocused();
  await expect(page.getByText(/Time limit must be an integer between 100 and 5000/)).toBeVisible();
  await timeInput.fill('1500');

  // 5. Starter Code Retention Across Language Switching (§10)
  await secTabs.getByRole('tab', { name: /Starter code/ }).click();
  await page.getByRole('tab', { name: 'Python 3' }).click();
  await page.waitForTimeout(200);
  await page.getByRole('tab', { name: 'Java 21' }).click();
  // Uncheck and recheck Java preserves existing starter values without error
  await secTabs.getByRole('tab', { name: /Configuration/ }).click();
  await page.getByRole('button', { name: 'Java 21' }).click();
  await expect(preview).toContainText('Python 3');
  await page.getByRole('button', { name: 'Java 21' }).click();

  // 6. Test Cases Master-Detail: Public vs Hidden Isolation + Focus Width Collapse (§9)
  await secTabs.getByRole('tab', { name: /Test cases/ }).click();
  await expect(page.getByRole('option', { name: /Sample 1/ })).toBeVisible();
  await expect(page.getByRole('option', { name: /Hidden 1/ })).toBeVisible();
  await page.getByLabel('Sample 1 Input').fill('5\n-2 1 -3 4 -1');
  await page.getByLabel('Sample 1 Expected output').fill('4');
  await expect(preview).toContainText('-2 1 -3 4 -1');

  await page.getByRole('option', { name: /Hidden 1/ }).click();
  await page.getByLabel('Hidden 1 Input').fill('HIDDEN_SECRET_PAYLOAD_999');
  await expect(preview).not.toContainText('HIDDEN_SECRET_PAYLOAD_999');

  // 7. Resizable Preview Divider + Focus Modes Preserve Unsaved Values (§11)
  const resizer = page.getByRole('separator', { name: /Resize editor and preview/i });
  const previewBefore = await preview.evaluate(el => Math.round(el.getBoundingClientRect().width));
  await resizer.focus();
  await page.keyboard.press('Shift+ArrowLeft');
  const previewAfterResize = await preview.evaluate(el => Math.round(el.getBoundingClientRect().width));
  expect(previewAfterResize).toBeGreaterThan(previewBefore);
  await page.keyboard.press('Home');

  // Editor focus -> Preview focus -> Split view without resetting unsaved values
  await page.getByRole('button', { name: 'Collapse student preview' }).click();
  await expect(preview).toHaveCount(0);
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(preview).toBeVisible();
  await page.getByRole('button', { name: 'Split', exact: true }).click();
  await secTabs.getByRole('tab', { name: /Overview/ }).click();
  await expect(page.getByLabel('Exercise title *')).toHaveValue('Maximum Subarray Divide & Conquer');

  await page.screenshot({ path: '../docs/feature/focus-workspace-desktop-1440.png', animations: 'disabled' });

  // Axe Accessibility Audit across Focus Workspace desktop shell
  const axeFocus = await new AxeBuilder({ page })
    .include('.ps-focus-studio')
    .analyze();
  expect(axeFocus.violations.filter(v => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);

  // Create & Publish -> Lands on Detail Studio -> Open Edit Focus Workspace
  await page.getByRole('button', { name: 'Create & Publish' }).click();
  await expect(page).toHaveURL(new RegExp(`/teacher/classrooms/${classroomId}/practice/prac-new-`));
  await page.getByRole('link', { name: 'Edit exercise' }).click();
  await expect(page).toHaveURL(/\/edit$/);

  await expect(page.locator('.ps-focus-state-badge')).toHaveText('Published');
  await expect(page.getByLabel('Exercise title *')).toHaveValue('Maximum Subarray Divide & Conquer');

  // Edit mode Master-Detail Testcases + PUT persistence
  await secTabs.getByRole('tab', { name: /Test cases/ }).click();
  await page.getByRole('button', { name: 'Edit testcase' }).click();
  await page.getByLabel('Input payload').fill('3\n5 -1 5');
  await page.getByRole('button', { name: 'Update testcase' }).click();
  await expect(page.getByRole('tabpanel')).toContainText('5 -1 5');

  // Update overview title in Edit mode & save
  await secTabs.getByRole('tab', { name: /Overview/ }).click();
  await page.getByLabel('Exercise title *').fill('Maximum Subarray (Updated)');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page).toHaveURL(new RegExp(`/teacher/classrooms/${classroomId}/practice/prac-new-\\d+$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Maximum Subarray (Updated)' })).toBeVisible();

  // Back into Edit -> Check Responsive Breakpoints (1024px, 768px, 390px) & Zoom 125% / 150%
  await page.getByRole('link', { name: 'Edit exercise' }).click();
  await expect(page.locator('.ps-focus-cmd-header')).toBeVisible();

  for (const vp of [
    { width: 1280, height: 800 },
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(vp);
    await page.waitForTimeout(150);
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(fits).toBe(true);
    if (vp.width === 390) {
      await page.screenshot({ path: '../docs/feature/focus-workspace-mobile-390.png', animations: 'disabled' });
    }
  }

  await page.setViewportSize({ width: 1280, height: 800 });
  for (const z of ['1.25', '1.5']) {
    await page.evaluate(val => {
      document.documentElement.style.zoom = val;
    }, z);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await page.evaluate(() => {
    document.documentElement.style.zoom = '';
  });
});

test('TP-E2E-06: Teacher ?preview=student Practice tab renders read-only published exercises without authoring actions', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setupTeacherPracticeFixture(page, { role: 'TEACHER' });
  const writes: string[] = [];
  page.on('request', req => {
    if (req.url().includes('/api/v1/') && !['GET', 'HEAD', 'OPTIONS'].includes(req.method())) {
      writes.push(`${req.method()} ${new URL(req.url()).pathname}`);
    }
  });

  await page.goto(`${base}/teacher/classrooms/${classroomId}/practice?preview=student`);
  await expect(page.getByText('Student preview', { exact: true })).toBeVisible();
  await expect(page.locator('.classroom-summary-card')).toHaveCount(1);
  await expect(
    page.getByRole('navigation', { name: 'Classroom sections' }).getByRole('link', { name: 'Practice', exact: true }),
  ).toHaveAttribute('aria-current', 'page');

  // Published exercise shown; Draft exercise and authoring buttons hidden
  await expect(page.getByText('Disjoint Interval Consolidation')).toBeVisible();
  await expect(page.getByText('Balanced Delimiter Depth')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New practice' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Actions for/i })).toHaveCount(0);

  // Read-only statement preview shows sample case only (no hidden testcase, no write requests)
  await page.getByRole('button', { name: 'Preview problem', exact: true }).click();
  await expect(page.getByText('Sample cases (1)')).toBeVisible();
  await expect(page.getByText('1 6\n8 10\n15 18')).toBeVisible();
  await expect(page.getByText('1 5', { exact: true })).toHaveCount(0);
  expect(writes).toEqual([]);

  // Exiting preview returns to Teacher Practice Studio with authoring controls
  await page.getByRole('button', { name: 'Exit preview', exact: true }).click();
  await expect(page.getByRole('button', { name: 'New practice' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Balanced Delimiter Depth' })).toBeVisible();
});

