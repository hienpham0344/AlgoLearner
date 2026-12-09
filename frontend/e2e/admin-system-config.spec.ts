import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { installBackendFixture } from './backendFixture';

const demoBase = 'http://127.0.0.1:3100';
const liveBase = 'http://127.0.0.1:3101';
const shotDir = process.env.SYSTEM_CONFIG_SHOT_DIR;

function maybeSaveShot(page: Page, fileName: string) {
  if (!shotDir) return Promise.resolve();
  mkdirSync(shotDir, { recursive: true });
  return page.screenshot({ path: join(shotDir, fileName), fullPage: true });
}

async function signInAdminDemo(page: Page) {
  await page.goto(`${demoBase}/login`);
  await page.getByLabel('Username or email').fill('admin@example.test');
  await page.getByLabel('Password', { exact: true }).fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const continueButton = page.getByRole('button', { name: 'Continue to your workspace' });
  if (await continueButton.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true).catch(() => false)) {
    await continueButton.click();
  }
  await page.goto(`${demoBase}/admin/settings`);
  await expect(page.getByRole('heading', { name: 'System Config.', exact: true })).toBeVisible();
}

async function signInAdminLive(page: Page) {
  await page.goto(`${liveBase}/login`);
  await page.getByLabel('Username or email').fill('admin@example.test');
  await page.getByLabel('Password', { exact: true }).fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const continueButton = page.getByRole('button', { name: 'Continue to your workspace' });
  if (await continueButton.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true).catch(() => false)) {
    await continueButton.click();
  }
  await page.goto(`${liveBase}/admin/settings`);
  await expect(page.getByRole('heading', { name: 'System Config.', exact: true })).toBeVisible();
}

async function expectWcag22AA(page: Page) {
  const results = await new AxeBuilder({ page })
    .include('.admin-system-config-page')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
}

