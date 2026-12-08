import React, { useState, useMemo, useCallback } from 'react';
import { ArrowLeft, ArrowRight, Send, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { AnswerView, AttemptView, QuestionView, TimeExpiredAction } from '../../types';
import { useAutosaveDraft } from '../../hooks/useAutosaveDraft';
import { useStudentCodeRunner } from './useStudentCodeRunner';
import { validateCustomInputBytes } from '@/features/practice/utils/practiceFormatters';
import { WorkspaceTimer } from './WorkspaceTimer';
import { AutosaveStatusIndicator } from './AutosaveStatusIndicator';
import { QuestionNavPalette } from './QuestionNavPalette';
import { ObjectiveAnswerInput } from './ObjectiveAnswerInput';
import { EssayAnswerInput } from './EssayAnswerInput';
import { CodeAnswerInput } from './CodeAnswerInput';
import { CodeExecutionConsole } from './CodeExecutionConsole';
import { SubmitConfirmationDialog } from './SubmitConfirmationDialog';
import { AssessmentWorkspaceFrame } from './AssessmentWorkspaceFrame';
import { MarkdownRenderer } from '../shared/MarkdownRenderer';

interface AssessmentWorkspaceProps {
  classId: string;
  assignmentId: string;
  assignmentTitle: string;
  timeExpiredAction?: TimeExpiredAction;
  attempt: AttemptView;
  questions: QuestionView[];
  onSubmitAttempt: (attemptId: string) => Promise<void>;
  isSubmitting?: boolean;
}

function StudentCodeWorkspace({
  classId, assignmentId, attemptId, question, source, onChange, disabled,
}: {
  classId: string;
  assignmentId: string;
  attemptId: string;
  question: QuestionView;
  source: string;
  onChange: (code: string) => void;
  disabled: boolean;
}) {
  const [customInput, setCustomInput] = useState('');
  const [customInputActive, setCustomInputActive] = useState(false);
  const runner = useStudentCodeRunner(classId, assignmentId, attemptId);
  const input = customInputActive && customInput.length > 0 ? customInput : undefined;
  const inputError = input === undefined ? null : validateCustomInputBytes(input);
  const isRunning = runner.status === 'RUNNING' || runner.status === 'POLLING';
  const canRun = !disabled && !isRunning && Boolean(source.trim()) && !inputError;

  const run = () => {
    if (canRun) void runner.run(question.id, source, input);
  };

  return (
    <div className="space-y-4">
      <CodeAnswerInput
        language={question.codeLanguage}
        sourceCode={source}
        templateCode={question.codeTemplate}
        onChange={onChange}
        disabled={disabled}
        onRun={canRun ? run : undefined}
      />
      <CodeExecutionConsole
        onRun={run}
        status={runner.status}
        result={runner.result}
        errorMessage={runner.errorMessage}
        lastRunUsedCustomInput={runner.runInput !== undefined}
        customInputActive={customInputActive}
        onCustomInputActiveChange={setCustomInputActive}
        customInput={customInput}
        onCustomInputChange={setCustomInput}
        inputError={inputError}
        disabled={!canRun}
      />
    </div>
  );
}

export const AssessmentWorkspace: React.FC<AssessmentWorkspaceProps> = ({
  classId,
  assignmentId,
  assignmentTitle,
  timeExpiredAction = 'AUTO_SUBMIT',
  attempt,
  questions,
  onSubmitAttempt,
  isSubmitting = false,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  // Local state for answers map: { [questionId]: Partial<AnswerView> }
  const [answersMap, setAnswersMap] = useState<Record<string, Partial<AnswerView>>>(() => {
    const map: Record<string, Partial<AnswerView>> = {};
    (attempt.answers || []).forEach((ans) => {
      map[ans.questionId] = ans;
    });
    return map;
  });

  // Autosave hook
  const { status, lastSavedAt, errorMessage, scheduleAutosave, flushAllPending } = useAutosaveDraft({
    classId,
    assignmentId,
    attemptId: attempt.id,
    debounceMs: 800,
    initialAnswers: attempt.answers,
    onSaved: (saved) => {
      setAnswersMap((prev) => ({
        ...prev,
        [saved.questionId]: {
          ...prev[saved.questionId],
          ...saved,
        },
      }));
    },
  });

  const currentQuestion = questions[currentIndex];

  // Helper to check if a question is answered
  const isQuestionAnswered = useCallback(
    (questionId: string) => {
      const ans = answersMap[questionId];
      if (!ans) return false;
      if (ans.selectedOptionIds && ans.selectedOptionIds.trim().length > 0) return true;
      if (ans.textAnswer && ans.textAnswer.trim().length > 0) return true;
      if (ans.fileId || ans.fileUrl) return true;
      if (ans.codeSubmission && ans.codeSubmission.trim().length > 0) return true;
      return false;
    },
    [answersMap]
  );

  const answeredCount = useMemo(() => {
    return questions.filter((q) => isQuestionAnswered(q.id)).length;
  }, [questions, isQuestionAnswered]);

  // Handle objective answer change
  const handleObjectiveChange = (selectedIds: string[]) => {
    if (!currentQuestion) return;
    const qId = currentQuestion.id;
    const joined = selectedIds.join(',');

    setAnswersMap((prev) => ({
      ...prev,
      [qId]: { ...prev[qId], selectedOptionIds: joined },
    }));

    scheduleAutosave({
      questionId: qId,
      selectedOptions: selectedIds,
      selectedOptionIds: joined,
    });
  };

  // Handle essay text change
  const handleEssayTextChange = (text: string) => {
    if (!currentQuestion) return;
    const qId = currentQuestion.id;

    setAnswersMap((prev) => ({
      ...prev,
      [qId]: { ...prev[qId], textAnswer: text },
    }));

    scheduleAutosave({
      questionId: qId,
      textAnswer: text,
      fileId: answersMap[qId]?.fileId || null,
    });
  };

  // Handle essay file change
  const handleEssayFileChange = (fileId: string | null) => {
    if (!currentQuestion) return;
    const qId = currentQuestion.id;

    setAnswersMap((prev) => ({
      ...prev,
      [qId]: { ...prev[qId], fileId },
    }));

    scheduleAutosave({
      questionId: qId,
      fileId,
      textAnswer: answersMap[qId]?.textAnswer || '',
    });
  };

  // Handle code change
  const handleCodeChange = (code: string) => {
    if (!currentQuestion) return;
    const qId = currentQuestion.id;

    setAnswersMap((prev) => ({
      ...prev,
      [qId]: { ...prev[qId], codeSubmission: code },
    }));

    scheduleAutosave({
      questionId: qId,
      codeSubmission: code,
    });
  };

  // Handle time expiration
  const handleTimeout = async () => {
    if (timeExpiredAction === 'AUTO_SUBMIT') {
      try {
        await onSubmitAttempt(attempt.id);
      } catch {
        // Submit attempt error handled by caller
      }
    } else {
      alert('Time has expired. This assessment has been locked.');
    }
  };

  // Final submit handler
  const handleConfirmSubmit = async () => {
    try {
      await flushAllPending();
      await onSubmitAttempt(attempt.id);
      setIsConfirmOpen(false);
    } catch {
      // Error handled by caller
    }
  };

  if (!currentQuestion) {
    return <div className="p-8 text-center text-slate-500">No questions available.</div>;
  }

  const currentAnswer = answersMap[currentQuestion.id] || {};
  const selectedOptionIds = currentAnswer.selectedOptionIds
    ? currentAnswer.selectedOptionIds.split(',').filter(Boolean)
    : [];

  return (
    <AssessmentWorkspaceFrame
      title={assignmentTitle}
      status={
          <AutosaveStatusIndicator
            status={status}
            lastSavedAt={lastSavedAt}
            errorMessage={errorMessage}
            className="hidden sm:inline-flex"
          />
      }
      actions={
        <>
          {attempt.remainingSeconds !== undefined && attempt.remainingSeconds !== null && (
            <WorkspaceTimer
              initialRemainingSeconds={attempt.remainingSeconds}
              onTimeout={handleTimeout}
            />
          )}

          <Button
            size="sm"
            onClick={() => setIsConfirmOpen(true)}
            disabled={isSubmitting}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-1.5 h-8 text-xs"
          >
            <Send size={13} />
            <span>Submit</span>
          </Button>
        </>
      }
      navigation={
          <QuestionNavPalette
            questions={questions}
            currentIndex={currentIndex}
            onSelectIndex={setCurrentIndex}
            isAnswered={isQuestionAnswered}
          />
      }
      dialog={
      <SubmitConfirmationDialog
        isOpen={isConfirmOpen}
        onClose={() => setIsConfirmOpen(false)}
        onConfirm={handleConfirmSubmit}
        totalQuestions={questions.length}
        answeredCount={answeredCount}
        isSubmitting={isSubmitting}
      />
      }
    >
          <div className="p-6 sm:p-8 rounded-3xl border border-slate-200 bg-white shadow-xs space-y-5">
            {/* Question Header */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center justify-center">
                  {currentIndex + 1}
                </span>
                <h2 className="text-base font-bold text-slate-900">{currentQuestion.title}</h2>
              </div>

              <span className="text-xs font-bold text-slate-700 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 shrink-0">
                {currentQuestion.points} pts
              </span>
            </div>

            {/* Question Prompt */}
            <div className="text-sm text-slate-700 leading-relaxed">
              <MarkdownRenderer content={currentQuestion.prompt} />
            </div>

            {/* Answer Input Section */}
            <div className="pt-4 border-t border-slate-100">
              {(currentQuestion.questionType === 'SINGLE_CHOICE' ||
                currentQuestion.questionType === 'MULTIPLE_CHOICE' ||
                currentQuestion.questionType === 'TRUE_FALSE') && (
                <ObjectiveAnswerInput
                  questionType={currentQuestion.questionType}
                  options={currentQuestion.options || []}
                  selectedOptionIds={selectedOptionIds}
                  onChange={handleObjectiveChange}
                />
              )}

              {currentQuestion.questionType === 'ESSAY' && (
                <EssayAnswerInput
                  classId={classId}
                  format={currentQuestion.essayFormat}
                  textAnswer={currentAnswer.textAnswer || ''}
                  fileId={currentAnswer.fileId}
                  fileUrl={currentAnswer.fileUrl}
                  onTextChange={handleEssayTextChange}
                  onFileChange={handleEssayFileChange}
                />
              )}

              {currentQuestion.questionType === 'CODE' && (
                <StudentCodeWorkspace
                  key={currentQuestion.id}
                  classId={classId}
                  assignmentId={assignmentId}
                  attemptId={attempt.id}
                  question={currentQuestion}
                  source={currentAnswer.codeSubmission ?? currentQuestion.codeTemplate ?? ''}
                  onChange={handleCodeChange}
                  disabled={isSubmitting}
                />
              )}
            </div>

            {/* Question Pagination Buttons */}
            <div className="pt-6 border-t border-slate-100 flex items-center justify-between">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                disabled={currentIndex === 0}
                className="gap-1.5"
              >
                <ArrowLeft size={14} /> Previous
              </Button>

              {currentIndex < questions.length - 1 ? (
                <Button
                  size="sm"
                  onClick={() => setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1))}
                  className="gap-1.5 bg-slate-900 text-white"
                >
                  Next <ArrowRight size={14} />
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={() => setIsConfirmOpen(true)}
                  className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  <CheckCircle2 size={14} /> Review & Submit
                </Button>
              )}
            </div>
          </div>
    </AssessmentWorkspaceFrame>
  );
};
