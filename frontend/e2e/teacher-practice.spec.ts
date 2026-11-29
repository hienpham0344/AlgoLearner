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

    const match = path.match(/^\/classrooms\/[^/]+\/practices\/([^/]+)(?:\/(status|testcases|progress|submissions)(?:\/([^/]+))?)?$/);
    if (!match) return fail(404, 'Not found', 'RESOURCE_NOT_FOUND');

    const [, pId, sub, subId] = match;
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
      if (subId && method === 'DELETE') {
        const v = record.detail.testcaseVersion;
        record.testcasesByVersion[v] = (record.testcasesByVersion[v] ?? []).filter(tc => tc.id !== subId);
        return route.fulfill({ status: 204, headers });
      }
    }
    if (sub === 'progress' && method === 'GET') return ok(pageEnvelope(record.progress));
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

  // 1. Classroom Detail -> Practice tab -> Open Practice Studio (Library Screen A)
  await page.goto(`${base}/teacher/classrooms/${classroomId}`);
  await expect(page.getByRole('tab', { name: /Practice/ })).toBeVisible();
  await page.getByRole('tab', { name: /Practice/ }).click();
  await expect(page.getByRole('link', { name: /Open Practice Studio/ })).toBeVisible();
  await page.getByRole('link', { name: /Open Practice Studio/ }).click();

  await expect(page).toHaveURL(new RegExp(`/teacher/classrooms/${classroomId}/practice$`));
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

  // 3. Screen E Student Progress -> Click student row -> Screen F Submissions preserving student context
  await page.getByRole('tab', { name: 'Student Progress' }).click();
  await expect(page.getByText('50%')).toBeVisible();
  await expect(page.getByText('1 of 2 students completed')).toBeVisible();
  await page.getByRole('button', { name: 'quoc_bao', exact: true }).click();

  await expect(page).toHaveURL(/tab=submissions.*studentId=stu-2/);
  const submissionRowBtn = page.getByRole('button', { name: 'quoc_bao', exact: true }).first();
  await expect(submissionRowBtn).toBeVisible();

  // Section 11: Contextual Right Submission Inspector + Source Code + Expand + Escape
  await submissionRowBtn.click();
  const inspector = page.getByRole('dialog', { name: 'quoc_bao' });
  await expect(inspector).toBeVisible();
  await expect(inspector.getByRole('region', { name: 'Submitted source code' })).toContainText('print("wrong")');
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

  // 5. Create Practice Studio -> Live KaTeX Preview -> Create & Publish -> Lands on Detail Workspace
  await page.getByRole('link', { name: 'Practice Library' }).click();
  await page.getByRole('button', { name: 'New practice' }).click();
  await expect(page).toHaveURL(new RegExp(`/teacher/classrooms/${classroomId}/practice/new$`));
  await page.getByLabel('Exercise title *').fill('Matrix Prefix Sum');
  await page.getByLabel('Problem statement Markdown').fill('Compute 2D sum for $N \\times M$ grid.');
  await expect(page.getByRole('complementary', { name: 'Live student view preview' }).locator('.katex').first()).toBeVisible();
  await page.getByRole('button', { name: 'Create & Publish' }).click();

  await expect(page).toHaveURL(new RegExp(`/teacher/classrooms/${classroomId}/practice/prac-new-`));
  await expect(page.getByRole('heading', { name: 'Matrix Prefix Sum', level: 1 })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Matrix Prefix Sum', level: 1 })).toBeVisible();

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

