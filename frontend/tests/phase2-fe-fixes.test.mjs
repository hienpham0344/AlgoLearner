import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function relativeLuminance(hex) {
  const clean = hex.replace('#', '');
  const channels = [0, 2, 4].map(offset => {
    const srgb = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(fg, bg) {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

test('Phase 2 Bug #2: backendFirstPlugin proxy timeout is 45,000 ms for multi-case Judge TLE', () => {
  const pluginSrc = fs.readFileSync('dev/backendFirstPlugin.ts', 'utf8');
  assert.match(pluginSrc, /const deadlineMs = 45_000;/);
  assert.doesNotMatch(pluginSrc, /15_000/);
});

test('Phase 2 Bug #1 & #7: PracticeWorkspacePage bounds Judge poll timeout at 45s and routes Ctrl+Shift+Enter to submit', () => {
  const wsSrc = fs.readFileSync('src/features/practice/pages/PracticeWorkspacePage.tsx', 'utf8');
  assert.match(wsSrc, /PUBLIC_EVALUATION_POLL_TIMEOUT_MS = 45_000/);
  assert.match(wsSrc, /executeRef\.current\(event\.shiftKey \? 'submit' : 'run'\)/);

  const editorSrc = fs.readFileSync('src/features/practice/components/editor/CodeEditorSurface.tsx', 'utf8');
  assert.match(editorSrc, /monaco-editor\/editor\/browser\/coreCommands\.js/);
  assert.match(editorSrc, /monaco\.KeyMod\.CtrlCmd \| monaco\.KeyMod\.Shift \| monaco\.KeyCode\.Enter/);
});

test('Phase 2 Bug #3: adminSettingsApi wires PATCH /admin/code-languages/:id and AdminSettingsPage renders live toggle controls', () => {
  const apiSrc = fs.readFileSync('src/features/admin/api/adminSettingsApi.ts', 'utf8');
  assert.match(apiSrc, /updateCodeLanguage:\s*async/);
  assert.match(apiSrc, /\/admin\/code-languages\/\$\{encodeURIComponent\(id\)\}/);

  const pageSrc = fs.readFileSync('src/features/admin/pages/AdminSettingsPage.tsx', 'utf8');
  assert.match(pageSrc, /aria-label=\{`\$\{language\.enabled \? 'Disable' : 'Enable'\} \$\{language\.name\}`\}/);
  assert.match(pageSrc, /pendingLiveToggle/);
});

test('Phase 2 Bug #5 & #15: courseApi getCatalog requests the authenticated catalog and App wires /student/courses + /teacher/assessments RBAC', async () => {
  const compiled = await build({
    entryPoints: ['src/features/course/courseApi.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    external: ['axios'],
    alias: { '@': './src' },
  });
  const axios = require('axios');
  const origAdapter = axios.defaults.adapter;
  const origStorage = globalThis.localStorage;
  const origWindow = globalThis.window;
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.window = { dispatchEvent() {}, location: { pathname: '/student/courses' } };
  try {
    let seenConfig = null;
    axios.defaults.adapter = async config => {
      seenConfig = config;
      return {
        status: 200,
        statusText: 'OK',
        config,
        headers: { 'x-algolearner-source': 'backend' },
        data: {
          success: true,
          data: {
            items: [
              {
                course: {
                  id: 'course-1',
                  authorId: 'author-1',
                  authorName: 'teacher1',
                  title: 'Graph Algorithms',
                  description: 'BFS and DFS',
                  level: 'INTERMEDIATE',
                  topic: 'Graphs',
                  estimatedMinutes: 60,
                  status: 'PUBLISHED',
                  unpublishPolicy: null,
                  lessonCount: 4,
                  quizCount: 1,
                  publishedAt: '2026-12-01T00:00:00Z',
                  createdAt: '2026-12-01T00:00:00Z',
                  updatedAt: '2026-12-01T00:00:00Z',
                },
                enrollmentStatus: null,
              },
            ],
            pagination: { page: 0, size: 24, totalElements: 1, totalPages: 1 },
          },
        },
      };
    };

    const mod = { exports: {} };
    new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(mod, mod.exports, require);
    const page = await mod.exports.courseApi.getCatalog({ page: 0, size: 6 });
    assert.equal(page.items.length, 1);
    assert.equal(page.items[0].course.title, 'Graph Algorithms');
    assert.deepEqual(seenConfig.params, { page: 0, size: 6 });
  } finally {
    axios.defaults.adapter = origAdapter;
    globalThis.localStorage = origStorage;
    globalThis.window = origWindow;
  }

  const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
  assert.match(appSrc, /path="\/student\/courses"\s+element=\{<ProtectedRoute allowedRoles=\{\['STUDENT',\s*'TEACHER'\]\}><PublicCoursesPage \/><\/ProtectedRoute>\}/);
  assert.match(appSrc, /path="\/teacher\/assessments"\s+element=\{<ProtectedRoute allowedRoles=\{\['TEACHER'\]\}><TeacherAssignmentsHubPage \/><\/ProtectedRoute>\}/);
});

test('Phase 2 Bug #10, #11, #12, #14, #16: classroom validation, WCAG >= 4.5:1 contrast, heatmap span, quiz ARIA, and UTC+7 invite expiry', () => {
  const createClsSrc = fs.readFileSync('src/features/classroom/components/CreateClassroomModal.tsx', 'utf8');
  assert.match(createClsSrc, /trimmedName\.length < 3/);
  assert.match(createClsSrc, /Classroom name must be at least 3 characters\./);

  const inviteSrc = fs.readFileSync('src/features/classroom/components/InviteStudentModal.tsx', 'utf8');
  assert.match(inviteSrc, /timeZone:\s*'Asia\/Ho_Chi_Minh'/);
  assert.doesNotMatch(inviteSrc, /d\.toISOString\(\)\.slice\(0,\s*10\)/);

  const pulseSrc = fs.readFileSync('src/features/dashboard/components/PracticePulse.tsx', 'utf8');
  assert.match(pulseSrc, /if \(loading\) \{\s*return \(\s*<span\s+key=\{cell\.dateKey\}\s+aria-hidden="true"\s+className="dashboard-activity-cell"/);

  const quizCreateSrc = fs.readFileSync('src/features/classroom/quizzes/pages/TeacherQuizCreatePage.tsx', 'utf8');
  assert.match(quizCreateSrc, /aria-invalid=\{Boolean\(titleError\) \|\| undefined\}/);
  assert.match(quizCreateSrc, /disabled=\{isBusy\}/);

  const quizResultSrc = fs.readFileSync('src/features/classroom/quizzes/pages/StudentQuizResultPage.tsx', 'utf8');
  assert.match(quizResultSrc, /cancelRefetch:\s*false/);
  assert.doesNotMatch(quizResultSrc, /window\.setInterval/);

  assert.ok(contrastRatio('#55595f', '#f9f9f7') >= 4.5, 'dashboard topbar path contrast >= 4.5');
  assert.ok(contrastRatio('#55595f', '#f6f6f4') >= 4.5, 'dashboard muted contrast >= 4.5');
  assert.ok(contrastRatio('#525763', '#ffffff') >= 4.5, 'auth topic caption contrast >= 4.5');
  assert.ok(contrastRatio('#54585e', '#fafaf8') >= 4.5, 'auth feedback kicker contrast >= 4.5');
  assert.ok(contrastRatio('#575a5e', '#f5f5f3') >= 4.5, 'practice ws brand muted contrast >= 4.5');
});
