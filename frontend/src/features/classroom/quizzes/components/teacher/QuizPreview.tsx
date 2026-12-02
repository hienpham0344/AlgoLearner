import { useState } from 'react';
import { ChevronLeft, ChevronRight, Flag } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { StudentPreviewBanner } from '@/features/classroom/components/StudentPreviewBanner';
import { QuestionRenderer } from '../student/QuestionRenderer';
import { QuestionNavPalette } from '../student/QuestionNavPalette';
import { QuizTimerDisplay } from '../shared/QuizTimerDisplay';
import { useQuizTimer } from '../../hooks/useQuizTimer';
import { formatDurationHuman, formatVietnamDateTime } from '../../utils/timeUtils';
import type { QuizView } from '../../types';

interface QuizPreviewProps {
  quiz: QuizView;
  onExit: () => void;
  embedded?: boolean;
  showBanner?: boolean;
}

/** An isolated rehearsal. Starting, answering and finishing only update React state. */
export function QuizPreview({ quiz, onExit, embedded = false, showBanner = true }: QuizPreviewProps) {
  const Content = embedded ? 'section' : 'main';
  const [session, setSession] = useState(0);
  const [started, setStarted] = useState(false);

  return (
    <div className={embedded ? 'bg-slate-100' : 'min-h-screen bg-slate-100'}>
      {showBanner && <StudentPreviewBanner onExit={onExit} />}
      {started ? (
        <QuizPreviewWorkspace key={session} quiz={quiz} embedded={embedded} onRestart={() => setSession(value => value + 1)} />
      ) : (
        <Content className="mx-auto max-w-4xl space-y-6 p-4 sm:p-8">
          <h1 className="text-2xl font-bold text-slate-900">{quiz.title}</h1>
          <div className="grid gap-6 rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-700 sm:grid-cols-2">
            <section>
              <h2 className="mb-3 font-bold uppercase tracking-wider text-slate-500">Quiz Information</h2>
              <p><strong>Time Limit: </strong>{formatDurationHuman(quiz.timeLimitSeconds)}</p>
              <p className="mt-2"><strong>Attempts Allowed: </strong>{quiz.maxAttempts}</p>
              <p className="mt-2"><strong>Questions: </strong>{quiz.questions.length}</p>
            </section>
            <section>
              <h2 className="mb-3 font-bold uppercase tracking-wider text-slate-500">Timeline &amp; Availability</h2>
              <p><strong>Opens: </strong>{quiz.startTime ? formatVietnamDateTime(quiz.startTime) : 'Immediately available'}</p>
              <p className="mt-2"><strong>Deadline: </strong>{quiz.deadline ? formatVietnamDateTime(quiz.deadline) : 'No deadline'}</p>
            </section>
          </div>
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-6 text-center">
            <p className="text-xs text-slate-600">Try the student experience, including drafts and closed quizzes. Answers stay in this preview only.</p>
            {quiz.questions.length === 0 && <p role="status" className="text-sm text-slate-700">No questions to preview yet.</p>}
            <Button type="button" disabled={quiz.questions.length === 0} onClick={() => setStarted(true)}>Start quiz preview</Button>
          </div>
        </Content>
      )}
    </div>
  );
}

function shuffled<T>(values: T[]): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const target = Math.floor(Math.random() * (index + 1));
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

function QuizPreviewWorkspace({ quiz, onRestart, embedded }: { quiz: QuizView; onRestart: () => void; embedded: boolean }) {
  const Content = embedded ? 'section' : 'main';
  const [questions] = useState(() => {
    // Strip answer keys/explanations before passing questions to student components.
    const sanitized = quiz.questions.map(question => ({
      id: question.id, text: question.text, type: question.type, points: question.points,
      options: question.options.map(option => ({ id: option.id, text: option.text })),
    }));
    const ordered = quiz.teacherConfiguration?.shuffleQuestions ? shuffled(sanitized) : sanitized;
    return ordered.map(question => ({ ...question,
      options: quiz.teacherConfiguration?.shuffleAnswers ? shuffled(question.options) : question.options,
    }));
  });
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [flaggedIndices, setFlaggedIndices] = useState<Set<number>>(new Set());
  const [finished, setFinished] = useState(false);
  const [deadline] = useState(() => quiz.timeLimitSeconds == null
    ? null : new Date(Date.now() + quiz.timeLimitSeconds * 1000).toISOString());
  const timer = useQuizTimer({ serverDeadline: deadline, isSubmitted: finished });
  const locked = finished || timer.isExpired;
  const currentQuestion = questions[currentIndex];
  const answeredIndices = new Set(questions.flatMap((question, index) => answers[question.id]?.length ? [index] : []));

  const selectOption = (optionId: string) => {
    if (locked || !currentQuestion) return;
    setAnswers(previous => {
      const selected = previous[currentQuestion.id] ?? [];
      return { ...previous, [currentQuestion.id]: currentQuestion.type === 'MULTIPLE_CHOICE'
        ? selected.includes(optionId) ? selected.filter(id => id !== optionId) : [...selected, optionId]
        : [optionId] };
    });
  };

  const toggleFlag = () => setFlaggedIndices(previous => {
    const next = new Set(previous);
    if (next.has(currentIndex)) next.delete(currentIndex);
    else next.add(currentIndex);
    return next;
  });

  return (
    <>
      <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-bold text-slate-900">{quiz.title}</h1>
            <p className="text-xs text-slate-500">Question {currentIndex + 1} of {questions.length}</p>
          </div>
          <div className="flex items-center gap-3">
            <QuizTimerDisplay {...timer} />
            <Button type="button" size="sm" disabled={locked} onClick={() => setFinished(true)}>Finish preview</Button>
          </div>
        </div>
      </header>
      <Content className="mx-auto w-full max-w-7xl space-y-4 p-4 sm:p-6 lg:p-8">
        {locked && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800">
            <p>{finished ? 'Preview finished. No attempt or grade was saved.' : 'Preview time expired. Answers are locked; no attempt or grade was saved.'}</p>
            <Button type="button" variant="outline" size="sm" onClick={onRestart}>Restart preview</Button>
          </div>
        )}
        <div className="grid items-start gap-6 lg:grid-cols-4">
          <div className="space-y-4 lg:col-span-3">
            <QuestionRenderer question={currentQuestion} questionNumber={currentIndex + 1} totalQuestions={questions.length}
              selectedOptionIds={answers[currentQuestion.id] ?? []} disabled={locked} onSelectOption={selectOption} />
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4">
              <Button type="button" variant="outline" size="sm" disabled={currentIndex === 0} onClick={() => setCurrentIndex(index => index - 1)}>
                <ChevronLeft size={16} aria-hidden="true" /> Previous
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={toggleFlag} aria-pressed={flaggedIndices.has(currentIndex)}>
                <Flag size={14} aria-hidden="true" /> {flaggedIndices.has(currentIndex) ? 'Flagged for Review' : 'Flag Question'}
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={currentIndex === questions.length - 1} onClick={() => setCurrentIndex(index => index + 1)}>
                Next <ChevronRight size={16} aria-hidden="true" />
              </Button>
            </div>
          </div>
          <QuestionNavPalette totalQuestions={questions.length} currentIndex={currentIndex} answeredIndices={answeredIndices}
            flaggedIndices={flaggedIndices} onSelectQuestion={setCurrentIndex} />
        </div>
      </Content>
    </>
  );
}
