import { expect, test, type Page } from '@playwright/test';
import { installBackendFixture } from './backendFixture';
import type { ReviewQueueItemView } from '../src/features/classroom/assignments/api/assignmentApi';
import type { AssignmentDetailView, AttemptView } from '../src/features/classroom/assignments/types';

const base = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3101';

const pythonClass = {
  id: 'class-one',
  name: 'Python Basics',
  ownerId: 'test-teacher',
  status: 'ACTIVE',
  classCode: 'PYTHON01',
  description: '',
  joinMode: 'AUTO_JOIN',
  joiningOpen: true,
  codeLocked: false,
  codeExpiresAt: null,
  createdAt: '2026-11-11T00:00:00Z',
  updatedAt: '2026-11-11T00:00:00Z',
};

const algorithmsClass = {
  ...pythonClass,
  id: 'class-two',
  name: 'Algorithms 101',
  classCode: 'ALGO0001',
};

const archivedClass = {
  ...pythonClass,
  id: 'class-archived',
  name: 'Archived Classroom',
  status: 'ARCHIVED',
  classCode: 'OLD00001',
};

const classrooms = [pythonClass, algorithmsClass, archivedClass];

const defaultQueueItems: ReviewQueueItemView[] = [
  {
    attemptId: 'attempt-1',
    classroomId: 'class-one',
    classroomName: 'Python Basics',
    assignmentId: 'assign-loops',
    assignmentTitle: 'Loops Reflection Essay',
    studentId: 'student-1',
    studentName: 'Nguyen An',
    studentUsername: 'nguyenan',
    attemptNumber: 1,
    submittedAt: '2026-11-28T09:15:00Z',
    isLate: false,
    pendingEssayCount: 2,
  },
  {
    attemptId: 'attempt-2',
    classroomId: 'class-two',
    classroomName: 'Algorithms 101',
    assignmentId: 'assign-dp',
    assignmentTitle: 'Dynamic Programming Essay',
    studentId: 'student-2',
    studentName: 'Le Minh',
    studentUsername: 'leminh',
    attemptNumber: 2,
    submittedAt: '2026-11-29T14:30:00Z',
    isLate: true,
    pendingEssayCount: 1,
  },
  {
    attemptId: 'attempt-3',
    classroomId: 'class-two',
    classroomName: 'Algorithms 101',
    assignmentId: 'assign-graphs',
    assignmentTitle: 'Graph Traversal Proof',
    studentId: 'student-3',
    studentName: 'Tran Bao',
    studentUsername: 'tranbao',
    attemptNumber: 1,
    submittedAt: '2026-11-30T03:00:00Z',
    isLate: false,
    pendingEssayCount: 0,
  },
];

const dpAssignmentDetail: AssignmentDetailView = {
  id: 'assign-dp',
  classroomId: 'class-two',
  title: 'Dynamic Programming Essay',
  description: 'Explain optimal substructure and overlapping subproblems.',
  type: 'GRADED',
  status: 'PUBLISHED',
  startTime: '2026-11-20T00:00:00Z',
  deadline: '2026-11-29T12:00:00Z',
  allowLateSubmission: true,
  latePenaltyPercent: 10,
  durationMinutes: null,
  timeExpiredAction: 'AUTO_SUBMIT',
  maxAttempts: 2,
  scoringPolicy: 'BEST',
  shuffleQuestions: false,
  shuffleAnswers: false,
  gradePublishMode: 'MANUAL',
  isGradePublished: false,
  viewAnswersMode: 'AFTER_GRADE_PUBLISHED',
  codeFeedbackLevel: 'BASIC',
  questions: [
    {
      id: 'q-dp-1',
      type: 'ESSAY',
      title: 'Explain Memoization vs Tabulation',
      prompt: 'Compare top-down memoization with bottom-up tabulation.',
      points: 20,
      orderIndex: 0,
    },
  ],
  createdAt: '2026-11-18T00:00:00Z',
  updatedAt: '2026-11-18T00:00:00Z',
};

const dpSubmissions: AttemptView[] = [
  {
    id: 'attempt-other',
    assignmentId: 'assign-dp',
    studentId: 'student-9',
    studentName: 'Pham Linh',
    attemptNumber: 1,
    status: 'GRADED',
    startedAt: '2026-11-28T08:00:00Z',
    submittedAt: '2026-11-28T08:40:00Z',
    isLate: false,
    autoScore: 0,
    manualScore: 18,
    finalScore: 18,
    answers: [
      {
        id: 'ans-other',
        questionId: 'q-dp-1',
        textAnswer: 'Tabulation iterates bottom-up over states.',
        score: 18,
        teacherFeedback: 'Clear comparison.',
      },
    ],
  },
  {
    id: 'attempt-2',
    assignmentId: 'assign-dp',
    studentId: 'student-2',
    studentName: 'Le Minh',
    attemptNumber: 2,
    status: 'SUBMITTED',
    startedAt: '2026-11-29T13:30:00Z',
    submittedAt: '2026-11-29T14:30:00Z',
    isLate: true,
    autoScore: 0,
    manualScore: null,
    finalScore: null,
    answers: [
      {
        id: 'ans-dp-2',
        questionId: 'q-dp-1',
        textAnswer: 'Memoization caches recursive subproblems lazily while tabulation fills the DP table iteratively.',
        score: null,
        teacherFeedback: null,
      },
    ],
  },
];

