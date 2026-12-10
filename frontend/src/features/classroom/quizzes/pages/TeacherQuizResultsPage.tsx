import { LoadingValue } from '@/components/ui/LoadingScreen';
import React, { useState } from 'react';
import { useParams, Navigate, useSearchParams } from 'react-router-dom';
import { User, ShieldAlert, History, Edit3, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ClassroomShell } from '@/features/classroom/components/ClassroomShell';
import type { ClassroomShellModel } from '@/features/classroom/hooks/useClassroomShellData';
import { useClassroomSource } from '@/features/classroom/context/ClassroomSourceContext';
import { GradeOverrideSheet } from '@/features/classroom/gradebook/components/GradeOverrideSheet';
import '@/features/classroom/gradebook/styles/gradebook-student-override.css';
import type { UnifiedOverrideTarget } from '@/features/classroom/gradebook/types';
import { useAuth } from '@/hooks/useAuth';
import { useQuizDetail } from '../hooks/useQuizDetail';
import { useQuizAttemptList, useAccessOverride } from '../hooks/useQuizResult';
import type { AttemptView, AccessOverrideRequest } from '../types';
import { AccessOverrideModal } from '../components/teacher/AccessOverrideModal';
import { formatVietnamDateTime } from '../utils/timeUtils';
import { quizError } from '../api/quizApi';

export const TeacherQuizResultsPage: React.FC = () => {
  const { id: classId = '', quizId = '' } = useParams<{ id: string; quizId: string }>();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  if (searchParams.get('preview') === 'student') {
    return <Navigate to={`/teacher/classrooms/${encodeURIComponent(classId)}/quizzes/${encodeURIComponent(quizId)}?preview=student`} replace />;
  }
  if (user && user.role !== 'TEACHER') {
    return (
      <Navigate
        to={
          user.role === 'STUDENT' && classId
            ? `/student/classrooms/${encodeURIComponent(classId)}/quizzes`
            : '/dashboard'
        }
        replace
      />
    );
  }
  return <ClassroomShell classId={classId} role="TEACHER" level="detail" section="quizzes" breadcrumbChild="Quiz Results">
    {model => <TeacherQuizResultsContent model={model} />}
  </ClassroomShell>;
};

