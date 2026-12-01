import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';

const compiled = await build({
  stdin: { contents: `
    export { QuizListLoading } from './src/features/classroom/quizzes/components/shared/QuizLoading';
    export { QuestionRenderer } from './src/features/classroom/quizzes/components/student/QuestionRenderer';
    export { FocusModeHeader } from './src/features/classroom/quizzes/components/student/FocusModeHeader';
    export { AttemptHistoryCard } from './src/features/classroom/quizzes/components/student/AttemptHistoryCard';
  `, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, platform: 'node', format: 'cjs', write: false, tsconfig: 'tsconfig.app.json',
  external: ['react', 'react-dom'],
});
const bundled = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(bundled, bundled.exports, createRequire(import.meta.url));
const { QuizListLoading, QuestionRenderer, FocusModeHeader, AttemptHistoryCard } = bundled.exports;
const render = (Component, props) => new JSDOM(renderToStaticMarkup(React.createElement(Component, props))).window.document;

test('quiz list loading preserves row metadata and title lines without live actions', () => {
  const document = render(QuizListLoading, { teacher: true });
  assert.match(document.querySelector('[role="status"]').textContent, /Loading quizzes/);
  assert.match(document.body.textContent, /Max attempts:/);
  assert.equal(document.querySelectorAll('a,button,input').length, 0);
  assert.equal(document.querySelectorAll('[aria-hidden="true"] > .min-w-0').length, 3);
});

test('question pending does not invent question types, options or editable answers', () => {
  const document = render(QuestionRenderer, { questionNumber: 1, totalQuestions: 0, selectedOptionIds: [], onSelectOption() {} });
  assert.ok(document.querySelector('[aria-busy="true"] [role="status"]'));
  assert.equal(document.querySelectorAll('input,fieldset,textarea').length, 0);
  assert.doesNotMatch(document.body.textContent, /True \/ False|Single Choice|Multiple Choice/);
});

test('focus header pending disables submission and shows no running timer or false autosave', () => {
  const document = render(FocusModeHeader, { loading: true, quizTitle: '', attemptNumber: 1, currentQuestionIndex: 0,
    totalQuestions: 0, autosaveStatus: 'SAVED', remainingSeconds: 0, isUntimed: false, isLowTime: false,
    isUrgent: false, isExpired: false, onSubmitClick() {} });
  assert.ok(document.querySelector('button:disabled'));
  assert.equal(document.querySelectorAll('[role="timer"]').length, 0);
  assert.doesNotMatch(document.body.textContent, /00:00|All changes saved/);
});

test('attempt history keeps its heading while pending', () => {
  const document = render(AttemptHistoryCard, { attempts: [], loading: true, classroomId: 'class', quizId: 'quiz' });
  assert.match(document.body.textContent, /Your Attempt History/);
  assert.match(document.querySelector('[role="status"]').textContent, /Loading attempt history/);
  assert.doesNotMatch(document.body.textContent, /No attempts yet/);
});
