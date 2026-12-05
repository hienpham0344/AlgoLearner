import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';

const require = createRequire(import.meta.url);
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query');
const { MemoryRouter } = require('react-router-dom');
const h = React.createElement;
const testContext = { demo: true, api: null };
const modules = new Map([
  ['useAuth', 'export const useAuth = () => ({ user: { id: "admin", role: "ADMIN" }, isLoading: false });'],
  ['BackendStatusBanner', 'export const useIsDemoMode = () => testContext.demo;'],
  ['WorkspaceLayout', 'export const WorkspaceLayout = ({children}) => <main>{children}</main>;'],
  ['apiClient', 'export const apiClient = { get: (...args) => testContext.api.get(...args), post: (...args) => testContext.api.post(...args) };'],
]);
const compiled = await build({
  absWorkingDir: fileURLToPath(new URL('..', import.meta.url)),
  stdin: {
    contents: `
      export { AdminAccountsPage } from './src/features/admin/pages/AdminAccountsPage';
      export { resetAdminMockStore } from './src/features/admin/store/adminMockStore';
    `,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  alias: { '@': './src' },
  bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
  external: ['react', 'react/jsx-runtime', 'react-dom', 'react-router-dom', '@tanstack/react-query'],
  loader: { '.css': 'empty' },
  plugins: [{
    name: 'account-detail-fixtures',
    setup(build) {
      build.onResolve({ filter: /\/(useAuth|BackendStatusBanner|WorkspaceLayout|apiClient)$/ },
        ({ path }) => ({ path: path.split('/').at(-1), namespace: 'account-detail-fixtures' }));
      build.onLoad({ filter: /.*/, namespace: 'account-detail-fixtures' },
        ({ path }) => ({ loader: 'tsx', contents: modules.get(path) }));
    },
  }],
});
const bundle = { exports: {} };
new Function('module', 'exports', 'require', 'testContext', compiled.outputFiles[0].text)(
  bundle, bundle.exports, require, testContext,
);
const { AdminAccountsPage, resetAdminMockStore } = bundle.exports;

const createdAt = '2026-10-21T07:20:00Z';
const liveStudent = {
  id: 'live-student', username: 'live_student', fullName: 'Live Student',
  email: 'live.student@example.test', role: 'STUDENT', status: 'ACTIVE', createdAt,
  suspensionReason: null, suspensionEndsAt: null, loginLockedUntil: null,
};
const currentAdmin = { ...liveStudent, id: 'admin', role: 'ADMIN', username: 'me', fullName: 'Current Admin' };
const otherAdmin = { ...currentAdmin, id: 'other-admin', username: 'other_admin', fullName: 'Other Admin' };
const violation = (accountId) => ({
  violationId: `violation-${accountId}`, accountId, requestId: 'existing-request',
  reason: 'Verified policy violation', confirmedAt: createdAt, revokedAt: null, revokeReason: null,
});

function liveApi(accounts, violations = []) {
  const calls = [];
  let showInList = true;
  const response = (data) => ({ data: { data } });
  return {
    calls,
    hideFromList() { showInList = false; },
    async get(path, { params } = {}) {
      if (path === '/admin/accounts') {
        const items = showInList ? accounts
          .filter((item) => !params.status || item.status === params.status)
          .map((item) => ({
            ...item,
            activeViolationCount: violations.filter((record) => record.accountId === item.id && !record.revokedAt).length,
          })) : [];
        return response({ items, pagination: { totalElements: items.length, totalPages: 1, isFirst: true, isLast: true } });
      }
      const [, id] = path.match(/^\/admin\/accounts\/([^/]+)\/violations$/) ?? [];
      assert.ok(id, path);
      return response(violations.filter((record) => record.accountId === id).map((record) => ({ ...record })));
    },
    async post(path, data) {
      calls.push([path, data]);
      if (path.endsWith('/suspend')) {
        const account = accounts.find((item) => path.includes(`/${item.id}/`));
        Object.assign(account, { status: 'SUSPENDED', suspensionReason: data.reason, suspensionEndsAt: data.endsAt });
        return response({ ...account });
      }
      if (path.endsWith('/revoke')) {
        const record = violations.find((item) => path.includes(`/${item.violationId}/`));
        Object.assign(record, { revokedAt: createdAt, revokeReason: data.reason });
        return response({ ...record });
      }
      const [, id] = path.match(/^\/admin\/accounts\/([^/]+)\/violations$/) ?? [];
      assert.ok(id, path);
      const record = { ...violation(id), violationId: 'new-violation', ...data };
      violations.push(record);
      return response({ ...record });
    },
  };
}

async function mount(t, { demo = true, api = liveApi([]) } = {}) {
  testContext.demo = demo;
  testContext.api = api;
  resetAdminMockStore();
  const dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'http://localhost', pretendToBeVisual: true,
  });
  const { window } = dom;
  const { document } = window;
  const globals = {
    window, document, Node: window.Node, Element: window.Element, HTMLElement: window.HTMLElement,
    getComputedStyle: window.getComputedStyle, IS_REACT_ACT_ENVIRONMENT: true,
  };
  const descriptors = Object.fromEntries(Object.keys(globals).map((key) => [
    key, Object.getOwnPropertyDescriptor(globalThis, key),
  ]));
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const scrolls = [];
  window.HTMLElement.prototype.scrollIntoView = function (options) { scrolls.push([this, options]); };
  const root = require('react-dom/client').createRoot(document.getElementById('root'));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const render = async () => act(async () => root.render(h(QueryClientProvider, { client },
    h(MemoryRouter, null, h(AdminAccountsPage)),
  )));
  t.after(async () => {
    await act(async () => root.unmount());
    client.clear();
    window.close();
    for (const [key, descriptor] of Object.entries(descriptors)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  await render();
  return {
    document, scrolls,
    async changeMode(demo) { testContext.demo = demo; await render(); },
    async click(element) {
      assert.ok(element);
      await act(async () => {
        if (element.matches('button')) element.focus();
        element.click();
      });
    },
    async key(element, key) {
      assert.ok(element);
      await act(async () => {
        element.focus();
        const down = element.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        const up = element.dispatchEvent(new window.KeyboardEvent('keyup', { key, bubbles: true, cancelable: true }));
        // JSDOM does not implement the default keyboard activation of native buttons.
        if (down && up && element.matches('button:enabled') && ['Enter', ' '].includes(key)) element.click();
      });
    },
    async fill(field, value) {
      assert.ok(field);
      await act(async () => {
        const { prototype } = field.matches('textarea') ? window.HTMLTextAreaElement : window.HTMLInputElement;
        Object.getOwnPropertyDescriptor(prototype, 'value').set.call(field, value);
        field.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    },
  };
}

async function waitFor(read) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const value = read();
    if (value) return value;
    await act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
  }
  assert.fail('Timed out waiting for account details to update');
}

const row = (document, name) => button(document, name)?.closest('li');
const button = (container, name) => [...container.querySelectorAll('button')]
  .find((element) => element.textContent.trim() === name);
const drawer = (document) => document.querySelector('.admin-drawer[role="dialog"]');
const modal = (document) => document.querySelector('.admin-modal-content[role="dialog"]');
const metadata = (panel, label) => [...panel.querySelectorAll('dt')]
  .find((item) => item.textContent === label)?.nextElementSibling?.textContent;

test('row surface opens the Overview, preserves selection and restores focus', async (t) => {
  const ui = await mount(t);
  const account = row(ui.document, 'Linh Nguyen');
  const name = button(account, 'Linh Nguyen');
  const email = account.querySelector('.admin-acct-email');
  const selection = ui.document.getSelection();
  selection.selectAllChildren(email);
  await ui.click(email);
  assert.equal(drawer(ui.document), null);
  selection.removeAllRanges();

  await ui.click(email);
  const panel = drawer(ui.document);
  assert.match(panel.querySelector('h2').textContent, /^Linh Nguyen$/);
  assert.match(panel.textContent, /@linh_nguyen · Student/);
  assert.equal(panel.querySelector('[role="tab"][aria-selected="true"]').textContent.trim(), 'Overview');
  assert.equal(panel.querySelector('.admin-dossier-section h3').textContent, 'Account information');
  assert.match(metadata(panel, 'Email address'), /linh\.nguyen.*Unverified/);
  assert.equal(metadata(panel, 'Role'), 'Student');
  assert.match(panel.querySelector('.admin-dossier-status-line code').textContent, /student-4/);
  assert.ok(metadata(panel, 'Created'));
  assert.ok(account.classList.contains('admin-acct-row--selected'));
  assert.equal(name.getAttribute('aria-expanded'), 'true');
  await ui.key(panel, 'Escape');
  assert.equal(drawer(ui.document), null);
  assert.equal(ui.document.activeElement, name);
  assert.equal(account.classList.contains('admin-acct-row--selected'), false);
});

test('violation link targets and focuses Violation History', async (t) => {
  const ui = await mount(t);
  const link = button(row(ui.document, 'Marcus Vance'), '· 1 violation');
  await ui.click(link);
  const heading = await waitFor(() => {
    const candidate = drawer(ui.document)?.querySelector('.admin-account-history-heading');
    return candidate && ui.document.activeElement === candidate ? candidate : null;
  });
  assert.equal(heading.textContent, 'Violation History');
  assert.equal(heading.tabIndex, -1);
  assert.equal(ui.document.activeElement, heading);
  assert.equal(drawer(ui.document).querySelector('[role="tab"][aria-selected="true"]').textContent.trim(), 'Violations 1');
  assert.equal(ui.scrolls.length, 0);
  await ui.key(heading, 'Escape');
  assert.equal(ui.document.activeElement, link);
});

test('actions menu opens independently and routes both drawer entry points', async (t) => {
  const ui = await mount(t);
  const account = row(ui.document, 'Marcus Vance');
  const trigger = account.querySelector('.admin-acct-menu-trigger');
  await ui.click(trigger);
  assert.equal(drawer(ui.document), null);
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  await ui.click(account.querySelector('[role="menu"]'));
  assert.equal(drawer(ui.document), null);
  await ui.click(button(account, 'View details'));
  assert.ok(drawer(ui.document));
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(ui.scrolls.length, 0);
  await ui.key(drawer(ui.document), 'Escape');
  await ui.click(trigger);
  await ui.click(button(account, 'Manage violations (1)'));
  await waitFor(() => ui.document.activeElement.textContent === 'Violation History');
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
});

test('native name button opens the drawer with Enter and Space', async (t) => {
  const ui = await mount(t);
  const name = button(row(ui.document, 'Alex Chen'), 'Alex Chen');
  assert.equal(name.tagName, 'BUTTON');
  assert.equal(name.type, 'button');
  assert.equal(name.getAttribute('aria-label'), 'View details for Alex Chen (@alex_chen)');
  for (const key of ['Enter', ' ']) {
    assert.equal(name.getAttribute('aria-expanded'), 'false');
    await ui.key(name, key);
    assert.equal(name.getAttribute('aria-expanded'), 'true');
    assert.ok(drawer(ui.document));
    await ui.key(drawer(ui.document), 'Escape');
    assert.equal(ui.document.activeElement, name);
  }
});

test('Flagged combines with lifecycle status and search without changing the selected status', async (t) => {
  const ui = await mount(t);
  const flag = ui.document.querySelector('.admin-acct-flag-filter');
  await ui.click(flag);
  assert.equal(flag.getAttribute('aria-pressed'), 'true');
  assert.match(ui.document.querySelector('.admin-acct-summary').textContent, /^Showing 1 of \d+ accounts$/);
  assert.ok(row(ui.document, 'Marcus Vance'));

  const tabs = [...ui.document.querySelectorAll('[role="tab"]')];
  await ui.click(tabs.find(tab => tab.textContent.trim() === 'Active'));
  assert.equal(row(ui.document, 'Marcus Vance'), undefined);
  assert.ok(ui.document.querySelector('.admin-empty-state'));
  assert.equal(flag.getAttribute('aria-pressed'), 'true');

  await ui.key(tabs.find(tab => tab.textContent.trim() === 'Active'), 'ArrowRight');
  assert.equal(tabs.find(tab => tab.textContent.trim() === 'Suspended').getAttribute('aria-selected'), 'true');
  assert.ok(row(ui.document, 'Marcus Vance'));

  await ui.fill(ui.document.querySelector('.admin-acct-search-input'), 'no matching account');
  assert.equal(row(ui.document, 'Marcus Vance'), undefined);
  assert.equal(ui.document.querySelector('.admin-acct-summary').textContent.trim(), 'No matching accounts');
  await ui.click(button(ui.document, 'Reset filters'));
  assert.equal(flag.getAttribute('aria-pressed'), 'false');
  assert.equal(tabs.find(tab => tab.textContent.trim() === 'All').getAttribute('aria-selected'), 'true');
  assert.match(ui.document.querySelector('.admin-acct-summary').textContent, /^\d+ accounts$/);
});

test('protected Live Admin accounts display their violation history read-only', async (t) => {
  const api = liveApi([currentAdmin, otherAdmin], [violation('admin'), violation('other-admin')]);
  const ui = await mount(t, { demo: false, api });
  for (const [name, notice] of [
    ['Current Admin', /Your current admin session/],
    ['Other Admin', /Protected admin account/],
  ]) {
    const account = await waitFor(() => row(ui.document, name));
    await ui.click(account.querySelector('.admin-acct-email'));
    const panel = drawer(ui.document);
    await waitFor(() => panel.textContent.includes('Verified policy violation'));
    assert.match(panel.textContent, notice);
    assert.doesNotMatch(panel.textContent, /Quick Actions|Record New Violation/);
    assert.equal(button(panel, 'Revoke'), undefined);
    assert.equal(panel.querySelector('form'), null);
    assert.match(metadata(panel, 'Created'), /14:20/);
    for (const field of ['Last active', 'Updated', 'Deactivated']) assert.equal(metadata(panel, field), undefined);
    await ui.key(panel, 'Escape');
  }
  assert.deepEqual(api.calls, []);
  await ui.click(button(ui.document, 'Other Admin'));
  await ui.changeMode(true);
  assert.equal(drawer(ui.document), null);
  await ui.changeMode(false);
  assert.equal(drawer(ui.document), null);
});

test('Demo Quick Action uses the confirmation modal above the drawer and updates status', async (t) => {
  const ui = await mount(t);
  await ui.click(button(ui.document, 'Alex Chen'));
  const panel = drawer(ui.document);
  await ui.click(button(panel, 'Manage account'));
  const action = button(panel, 'Suspend account…');
  await ui.click(action);
  const confirm = modal(ui.document);
  assert.match(confirm.querySelector('h2').textContent, /Suspend @alex_chen/);
  assert.equal(ui.document.activeElement, confirm.querySelector('textarea'));
  const css = readFileSync(new URL('../src/features/admin/styles/admin-editorial.css', import.meta.url), 'utf8');
  const layer = (name) => Number(css.match(new RegExp(`\\.${name}\\s*\\{[^}]*z-index:\\s*(\\d+)`))?.[1]);
  assert.ok(layer('admin-modal-backdrop') > layer('admin-drawer-backdrop'));
  await ui.key(confirm.querySelector('textarea'), 'Escape');
  assert.equal(modal(ui.document), null);
  assert.equal(ui.document.activeElement, button(panel, 'Manage account'));
  await ui.click(button(panel, 'Manage account'));
  await ui.click(button(panel, 'Suspend account…'));
  await ui.fill(modal(ui.document).querySelector('textarea'), 'Documented policy breach');
  await ui.click(button(modal(ui.document), 'Confirm Suspension'));
  assert.equal(modal(ui.document), null);
  assert.match(panel.querySelector('.admin-dossier-status').textContent, /Suspended/);
  assert.match(panel.textContent, /Documented policy breach/);
  await ui.click(button(panel, 'Manage account'));
  assert.ok(button(panel, 'Unsuspend account'));
});

test('Live drawer retains status and violation changes after the selected row leaves its filter', async (t) => {
  const api = liveApi([{ ...liveStudent }], [violation(liveStudent.id)]);
  const ui = await mount(t, { demo: false, api });
  await ui.click(button(ui.document, 'Active'));
  await ui.click(await waitFor(() => button(ui.document, 'Live Student')));
  const panel = drawer(ui.document);
  await ui.click([...panel.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent.includes('Violations')));
  await waitFor(() => panel.querySelector('.admin-dossier-violation-menu > button'));
  await ui.click(button(panel, 'Manage account'));
  await ui.click(button(panel, 'Suspend account…'));
  await ui.fill(modal(ui.document).querySelector('textarea'), 'Live suspension reason');
  await ui.click(button(modal(ui.document), 'Confirm Suspension'));
  await waitFor(() => !modal(ui.document) && !row(ui.document, 'Live Student'));
  assert.match(panel.querySelector('.admin-dossier-status').textContent, /Suspended/);
  assert.match(panel.textContent, /Live suspension reason/);
  await ui.click(button(panel, 'Manage account'));
  assert.ok(button(panel, 'Unsuspend account'));
  await ui.click(button(panel, 'Manage account'));

  api.hideFromList();
  await ui.click(panel.querySelector('.admin-dossier-violation-menu > button'));
  await ui.click(button(panel, 'Revoke violation'));
  await ui.fill(modal(ui.document).querySelector('textarea'), 'Correction');
  await ui.click(button(modal(ui.document), 'Revoke Violation'));
  await waitFor(() => !modal(ui.document) && panel.textContent.includes('0 active · 1 revoked'));
  await ui.click(button(panel, 'Record violation'));
  await ui.fill(panel.querySelector('textarea'), 'New verified record');
  await ui.click(button(panel, 'Confirm violation'));
  await waitFor(() => panel.textContent.includes('1 active · 1 revoked'));
  assert.match(panel.textContent, /New verified record/);
  assert.equal(api.calls.length, 3);

  await ui.key(panel, 'Escape');
  assert.equal(drawer(ui.document), null);
  await waitFor(() => ui.document.activeElement === button(ui.document, 'Active'));
  await ui.changeMode(true);
  await ui.click(button(ui.document, 'Alex Chen'));
  await ui.changeMode(false);
  assert.equal(drawer(ui.document), null);
  await ui.changeMode(true);
  assert.equal(drawer(ui.document), null);
});

test('Demo Add account supports keyboard, generating and copying a password, and resets after creation', async (t) => {
  const ui = await mount(t);
  const trigger = button(ui.document, 'Add account');
  await ui.click([...ui.document.querySelectorAll('[role="tab"]')]
    .find((tab) => tab.firstElementChild.textContent === 'Suspended'));
  await ui.key(trigger, 'Enter');
  const panel = drawer(ui.document);
  assert.equal(panel.querySelector('h2').textContent, 'Add account');
  assert.equal(ui.document.activeElement, panel.querySelector('[name="fullName"]'));
  const roles = [...panel.querySelectorAll('input[name="role"]')];
  assert.deepEqual(roles.map(({ value }) => value), ['STUDENT', 'TEACHER']);
  assert.equal(roles[0].checked, true);
  await ui.click(roles[1]);
  await ui.click(button(panel, 'Create account'));
  const username = panel.querySelector('[name="username"]');
  assert.equal(ui.document.activeElement, username);
  assert.equal(username.getAttribute('aria-invalid'), 'true');
  assert.ok(username.getAttribute('aria-describedby').split(' ')
    .some((id) => ui.document.getElementById(id)?.textContent.includes('3–50')));

  await ui.fill(panel.querySelector('[name="fullName"]'), '  Demo Teacher  ');
  await ui.fill(username, '  demo_new  ');
  await ui.fill(panel.querySelector('[name="email"]'), 'demo.new@example.test');
  const password = panel.querySelector('[name="password"]');
  await ui.click(button(panel, 'Generate'));
  assert.match(password.value, /^(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9]).{12}$/);
  assert.equal(password.type, 'text');
  let copied;
  Object.defineProperty(ui.document.defaultView.navigator, 'clipboard', {
    value: { async writeText(value) { copied = value; } },
  });
  await ui.click(button(panel, 'Copy'));
  assert.equal(copied, password.value);
  assert.ok(button(panel, 'Copied'));
  await ui.click(panel.querySelector('[aria-label="Hide password"]'));
  assert.equal(password.type, 'password');

  await ui.click(button(panel, 'Create account'));
  assert.equal(drawer(ui.document), null);
  assert.equal(ui.document.activeElement, trigger);
  assert.equal(row(ui.document, 'Demo Teacher'), undefined);
  assert.equal(ui.document.querySelector('[role="tab"][aria-selected="true"]').textContent.trim(), 'Suspended');
  await ui.click(button(ui.document, 'All'));
  assert.ok(row(ui.document, 'Demo Teacher'));
  assert.match(ui.document.querySelector('[role="status"]').textContent, /Account @demo_new created as Teacher\./);
  await ui.click(trigger);
  assert.equal(drawer(ui.document).querySelector('[name="password"]').value, '');
  assert.equal(drawer(ui.document).querySelector('[name="role"]').value, 'STUDENT');
  await ui.key(drawer(ui.document), 'Escape');
  assert.equal(drawer(ui.document), null);
});

test('Live Add account shows API errors and preserves the active filter after creation', async (t) => {
  const accounts = [];
  const calls = [];
  const listParams = [];
  let resolveCreation;
  const api = {
    async get(path, { params }) {
      assert.equal(path, '/admin/accounts');
      listParams.push({ ...params });
      return { data: { data: {
        items: [
          ...(params.page === 0 && !params.status ? accounts : []),
          { ...liveStudent, id: 'existing-paginated-account', status: params.status || 'ACTIVE' },
        ],
        pagination: { totalElements: 21, totalPages: 2, isFirst: params.page === 0, isLast: params.page === 1 },
      } } };
    },
    async post(path, payload) {
      assert.equal(path, '/admin/accounts');
      calls.push(payload);
      if (calls.length === 1) {
        throw { isAxiosError: true, response: { status: 400, data: {
          errorCode: 'VALIDATION_FAILED', message: 'Invalid request',
          errors: [{ field: 'username', message: 'Choose a different username.' }],
        } } };
      }
      if (calls.length === 2) {
        throw { isAxiosError: true, response: { status: 409, data: { errorCode: 'ACCOUNT_ALREADY_EXISTS' } } };
      }
      if (calls.length === 3) {
        throw { isAxiosError: true, response: { status: 403, data: { errorCode: 'FORBIDDEN_OPERATION' } } };
      }
      await new Promise((resolve) => { resolveCreation = resolve; });
      const { password, ...details } = payload;
      const account = { ...liveStudent, ...details };
      accounts.unshift(account);
      return { data: { data: account } };
    },
  };
  const ui = await mount(t, { demo: false, api });
  await ui.click(button(ui.document, 'Suspended'));
  const nextPage = await waitFor(() => {
    const next = button(ui.document, 'Next');
    return next && !next.disabled && listParams.at(-1)?.status === 'SUSPENDED' && next;
  });
  await ui.click(nextPage);
  await waitFor(() => listParams.at(-1)?.page === 1);
  const trigger = button(ui.document, 'Add account');
  await ui.click(trigger);
  const panel = drawer(ui.document);
  await ui.fill(panel.querySelector('[name="username"]'), '  student_new  ');
  await ui.fill(panel.querySelector('[name="email"]'), 'new@example.test');
  await ui.fill(panel.querySelector('[name="password"]'), 'TempPass1234');
  await ui.click(button(panel, 'Create account'));
  await waitFor(() => panel.textContent.includes('Choose a different username.'));
  assert.equal(panel.querySelector('[name="username"]').getAttribute('aria-invalid'), 'true');
  await ui.fill(panel.querySelector('[name="username"]'), 'student_retry');
  await ui.click(button(panel, 'Create account'));
  await waitFor(() => panel.querySelector('[role="alert"]')?.textContent.includes('An account with this username or email already exists.'));
  await ui.click(button(panel, 'Create account'));
  await waitFor(() => panel.querySelector('[role="alert"]')?.textContent.includes('You do not have permission to create accounts.'));
  await ui.click(button(panel, 'Create account'));
  const pending = button(panel, 'Creating…');
  assert.equal(pending.disabled, true);
  await ui.key(panel, 'Escape');
  assert.equal(drawer(ui.document), panel);
  await act(async () => resolveCreation());
  await waitFor(() => !drawer(ui.document));
  assert.equal(row(ui.document, 'student_retry'), undefined);
  assert.equal(ui.document.querySelector('[role="tab"][aria-selected="true"]').textContent.trim(), 'Suspended');
  await ui.click(button(ui.document, 'All'));
  await waitFor(() => row(ui.document, 'student_retry'));
  assert.deepEqual(calls[0], {
    fullName: null, username: 'student_new', email: 'new@example.test', role: 'STUDENT', password: 'TempPass1234',
  });
  assert.deepEqual(listParams.at(-1), { page: 0, size: 20 });
  assert.match(ui.document.querySelector('[role="status"]').textContent, /Account @student_retry created as Student\./);
});