function TeacherQuizResultsContent({ model }: { model: ClassroomShellModel }) {
  const source = useClassroomSource();
  const enabled = model.canAccess && source.assessmentSupported;
  const { id: classId = '', quizId = '' } = useParams<{ id: string; quizId: string }>();

  const [page, setPage] = useState(0);
  const [activeModal, setActiveModal] = useState<{
    type: 'ACCESS_OVERRIDE';
    studentId: string;
    studentName?: string;
  } | null>(null);
  const [overrideDrawer, setOverrideDrawer] = useState<{
    target: UnifiedOverrideTarget;
    defaultAuditOpen: boolean;
  } | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const { data: quiz, isLoading: detailLoading } = useQuizDetail(classId, quizId, { enabled });
  const {
    data: attemptsPage,
    isLoading: attemptsLoading,
    isError,
    error,
    refetch,
  } = useQuizAttemptList(classId, quizId, page, 50, { enabled });

  const accessOverrideMutation = useAccessOverride(classId, quizId, activeModal?.studentId || '');

  const attempts = attemptsPage?.items || [];

  const handleAccessOverrideSave = async (req: AccessOverrideRequest) => {
    setActionError(null);
    setActionSuccess(null);
    try {
      await accessOverrideMutation.mutateAsync(req);
      setActionSuccess('Student attempt allowance updated.');
      void refetch();
    } catch (err) {
      setActionError(quizError(err));
      throw err;
    }
  };

  const isQuizLoading = model.isLoading || detailLoading;
  const isAttemptsLoading = model.isLoading || attemptsLoading;
  if (!source.assessmentSupported && !model.isLoading) return <p role="status" className="text-sm text-slate-600">Quizzes are unavailable in demo mode.</p>;

  return (
    <>
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              Student Attempts & Results
            </h1>
            {(quiz || isQuizLoading) && (
              <p className="mt-0.5 text-xs text-slate-500">
                {quiz ? quiz.title : <LoadingValue width="22ch" />} · Kind: {quiz ? quiz.kind : <LoadingValue width="7ch" />} · Max attempts: {quiz ? quiz.maxAttempts : <LoadingValue width="2ch" />}
              </p>
            )}
          </div>
        </div>

        {actionSuccess && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900"
          >
            <CheckCircle2 size={15} className="shrink-0 text-emerald-700" />
            <span>{actionSuccess}</span>
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800"
          >
            {actionError}
          </div>
        )}

        {/* Attempts Table Card */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="border-b border-slate-200 px-6 py-4 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
              Submitted Attempts ({isAttemptsLoading ? <LoadingValue width="2ch" /> : attemptsPage?.pagination.totalElements ?? 0})
            </h2>
            <Button variant="outline" size="sm" onClick={() => void refetch()} className="text-xs">
              Refresh
            </Button>
          </div>

          {isError && (
            <div role="alert" className="p-6 text-center text-xs text-rose-800">
              Failed to load attempts: {quizError(error)}
            </div>
          )}

          {!isAttemptsLoading && !isError && attempts.length === 0 && (
            <div className="p-12 text-center text-xs text-slate-500">
              No students have taken this quiz yet.
            </div>
          )}

          {!isError && (isAttemptsLoading || attempts.length > 0) && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs text-slate-700">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3">Student</th>
                    <th scope="col" className="px-4 py-3">Attempt</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3">Started / Submitted</th>
                    <th scope="col" className="px-4 py-3">Score</th>
                    <th scope="col" className="px-4 py-3">Completed</th>
                    <th scope="col" className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100" aria-busy={isAttemptsLoading}>
                  {isAttemptsLoading && [0, 1, 2].map(row => <tr key={row}>{[0, 1, 2, 3, 4, 5, 6].map(cell => <td className="px-6 py-3" key={cell}><LoadingValue width={cell === 3 ? '22ch' : '8ch'} /></td>)}</tr>)}
                  {attempts.map((att: AttemptView) => (
                    <tr key={att.id} className="hover:bg-slate-50/50">
                      <td className="px-6 py-3 font-medium text-slate-900">
                        <div className="flex items-center gap-1.5">
                          <User size={13} className="text-slate-400" />
                          <span className="font-mono">{att.studentId.slice(0, 8)}…</span>
                        </div>
                      </td>

                      <td className="px-6 py-3 font-semibold">
                        #{att.number}
                      </td>

                      <td className="px-6 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                att.status === 'SUBMITTED'
                                  ? 'bg-emerald-500'
                                  : att.status === 'ACTIVE'
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500'
                              }`}
                              aria-hidden="true"
                            />
                            {att.status === 'SUBMITTED' ? 'Submitted' : att.status === 'ACTIVE' ? 'In progress' : 'Expired'}
                          </span>
                          {att.late && (
                            <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 border border-amber-200">
                              Late
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-6 py-3 text-slate-500">
                        <div>Started: {formatVietnamDateTime(att.startedAt)}</div>
                        {att.submittedAt && (
                          <div>Submitted: {formatVietnamDateTime(att.submittedAt)}</div>
                        )}
                      </td>

                      <td className="px-6 py-3 font-bold text-slate-900">
                        {att.score != null ? `${Number(att.score).toFixed(2)}%` : '—'}
                      </td>

                      <td className="px-6 py-3">
                        {att.completed != null ? (
                          <span
                            className={`font-semibold ${
                              att.completed ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {att.completed ? 'Yes' : 'No'}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>

                      <td className="px-6 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setActiveModal({
                                type: 'ACCESS_OVERRIDE',
                                studentId: att.studentId,
                                studentName: `Student ${att.studentId.slice(0, 8)}`,
                              })
                            }
                            title="Reset attempts or grant extra allowance"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <ShieldAlert size={12} />
                            Access
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const submittedForStudent = attempts.some(
                                (item) =>
                                  item.studentId === att.studentId && item.status === 'SUBMITTED',
                              );
                              setOverrideDrawer({
                                defaultAuditOpen: false,
                                target: {
                                  sourceType: 'QUIZ',
                                  classId,
                                  sourceId: quizId,
                                  title: quiz?.title || 'Quiz',
                                  studentId: att.studentId,
                                  studentName: `Student ${att.studentId.slice(0, 8)}`,
                                  attemptId: att.id,
                                  hasSubmittedAttempt: submittedForStudent,
                                  currentEarned: att.score ?? null,
                                  possiblePoints: 100,
                                },
                              });
                            }}
                            title="Override student final score"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Edit3 size={12} />
                            Grade
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const submittedForStudent = attempts.some(
                                (item) =>
                                  item.studentId === att.studentId && item.status === 'SUBMITTED',
                              );
                              setOverrideDrawer({
                                defaultAuditOpen: true,
                                target: {
                                  sourceType: 'QUIZ',
                                  classId,
                                  sourceId: quizId,
                                  title: quiz?.title || 'Quiz',
                                  studentId: att.studentId,
                                  studentName: `Student ${att.studentId.slice(0, 8)}`,
                                  attemptId: att.id,
                                  hasSubmittedAttempt: submittedForStudent,
                                  currentEarned: att.score ?? null,
                                  possiblePoints: 100,
                                },
                              });
                            }}
                            title="View grade audit history"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <History size={12} />
                            Logs
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination Controls */}
          {attemptsPage && attemptsPage.pagination.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 px-6 py-3 text-xs text-slate-600">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40"
              >
                Previous
              </button>
              <span>
                Page {page + 1} of {attemptsPage.pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={page + 1 >= attemptsPage.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </div>

        {/* Modals */}
        {activeModal?.type === 'ACCESS_OVERRIDE' && (
          <AccessOverrideModal
            isOpen
            studentId={activeModal.studentId}
            studentName={activeModal.studentName}
            onSave={handleAccessOverrideSave}
            onClose={() => setActiveModal(null)}
          />
        )}

        <div className="gb-workspace">
          <GradeOverrideSheet
            target={overrideDrawer?.target ?? null}
            defaultAuditOpen={overrideDrawer?.defaultAuditOpen ?? false}
            onClose={() => setOverrideDrawer(null)}
            onSuccess={(message) => {
              setActionError(null);
              setActionSuccess(message);
              void refetch();
            }}
          />
        </div>
      </div>
    </>
  );
}
