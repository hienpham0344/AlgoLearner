import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const require = createRequire(import.meta.url);
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query');
const { act } = require('react');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const compiled = await build({
  stdin: { contents: "export { ClassroomShell } from './src/features/classroom/components/ClassroomShell.tsx'; export { ClassroomNavigation } from './src/features/classroom/components/ClassroomNavigation.tsx'; export { AuthContext } from './src/context/AuthContext.tsx';", resolveDir: process.cwd(), loader: 'tsx' },
  alias: { '@': './src' }, bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
  define: { 'import.meta.env.MODE': '"production"', 'import.meta.env.DEV': 'false' },
  external: ['react', 'react-dom', 'react-dom/client', 'react-dom/server', 'react/jsx-runtime', 'react-router-dom', '@tanstack/react-query'], loader: { '.svg': 'dataurl', '.css': 'empty' },
  plugins: [{ name: 'fixture-hooks', setup(build) {
    build.onResolve({ filter: /ClassroomLayout(?:\.tsx?)?$/ }, () => ({ path: 'layout', namespace: 'fixture' }));
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, args => args.path === 'layout' ? ({ loader: 'tsx', contents: `export function ClassroomLayout({children}) { return <main>{children}</main>; }` }) : null);
    build.onResolve({ filter: /ClassroomHeaderActions(?:\.tsx?)?$/ }, () => ({ path: 'actions', namespace: 'fixture' }));
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, args => args.path === 'actions' ? ({ loader: 'tsx', contents: `export function ClassroomHeaderActions(){ return <div data-header-actions />; }` }) : null);
    build.onResolve({ filter: /ClassroomSourceContext(?:\.tsx?)?$/ }, () => ({ path: 'source', namespace: 'fixture' }));
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, args => args.path === 'source' ? ({ loader: 'tsx', contents: `export function ClassroomSourceProvider({children}) { return children; } export function useClassroomSource(){ const {useLocation}=require('react-router-dom'); const loc=useLocation(); const isPreview=loc.search.includes('preview=student'); return { effectiveRole: isPreview ? 'STUDENT' : loc.pathname.startsWith('/student/') ? 'STUDENT' : loc.pathname.startsWith('/admin/') ? 'ADMIN' : 'TEACHER', isPreview }; }` }) : null);
    build.onResolve({ filter: /useClassroomShellData(?:\.tsx?)?$/ }, () => ({ path: 'data', namespace: 'fixture' }));
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, args => args.path === 'data' ? ({ loader: 'tsx', contents: `export function useClassroomShellData({role,classId}){ return { role,classId,classroom:{id:'c1',name:'Algorithms',description:'Course',classCode:'SECRET',status:'ACTIVE',codeLocked:false,joiningOpen:true,joinMode:'REQUIRE_APPROVAL',ownerId:'teacher',ownerName:'Teacher',ownerEmail:'teacher@example.test',members:[]}, counts:{members:role==='ADMIN'?{status:'ready',value:3}:{status:'loading'},pendingRequests:{status:'loading'},lessons:{status:'loading'},assignments:{status:'unavailable'},quizzes:{status:'ready',value:0}}, persona:{id:'teacher',fullName:'Teacher'}, canManage:true, canAccess:true, isLoading:false, error:'', retry(){} }; }` }) : null);
    build.onResolve({ filter: /classroomPrefetch(?:\.ts)?$/ }, () => ({ path: 'prefetch', namespace: 'fixture' }));
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, args => args.path === 'prefetch' ? ({ loader: 'ts', contents: `export function prefetchClassroomSection() {}` }) : null);
  } }],
});
const bundle = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(bundle, bundle.exports, require);
const { ClassroomShell, ClassroomNavigation, AuthContext } = bundle.exports;

const prefetchCalls = [];
const navCompiled = await build({
  stdin: { contents: "export { ClassroomNavigation } from './src/features/classroom/components/ClassroomNavigation.tsx';", resolveDir: process.cwd(), loader: 'tsx' },
  alias: { '@': './src' }, bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
  external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react-router-dom'],
  loader: { '.svg': 'dataurl', '.css': 'empty' },
  plugins: [{ name: 'prefetch-spy', setup(build) {
    build.onResolve({ filter: /classroomPrefetch(?:\.ts)?$/ }, () => ({ path: 'prefetch-spy', namespace: 'fixture' }));
    build.onLoad({ filter: /^prefetch-spy$/, namespace: 'fixture' }, () => ({
      loader: 'ts',
      contents: `export function prefetchClassroomSection(role: string, section: string) { (globalThis as any).__prefetchCalls.push([role, section]); }`,
    }));
  } }],
});
const navBundle = { exports: {} };
new Function('module', 'exports', 'require', navCompiled.outputFiles[0].text)(navBundle, navBundle.exports, require);
const { ClassroomNavigation: SpiedClassroomNavigation } = navBundle.exports;

