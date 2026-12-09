import { QuizBadgeLoading } from '../components/shared/QuizLoading';
import { LoadingValue } from '@/components/ui/LoadingScreen';
import React, { useState } from 'react';
import { useParams, useNavigate, Navigate } from 'react-router-dom';
import { Clock, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ClassroomShell } from '@/features/classroom/components/ClassroomShell';
import type { ClassroomShellModel } from '@/features/classroom/hooks/useClassroomShellData';
import { useClassroomSource } from '@/features/classroom/context/ClassroomSourceContext';
import { useAuth } from '@/hooks/useAuth';
import { useQuizDetail } from '../hooks/useQuizDetail';
import { useStartOrResumeAttempt } from '../hooks/useQuizAttempt';
import { useQuizAttemptList, useQuizResult } from '../hooks/useQuizResult';
import { AttemptHistoryCard } from '../components/student/AttemptHistoryCard';
import { formatVietnamDateTime, formatDurationHuman, isPastDeadline } from '../utils/timeUtils';
import { canStudentStartAttempt } from '../utils/quizValidation';
import { quizError } from '../api/quizApi';

export const StudentQuizDetailPage: React.FC = () => {
  const { id: classId = '', quizId = '' } = useParams<{ id: string; quizId: string }>();
  const { user } = useAuth();
  const { data: quiz } = useQuizDetail(classId, quizId, { enabled: false });
  if (user && user.role !== 'STUDENT') {
    return (
      <Navigate
        to={
          user.role === 'TEACHER' && classId
            ? `/teacher/classrooms/${encodeURIComponent(classId)}/quizzes`
            : '/dashboard'
        }
        replace
      />
    );
  }
  return <ClassroomShell classId={classId} role="STUDENT" level="detail" section="quizzes" breadcrumbChild={quiz?.title ?? 'Quiz'}>
    {model => <StudentQuizDetailContent model={model} />}
  </ClassroomShell>;
};