test.describe('Admin System Config — Concept B Runtime Switchboard', () => {
  test('demo mode renders Concept B tokens, enforces toggle confirmation, and audits runtime switches', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInAdminDemo(page);

    await expect(page.getByText('FR-ADM-007')).toHaveCount(0);
    await expect(page.getByText(/PLATFORM GOVERNANCE/i)).toHaveCount(0);
    await expect(page.getByText(/MVP system configuration/i)).toHaveCount(0);
    await expect(page.getByText(/Displayed in UTC\+7/i)).toHaveCount(0);
    await expect(page.getByText(/Stored as ISO-8601 UTC/i)).toHaveCount(0);
    await expect(page.locator('.admin-system-config-page > .admin-page-header')).toContainText(
      'Manage execution runtimes and platform policies.',
    );
    await expect(page.locator('.admin-system-config-page > .admin-page-header')).not.toContainText(
      'All changes are recorded in Security Audit Log',
    );
    await expect(page.locator('.admin-system-audit-note')).toHaveText(
      'All changes are recorded in Security Audit Log.',
    );
    await expect(page.getByRole('heading', { name: 'Supported Code Languages' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'File Upload Policy' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Active Policy Snapshot' })).toBeVisible();
    await expect(page.getByText('2 / 3 Active')).toBeVisible();

    const modules = page.locator('.admin-system-runtime-module');
    await expect(modules).toHaveCount(3);
    const boxes = await Promise.all([0, 1, 2].map((index) => modules.nth(index).boundingBox()));
    for (const box of boxes) expect(box).not.toBeNull();
    expect(Math.abs(boxes[0]!.y - boxes[1]!.y)).toBeLessThanOrEqual(2);
    expect(Math.abs(boxes[1]!.y - boxes[2]!.y)).toBeLessThanOrEqual(2);
    expect(Math.abs(boxes[0]!.width - boxes[1]!.width)).toBeLessThanOrEqual(2);
    expect(Math.abs(boxes[1]!.width - boxes[2]!.width)).toBeLessThanOrEqual(2);

    const visualAudit = await page.evaluate(() => {
      const pageEl = document.querySelector('.admin-system-config-page');
      const headerEl = document.querySelector('.admin-system-config-page > .admin-page-header');
      const titleEl = document.querySelector('.admin-system-config-page .admin-page-title');
      const dotEl = document.querySelector('.admin-system-title-dot');
      const subtitleEl = document.querySelector('.admin-system-config-page > .admin-page-header .admin-page-subtitle');
      const sectionHeadingEl = document.querySelector('#supported-languages-heading');
      const runtimeHeadingEl = document.querySelector('.admin-system-runtime-identity h3');
      const metricValueEl = document.querySelector('.admin-system-runtime-metrics strong');
      const snapshotHeadlineEl = document.querySelector('.admin-system-policy-snapshot .admin-detail-item:first-child strong');
      const enabledIdentity = document.querySelector('.admin-system-runtime-module[data-enabled="true"] .admin-system-runtime-identity');
      const disabledIdentity = document.querySelector('.admin-system-runtime-module[data-enabled="false"] .admin-system-runtime-identity');
      const enabledTech = document.querySelector('.admin-system-runtime-module .admin-system-runtime-technical');
      const enabledSwitch = document.querySelector('.admin-system-runtime-module[data-enabled="true"] .admin-system-runtime-switch');
      const unavailableSwitch = document.querySelector('.admin-system-runtime-module[data-enabled="false"][data-supported="false"] .admin-system-runtime-switch');
      const snapshotEl = document.querySelector('.admin-system-policy-snapshot');
      const editorEl = document.querySelector('.admin-system-policy-editor');
      return {
        pageBg: pageEl ? getComputedStyle(pageEl).backgroundColor : null,
        headerBorderBottomColor: headerEl ? getComputedStyle(headerEl).borderBottomColor : null,
        titleSize: titleEl ? parseFloat(getComputedStyle(titleEl).fontSize) : 0,
        titleColor: titleEl ? getComputedStyle(titleEl).color : null,
        dotColor: dotEl ? getComputedStyle(dotEl).color : null,
        subtitleSize: subtitleEl ? parseFloat(getComputedStyle(subtitleEl).fontSize) : 0,
        subtitleColor: subtitleEl ? getComputedStyle(subtitleEl).color : null,
        sectionSize: sectionHeadingEl ? parseFloat(getComputedStyle(sectionHeadingEl).fontSize) : 0,
        runtimeNameSize: runtimeHeadingEl ? parseFloat(getComputedStyle(runtimeHeadingEl).fontSize) : 0,
        metricSize: metricValueEl ? parseFloat(getComputedStyle(metricValueEl).fontSize) : 0,
        snapshotHeadlineSize: snapshotHeadlineEl ? parseFloat(getComputedStyle(snapshotHeadlineEl).fontSize) : 0,
        enabledIdentityBg: enabledIdentity ? getComputedStyle(enabledIdentity).backgroundColor : null,
        disabledIdentityBg: disabledIdentity ? getComputedStyle(disabledIdentity).backgroundColor : null,
        techBg: enabledTech ? getComputedStyle(enabledTech).backgroundColor : null,
        enabledSwitchBg: enabledSwitch ? getComputedStyle(enabledSwitch, '::before').backgroundColor : null,
        unavailableSwitchBorderStyle: unavailableSwitch ? getComputedStyle(unavailableSwitch, '::before').borderTopStyle : null,
        snapshotBg: snapshotEl ? getComputedStyle(snapshotEl).backgroundColor : null,
        editorRect: editorEl ? editorEl.getBoundingClientRect() : null,
        snapshotRect: snapshotEl ? snapshotEl.getBoundingClientRect() : null,
      };
    });

    expect(visualAudit.pageBg).toBe('rgb(244, 244, 242)');
    expect(visualAudit.headerBorderBottomColor).toBe('rgb(216, 216, 213)');
    expect(visualAudit.titleColor).toBe('rgb(25, 26, 27)');
    expect(visualAudit.dotColor).toBe('rgb(214, 69, 39)');
    expect(visualAudit.subtitleSize).toBe(14);
    expect(visualAudit.subtitleColor).toBe('rgb(102, 102, 102)');
    expect(visualAudit.enabledIdentityBg).toBe('rgb(25, 26, 27)');
    expect(visualAudit.disabledIdentityBg).toBe('rgb(221, 221, 218)');
    expect(visualAudit.techBg).toBe('rgb(255, 255, 255)');
    expect(visualAudit.enabledSwitchBg).toBe('rgb(214, 69, 39)');
    expect(visualAudit.unavailableSwitchBorderStyle).toBe('dashed');
    expect(visualAudit.snapshotBg).toBe('rgb(25, 26, 27)');
    expect(visualAudit.titleSize).toBeGreaterThanOrEqual(40);
    expect(visualAudit.titleSize).toBeLessThanOrEqual(44);
    expect(visualAudit.sectionSize).toBeGreaterThanOrEqual(18);
    expect(visualAudit.sectionSize).toBeLessThanOrEqual(22);
    expect(visualAudit.runtimeNameSize).toBeGreaterThanOrEqual(30);
    expect(visualAudit.runtimeNameSize).toBeLessThanOrEqual(36);
    expect(visualAudit.metricSize).toBeGreaterThanOrEqual(18);
    expect(visualAudit.metricSize).toBeLessThanOrEqual(22);
    expect(visualAudit.snapshotHeadlineSize).toBeGreaterThanOrEqual(48);
    expect(visualAudit.snapshotHeadlineSize).toBeLessThanOrEqual(56);

    expect(visualAudit.editorRect).not.toBeNull();
    expect(visualAudit.snapshotRect).not.toBeNull();
    expect(Math.abs(visualAudit.editorRect!.height - visualAudit.snapshotRect!.height)).toBeLessThanOrEqual(2);
    const totalPolicyWidth = visualAudit.editorRect!.width + visualAudit.snapshotRect!.width;
    expect(visualAudit.editorRect!.width / totalPolicyWidth).toBeGreaterThan(0.64);
    expect(visualAudit.snapshotRect!.width / totalPolicyWidth).toBeGreaterThan(0.28);

    const cppSwitch = page.getByRole('button', { name: 'Enable C++' });
    await expect(cppSwitch).toBeDisabled();
    await expect(cppSwitch).toHaveAttribute('aria-describedby', 'judge-rule-cpp');
    await expect(page.locator('#judge-rule-cpp')).toContainText(
      'C++ cannot be enabled because Code Judge Service cannot currently execute it.',
    );

    await expectWcag22AA(page);
    await maybeSaveShot(page, 'system-config-desktop-demo.png');

    const pythonSwitch = page
      .locator('.admin-system-switchboard')
      .getByRole('button', { name: 'Disable Python' });
    await pythonSwitch.click();
    await expect(pythonSwitch).toHaveAttribute('aria-pressed', 'true');

    const modal = page.getByRole('dialog', { name: /Disable Python \(3\.12\)/ });
    await expect(modal).toBeVisible();
    await expect(modal.locator('.admin-system-modal-audit-note')).toHaveText(
      'All changes are recorded in Security Audit Log.',
    );
    await modal.getByRole('button', { name: 'Disable Python' }).click();
    await expect(modal.getByRole('alert')).toContainText('Enter a reason to continue.');
    await expect(modal).toBeVisible();

    await modal.getByLabel(/Reason/i).fill('Temporary Python sandbox maintenance');
    await modal.getByRole('button', { name: 'Disable Python' }).click();
    await expect(modal).toHaveCount(0);

    await expect(page.getByText('1 / 3 Active')).toBeVisible();
    const enablePythonSwitch = page.getByRole('button', { name: 'Enable Python' });
    await expect(enablePythonSwitch).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.admin-system-feedback[role="status"]')).toContainText(
      'Python (3.12) disabled and recorded in the Security Audit Log.',
    );

    const pythonIdentityBg = await modules
      .nth(1)
      .locator('.admin-system-runtime-identity')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(pythonIdentityBg).toBe('rgb(221, 221, 218)');

    await page.getByRole('link', { name: /Inspect Audit Entry/ }).click();
    await expect(page).toHaveURL(/\/admin\/security-audit\?category=CONFIG/);
  });

  test('demo policy editor tracks unsaved changes separately from snapshot and validates before audit logging', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInAdminDemo(page);

    const snapshot = page.locator('.admin-system-policy-snapshot');
    await expect(page.getByText('Unsaved changes')).toHaveCount(0);
    await expect(snapshot).toContainText('10 MB');

    const maxSizeInput = page.getByLabel('Maximum File Size (MB)');
    await maxSizeInput.fill('16');
    await page.getByRole('button', { name: 'DOCX', exact: true }).click();
    await expect(page.locator('.admin-system-pending-badge')).toHaveText('Unsaved changes');
    await expect(snapshot).toContainText('10 MB');
    await expect(snapshot.getByText('DOCX')).toBeVisible();

    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(page.getByText('Unsaved changes')).toHaveCount(0);
    await expect(maxSizeInput).toHaveValue('10');

    await maxSizeInput.fill('0');
    for (const kind of ['PDF', 'DOCX', 'PPTX', 'ZIP', 'IMAGE']) {
      await page.getByRole('button', { name: kind, exact: true }).click();
    }
    await page.getByRole('button', { name: 'Save Policy Changes' }).click();
    await expect(page.locator('#upload-max-size-error')).toContainText('from 1 byte to 20 MB');
    await expect(page.getByText('Select at least one allowed file kind.')).toBeVisible();
    await expect(page.locator('#upload-policy-reason-error')).toContainText('at least 6 characters');

    await maxSizeInput.fill('16');
    await page.getByRole('button', { name: 'PDF', exact: true }).click();
    await page.getByRole('button', { name: 'DOCX', exact: true }).click();
    await page.getByLabel(/Audit Reason/i).fill('Allow DOCX coursework submissions up to 16 MB');
    await page.getByRole('button', { name: 'Save Policy Changes' }).click();
    await expect(page.getByRole('dialog')).toContainText('Confirm upload policy changes');
    await page.getByRole('button', { name: 'Confirm Save', exact: true }).click();

    await expect(page.getByText('Unsaved changes')).toHaveCount(0);
    await expect(page.locator('.admin-system-feedback[role="status"]')).toContainText(
      'File upload policy updated to 16 MB (2 allowed kinds) and recorded in the Security Audit Log.',
    );
    await expect(snapshot).toContainText('16 MB');
    await expect(snapshot).toContainText('16,777,216 bytes');
    await expect(snapshot).toContainText('DOCX');
  });

  test('live API mode renders dynamic runtimes, retry states, read-only switches, and keeps draft/snapshot on PUT failure', async ({ page }) => {
    await installBackendFixture(page);

    let failReads = true;
    let failPut = true;
    let policyState = {
      maxUploadBytes: 10 * 1024 * 1024,
      maxBytes: 10 * 1024 * 1024,
      allowedKinds: ['PDF', 'ZIP'],
      updatedAt: '2026-12-01T00:00:00Z',
    };
    const putPayloads: Array<{ maxUploadBytes: number; maxBytes: number; allowedKinds: string[]; allowedMimeTypes: string[]; reason: string }> = [];

    await page.route('**/api/v1/admin/**', async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;

      if (path === '/api/v1/admin/code-languages') {
        if (failReads) {
          return route.fulfill({
            status: 503,
            json: { success: false, message: 'Judge gateway offline' },
          });
        }
        return route.fulfill({
          json: {
            success: true,
            data: [
              {
                id: 'JAVA',
                name: 'Java',
                version: '21 LTS',
                runtimeImage: 'eclipse-temurin:21-jdk',
                enabled: true,
                judgeSupported: true,
                readOnly: true,
                defaultCompileTimeoutSeconds: 10,
                defaultTimeLimitMs: 2000,
                defaultMemoryLimitMb: 512,
                maxOutputBytes: 65536,
                notes: 'OpenJDK sandbox profile',
              },
              {
                id: 'PYTHON',
                name: 'Python',
                version: '3.12',
                runtimeImage: 'python:3.12-slim',
                enabled: true,
                judgeSupported: true,
                readOnly: true,
                defaultCompileTimeoutSeconds: 5,
                defaultTimeLimitMs: 3000,
                defaultMemoryLimitMb: 512,
                maxOutputBytes: 65536,
                notes: 'CPython sandbox profile',
              },
              {
                id: 'CPP',
                name: 'C++',
                version: 'C++20',
                runtimeImage: null,
                enabled: false,
                judgeSupported: false,
                readOnly: true,
                defaultCompileTimeoutSeconds: 10,
                defaultTimeLimitMs: 2000,
                defaultMemoryLimitMb: 512,
                maxOutputBytes: 65536,
                notes: 'Awaiting container isolation approval',
              },
              {
                id: 'GO',
                name: 'Go',
                version: '1.23',
                runtimeImage: 'golang:1.23-alpine',
                enabled: true,
                judgeSupported: true,
                readOnly: true,
                defaultCompileTimeoutSeconds: 8,
                defaultTimeLimitMs: 1500,
                defaultMemoryLimitMb: 256,
                maxOutputBytes: 32768,
                notes: 'Static compiled binary runner',
              },
            ],
            timestamp: '2026-12-07T00:00:00Z',
          },
        });
      }

      if (path === '/api/v1/admin/settings/upload-policy') {
        if (request.method() === 'GET') {
          if (failReads) {
            return route.fulfill({
              status: 500,
              json: { success: false, message: 'Policy store unavailable' },
            });
          }
          return route.fulfill({
            json: {
              success: true,
              data: policyState,
              timestamp: '2026-12-07T00:00:00Z',
            },
          });
        }

        if (request.method() === 'PUT') {
          const payload = request.postDataJSON() as {
            maxUploadBytes: number;
            maxBytes: number;
            allowedKinds: string[];
            allowedMimeTypes: string[];
            reason: string;
          };
          putPayloads.push(payload);
          if (failPut) {
            return route.fulfill({
              status: 422,
              json: { success: false, message: 'Policy rejected by gateway validation.' },
            });
          }
          policyState = {
            maxUploadBytes: payload.maxUploadBytes,
            maxBytes: payload.maxBytes,
            allowedKinds: payload.allowedKinds,
            updatedAt: '2026-12-07T10:30:00Z',
          };
          return route.fulfill({
            json: {
              success: true,
              data: policyState,
              timestamp: '2026-12-07T10:30:00Z',
            },
          });
        }
      }

      return route.fulfill({ status: 404, json: { success: false, message: 'Unhandled admin route' } });
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await signInAdminLive(page);

    await expect(page.getByRole('heading', { name: 'Unable to load supported code languages' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Unable to load file upload policy' })).toBeVisible();

    failReads = false;
    await page.locator('.admin-system-switchboard').getByRole('button', { name: 'Retry' }).click();
    await page.locator('.admin-system-policy-editor').getByRole('button', { name: 'Retry' }).click();

    await expect(page.locator('.admin-system-runtime-module')).toHaveCount(4);
    await expect(page.getByRole('heading', { name: 'Go', exact: true })).toBeVisible();
    await expect(page.getByText('3 / 4 Active')).toBeVisible();
    await expect(page.locator('.admin-system-runtime-switch[data-readonly="true"]')).toHaveCount(4);
    await expect(page.getByText('Server-managed capability')).toHaveCount(4);

    await expectWcag22AA(page);
    await maybeSaveShot(page, 'system-config-desktop-live.png');

    const maxSizeInput = page.getByLabel('Maximum File Size (MB)');
    await maxSizeInput.fill('21');
    await page.getByLabel(/Audit Reason/i).fill('Attempt exceeding live ceiling');
    await page.getByRole('button', { name: 'Save Policy Changes' }).click();
    await expect(page.locator('#upload-max-size-error')).toContainText('from 1 byte to 20 MB');
    expect(putPayloads).toHaveLength(0);

    await maxSizeInput.fill('18');
    await page.getByRole('button', { name: 'IMAGE', exact: true }).click();
    await page.getByLabel(/Audit Reason/i).fill('Enable larger dataset images up to 18 MB');
    await page.getByRole('button', { name: 'Save Policy Changes' }).click();
    await expect(page.getByRole('dialog')).toContainText('Confirm upload policy changes');
    await page.getByRole('button', { name: 'Confirm Save', exact: true }).click();

    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Policy rejected by gateway validation.');
    await expect(page.locator('.admin-system-pending-badge')).toHaveText('Unsaved changes');
    await expect(maxSizeInput).toHaveValue('18');
    await expect(page.locator('.admin-system-policy-snapshot')).toContainText('10 MB');

    failPut = false;
    await page.getByRole('button', { name: 'Confirm Save', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(putPayloads).toHaveLength(2);
    expect(putPayloads[1]).toMatchObject({
      maxUploadBytes: 18 * 1024 * 1024,
      maxBytes: 18 * 1024 * 1024,
      allowedKinds: ['PDF', 'ZIP', 'IMAGE'],
      reason: 'Enable larger dataset images up to 18 MB',
    });

    await expect(page.getByText('Unsaved changes')).toHaveCount(0);
    await expect(page.locator('.admin-system-feedback[role="status"]')).toContainText(
      'File upload policy updated to 18 MB (3 allowed kinds) and recorded in the Security Audit Log.',
    );
    await expect(page.locator('.admin-system-policy-snapshot')).toContainText('18 MB');
    await expect(page.locator('.admin-system-policy-snapshot')).toContainText('IMAGE');
  });

  test('responsive tablet and mobile layouts stay clean without overflow and pass WCAG 2.2 AA', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await signInAdminDemo(page);

    const tabletOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(tabletOverflow).toBe(true);

    const tabletModules = page.locator('.admin-system-runtime-module');
    const tBoxes = await Promise.all([0, 1, 2].map((index) => tabletModules.nth(index).boundingBox()));
    expect(Math.abs(tBoxes[0]!.y - tBoxes[1]!.y)).toBeLessThanOrEqual(2);
    expect(tBoxes[2]!.y).toBeGreaterThan(tBoxes[0]!.y + 40);
    await expectWcag22AA(page);
    await maybeSaveShot(page, 'system-config-tablet-demo.png');

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(mobileOverflow).toBe(true);

    const mBoxes = await Promise.all([0, 1, 2].map((index) => tabletModules.nth(index).boundingBox()));
    expect(mBoxes[1]!.y).toBeGreaterThan(mBoxes[0]!.y + 40);
    expect(mBoxes[2]!.y).toBeGreaterThan(mBoxes[1]!.y + 40);

    const mobilePolicyBoxes = await page.evaluate(() => {
      const editor = document.querySelector('.admin-system-policy-editor')?.getBoundingClientRect();
      const snapshot = document.querySelector('.admin-system-policy-snapshot')?.getBoundingClientRect();
      return { editor, snapshot };
    });
    expect(mobilePolicyBoxes.snapshot!.y).toBeGreaterThan(mobilePolicyBoxes.editor!.bottom - 2);
    await expectWcag22AA(page);
    await maybeSaveShot(page, 'system-config-mobile-demo.png');
  });
});
