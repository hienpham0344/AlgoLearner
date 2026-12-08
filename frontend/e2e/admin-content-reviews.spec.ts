import { expect, test } from '@playwright/test';

test('admin can filter content queues and inspect reviews', async ({ page }) => {
  await page.goto('http://127.0.0.1:3100/login');
  await page.getByLabel('Username or email').fill('admin@example.test');
  await page.getByLabel('Password', { exact: true }).fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Continue to your workspace' }).click();
  await page.goto('http://127.0.0.1:3100/admin/submissions');

  await expect(page.getByRole('heading', { name: 'Content & Reviews' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search public courses' }).fill('Graph Algorithms');
  await expect(page.getByRole('button', { name: /Review course Graph Algorithms in Practice/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Inspect course Java Collections Workshop/ })).toHaveCount(0);
  await page.getByRole('button', { name: /Review course Graph Algorithms in Practice/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Review Decision');
  await page.getByRole('button', { name: 'Close details' }).click();

  await page.getByRole('tab', { name: /Public Problems/ }).click();
  await page.getByRole('searchbox', { name: 'Search public problems' }).fill('Maximum Network Flow');
  await expect(page.getByRole('button', { name: /Review problem Maximum Network Flow/ })).toBeVisible();
  await page.getByRole('button', { name: /Review problem Maximum Network Flow/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Judge Constraints');
  await page.getByRole('button', { name: 'Close details' }).click();

  await page.getByRole('tab', { name: /Problem Reports/ }).click();
  await page.getByRole('searchbox', { name: 'Search problem reports' }).fill('PR-0104');
  await expect(page.getByRole('button', { name: /Inspect report PR-0104/ })).toBeVisible();
  await page.getByRole('button', { name: /Inspect report PR-0104/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Triage Status');
});

test('problem inspector keeps judge edits and review notes across tabs before confirmation', async ({ page }) => {
  await page.goto('http://127.0.0.1:3100/login');
  await page.getByLabel('Username or email').fill('admin@example.test');
  await page.getByLabel('Password', { exact: true }).fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Continue to your workspace' }).click();
  await page.goto('http://127.0.0.1:3100/admin/submissions');
  await page.getByRole('tab', { name: /Public Problems/ }).click();
  await page.getByRole('button', { name: /Review problem Maximum Network Flow/ }).click();

  const inspector = page.getByRole('dialog', { name: 'Maximum Network Flow' });
  await expect(inspector.getByRole('tab', { name: 'Problem' })).toHaveAttribute('aria-selected', 'true');
  await expect(inspector.locator('.admin-problem-coverage')).toContainText('2 sample · 20 hidden test cases');
  await inspector.getByRole('tab', { name: 'Problem' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(inspector.getByRole('tab', { name: 'Judge Constraints' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(inspector.getByRole('tab', { name: 'Problem' })).toHaveAttribute('aria-selected', 'true');

  await inspector.getByRole('tab', { name: 'Judge Constraints' }).click();
  await inspector.getByLabel('Time Limit (ms)').fill('3000');
  await inspector.getByLabel(/Constraint Audit Reason/).fill('Adjust worst case runtime');
  await expect(inspector.locator('.admin-problem-unsaved')).toContainText('Unsaved changes');

  await inspector.getByRole('tab', { name: 'Review' }).click();
  await expect(inspector.getByRole('radio', { checked: true })).toHaveCount(0);
  await inspector.getByRole('radio', { name: 'Approve & Publish' }).check();
  await expect(inspector.locator('.admin-problem-statuses')).toContainText('Pending Review');
  await inspector.getByLabel(/Review Reason/).fill('Editorial review note');

  await inspector.getByRole('tab', { name: 'Judge Constraints' }).click();
  await expect(inspector.getByLabel('Time Limit (ms)')).toHaveValue('3000');
  await inspector.getByRole('tab', { name: 'Review' }).click();
  await expect(inspector.getByLabel(/Review Reason/)).toHaveValue('Editorial review note');
  await inspector.getByRole('button', { name: 'Approve & publish' }).click();
  await expect(inspector.locator('.admin-problem-statuses')).toContainText('Approved');
  await expect(inspector.locator('.admin-problem-statuses')).toContainText('Published');
});

test('problem report keeps evidence and pending triage distinct from saved status', async ({ page }) => {
  await page.goto('http://127.0.0.1:3100/login');
  await page.getByLabel('Username or email').fill('admin@example.test');
  await page.getByLabel('Password', { exact: true }).fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Continue to your workspace' }).click();
  await page.goto('http://127.0.0.1:3100/admin/submissions');
  await page.getByRole('tab', { name: /Problem Reports/ }).click();
  const ticket = page.getByRole('button', { name: /Inspect report PR-0104/ });
  await ticket.click();

  const drawer = page.getByRole('dialog', { name: /PR-0104/ });
  await expect(drawer.locator('.admin-report-topline')).toContainText('Open');
  await expect(drawer.getByRole('button', { name: 'Save status' })).toBeDisabled();
  await drawer.getByRole('button', { name: 'Expand Image' }).click();
  await expect(page.getByRole('dialog', { name: /Attached Screenshot Evidence/ })).toBeVisible();
  await page.getByRole('button', { name: 'Close expanded screenshot' }).click();
  await expect(drawer.getByRole('button', { name: 'Expand Image' })).toBeFocused();

  await drawer.getByRole('combobox', { name: 'Report Status' }).click();
  await page.getByRole('option', { name: 'Resolved' }).click();
  await expect(drawer.locator('.admin-report-footer-summary')).toContainText('Pending update: Open → Resolved');
  await expect(drawer.locator('.admin-report-topline')).toContainText('Open');
  await drawer.getByLabel('Resolution Note').fill('Issue clarified and resolved');
  await drawer.getByRole('button', { name: 'Save status' }).click();
  await expect(drawer.locator('.admin-report-topline')).toContainText('Resolved');
  await expect(drawer.locator('.admin-report-footer-summary')).toContainText('Current status: Resolved');
});