function render(role, level, route = '/teacher/classrooms/c1?preview=student', extraProps = {}) {
  const auth = { user: { id: role === 'STUDENT' ? 'student' : 'teacher', role, username: role.toLowerCase() }, token: 'token', isAuthenticated: true, isLoading: false, login: async () => {}, register: async () => ({}), verifyOtp: async () => {}, quickLogin: async () => {}, logout: async () => {} };
  const client = new QueryClient();
  return new JSDOM(renderToStaticMarkup(React.createElement(QueryClientProvider, { client }, React.createElement(AuthContext.Provider, { value: auth }, React.createElement(MemoryRouter, { initialEntries: [route] }, React.createElement(ClassroomShell, { role, classId: 'c1', level, ...extraProps, children: React.createElement('p', null, 'content') })))))).window.document;
}

async function mountNavigation(Component, props) {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.Event = dom.window.Event;
  globalThis.MouseEvent = dom.window.MouseEvent;
  globalThis.FocusEvent = dom.window.FocusEvent;
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  const { createRoot } = require('react-dom/client');
  const container = document.getElementById('root');
  const root = createRoot(container);
  const renderWithProps = async (nextProps) => {
    await act(async () => {
      root.render(React.createElement(MemoryRouter, {}, React.createElement(Component, nextProps)));
    });
  };
  await renderWithProps(props);
  return {
    dom,
    container,
    rerender: renderWithProps,
    cleanup: async () => {
      await act(async () => root.unmount());
      dom.window.close();
    },
  };
}

test('primary shell renders one summary and navigation with accessible active links and count states', () => {
  const doc = render('TEACHER', 'primary');
  assert.equal(doc.querySelectorAll('.classroom-summary-card').length, 1);
  assert.equal(doc.querySelectorAll('nav[aria-label="Classroom sections"]').length, 1);
  assert.ok(doc.querySelector('a[aria-current="page"][data-active="true"]'));
  assert.equal(doc.querySelectorAll('[role="tab"]').length, 0);
  assert.equal(doc.querySelectorAll('.classroom-subnav-badge').length, 1);
  assert.equal(doc.querySelector('.classroom-subnav-badge')?.textContent, '0');
  assert.ok(doc.querySelector('.classroom-summary-card')?.textContent.includes('SECRET') === false);
  assert.ok(doc.querySelectorAll('[class*="preview"]').length <= 1);
});

test('student and teacher preview hide privileged class details/actions', () => {
  for (const [role, route] of [['STUDENT', '/student/classrooms/c1'], ['TEACHER', '/teacher/classrooms/c1?preview=student']]) {
    const doc = render(role, 'primary', route);
    assert.equal(doc.body.textContent.includes('SECRET'), false, `${role} rendered class code`);
    assert.equal(doc.querySelectorAll('[aria-label*="Edit classroom"], [aria-label*="class code"]').length, 0);
  }
});

test('detail shell uses the back bar, keeps teacher preview on links, and omits primary chrome', () => {
  const doc = render('TEACHER', 'detail', '/teacher/classrooms/c1/lessons?preview=student');
  assert.ok(doc.querySelector('nav[aria-label="Classroom breadcrumb"]'));
  assert.equal(doc.querySelectorAll('.classroom-summary-card').length, 0);
  assert.equal(doc.querySelectorAll('nav[aria-label="Classroom sections"]').length, 0);
  assert.ok([...doc.querySelectorAll('a')].some(link => link.getAttribute('href')?.includes('preview=student')));
});

test('ClassroomNavigation renders elastic ink wrapper, ink indicator, and toggles progress data-loading with isLoading', async () => {
  const idleDoc = render('TEACHER', 'primary', '/teacher/classrooms/c1', { isNavigationLoading: false });
  assert.equal(idleDoc.querySelectorAll('.classroom-subnav-wrap').length, 1);
  assert.equal(idleDoc.querySelectorAll('.classroom-subnav-ink').length, 1);
  assert.equal(idleDoc.querySelector('.classroom-subnav-progress')?.getAttribute('data-loading'), 'false');

  const loadingDoc = render('TEACHER', 'primary', '/teacher/classrooms/c1', { isNavigationLoading: true });
  assert.equal(loadingDoc.querySelector('.classroom-subnav-progress')?.getAttribute('data-loading'), 'true');

  const mounted = await mountNavigation(ClassroomNavigation, {
    classId: 'c1',
    role: 'TEACHER',
    section: 'overview',
    isLoading: false,
    onPrefetchSection: () => {},
  });
  try {
    assert.equal(mounted.container.querySelectorAll('.classroom-subnav-wrap').length, 1);
    assert.equal(mounted.container.querySelectorAll('.classroom-subnav-ink').length, 1);
    assert.equal(mounted.container.querySelector('.classroom-subnav-progress')?.getAttribute('data-loading'), 'false');

    await mounted.rerender({
      classId: 'c1',
      role: 'TEACHER',
      section: 'lessons',
      isLoading: true,
      onPrefetchSection: () => {},
    });
    assert.equal(mounted.container.querySelector('.classroom-subnav-progress')?.getAttribute('data-loading'), 'true');

    await mounted.rerender({
      classId: 'c1',
      role: 'TEACHER',
      section: 'lessons',
      isLoading: false,
      onPrefetchSection: () => {},
    });
    assert.equal(mounted.container.querySelector('.classroom-subnav-progress')?.getAttribute('data-loading'), 'false');
  } finally {
    await mounted.cleanup();
  }
});

