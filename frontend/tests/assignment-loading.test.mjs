import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { JSDOM } from 'jsdom';

const compiled = await build({
  stdin: { contents: `
    export { StudentAssignmentBriefing } from './src/features/classroom/assignments/components/student/StudentAssignmentBriefing';
    export { StudentAttemptDetail } from './src/features/classroom/assignments/components/student/StudentAttemptDetail';
    export { AssessmentWorkspacePending } from './src/features/classroom/assignments/components/student/AssessmentWorkspaceFrame';
  `, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, platform: 'node', format: 'cjs', write: false,
  tsconfig: 'tsconfig.app.json', external: ['react', 'react-dom', 'react-router-dom', 'dompurify', 'marked'],
});
const bundled = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(bundled, bundled.exports, createRequire(import.meta.url));
const { StudentAssignmentBriefing, StudentAttemptDetail, AssessmentWorkspacePending } = bundled.exports;
const render = (component, props) => new JSDOM(renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(component, props)))).window.document;

test('assignment briefing pending and ready keep the same metadata labels and disabled start action', () => {
  const pending = render(StudentAssignmentBriefing, { onStart() {} });
  const ready = render(StudentAssignmentBriefing, { assignment: {
    id: 'assignment-1', title: 'Graph Algorithms', type: 'GRADED', status: 'PUBLISHED', description: null,
    durationMinutes: 30, maxAttempts: 3, myRemainingAttempts: 2, myBestScore: 9,
    startTime: null, deadline: null, allowLateSubmission: false,
  }, onStart() {} });
  for (const label of ['Time Limit', 'Attempts', 'Start Time', 'My Best Score', 'View Submission History']) {
    assert.ok(pending.body.textContent.includes(label));
    assert.ok(ready.body.textContent.includes(label));
  }
  assert.ok(pending.querySelector('button:disabled'));
  assert.equal(pending.querySelectorAll('input, textarea').length, 0);
  assert.equal(pending.querySelector('h1').className, ready.querySelector('h1').className);
  assert.ok(pending.querySelector('h1 .loading-bone'));
});

test('attempt detail pending leaves its review headings and score slot in place', () => {
  const document = render(StudentAttemptDetail);
  for (const label of ['Started:', 'Submitted:', 'Final Score', 'Answers & Question Breakdown']) assert.ok(document.body.textContent.includes(label));
  assert.ok(document.querySelector('[role="status"]'));
  assert.equal(document.querySelectorAll('input, textarea, button').length, 0);
});

test('assessment pending renders the workspace shell without mounting answer editors or timer', () => {
  const document = render(AssessmentWorkspacePending, { title: 'Graph Algorithms' });
  assert.equal(document.querySelector('h1').textContent, 'Graph Algorithms');
  assert.equal(document.querySelector('aside h3').textContent, 'Questions');
  assert.ok(document.querySelector('main [role="status"]'));
  assert.ok(document.querySelector('button:disabled'));
  assert.equal(document.querySelectorAll('input, textarea, [contenteditable], [role="timer"]').length, 0);
});
