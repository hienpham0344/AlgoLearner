import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, Clock, RefreshCw, XCircle } from 'lucide-react';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { Badge } from '../components/CourseBadge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { courseApi, extractCourseError } from '../courseApi';
import { useStartQuizAttemptMutation, useSubmitQuizAttemptMutation } from '../hooks/useCourseMutations';
import { useQuizStatusQuery } from '../hooks/useCourseQueries';
import type { AnswerRequest, QuizAttempt } from '../types';
import { formatTimerSeconds, formatUtcToVn, getCourseErrorMessage } from '../utils/courseFormatters';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export function CourseQuizPage() {
  const { courseId, quizId } = useParams<{ courseId: string; quizId: string }>();
  const statusQuery = useQuizStatusQuery(courseId, quizId);
  const startMutation = useStartQuizAttemptMutation(courseId ?? '', quizId ?? '');
  const submitMutation = useSubmitQuizAttemptMutation(courseId ?? '', quizId ?? '');

  const [activeAttempt, setActiveAttempt] = useState<QuizAttempt | null>(null);
  const [answersMap, setAnswersMap] = useState<Record<string, string[]>>({});
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  const saveSeqRef = useRef(0);
  const debounceTimerRef = useRef<number | null>(null);

  // Sync active attempt if user has an in-progress attempt on load
  const initAttempt = useCallback((attempt: QuizAttempt) => {
    setActiveAttempt(attempt);
    const initial: Record<string, string[]> = {};
    for (const q of attempt.questions) {
      initial[q.id] = q.selectedOptionIds ?? [];
    }
    setAnswersMap(initial);
    setSaveState('idle');
    setSaveError(null);
  }, []);

  // Drift-adjusted timer based on deadlineAt & serverTime
  useEffect(() => {
    if (!activeAttempt || activeAttempt.status !== 'IN_PROGRESS' || !activeAttempt.deadlineAt) {
      setRemainingSeconds(null);
      return;
    }
    const deadlineMs = new Date(activeAttempt.deadlineAt).getTime();
    const serverMs = new Date(activeAttempt.serverTime).getTime();
    const clockOffsetMs = serverMs - Date.now();

    const computeRemaining = () => Math.max(0, Math.floor((deadlineMs - (Date.now() + clockOffsetMs)) / 1000));
    setRemainingSeconds(computeRemaining());

    const interval = window.setInterval(() => {
      const next = computeRemaining();
      setRemainingSeconds(next);
      if (next <= 0) {
        window.clearInterval(interval);
        statusQuery.refetch();
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [activeAttempt, statusQuery]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const buildAnswerRequests = (map: Record<string, string[]>): AnswerRequest[] =>
    Object.entries(map).map(([questionId, optionIds]) => ({ questionId, optionIds }));

  const flushAutosave = async (attemptId: string, map: Record<string, string[]>) => {
    const seq = ++saveSeqRef.current;
    setSaveState('saving');
    setSaveError(null);
    try {
      await courseApi.saveQuizAnswers(courseId!, quizId!, attemptId, {
        answers: buildAnswerRequests(map),
      });
      if (seq === saveSeqRef.current) {
        setSaveState('saved');
      }
    } catch (err) {
      if (seq === saveSeqRef.current) {
        const parsed = extractCourseError(err, 'Failed to save answers.');
        setSaveState('error');
        setSaveError(getCourseErrorMessage(parsed.errorCode, parsed.message));
        if (parsed.errorCode === 'QUIZ_TIME_EXPIRED') {
          statusQuery.refetch();
          setActiveAttempt(null);
        }
      }
    }
  };

  const handleSelectOption = (questionId: string, optionId: string, isMultiple: boolean) => {
    if (!activeAttempt || activeAttempt.status !== 'IN_PROGRESS') return;
    setAnswersMap((prev) => {
      const current = prev[questionId] ?? [];
      const nextOptions = isMultiple
        ? current.includes(optionId)
          ? current.filter((id) => id !== optionId)
          : [...current, optionId]
        : [optionId];
      const updated = { ...prev, [questionId]: nextOptions };

      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        flushAutosave(activeAttempt.id, updated);
      }, 450);

      return updated;
    });
  };

  const handleStartOrResume = async () => {
    setActionError(null);
    try {
      const attempt = await startMutation.mutateAsync();
      initAttempt(attempt);
    } catch (err) {
      const parsed = extractCourseError(err, 'Unable to start quiz attempt.');
      setActionError(getCourseErrorMessage(parsed.errorCode, parsed.message));
    }
  };

  const handleSubmitAttempt = async () => {
    if (!activeAttempt) return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setActionError(null);
    try {
      const result = await submitMutation.mutateAsync({
        attemptId: activeAttempt.id,
        body: { answers: buildAnswerRequests(answersMap) },
      });
      setActiveAttempt(result);
      setConfirmSubmit(false);
    } catch (err) {
      const parsed = extractCourseError(err, 'Unable to submit quiz.');
      setActionError(getCourseErrorMessage(parsed.errorCode, parsed.message));
      setConfirmSubmit(false);
    }
  };

  if (statusQuery.isLoading) {
    return (
      <WorkspaceLayout>
        <Card className="h-64 animate-pulse bg-slate-100 p-6 dark:bg-slate-800/50" aria-busy="true" />
      </WorkspaceLayout>
    );
  }

  if (statusQuery.isError || !statusQuery.data) {
    const err = extractCourseError(statusQuery.error, 'Failed to load quiz.');
    return (
      <WorkspaceLayout>
        <Card className="p-6 text-center space-y-3">
          <p className="text-sm text-red-600 dark:text-red-400">
            {getCourseErrorMessage(err.errorCode, err.message)}
          </p>
          <Button variant="secondary" size="sm" onClick={() => statusQuery.refetch()}>
            <RefreshCw className="mr-1.5 h-4 w-4" /> Retry
          </Button>
        </Card>
      </WorkspaceLayout>
    );
  }

  const { quiz, attemptsUsed, attemptsRemaining, officialScore, inProgressAttemptId, attempts } = statusQuery.data;
  const canStart = attemptsRemaining === null || attemptsRemaining > 0 || Boolean(inProgressAttemptId);

  return (
    <WorkspaceLayout>
      <div className="space-y-6">
        <div>
          <Link
            to={`/student/courses/${courseId}`}
            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to course
          </Link>
        </div>

        {actionError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{actionError}</span>
          </div>
        )}

        {activeAttempt && activeAttempt.status === 'IN_PROGRESS' ? (
          <Card className="p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Attempt #{activeAttempt.attemptNo}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {saveState === 'saving' && 'Saving answers...'}
                  {saveState === 'saved' && 'All changes saved'}
                  {saveState === 'error' && (
                    <span className="text-red-600 dark:text-red-400">{saveError}</span>
                  )}
                  {saveState === 'idle' && 'Answers are saved automatically'}
                </p>
              </div>
              {remainingSeconds !== null && (
                <div
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-mono font-medium ${
                    remainingSeconds <= 60
                      ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                      : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                  aria-live="polite"
                >
                  <Clock className="h-4 w-4" aria-hidden="true" />
                  <span>{formatTimerSeconds(remainingSeconds)}</span>
                </div>
              )}
            </div>

            <div className="space-y-6">
              {activeAttempt.questions.map((q, qIdx) => {
                const selected = answersMap[q.id] ?? [];
                const isMultiple = q.type === 'MULTIPLE_CHOICE';
                return (
                  <fieldset
                    key={q.id}
                    className="rounded-lg border border-slate-200 p-4 space-y-3 dark:border-slate-800"
                  >
                    <legend className="px-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                      {qIdx + 1}. {q.prompt}{' '}
                      <span className="text-xs font-normal text-slate-600">({q.points} pts)</span>
                    </legend>
                    <div className="space-y-2">
                      {q.options.map((opt) => {
                        const checked = selected.includes(opt.id);
                        return (
                          <label
                            key={opt.id}
                            className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm transition ${
                              checked
                                ? 'border-blue-500 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/30'
                                : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                            }`}
                          >
                            <input
                              type={isMultiple ? 'checkbox' : 'radio'}
                              name={`question-${q.id}`}
                              checked={checked}
                              onChange={() => handleSelectOption(q.id, opt.id, isMultiple)}
                              className="h-4 w-4 text-blue-600 focus:ring-blue-500"
                            />
                            <span className="text-slate-800 dark:text-slate-200">{opt.text}</span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              {!confirmSubmit ? (
                <Button variant="primary" onClick={() => setConfirmSubmit(true)}>
                  Submit quiz
                </Button>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-slate-600 dark:text-slate-400">
                    Submit this attempt?
                  </span>
                  <Button
                    variant="primary"
                    onClick={handleSubmitAttempt}
                    disabled={submitMutation.isPending}
                  >
                    {submitMutation.isPending ? 'Submitting...' : 'Confirm submit'}
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirmSubmit(false)}>
                    Cancel
                  </Button>
                </div>
              )}
            </div>
          </Card>
        ) : activeAttempt && activeAttempt.status === 'SUBMITTED' ? (
          <Card className="p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Attempt #{activeAttempt.attemptNo} Result
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Submitted: {formatUtcToVn(activeAttempt.submittedAt)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Score: {activeAttempt.score ?? 0}%
                </span>
                {activeAttempt.passed !== null && (
                  <Badge variant={activeAttempt.passed ? 'success' : 'danger'}>
                    {activeAttempt.passed ? 'Passed' : 'Not passed'}
                  </Badge>
                )}
              </div>
            </div>

            {activeAttempt.answersRevealed ? (
              <div className="space-y-4">
                {activeAttempt.questions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="rounded-lg border border-slate-200 p-4 space-y-2 dark:border-slate-800"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {idx + 1}. {q.prompt}
                      </span>
                      {q.correct !== null && (
                        q.correct ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-label="Correct" />
                        ) : (
                          <XCircle className="h-4 w-4 shrink-0 text-red-600" aria-label="Incorrect" />
                        )
                      )}
                    </div>
                    <ul className="space-y-1 text-xs">
                      {q.options.map((opt) => {
                        const isSelected = q.selectedOptionIds.includes(opt.id);
                        return (
                          <li
                            key={opt.id}
                            className={`rounded px-2.5 py-1.5 ${
                              opt.correct
                                ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                                : isSelected
                                  ? 'bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200'
                                  : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {opt.text} {isSelected ? '(Your answer)' : ''} {opt.correct ? '(Correct)' : ''}
                          </li>
                        );
                      })}
                    </ul>
                    {q.explanation && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 pt-1">
                        Explanation: {q.explanation}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Answer key is hidden according to quiz visibility settings.
              </p>
            )}

            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => setActiveAttempt(null)}>
                Back to quiz overview
              </Button>
            </div>
          </Card>
        ) : (
          <div className="space-y-6">
            <Card className="p-6 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={quiz.mandatory ? 'warning' : 'default'}>
                  {quiz.mandatory ? 'Mandatory' : 'Optional'}
                </Badge>
                <Badge variant="default">
                  {quiz.completionRule === 'PASSING_SCORE'
                    ? `Passing score: ${quiz.passingScore ?? 0}%`
                    : 'Complete by submitting'}
                </Badge>
                {quiz.completed && <Badge variant="success">Completed</Badge>}
              </div>

              <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                <div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">Attempts used</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{attemptsUsed}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">Remaining</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {attemptsRemaining === null ? 'Unlimited' : attemptsRemaining}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">Time limit</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {quiz.timeLimitSeconds ? formatTimerSeconds(quiz.timeLimitSeconds) : 'No limit'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">Official score</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {officialScore !== null ? `${officialScore}%` : '—'}
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <Button
                  variant="primary"
                  onClick={handleStartOrResume}
                  disabled={!canStart || startMutation.isPending}
                >
                  {startMutation.isPending
                    ? 'Loading...'
                    : inProgressAttemptId
                      ? 'Resume attempt'
                      : 'Start new attempt'}
                </Button>
              </div>
            </Card>

            {attempts.length > 0 && (
              <Card className="p-5 space-y-3">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Attempt History
                </h2>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {attempts.map((att) => (
                    <li key={att.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                      <div className="space-y-0.5">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          Attempt #{att.attemptNo} · {att.status === 'IN_PROGRESS' ? 'In progress' : 'Submitted'}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          Started: {formatUtcToVn(att.startedAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        {att.score !== null && (
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {att.score}%
                          </span>
                        )}
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            att.status === 'IN_PROGRESS' ? handleStartOrResume() : setActiveAttempt(att)
                          }
                        >
                          {att.status === 'IN_PROGRESS' ? 'Resume' : 'View'}
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
