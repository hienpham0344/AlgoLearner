import React, { useEffect } from 'react';
import { useParams, Link, Navigate, useLocation } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ClassroomShell } from '@/features/classroom/components/ClassroomShell';
import type { ClassroomShellModel } from '@/features/classroom/hooks/useClassroomShellData';
import { useClassroomSource } from '@/features/classroom/context/ClassroomSourceContext';
import { useAuth } from '@/hooks/useAuth';
import { useQuizDetail } from '../hooks/useQuizDetail';
import { useQuizResult, useQuizAttemptList, useQuizAttemptDetail } from '../hooks/useQuizResult';
import { QuizResultSummary } from '../components/student/QuizResultSummary';
import { quizError } from '../api/quizApi';

export const StudentQuizResultPage: React.FC = () => {
  const { id: classId = '' } = useParams<{ id: string }>();
  const { user } = useAuth();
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
  return <ClassroomShell classId={classId} role="STUDENT" level="detail" section="quizzes" breadcrumbChild="Quiz Result">
    {model => <StudentQuizResultContent model={model} />}
  </ClassroomShell>;
};

function StudentQuizResultContent({ model }: { model: ClassroomShellModel }) {
  const source = useClassroomSource();
  const enabled = model.canAccess && source.assessmentSupported;
  const { id: classId = '', quizId = '' } = useParams<{ id: string; quizId: string }>();
  const location = useLocation();
  const { user } = useAuth();
  const fromTimeout = Boolean((location.state as { fromTimeout?: boolean } | null)?.fromTimeout);

  const { data: quiz, isLoading: detailLoading, isError, error } = useQuizDetail(classId, quizId, { enabled });
  const { data: result, isLoading: isResultLoading, refetch: refetchResult } = useQuizResult(
    classId,
    quizId,
    user?.id || '',
    { enabled },
  );
  const { data: attemptsData, isLoading: isAttemptsLoading, refetch: refetchAttempts } = useQuizAttemptList(classId, quizId, 0, 50, { enabled });

  const attempts = attemptsData?.items || [];
  const latestAttemptSummary = attempts[0] || null;
  const { data: enrichedAttempt, isLoading: isReviewLoading, refetch: refetchAttemptDetail } = useQuizAttemptDetail(
    classId,
    quizId,
    latestAttemptSummary?.id || '',
    { enabled },
  );
  const latestAttempt = enrichedAttempt || latestAttemptSummary;

  const scoreAvailable =
    result?.finalScore != null ||
    (latestAttempt?.status === 'SUBMITTED' && latestAttempt.score != null);

  // Poll briefly if attempt/result is still finalizing right after timer expiry
  const needsFinalizationPoll =
    enabled &&
    Boolean(quiz) &&
    (latestAttempt?.status === 'ACTIVE' ||
      (fromTimeout && quiz?.kind === 'GRADED' && !scoreAvailable) ||
      (Boolean(latestAttempt) &&
        !scoreAvailable &&
        latestAttempt?.deadline != null &&
        new Date(latestAttempt.deadline).getTime() <= Date.now()));

  useEffect(() => {
    if (!needsFinalizationPoll || isResultLoading || isAttemptsLoading) return;
    let cancelled = false;
    let timerId: number | undefined;

    const pollSequentially = async () => {
      for (let round = 0; round < 15 && !cancelled; round += 1) {
        await new Promise<void>(resolve => {
          timerId = window.setTimeout(resolve, 750);
        });
        if (cancelled) return;
        await Promise.allSettled([
          refetchResult({ cancelRefetch: false }),
          refetchAttempts({ cancelRefetch: false }),
          ...(latestAttemptSummary?.id
            ? [refetchAttemptDetail({ cancelRefetch: false })]
            : []),
        ]);
      }
    };

    void pollSequentially();
    return () => {
      cancelled = true;
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
    };
  }, [
    needsFinalizationPoll,
    isResultLoading,
    isAttemptsLoading,
    latestAttemptSummary?.id,
    refetchResult,
    refetchAttempts,
    refetchAttemptDetail,
  ]);

  const isQuizLoading = model.isLoading || detailLoading;
  const loading = isQuizLoading || isResultLoading || isAttemptsLoading || Boolean(latestAttemptSummary && isReviewLoading);

  if (!source.assessmentSupported && !model.isLoading) return <p role="status" className="text-sm text-slate-600">Quizzes are unavailable in demo mode.</p>;

  return (
    <>
      {isError || (!quiz && !isQuizLoading) ? (
        <div role="alert" className="p-8 text-center text-sm text-rose-800">
          Error loading results: {quizError(error)}
        </div>
      ) : (
      <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-8">
        {/* Result summary card & review */}
        <QuizResultSummary
          quizTitle={quiz?.title}
          quizKind={quiz?.kind}
          loading={loading}
          attempt={latestAttempt}
          result={result}
        />

        {/* Footer actions */}
        <div className="flex items-center justify-center gap-3 pt-4">
          <Link
            to={`/student/classrooms/${encodeURIComponent(classId)}/quizzes/${encodeURIComponent(quizId)}`}
          >
            <Button variant="outline" className="text-xs font-semibold">
              <RotateCcw size={14} className="mr-1.5" /> View Attempt History
            </Button>
          </Link>
        </div>
      </div>
      )}
    </>
  );
}
