import { expect, test, type Page } from '@playwright/test';
import { installBackendFixture } from './backendFixture';

const base = `${process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3101'}/teacher/classrooms/class-one`;
const time = '2026-11-11T00:00:00Z';
const question = {
  id: 'q1', questionType: 'SINGLE_CHOICE', title: 'Choose a structure', prompt: 'Which is FIFO?',
  points: 2, displayOrder: 0, gradingPolicy: 'ALL_OR_NOTHING', questionWeight: 1,
  options: [{ id: 'a', content: 'Queue', isCorrect: true }, { id: 'b', content: 'Stack', isCorrect: false }],
  explanation: 'Secret explanation',
};
const assignment = {
  id: 'assignment-one', classroomId: 'class-one', title: 'Draft assessment', description: 'Read the instructions.',
  type: 'GRADED', status: 'DRAFT', maxAttempts: 1, durationMinutes: 10,
  deadline: '2020-01-01T00:00:00Z', startTime: null, allowLateSubmission: false,
  timeExpiredAction: 'AUTO_SUBMIT', scoringPolicy: 'HIGHEST', gradePublishMode: 'MANUAL',
  viewAnswersMode: 'NEVER', codeFeedbackLevel: 'FULL_DETAILS', isGradePublished: false,
  shuffleQuestions: false, shuffleAnswers: false, createdAt: time, updatedAt: time,
  questions: [question,
    { ...question, id: 'q2', questionType: 'ESSAY', title: 'Explain', essayFormat: 'TEXT_AND_FILE', options: [] },
    { ...question, id: 'q3', questionType: 'CODE', title: 'Implement', codeLanguage: 'Python', codeTemplate: 'print(1)', options: [],
      testCases: [{ input: 'hidden input', expectedOutput: 'hidden output', sample: false }] },
  ],
};

async function fixture(page: Page) {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
  const writes: string[] = [];
  page.on('request', request => {
    if (request.url().includes('/api/v1/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
      writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
    }
  });
  await page.route('**/api/v1/classrooms/class-one', route => route.fulfill({ json: { success: true, data: {
    id: 'class-one', name: 'Algorithms', ownerId: 'test-teacher', status: 'ACTIVE',
  } } }));
  await page.route('**/api/v1/classrooms/class-one/assignments/assignment-one', route => route.fulfill({ json: { success: true, data: assignment } }));
  return writes;
}

test('draft assignment preview supports local answers and files without creating learning data', async ({ page }) => {
  const writes = await fixture(page);
  await page.goto(`${base}/assignments/assignment-one`);
  await page.getByRole('button', { name: 'Preview as student', exact: true }).click();
  await expect(page.getByText('Student preview', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit Settings' })).toHaveCount(0);
  await expect(page.getByText('Secret explanation')).toHaveCount(0);
  await page.getByRole('button', { name: 'Start Assessment', exact: true }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  await page.getByText('Queue', { exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('textbox', { name: 'Your Written Answer' }).fill('Local essay');
  await page.getByLabel('Upload assignment attachment').setInputFiles({ name: 'answer.txt', mimeType: 'text/plain', buffer: Buffer.from('preview') });
  await expect(page.getByText('answer.txt', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Previous', exact: true }).click();
  await expect(page.getByText('answer.txt', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('textbox', { name: 'Code solution editor' }).fill('print(2)');
  await expect(page.getByText('hidden output')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Run sample/i })).toBeDisabled();
  await page.getByRole('button', { name: 'Finish preview', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Preview finished' })).toBeVisible();
  await page.getByRole('button', { name: 'Exit preview', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit Settings' })).toBeVisible();
  expect(writes).toEqual([]);
  await page.getByRole('button', { name: 'Preview as student', exact: true }).click();
  await page.getByRole('button', { name: 'Start Assessment', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Question 1: Unanswered, Current' })).toBeVisible();
});

test('lesson preview hides management, keeps completion temporary, and preserves reading storage', async ({ page }, testInfo) => {
  const writes = await fixture(page);
  const lesson = {
    id: 'lesson-one', classroomId: 'class-one', title: 'Draft lesson', content: '# Read this\nPreview content.',
    status: 'DRAFT', completionMode: 'MANUAL', displayOrder: 0, materials: [], linkedItems: [],
    isCompleted: false, createdAt: time, updatedAt: time, canDelete: true,
  };
  await page.route('**/api/v1/classrooms/class-one/lessons', route => route.fulfill({ json: { success: true, data: [lesson] } }));
  await page.route('**/api/v1/classrooms/class-one/lessons/lesson-one', route => route.fulfill({ json: { success: true, data: lesson } }));
  await page.route('**/api/v1/classrooms/class-one/lessons/capabilities', route => route.fulfill({ json: { success: true, data: { uploadsAvailable: false, activityLinkingAvailable: false } } }));
  await page.goto(`${base}/lessons/lesson-one?preview=student`);
  await expect(page.getByText('Student preview', { exact: true })).toBeVisible();
  const before = await page.evaluate(() => localStorage.getItem('algolearner_lesson_read_pct_v1'));
  await expect(page.getByRole('heading', { name: 'Read this', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit lesson' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Student progress' })).toHaveCount(0);
  await expect(page.getByLabel('Upload lesson material')).toHaveCount(0);
  await page.getByRole('button', { name: 'Complete lesson', exact: true }).first().click();
  await expect(page.getByText('Completed in preview', { exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  expect(await page.evaluate(() => localStorage.getItem('algolearner_lesson_read_pct_v1'))).toBe(before);
  expect(writes).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('lesson-preview.png') });
  await page.getByRole('button', { name: 'Exit preview', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit lesson' })).toBeVisible();
});

test('assignment preview expires without submitting and fits a narrow screen', async ({ page }, testInfo) => {
  const writes = await fixture(page);
  await page.route('**/api/v1/classrooms/class-one/assignments/assignment-one', route => route.fulfill({ json: { success: true, data: { ...assignment, durationMinutes: 1 } } }));
  await page.clock.install();
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(`${base}/assignments/assignment-one?preview=student`);
  await page.getByRole('button', { name: 'Start Assessment', exact: true }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('assignment-preview-mobile.png') });
  await page.clock.fastForward(61_000);
  await expect(page.getByRole('status').filter({ hasText: 'Preview finished' })).toBeVisible();
  await expect(page.getByRole('radio')).toHaveCount(0);
  expect(writes).toEqual([]);
});
