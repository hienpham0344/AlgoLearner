import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
const { QueryClient, QueryClientProvider } = createRequire(import.meta.url)('@tanstack/react-query');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const compiled = await build({
  stdin: { contents: `export { ClassroomSourceProvider, useClassroomSource } from './src/features/classroom/context/ClassroomSourceContext.tsx'; export { useClassroomShellData } from './src/features/classroom/hooks/useClassroomShellData.ts';`, resolveDir: process.cwd(), loader: 'tsx' },
  alias: { '@': './src' }, bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic', define: { 'import.meta.env.MODE': '"lessons-demo"' },
  external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react-router-dom', '@tanstack/react-query'],
  plugins: [{ name: 'source-fixtures', setup(build) {
    build.onResolve({ filter: /components\/BackendStatusBanner$/ }, () => ({ path: 'status', namespace: 'fixture' }));
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, args => args.path === 'status' ? ({ loader: 'js', contents: `export const useIsDemoMode=()=>globalThis.__sourceMode !== 'backend'; export const useIsPrototypeDemo=()=>globalThis.__sourceMode === 'prototype';` }) : null);
    build.onResolve({ filter: /hooks\/useAuth$/ }, () => ({ path: 'auth', namespace: 'fixture' }));
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, args => args.path === 'auth' ? ({ loader: 'js', contents: `export const useAuth=()=>({user:globalThis.__sourceUser ?? null,token:'mock-teacher',isLoading:false});` }) : null);
    build.onResolve({ filter: /mock\/useClassroomStore$/ }, () => ({ path: 'store', namespace: 'fixture' }));
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, args => args.path === 'store' ? ({ loader: 'js', contents: `export const readStoredClassrooms=()=>[]; export const useClassroomStore=(role)=>{ globalThis.__mockStoreCalls=(globalThis.__mockStoreCalls ?? 0)+1; return {currentPersona:{id:role}}; };` }) : null);
    build.onResolve({ filter: /services\/apiClient$/ }, () => ({ path: 'client', namespace: 'fixture' }));
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, args => args.path === 'client' ? ({ loader: 'js', contents: `export const apiClient={get:async(path)=>({data:{success:true,data:await globalThis.__sourceGet(path)}})};` }) : null);
  } }],
});