interface QueueRequestLog {
  classroomId: string | null;
  q: string | null;
  page: string | null;
}

async function installReviewQueueFixture(
  page: Page,
  options: { items?: ReviewQueueItemView[]; token?: string } = {},
) {
  const queueItems = options.items ?? defaultQueueItems;
  const token = options.token ?? 'fixture-teacher';
  const requests: QueueRequestLog[] = [];

  await installBackendFixture(page);
  await page.addInitScript((authToken: string) => {
    localStorage.setItem('algolearner_token', authToken);
  }, token);

  await page.route(url => url.pathname === '/api/v1/notifications', route =>
    route.fulfill({
      json: {
        success: true,
        data: {
          items: [],
          pagination: { page: 0, size: 20, totalElements: 0, totalPages: 0, isFirst: true, isLast: true },
        },
      },
    }),
  );

  await page.route(url => url.pathname === '/api/v1/notifications/unread-count', route =>
    route.fulfill({ json: { success: true, data: { unreadCount: 0 } } }),
  );

  await page.route(url => url.pathname === '/api/v1/classrooms', route =>
    route.fulfill({
      json: {
        success: true,
        data: {
          items: classrooms,
          pagination: {
            page: 0,
            size: 20,
            totalElements: classrooms.length,
            totalPages: 1,
            isFirst: true,
            isLast: true,
          },
        },
      },
    }),
  );

  await page.route(url => url.pathname === '/api/v1/assignments/review-queue', route => {
    const reqUrl = new URL(route.request().url());
    const classroomId = reqUrl.searchParams.get('classroomId');
    const q = reqUrl.searchParams.get('q');
    const pageParam = reqUrl.searchParams.get('page');
    requests.push({ classroomId, q, page: pageParam });

    const normalizedQuery = (q ?? '').trim().toLowerCase();
    const filtered = queueItems.filter(item => {
      if (classroomId && item.classroomId !== classroomId) return false;
      if (!normalizedQuery) return true;
      return (
        item.studentName.toLowerCase().includes(normalizedQuery) ||
        item.studentUsername.toLowerCase().includes(normalizedQuery) ||
        item.assignmentTitle.toLowerCase().includes(normalizedQuery)
      );
    });

    return route.fulfill({
      json: {
        success: true,
        data: {
          items: filtered,
          pagination: {
            page: Number(pageParam) || 0,
            size: 20,
            totalElements: filtered.length,
            totalPages: filtered.length > 0 ? 1 : 0,
            isFirst: true,
            isLast: true,
          },
        },
      },
    });
  });

  await page.route(
    url => /^\/api\/v1\/classrooms\/[^/]+(?:\/(members|requests|assignments(?:\/[^/]+(?:\/submissions)?)?))?$/.test(url.pathname),
    route => {
      const parts = new URL(route.request().url()).pathname.split('/');
      const classId = parts[4];
      const section = parts[5];
      const resourceId = parts[6];
      const subResource = parts[7];

      if (!section) {
        const found = classrooms.find(item => item.id === classId) ?? algorithmsClass;
        return route.fulfill({ json: { success: true, data: found } });
      }
      if (section === 'members') {
        return route.fulfill({
          json: {
            success: true,
            data: {
              items: [],
              pagination: { page: 0, size: 20, totalElements: 0, totalPages: 0, isFirst: true, isLast: true },
            },
          },
        });
      }
      if (section === 'requests') {
        return route.fulfill({
          json: {
            success: true,
            data: {
              items: [],
              pagination: { page: 0, size: 20, totalElements: 0, totalPages: 0, isFirst: true, isLast: true },
            },
          },
        });
      }
      if (section === 'assignments' && resourceId === 'assign-dp' && subResource === 'submissions') {
        return route.fulfill({ json: { success: true, data: dpSubmissions } });
      }
      if (section === 'assignments' && resourceId === 'assign-dp' && !subResource) {
        return route.fulfill({ json: { success: true, data: dpAssignmentDetail } });
      }
      return route.fulfill({ json: { success: true, data: [] } });
    },
  );

  return { requests };
}

async function selectClassroomFilter(page: Page, classroomLabel: string) {
  await page.getByRole('combobox', { name: 'Filter by classroom', exact: true }).click();
  await page.getByRole('option', { name: classroomLabel, exact: true }).click();
}

function pendingSubmissionCount(page: Page) {
  return page.locator('dl[aria-label="Assessment summary"] div')
    .filter({ has: page.locator('dt').filter({ hasText: /^Pending submissions$/ }) })
    .locator('dd');
}

