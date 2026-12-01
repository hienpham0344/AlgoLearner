import { expect, test, type Page } from '@playwright/test';
import { installBackendFixture } from './backendFixture';

const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3101';
const resource = '/api/v1/classrooms/class-one/quizzes/quiz-preview';

async function installQuizPreview(page: Page, durationSeconds: number | null = null) {
  await installBackendFixture(page);
  await page.addInitScript(() => localStorage.setItem('algolearner_token', 'fixture-teacher'));
  const quiz = { id: 'quiz-preview', classroomId: 'class-one', title: 'Draft quiz preview', status: 'DRAFT',
    graded: true, opensAt: null, closesAt: null, durationSeconds, maxAttempts: 2, allowLate: false, releasePolicy: 'MANUAL' };
  const config = { ...quiz, shuffleQuestions: false, shuffleAnswers: false, timeoutMode: 'AUTO_SUBMIT',
    showCorrectAnswers: true, showExplanations: true, passingScore: null, questions: [
      { id: 'q-one', prompt: 'Choose a traversal', type: 'SINGLE_CHOICE', scoring: 'ALL_OR_NOTHING', points: 1,
        explanation: 'Private explanation', options: [{ id: 'a-one', text: 'Breadth first', correct: true }, { id: 'a-two', text: 'Random walk', correct: false }] },
      { id: 'q-two', prompt: 'Choose graph algorithms', type: 'MULTIPLE_CHOICE', scoring: 'ALL_OR_NOTHING', points: 2,
        options: [{ id: 'b-one', text: 'Dijkstra', correct: true }, { id: 'b-two', text: 'Bellman Ford', correct: true }] },
    ] };
  await page.route('**/api/v1/classrooms/class-one', route => route.fulfill({ json: { success: true, data: {
    id: 'class-one', name: 'Algorithms', ownerId: 'test-teacher', status: 'ACTIVE',
  } } }));
  await page.route(`**${resource}`, route => route.fulfill({ json: { success: true, data: quiz } }));
  await page.route(`**${resource}/authoring`, route => route.fulfill({ json: { success: true, data: config } }));
  const writes: string[] = [];
  page.on('request', request => {
    if (request.url().includes('/api/v1/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
      writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
    }
  });
  return writes;
}

test('teacher previews a draft quiz with local answers and no learning writes', async ({ page }) => {
  const writes = await installQuizPreview(page);
  await page.goto(`${base}/teacher/classrooms/class-one/quizzes/quiz-preview`);
  await page.getByRole('button', { name: 'Preview as student', exact: true }).click();
  await expect(page).toHaveURL(/preview=student/);
  await expect(page.getByRole('button', { name: 'Exit preview' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Edit', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Start quiz preview' }).click();
  await page.getByRole('radio', { name: /Breadth first/ }).check();
  await page.getByRole('button', { name: 'Flag Question', exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('checkbox', { name: /Dijkstra/ }).check();
  await page.getByRole('checkbox', { name: /Bellman Ford/ }).check();
  await page.getByRole('button', { name: 'Question 1, answered, flagged for review', exact: true }).click();
  await expect(page.getByRole('radio', { name: /Breadth first/ })).toBeChecked();
  await expect(page.getByText('Private explanation')).toHaveCount(0);
  await page.getByRole('button', { name: 'Finish preview', exact: true }).click();
  await expect(page.getByText('Preview finished. No attempt or grade was saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Restart preview' }).click();
  await expect(page.getByRole('radio', { name: /Breadth first/ })).not.toBeChecked();
  await page.getByRole('button', { name: 'Exit preview' }).click();
  await expect(page).not.toHaveURL(/preview=student/);
  await expect(page.getByRole('link', { name: 'Edit', exact: true })).toBeVisible();
  expect(writes).toEqual([]);
});

test('preview timer locks answers without submitting a real attempt', async ({ page }) => {
  const writes = await installQuizPreview(page, 2);
  await page.clock.install();
  await page.goto(`${base}/teacher/classrooms/class-one/quizzes/quiz-preview?preview=student`);
  await page.getByRole('button', { name: 'Start quiz preview' }).click();
  await page.getByRole('radio', { name: /Breadth first/ }).check();
  await page.clock.fastForward(3000);
  await expect(page.getByText('Time Expired', { exact: true })).toBeVisible();
  await expect(page.getByRole('radio', { name: /Breadth first/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Finish preview', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Exit preview' }).click();
  expect(writes).toEqual([]);
});