test('ClassroomNavigation triggers prefetchClassroomSection on hover and focus without firing on mount', async () => {
  prefetchCalls.length = 0;
  globalThis.__prefetchCalls = prefetchCalls;
  const mounted = await mountNavigation(SpiedClassroomNavigation, {
    classId: 'c1',
    role: 'TEACHER',
    section: 'overview',
    isLoading: false,
  });
  try {
    assert.deepEqual(prefetchCalls, [], 'prefetchClassroomSection must not fire on initial mount');

    const links = [...mounted.container.querySelectorAll('a.classroom-subnav-link')];
    const lessonsLink = links.find(link => link.textContent?.includes('Class lessons'));
    const assignmentsLink = links.find(link => link.textContent?.includes('Class assignments'));
    assert.ok(lessonsLink, 'expected Class lessons link');
    assert.ok(assignmentsLink, 'expected Class assignments link');

    await act(async () => {
      lessonsLink.dispatchEvent(new mounted.dom.window.MouseEvent('mouseover', { bubbles: true }));
    });
    assert.deepEqual(prefetchCalls, [['TEACHER', 'lessons']], 'hovering a section link should prefetch that section');

    await act(async () => {
      assignmentsLink.dispatchEvent(new mounted.dom.window.FocusEvent('focusin', { bubbles: true }));
    });
    assert.deepEqual(
      prefetchCalls,
      [['TEACHER', 'lessons'], ['TEACHER', 'assignments']],
      'focusing a section link should prefetch that section',
    );

    const practiceLink = links.find(link => link.textContent?.trim() === 'Practice');
    assert.ok(practiceLink, 'expected Practice link');
    await act(async () => {
      practiceLink.dispatchEvent(new mounted.dom.window.MouseEvent('mouseover', { bubbles: true }));
    });
    assert.deepEqual(
      prefetchCalls,
      [['TEACHER', 'lessons'], ['TEACHER', 'assignments'], ['TEACHER', 'practice']],
      'hovering Practice should prefetch practice section',
    );
  } finally {
    delete globalThis.__prefetchCalls;
    await mounted.cleanup();
  }
});

test('ClassroomNavigation renders Practice tab for Teacher, Student, and Teacher student preview (and hides for Admin)', () => {
  const teacherDoc = render('TEACHER', 'primary', '/teacher/classrooms/c1');
  const teacherPractice = [...teacherDoc.querySelectorAll('a.classroom-subnav-link')].find(
    link => link.textContent?.trim() === 'Practice',
  );
  assert.equal(teacherPractice?.getAttribute('href'), '/teacher/classrooms/c1/practice');

  const studentDoc = render('STUDENT', 'primary', '/student/classrooms/c1');
  const studentPractice = [...studentDoc.querySelectorAll('a.classroom-subnav-link')].find(
    link => link.textContent?.trim() === 'Practice',
  );
  assert.equal(studentPractice?.getAttribute('href'), '/student/classrooms/c1/practice');

  const previewDoc = render('TEACHER', 'primary', '/teacher/classrooms/c1?preview=student');
  const previewPractice = [...previewDoc.querySelectorAll('a.classroom-subnav-link')].find(
    link => link.textContent?.trim() === 'Practice',
  );
  assert.equal(previewPractice?.getAttribute('href'), '/teacher/classrooms/c1/practice?preview=student');

  const adminDoc = render('ADMIN', 'primary', '/admin/classrooms/c1');
  const adminPractice = [...adminDoc.querySelectorAll('a.classroom-subnav-link')].find(
    link => link.textContent?.trim() === 'Practice',
  );
  assert.equal(adminPractice, undefined);
});

test('Admin primary shell uses the governance header and four audit navigation tabs', () => {
  const doc = render('ADMIN', 'primary', '/admin/classrooms/c1?tab=inspect');
  assert.equal(doc.querySelector('.classroom-summary-card'), null);
  const header = doc.querySelector('.admin-page header');
  assert.ok(header);
  assert.equal(header.querySelector('h1')?.textContent, 'Algorithms');
  assert.equal(header.querySelector('nav a')?.getAttribute('href'), '/admin/classrooms');
  assert.equal(header.querySelector('.admin-pill')?.textContent, 'ACTIVE');
  assert.ok(header.querySelector('button[aria-label="Copy class code"]'));
  assert.match(header.textContent, /Owner Teacher.*teacher@example.test/);
  assert.match(header.textContent, /Active Students3/);
  assert.match(header.textContent, /Join PolicyApproval Required/);
  const tabs = [...doc.querySelectorAll('nav[aria-label="Classroom sections"] a')];
  assert.deepEqual(tabs.map(link => link.querySelector('span')?.textContent), [
    'Overview & Policy', 'Members Audit', 'Inspect & Judge Ops', 'Class Analytics',
  ]);
  assert.equal(tabs[2].getAttribute('aria-current'), 'page');
});
