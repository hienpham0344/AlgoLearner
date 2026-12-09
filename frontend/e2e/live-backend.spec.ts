import { expect, test } from '@playwright/test';

const required = ['LIVE_TEACHER_EMAIL', 'LIVE_TEACHER_PASSWORD', 'LIVE_STUDENT_EMAIL', 'LIVE_STUDENT_PASSWORD'];
test.skip(process.env.ALGOLEARN_LIVE_BACKEND !== '1' || required.some(key => !process.env[key]), 'Requires a Supabase-backed Spring server and dedicated test account credentials.');
test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test('4.2 and 4.3 work through the running Spring Boot API', async ({ page }) => {
  const base = 'http://127.0.0.1:3101';
  const classroomName = `Live integration ${Date.now()}`;
  const signIn = async (username: string, password: string) => {
    await page.goto(`${base}/login`);
    await page.getByLabel('Username or email').fill(username);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('button', { name: 'Continue to your workspace' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  };

  await signIn(process.env.LIVE_TEACHER_EMAIL!, process.env.LIVE_TEACHER_PASSWORD!);
  await expect(page.getByRole('heading', { name: 'Keep the class moving.' })).toBeVisible();
  await page.locator('summary:visible').filter({ hasText: 'Account menu' }).click();
  await page.locator('.dashboard-profile-identity').click();
  const nameInput = page.getByRole('textbox', { name: 'Display name' });
  const originalName = await nameInput.inputValue();
  await nameInput.fill('Live integration teacher');
  const updatedProfile = page.waitForResponse(response => response.url().endsWith('/api/v1/users/me/profile')
    && response.request().method() === 'PATCH');
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await updatedProfile).status()).toBe(200);
  await expect(page.getByRole('status')).toContainText('Profile changes saved.');
  await page.getByRole('link', { name: 'Workspace' }).click();
  await page.locator('summary:visible').filter({ hasText: 'Account menu' }).click();
  await page.locator('.dashboard-profile-identity').click();
  await expect(nameInput).toHaveValue('Live integration teacher');
  await nameInput.fill(originalName);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('status')).toContainText('Profile changes saved.');
  await page.getByRole('link', { name: 'Workspace' }).click();
  await page.goto(`${base}/teacher/classrooms`);
  await page.getByRole('button', { name: 'Create Class', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Create New Classroom' })).toBeVisible();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Classroom name' }).fill(classroomName);
  const createdResponse = page.waitForResponse(response => response.url().endsWith('/api/v1/classrooms')
    && response.request().method() === 'POST');
  await page.getByRole('dialog').getByRole('button', { name: 'Create Classroom', exact: true }).click();
  const created = await createdResponse;
  expect(created.status()).toBe(201);
  const classCode = (await created.json()).data.classCode as string;
  await expect(page).toHaveURL(/\/teacher\/classrooms\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: classroomName })).toBeVisible();
  expect(classCode).toMatch(/^[A-Z0-9]{8}$/);
  await expect(page.locator('.classroom-summary-card').getByText(classCode, { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Dashboard' }).click();
  await page.locator('summary:visible').filter({ hasText: 'Account menu' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn(process.env.LIVE_STUDENT_EMAIL!, process.env.LIVE_STUDENT_PASSWORD!);
  await page.goto(`${base}/profile`);
  await expect(page.getByRole('textbox', { name: 'Display name' })).toBeVisible();
  await page.goto(`${base}/student/classrooms`);
  await page.getByRole('button', { name: 'Join Class' }).click();
  const join = page.getByRole('dialog');
  await expect(join.getByRole('heading', { name: 'Join Classroom' })).toBeVisible();
  for (const [index, character] of [...classCode].entries()) {
    await join.getByRole('textbox', { name: `Character ${index + 1} of 8` }).fill(character);
  }
  const joinedResponse = page.waitForResponse(response => response.url().endsWith('/api/v1/classrooms/join')
    && response.request().method() === 'POST');
  await join.getByRole('button', { name: 'Join Class', exact: true }).click();
  expect((await joinedResponse).status()).toBe(200);
  await expect(page).toHaveURL(/\/student\/classrooms\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: classroomName })).toBeVisible();
  await expect(page.locator('.classroom-summary-card').getByText(classCode, { exact: true })).toHaveCount(0);
});