test('renders pending ungraded items and filters by classroom and search query', async ({ page }) => {
  const fixture = await installReviewQueueFixture(page);
  await page.goto(`${base}/teacher/review-queue`);

  await expect(page.getByRole('heading', { name: 'Review Queue', level: 1 })).toBeVisible();
  await expect(pendingSubmissionCount(page)).toHaveText('3');

  await expect(page.locator('tr[data-attempt-id="attempt-1"]')).toContainText('Nguyen An');
  await expect(page.locator('tr[data-attempt-id="attempt-1"]')).toContainText('2 pending essays');
  await expect(page.locator('tr[data-attempt-id="attempt-2"]')).toContainText('Le Minh');
  await expect(page.locator('tr[data-attempt-id="attempt-2"]')).toContainText('1 pending essay');
  await expect(page.locator('tr[data-attempt-id="attempt-2"]')).toContainText('Late');
  await expect(page.locator('tr[data-attempt-id="attempt-3"]')).toContainText('Needs review');

  // Archived classrooms must not appear in the active classroom dropdown.
  await page.getByRole('combobox', { name: 'Filter by classroom', exact: true }).click();
  await expect(page.getByRole('option', { name: archivedClass.name, exact: true })).toHaveCount(0);
  await page.getByRole('option', { name: algorithmsClass.name, exact: true }).click();

  await expect(page.locator('tr[data-attempt-id="attempt-1"]')).toHaveCount(0);
  await expect(page.locator('tr[data-attempt-id="attempt-2"]')).toBeVisible();
  await expect(page.locator('tr[data-attempt-id="attempt-3"]')).toBeVisible();
  await expect(pendingSubmissionCount(page)).toHaveText('2');
  expect(fixture.requests.some(req => req.classroomId === 'class-two')).toBe(true);

  const searchBox = page.getByRole('searchbox', { name: 'Search by student or assignment' });
  await searchBox.fill('Dynamic');
  await expect(page.locator('tr[data-attempt-id="attempt-2"]')).toBeVisible();
  await expect(page.locator('tr[data-attempt-id="attempt-3"]')).toHaveCount(0);
  await expect(pendingSubmissionCount(page)).toHaveText('1');
  expect(fixture.requests.some(req => req.classroomId === 'class-two' && req.q === 'Dynamic')).toBe(true);

  // Filtered empty state and reset
  await searchBox.fill('nonexistent-student');
  await expect(page.getByRole('heading', { name: 'No matching submissions' })).toBeVisible();
  await expect(pendingSubmissionCount(page)).toHaveText('0');
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(pendingSubmissionCount(page)).toHaveText('3');
  await expect(page.locator('tr[data-attempt-id="attempt-1"]')).toBeVisible();
});

test('displays empty state when review queue has no pending submissions', async ({ page }) => {
  await installReviewQueueFixture(page, { items: [] });
  await page.goto(`${base}/teacher/review-queue`);

  await expect(page.getByRole('heading', { name: 'Review Queue', level: 1 })).toBeVisible();
  await expect(pendingSubmissionCount(page)).toHaveText('0');
  await expect(page.getByRole('heading', { name: 'Review queue is all caught up' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Browse all assessments' })).toHaveAttribute('href', '/teacher/assessments');
});

test('clicking Grade submission deep-links to submissions page with target attempt pre-selected', async ({ page }) => {
  await installReviewQueueFixture(page);
  await page.goto(`${base}/teacher/review-queue`);

  await selectClassroomFilter(page, algorithmsClass.name);
  const gradeLink = page.getByRole('link', {
    name: 'Grade submission by Le Minh for Dynamic Programming Essay',
  });
  await expect(gradeLink).toBeVisible();
  await gradeLink.click();

  await expect(page).toHaveURL(
    /\/teacher\/classrooms\/class-two\/assignments\/assign-dp\/submissions\?attemptId=attempt-2$/,
  );

  const selectedPanel = page.locator('[aria-label="Selected submission"]');
  await expect(selectedPanel).toBeVisible();
  await expect(selectedPanel).toHaveAttribute('data-selected-attempt-id', 'attempt-2');
  await expect(selectedPanel).toContainText('Le Minh');
  await expect(selectedPanel).toContainText('Attempt #2');
  await expect(selectedPanel).toContainText('Memoization caches recursive subproblems lazily');

  await expect(page.locator('tr[data-attempt-id="attempt-2"]')).toHaveAttribute('data-selected', 'true');
  await expect(page.locator('tr[data-attempt-id="attempt-other"]')).not.toHaveAttribute('data-selected', 'true');
});

test('restricts /teacher/review-queue route to TEACHER role', async ({ page }) => {
  await installReviewQueueFixture(page, { token: 'fixture-student' });
  await page.goto(`${base}/teacher/review-queue`);

  await expect(page).not.toHaveURL(/\/teacher\/review-queue/);
  await expect(page.getByRole('heading', { name: 'Review Queue', level: 1 })).toHaveCount(0);
});
