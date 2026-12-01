import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { StudentPreviewBanner } from '../../../components/StudentPreviewBanner';
import type { AnswerView, AssignmentDetailView } from '../../types';
import { StudentAssignmentBriefing } from '../student/StudentAssignmentBriefing';
import { AssessmentWorkspaceFrame } from '../student/AssessmentWorkspaceFrame';
import { QuestionNavPalette } from '../student/QuestionNavPalette';
import { ObjectiveAnswerInput } from '../student/ObjectiveAnswerInput';
import { EssayAnswerInput } from '../student/EssayAnswerInput';
import { CodeAnswerInput } from '../student/CodeAnswerInput';
import { MarkdownRenderer } from '../shared/MarkdownRenderer';
import { formatRemainingTime } from '../../utils/timeUtils';

function shuffled<T>(values: T[]): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const target = Math.floor(Math.random() * (index + 1));
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

export function AssignmentPreview({ assignment, onExit, showBanner = true }: {
  assignment: AssignmentDetailView;
  onExit: () => void;
  showBanner?: boolean;
}) {
  const [started, setStarted] = useState(false);
  const [finished, setFinished] = useState(false);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, Partial<AnswerView>>>({});
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [questions, setQuestions] = useState(assignment.questions);
  const question = questions[index];
  const answer = question ? answers[question.id] || {} : {};

  useEffect(() => {
    if (!endsAt || finished) return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0) setFinished(true);
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [endsAt, finished]);

  function start() {
    const ordered = assignment.shuffleQuestions ? shuffled(assignment.questions) : [...assignment.questions];
    setQuestions(ordered.map(question => ({ ...question,
      options: assignment.shuffleAnswers ? shuffled(question.options) : question.options,
    })));
    setStarted(true);
    if (assignment.durationMinutes && assignment.durationMinutes > 0) {
      setSecondsLeft(assignment.durationMinutes * 60);
      setEndsAt(Date.now() + assignment.durationMinutes * 60_000);
    }
  }
  function update(value: Partial<AnswerView>) {
    if (!question || finished || (endsAt !== null && Date.now() >= endsAt)) return;
    setAnswers(previous => ({ ...previous, [question.id]: { ...previous[question.id], ...value } }));
  }
  function isAnswered(id: string) {
    const value = answers[id];
    return Boolean(value?.selectedOptionIds || value?.textAnswer?.trim() || value?.fileId || value?.codeSubmission?.trim());
  }

  return <div className="space-y-5">
    {showBanner && <StudentPreviewBanner onExit={onExit} />}
    {!started ? <>
      <StudentAssignmentBriefing assignment={assignment} onStart={start} preview />
      {questions.length === 0 && <p className="text-center text-sm text-slate-600">No questions available yet.</p>}
    </> : finished ? <div className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-8 space-y-4">
      <p role="status" className="font-semibold text-slate-900">Preview finished. No submission or grade was created.</p>
      <Button onClick={() => { setStarted(false); setFinished(false); setAnswers({}); setIndex(0); setEndsAt(null); }}>Try again</Button>
    </div> : <AssessmentWorkspaceFrame
      title={assignment.title}
      status={<span className="hidden text-xs text-slate-600 sm:inline">Preview · Answers are temporary</span>}
      actions={<>
        {endsAt !== null && <span role="timer" aria-label={`Time remaining: ${formatRemainingTime(secondsLeft)}`} className="text-sm font-mono">{formatRemainingTime(secondsLeft)}</span>}
        <Button size="sm" onClick={() => setFinished(true)}>Finish preview</Button>
      </>}
      navigation={<QuestionNavPalette questions={questions} currentIndex={index} onSelectIndex={setIndex} isAnswered={isAnswered} />}
    >
      {question ? <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <h2 className="font-bold text-slate-900">{index + 1}. {question.title}</h2><span className="text-xs text-slate-700">{question.points} pts</span>
        </div>
        <MarkdownRenderer content={question.prompt} />
        {['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE'].includes(question.questionType) && <ObjectiveAnswerInput
          questionType={question.questionType} options={question.options} selectedOptionIds={answer.selectedOptionIds?.split(',').filter(Boolean) || []}
          onChange={ids => update({ selectedOptionIds: ids.join(',') })}
        />}
        {question.questionType === 'ESSAY' && <EssayAnswerInput key={question.id}
          classId={assignment.classroomId} format={question.essayFormat} textAnswer={answer.textAnswer || ''} fileId={answer.fileId}
          onTextChange={textAnswer => update({ textAnswer })} onFileChange={fileId => update({ fileId })} preview
        />}
        {question.questionType === 'CODE' && <div className="space-y-3">
          <CodeAnswerInput language={question.codeLanguage} templateCode={question.codeTemplate}
            sourceCode={answer.codeSubmission ?? question.codeTemplate ?? ''} onChange={codeSubmission => update({ codeSubmission })} />
          <Button variant="outline" disabled>Run sample</Button>
          <p className="text-xs text-slate-600">Code execution is unavailable in preview.</p>
        </div>}
        <div className="flex justify-between gap-3 border-t border-slate-100 pt-5">
          <Button variant="outline" disabled={index === 0} onClick={() => setIndex(index - 1)}>Previous</Button>
          {index < questions.length - 1 && <Button onClick={() => setIndex(index + 1)}>Next</Button>}
        </div>
      </section> : <p className="p-8 text-center text-slate-600">No questions available.</p>}
    </AssessmentWorkspaceFrame>}
  </div>;
}