function StudentQuizDetailContent({ model }: { model: ClassroomShellModel }) {
  const source = useClassroomSource();
  const enabled = model.canAccess && source.assessmentSupported;
  const { id: classId = '', quizId = '' } = useParams<{ id: string; quizId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [startError, setStartError] = useState<string | null>(null);

  const { data: quiz, isLoading: detailLoading, isError, error } = useQuizDetail(classId, quizId, { enabled });
  const { data: attemptsData, isLoading: attemptsLoading } = useQuizAttemptList(classId, quizId, 0, 50, { enabled });
  const { data: result, isLoading: resultLoading } = useQuizResult(classId, quizId, user?.id || '', { enabled });

  const startMutation = useStartOrResumeAttempt(classId, quizId);

  const attempts = attemptsData?.items || [];
  const activeAttempt = attempts.find((a) => a.status === 'ACTIVE');

  const handleStartOrResume = async () => {
    setStartError(null);
    try {
      await startMutation.mutateAsync();
      navigate(
        `/student/classrooms/${encodeURIComponent(classId)}/quizzes/${encodeURIComponent(quizId)}/attempt`
      );
    } catch (err) {
      setStartError(quizError(err));
    }
  };

  const eligibility = quiz ? canStudentStartAttempt(quiz, result, Boolean(activeAttempt)) : undefined;

  const isQuizLoading = model.isLoading || detailLoading;
  if (!source.assessmentSupported && !model.isLoading) return <p role="status" className="text-sm text-slate-600">Quizzes are unavailable in demo mode.</p>;

  return (
    <>
      {isError || (!quiz && !isQuizLoading) ? (
        <div role="alert" className="p-8 text-center text-sm text-rose-800">
          Error loading quiz: {quizError(error)}
        </div>
      ) : (
      <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-8" aria-busy={isQuizLoading}>
        {isQuizLoading && <span className="sr-only" role="status">Loading quiz briefing…</span>}
        {/* Header */}
        <div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] font-normal text-slate-600">
            {quiz ? (
              <>
                <span className="inline-flex items-center gap-1.5 text-slate-700">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      quiz.status === 'PUBLISHED'
                        ? 'bg-emerald-600/80'
                        : quiz.status === 'CLOSED'
                          ? 'bg-slate-400'
                          : 'bg-amber-500'
                    }`}
                    aria-hidden="true"
                  />
                  {quiz.status === 'PUBLISHED' ? 'Published' : quiz.status === 'CLOSED' ? 'Closed' : 'Draft'}
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>{quiz.kind === 'GRADED' ? 'Graded' : 'Ungraded'}</span>
                {quiz.timeLimitSeconds ? (
                  <>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span>{formatDurationHuman(quiz.timeLimitSeconds)}</span>
                  </>
                ) : null}
              </>
            ) : (
              <QuizBadgeLoading />
            )}
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900" aria-hidden={isQuizLoading || undefined}>{quiz?.title ?? <LoadingValue width="24ch" />}</h1>
        </div>

        {startError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800"
          >
            {startError}
          </div>
        )}

        {/* Rules & Overview Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 rounded-xl border border-slate-200 bg-white p-6 shadow-xs text-xs">
          <div>
            <h2 className="font-bold uppercase tracking-wider text-slate-500 mb-2">Quiz Information</h2>
            <ul className="space-y-2 text-slate-700">
              <li className="flex items-center gap-2">
                <Clock size={14} className="text-slate-400" />
                <span>
                  <strong>Time Limit: </strong>
                  {quiz ? formatDurationHuman(quiz.timeLimitSeconds) : <LoadingValue width="12ch" />}
                </span>
              </li>
              <li>
                <strong>Attempts Allowed: </strong>
                {quiz?.maxAttempts ?? <LoadingValue width="2ch" />}
              </li>
              <li>
                <strong>Attempts Used: </strong>
                {attemptsLoading ? <LoadingValue width="2ch" /> : attempts.filter((a) => a.status === 'SUBMITTED').length}
              </li>
            </ul>
          </div>

          <div>
            <h2 className="font-bold uppercase tracking-wider text-slate-500 mb-2">Timeline & Availability</h2>
            <ul className="space-y-2 text-slate-700">
              <li>
                <strong>Opens: </strong>
                {quiz ? quiz.startTime ? formatVietnamDateTime(quiz.startTime) : 'Immediately available' : <LoadingValue width="18ch" />}
              </li>
              <li>
                <strong>Deadline: </strong>
                {quiz ? quiz.deadline ? formatVietnamDateTime(quiz.deadline) : 'No deadline' : <LoadingValue width="18ch" />}
              </li>
              {quiz?.deadline && (
                <li className={isPastDeadline(quiz.deadline) ? 'text-amber-700 font-semibold' : ''}>
                  <strong>Status: </strong>
                  {isPastDeadline(quiz.deadline) ? 'Deadline has passed' : 'Open'}
                </li>
              )}
            </ul>
          </div>
        </div>

        {/* Official Score Card if available */}
        {result?.finalScore != null && (
          <div className="rounded-lg border border-slate-200 bg-white p-5 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500">
                Your official score
              </p>
              <p className="text-xl font-semibold text-slate-900">
                {Number(result.finalScore).toFixed(2)}%
              </p>
            </div>

            {result.completed != null && (
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                  result.completed ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    result.completed ? 'bg-emerald-500' : 'bg-rose-500'
                  }`}
                  aria-hidden="true"
                />
                {result.completed ? 'Passed' : 'Not completed'}
              </span>
            )}
          </div>
        )}

        {/* Action Button Card */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs text-center space-y-3">
          {isQuizLoading || attemptsLoading || resultLoading ? <div role="status"><span className="sr-only">Loading quiz availability…</span><LoadingValue width="65%" /></div> : activeAttempt ? (
            <div>
              <p className="text-xs font-semibold text-indigo-600 mb-2">
                You have an active attempt (# {activeAttempt.number}) currently in progress.
              </p>
              <Button
                type="button"
                onClick={handleStartOrResume}
                disabled={startMutation.isPending}
                className="w-full sm:w-auto px-8 font-bold"
              >
                {startMutation.isPending ? 'Resuming…' : 'Resume Attempt →'}
              </Button>
            </div>
          ) : eligibility?.canStart ? (
            <div>
              <p className="text-xs text-slate-500 mb-3">
                When you start, the server timer will begin counting down. Ensure you have a stable connection.
              </p>
              <button
                type="button"
                onClick={handleStartOrResume}
                disabled={startMutation.isPending}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-[#d64527] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#b8381d] active:bg-[#9f2f18] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d64527] focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {startMutation.isPending ? 'Starting…' : 'Start Quiz Attempt →'}
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2 text-xs font-semibold text-rose-700 bg-rose-50 p-3 rounded-lg border border-rose-200">
              <AlertTriangle size={15} />
              <span>{eligibility?.reason || 'You cannot start this quiz at this time.'}</span>
            </div>
          )}
        </div>

        {/* Previous Attempts History */}
        <AttemptHistoryCard
          attempts={attempts}
          classroomId={classId}
          quizId={quizId}
          quizKind={quiz?.kind}
          loading={isQuizLoading || attemptsLoading}
        />
      </div>
      )}
    </>
  );
}