async function withShell(mode, userId, verify) {
  globalThis.__sourceMode = mode;
  globalThis.__sourceUser = { id: userId, role: 'TEACHER' };
  const calls = [];
  const base = '/classrooms/demo-class-1';
  globalThis.__sourceGet = async path => {
    calls.push(path);
    if (path === base) return { id: 'demo-class-1', ownerId: 'backend-mock-teacher' };
    if (path === `${base}/assignments` || path === `${base}/quizzes`) return [];
    return { items: [], pagination: { page: 0, size: 20, totalElements: 0, totalPages: 0, isFirst: true, isLast: true } };
  };
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' });
  globalThis.window = dom.window; globalThis.document = dom.window.document;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  let model;
  function Probe() { model = useClassroomShellData({ classId: 'demo-class-1', role: 'TEACHER', level: 'primary' }); return null; }
  const root = createRoot(document.getElementById('root'));
  const flush = async () => {
    for (let i = 0; i < 5; i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    assert.equal(client.isFetching(), 0);
  };
  try {
    await act(async () => root.render(React.createElement(QueryClientProvider, { client }, React.createElement(MemoryRouter, {}, React.createElement(ClassroomSourceProvider, { role: 'TEACHER' }, React.createElement(Probe))))));
    await flush();
    await verify({ model: () => model, calls, base, flush });
  } finally { await act(async () => root.unmount()); client.clear(); dom.window.close(); }
}

test('lessons-demo loads metadata and lessons for the owner, and skips other resources including retry', async () => {
  await withShell('demo', 'backend-mock-teacher', async ({ model, calls, base, flush }) => {
    assert.equal(model().canAccess, true);
    assert.equal(model().canManage, true);
    assert.equal(model().error, undefined);
    assert.deepEqual(calls, [base, `${base}/lessons`]);
    assert.deepEqual(model().counts.lessons, { status: 'ready', value: 0 });
    for (const key of ['announcements', 'assignments', 'quizzes', 'members', 'pendingRequests']) {
      assert.deepEqual(model().counts[key], { status: 'unavailable' }, key);
    }
    assert.equal(model().announcementsPending, false);
    assert.equal(model().announcementsError, undefined);
    await act(async () => model().retry());
    await flush();
    assert.deepEqual(calls, [base, `${base}/lessons`, base, `${base}/lessons`]);
  });
});

test('lessons-demo still denies a teacher who does not own the classroom', async () => {
  await withShell('demo', 'another-teacher', async ({ model, calls, base }) => {
    assert.equal(model().canAccess, false);
    assert.equal(model().canManage, false);
    assert.match(model().error, /only access classrooms they own/);
    assert.deepEqual(calls, [base]);
  });
});

test('backend classrooms continue loading the supported non-lesson resources', async () => {
  await withShell('backend', 'backend-mock-teacher', async ({ model, calls, base }) => {
    assert.equal(model().canAccess, true);
    assert.deepEqual(new Set(calls), new Set([base, ...['lessons', 'announcements', 'assignments', 'quizzes', 'members', 'join-requests'].map(resource => `${base}/${resource}`)]));
    for (const key of ['lessons', 'announcements', 'assignments', 'quizzes', 'members', 'pendingRequests']) {
      assert.deepEqual(model().counts[key], { status: 'ready', value: 0 }, key);
    }
  });
});
const bundled = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(bundled, bundled.exports, createRequire(import.meta.url));
const { ClassroomSourceProvider, useClassroomSource, useClassroomShellData } = bundled.exports;
async function readSource(role = 'TEACHER', route = '/') {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' });
  globalThis.window = dom.window; globalThis.document = dom.window.document;
  let source;
  function Probe() { source = useClassroomSource(); return null; }
  const root = createRoot(document.getElementById('root'));
  try { await act(async () => root.render(React.createElement(MemoryRouter, { initialEntries: [route] }, React.createElement(ClassroomSourceProvider, { role }, React.createElement(Probe))))); return source; }
  finally { await act(async () => root.unmount()); dom.window.close(); }
}

test('lessons-demo uses HTTP classroom and lesson sources without mounting the prototype store', async () => {
  globalThis.__sourceMode = 'demo';
  globalThis.__mockStoreCalls = 0;
  const source = await readSource();
  assert.deepEqual([source.classroom, source.lesson, source.assessment], ['backend', 'lessons-demo', 'backend']);
  assert.equal(source.assessmentSupported, false);
  assert.equal(source.mockStore, undefined);
  assert.equal(globalThis.__mockStoreCalls, 0);
});

test('backend remains authoritative for all supported resources', async () => {
  globalThis.__sourceMode = 'backend';
  globalThis.__sourceUser = { role: 'TEACHER' };
  const source = await readSource();
  assert.deepEqual([source.classroom, source.lesson, source.assessment], ['backend', 'backend', 'backend']);
  assert.equal(source.assessmentSupported, true);
  assert.equal(source.mockStore, undefined);
});

test('prototype mock and teacher preview role are explicit; unsupported mock assessment has no fabricated records', async () => {
  globalThis.__sourceMode = 'prototype';
  globalThis.__sourceUser = null;
  const prototype = await readSource();
  assert.equal(prototype.classroom, 'mock');
  assert.equal(prototype.lesson, 'mock');
  assert.equal(prototype.assessment, 'mock');
  assert.ok(prototype.mockStore);
  assert.equal(prototype.assessmentSupported, false);
  assert.equal(Object.hasOwn(prototype, 'assessments'), false);
  globalThis.__sourceMode = 'demo';
  globalThis.__sourceUser = { role: 'TEACHER' };
  const preview = await readSource('TEACHER', '/teacher/classrooms/c1?preview=student');
  assert.equal(preview.effectiveRole, 'STUDENT');
  assert.equal(preview.isPreview, true);
});

test('source hook rejects use outside provider instead of silently falling back', async () => {
  const dom = new JSDOM('<div id="root"></div>');
  globalThis.window = dom.window; globalThis.document = dom.window.document;
  function Probe() { return React.createElement('span', null, useClassroomSource().classroom); }
  const root = createRoot(document.getElementById('root'));
  await assert.rejects(async () => { await act(async () => { root.render(React.createElement(Probe)); }); }, /useClassroomSource must be used within a ClassroomSourceProvider/);
  await act(async () => root.unmount()); dom.window.close();
});
