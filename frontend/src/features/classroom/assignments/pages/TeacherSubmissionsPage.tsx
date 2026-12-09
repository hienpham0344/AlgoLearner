import { useQuery } from '@tanstack/react-query';
import { assignmentApi } from '../api/assignmentApi';
import { assignmentKeys } from '../api/assignmentKeys';
import { AssignmentPendingValue } from '../components/shared/AssignmentPendingValue';
import React, { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Search,
  FileText,
  Paperclip,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ClassroomShell } from '@/features/classroom/components/ClassroomShell';
import type { ClassroomShellModel } from '@/features/classroom/hooks/useClassroomShellData';
import { useClassroomSource } from '@/features/classroom/context/ClassroomSourceContext';
import { classroomHref } from '@/features/classroom/navigation/classroomNavigation';
import { GradeOverrideSheet } from '@/features/classroom/gradebook/components/GradeOverrideSheet';
import '@/features/classroom/gradebook/styles/gradebook-student-override.css';
import type { UnifiedOverrideTarget } from '@/features/classroom/gradebook/types';
import { useAssignmentDetail } from '../hooks/useAssignments';
import {
  useGradeEssay,
  useRejudgeAssignment,
  useGrantAttempts,
} from '../hooks/useTeacherSubmissions';
import type {
  AttemptGrantRequest,
  AttemptView,
  GradeEssayRequest,
  RejudgeRequest,
} from '../types';
import { formatVietnamDateTime } from '../utils/timeUtils';
import { ScoreDisplay } from '../components/shared/ScoreDisplay';
import { GradeEssayModal } from '../components/teacher/GradeEssayModal';
import { GrantAttemptsModal } from '../components/teacher/GrantAttemptsModal';
import { RejudgeModal } from '../components/teacher/RejudgeModal';
import { assignmentError } from '../api/assignmentApi';

export const TeacherSubmissionsPage: React.FC = () => {
  const { id: classId = '', assignmentId = '' } = useParams<{ id: string; assignmentId: string }>();
  const { data: assignment } = useAssignmentDetail(classId, assignmentId, { enabled: false });
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const preview = searchParams.get('preview') === 'student';
  const href = classroomHref({ role: 'TEACHER', classId, section: 'assignments' });
  useEffect(() => {
    if (preview) navigate(`${href}/${encodeURIComponent(assignmentId)}?preview=student`, { replace: true });
  }, [preview, href, assignmentId, navigate]);
  // Do not mount submission queries or management mutations while redirecting preview.
  return preview ? null : <ClassroomShell classId={classId} role="TEACHER" level="detail" section="assignments" breadcrumbChild={assignment ? `${assignment.title} — Submissions` : 'Submissions'}>
    {model => <TeacherSubmissionsContent classId={classId} assignmentId={assignmentId} model={model} />}
  </ClassroomShell>;
};

function TeacherSubmissionsContent({ classId, assignmentId, model }: { classId: string; assignmentId: string; model: ClassroomShellModel }) {
  const source = useClassroomSource();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedAttemptId = searchParams.get('attemptId');
  const enabled = model.canAccess && source.assessmentSupported;
  const { data: assignment } = useAssignmentDetail(classId, assignmentId, { enabled });
  const {
    data: submissions = [],
    isLoading: submissionsLoading,
    isPending: submissionsPending,
    isError: submissionsError,
  } = useQuery({
    queryKey: assignmentKeys.submissions(classId, assignmentId),
    queryFn: ({ signal }) => assignmentApi.getSubmissions(classId, assignmentId, signal),
    enabled: Boolean(classId && assignmentId) && enabled,
    staleTime: 15_000,
  });

  const gradeEssayMutation = useGradeEssay(classId, assignmentId);
  const rejudgeMutation = useRejudgeAssignment(classId, assignmentId);
  const grantAttemptsMutation = useGrantAttempts(classId, assignmentId);

  const [searchQuery, setSearchQuery] = useState('');
  const [isRejudgeModalOpen, setIsRejudgeModalOpen] = useState(false);
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(requestedAttemptId);
  const [missingAttemptNotice, setMissingAttemptNotice] = useState(false);
  const handledDeepLinkRef = useRef<string | null>(null);
  const rowRefs = useRef<Map<string, HTMLTableRowElement>>(new Map());

  // Modal active targets
  const [selectedEssayTarget, setSelectedEssayTarget] = useState<{
    attemptId: string;
    questionId: string;
    questionTitle: string;
    maxPoints: number;
    currentScore?: number | null;
    currentFeedback?: string | null;
  } | null>(null);

  const [selectedOverrideTarget, setSelectedOverrideTarget] =
    useState<UnifiedOverrideTarget | null>(null);

  const [selectedGrantTarget, setSelectedGrantTarget] = useState<{
    studentId: string;
    studentName: string;
  } | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const assignmentMaxPoints =
    assignment?.questions && assignment.questions.length > 0
      ? assignment.questions.reduce((sum, question) => sum + (question.points ?? 0), 0)
      : null;

  const openOverrideForAttempt = (sub: (typeof submissions)[number]) => {
    const studentAttempts = submissions
      .filter((item) => item.studentId === sub.studentId)
      .map((item) => ({
        attemptId: item.id,
        attemptNumber: item.attemptNumber,
        submittedAt: item.submittedAt ?? null,
        late: item.isLate,
        status: item.status,
        finalScore: item.finalScore ?? null,
        overriddenScore: item.overriddenScore ?? null,
      }));

    setSelectedOverrideTarget({
      sourceType: 'ASSIGNMENT',
      classId,
      sourceId: assignmentId,
      title: assignment?.title || 'Assignment',
      studentId: sub.studentId,
      studentName: sub.studentName || 'Student',
      attemptId: sub.id,
      attempts: studentAttempts,
      currentEarned: sub.finalScore ?? null,
      possiblePoints: assignmentMaxPoints,
    });
  };

  useEffect(() => {
    if (!requestedAttemptId) {
      handledDeepLinkRef.current = null;
      setMissingAttemptNotice(false);
      return;
    }
    if (!enabled || model.isLoading || submissionsLoading || submissionsPending || submissionsError) return;
    if (handledDeepLinkRef.current === requestedAttemptId) return;

    const matched = submissions.find((sub) => sub.id === requestedAttemptId);
    handledDeepLinkRef.current = requestedAttemptId;
    if (matched) {
      setSelectedAttemptId(matched.id);
      setMissingAttemptNotice(false);
      const rowEl = rowRefs.current.get(matched.id);
      if (rowEl && typeof rowEl.scrollIntoView === 'function') {
        rowEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    } else {
      setSelectedAttemptId(null);
      setMissingAttemptNotice(true);
    }
  }, [enabled, model.isLoading, requestedAttemptId, submissions, submissionsError, submissionsLoading, submissionsPending]);

  const selectedAttempt = selectedAttemptId
    ? submissions.find((sub) => sub.id === selectedAttemptId) ?? null
    : null;

  const resolveEssayQuestion = (questionId: string, attempt: AttemptView) => {
    const question =
      assignment?.questions?.find((item) => item.id === questionId) ??
      attempt.questions?.find((item) => item.id === questionId);
    return {
      title: question?.title || 'Essay Question',
      maxPoints: question?.points ?? 20,
    };
  };

  const selectAttempt = (attemptId: string) => {
    handledDeepLinkRef.current = attemptId;
    setSelectedAttemptId(attemptId);
    setMissingAttemptNotice(false);
    const next = new URLSearchParams(searchParams);
    next.set('attemptId', attemptId);
    setSearchParams(next, { replace: true });
  };

  const clearSelectedAttempt = () => {
    handledDeepLinkRef.current = null;
    setSelectedAttemptId(null);
    setMissingAttemptNotice(false);
    if (searchParams.has('attemptId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('attemptId');
      setSearchParams(next, { replace: true });
    }
  };

  const openEssayGrading = (attempt: AttemptView, questionId?: string) => {
    const essayAnswers = attempt.answers?.filter((a) => a.textAnswer || a.fileId) ?? [];
    const targetAnswer = questionId
      ? essayAnswers.find((a) => a.questionId === questionId)
      : essayAnswers.find((a) => a.score === null || a.score === undefined) ?? essayAnswers[0];
    if (!targetAnswer) return;
    const meta = resolveEssayQuestion(targetAnswer.questionId, attempt);
    setSelectedEssayTarget({
      attemptId: attempt.id,
      questionId: targetAnswer.questionId,
      questionTitle: meta.title,
      maxPoints: meta.maxPoints,
      currentScore: targetAnswer.score,
      currentFeedback: targetAnswer.feedback,
    });
  };

  const filteredSubmissions = submissions.filter((sub) => {
    if (!searchQuery.trim()) return true;
    const name = sub.studentName || 'Student';
    return name.toLowerCase().includes(searchQuery.toLowerCase());
  });

  const handleGradeEssay = async (req: GradeEssayRequest) => {
    if (!selectedEssayTarget) return;
    setActionError(null);
    setActionSuccess(null);
    try {
      await gradeEssayMutation.mutateAsync({
        attemptId: selectedEssayTarget.attemptId,
        request: req,
      });
      setActionSuccess('Essay graded successfully.');
    } catch (err) {
      setActionError(assignmentError(err));
      throw err;
    }
  };

  const handleGrantAttempts = async (req: AttemptGrantRequest) => {
    if (!selectedGrantTarget) return;
    setActionError(null);
    setActionSuccess(null);
    try {
      await grantAttemptsMutation.mutateAsync({
        studentId: selectedGrantTarget.studentId,
        request: req,
      });
      setActionSuccess('Attempt allowance updated.');
    } catch (err) {
      setActionError(assignmentError(err));
      throw err;
    }
  };

  const handleRejudge = async (req: RejudgeRequest) => {
    setActionError(null);
    setActionSuccess(null);
    try {
      await rejudgeMutation.mutateAsync(req);
      setActionSuccess('Rejudge job started in background.');
    } catch (err) {
      setActionError(assignmentError(err));
      throw err;
    }
  };

  const isLoading = model.isLoading || submissionsLoading;
  if (!source.assessmentSupported && !model.isLoading) return <p role="status" className="text-sm text-slate-600">Assignments are unavailable in demo mode.</p>;

  return (
    <>
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Navigation & Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Submissions & Gradebook
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Review student attempts, grade essay questions, override scores, and trigger rejudge.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsRejudgeModalOpen(true)}
              className="gap-1.5 h-8 text-xs font-bold"
            >
              <RefreshCw size={14} /> Rejudge Code Submissions
            </Button>
          </div>
        </div>

        {actionSuccess && (
          <div
            role="status"
            aria-live="polite"
            className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs rounded-xl flex items-center gap-2"
          >
            <CheckCircle2 size={16} className="shrink-0 text-emerald-700" />
            <span>{actionSuccess}</span>
          </div>
        )}

        {actionError && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-xl flex items-center gap-2">
            <AlertTriangle size={16} className="shrink-0 text-rose-600" />
            <span>{actionError}</span>
          </div>
        )}

        {missingAttemptNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
          >
            <span>The requested submission attempt could not be found in this assignment.</span>
            <button
              type="button"
              onClick={clearSelectedAttempt}
              className="rounded p-1 text-amber-900 hover:bg-amber-100"
              aria-label="Dismiss notice"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )}

        {selectedAttempt && (
          <section
            aria-label="Selected submission"
            data-selected-attempt-id={selectedAttempt.id}
            className="rounded-2xl border border-slate-300 bg-white p-5 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Focused Submission
                  </span>
                  <span className="px-2 py-0.5 rounded font-semibold text-[10px] bg-emerald-50 text-emerald-800 border border-emerald-200">
                    {selectedAttempt.status}
                  </span>
                  {selectedAttempt.isLate && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200">
                      Late
                    </span>
                  )}
                </div>
                <h2 className="text-base font-bold text-slate-900">
                  {selectedAttempt.studentName || 'Student'} · Attempt #{selectedAttempt.attemptNumber}
                </h2>
                <p className="text-xs text-slate-600">
                  Submitted {formatVietnamDateTime(selectedAttempt.submittedAt)} (UTC+7)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openOverrideForAttempt(selectedAttempt)}
                  className="h-8 text-xs font-semibold"
                >
                  Override Score
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setSelectedGrantTarget({
                      studentId: selectedAttempt.studentId,
                      studentName: selectedAttempt.studentName || 'Student',
                    })
                  }
                  className="h-8 text-xs font-semibold"
                >
                  Grant +1
                </Button>
                <button
                  type="button"
                  onClick={clearSelectedAttempt}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                >
                  <X size={14} aria-hidden="true" />
                  <span>Clear selection</span>
                </button>
              </div>
            </div>

            {(() => {
              const essayAnswers = selectedAttempt.answers?.filter((a) => a.textAnswer || a.fileId) ?? [];
              if (essayAnswers.length === 0) {
                return (
                  <p className="text-xs text-slate-600">
                    No essay responses on this submission. You can still override the final score or grant extra attempts above.
                  </p>
                );
              }
              return (
                <div className="space-y-3">
                  {essayAnswers.map((answer) => {
                    const meta = resolveEssayQuestion(answer.questionId, selectedAttempt);
                    const isGraded = answer.score !== null && answer.score !== undefined;
                    return (
                      <div
                        key={answer.id || answer.questionId}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <FileText size={14} aria-hidden="true" className="text-slate-600" />
                            <h3 className="text-xs font-bold text-slate-900">
                              {meta.title} <span className="font-normal text-slate-500">(Max {meta.maxPoints} pts)</span>
                            </h3>
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                                isGraded
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : 'border-sky-200 bg-sky-50 text-sky-900'
                              }`}
                            >
                              {isGraded ? `Scored: ${answer.score} / ${meta.maxPoints}` : 'Pending review'}
                            </span>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => openEssayGrading(selectedAttempt, answer.questionId)}
                            className="h-8 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
                          >
                            {isGraded ? 'Update Essay Grade' : 'Grade Essay'}
                          </Button>
                        </div>
                        {answer.textAnswer && (
                          <p className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-800">
                            {answer.textAnswer}
                          </p>
                        )}
                        {answer.fileId && (
                          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                            <Paperclip size={13} aria-hidden="true" />
                            <span>Attached essay file ({answer.fileId})</span>
                          </div>
                        )}
                        {answer.feedback && (
                          <p className="text-xs text-slate-600">
                            <strong className="font-semibold text-slate-800">Feedback:</strong> {answer.feedback}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </section>
        )}

        {/* Search Bar */}
        <div className="flex items-center justify-between gap-4">
          <div className="relative max-w-sm w-full">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by student name..."
              className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-300 text-xs focus:outline-hidden focus:ring-2 focus:ring-slate-900 bg-white"
            />
          </div>

          <span className="text-xs font-bold text-slate-500">
            Total submissions: {isLoading ? <AssignmentPendingValue className="w-8" /> : submissions.length}
          </span>
        </div>

        {/* Submissions Table */}
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] table-fixed text-left text-xs border-collapse" aria-busy={isLoading}>
                <caption className="sr-only">{isLoading ? 'Loading student submissions…' : 'Student submissions'}</caption>
                <colgroup><col className="w-[16%]" /><col className="w-[8%]" /><col className="w-[16%]" /><col className="w-[12%]" /><col className="w-[9%]" /><col className="w-[9%]" /><col className="w-[9%]" /><col className="w-[21%]" /></colgroup>
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[10px]">
                    <th className="py-3.5 px-4">Student</th>
                    <th className="py-3.5 px-4">Attempt</th>
                    <th className="py-3.5 px-4">Submitted At</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Auto Score</th>
                    <th className="py-3.5 px-4">Essay Score</th>
                    <th className="py-3.5 px-4">Final Score</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {isLoading ? [0, 1, 2].map(row => (
                    <tr key={row} aria-hidden="true">
                      {[0, 1, 2, 3, 4, 5, 6, 7].map(cell => <td key={cell} className="py-3.5 px-4"><AssignmentPendingValue className="w-full" /></td>)}
                    </tr>
                  )) : filteredSubmissions.length === 0 ? <tr><td colSpan={8} className="p-12 text-center text-slate-500">No submissions found for this assignment.</td></tr> : filteredSubmissions.map((sub) => {
                    const studentDisplay = sub.studentName || 'Student';
                    const isSelected = selectedAttemptId === sub.id;

                    return (
                      <tr
                        key={sub.id}
                        ref={(node) => {
                          if (node) rowRefs.current.set(sub.id, node);
                          else rowRefs.current.delete(sub.id);
                        }}
                        data-attempt-id={sub.id}
                        data-selected={isSelected ? 'true' : undefined}
                        className={`transition-colors ${isSelected ? 'bg-sky-50/70 ring-1 ring-inset ring-sky-300' : 'hover:bg-slate-50/50'}`}
                      >
                        <td className="py-3.5 px-4 font-bold text-slate-900">
                          <button
                            type="button"
                            onClick={() => selectAttempt(sub.id)}
                            aria-pressed={isSelected}
                            className="text-left font-bold text-slate-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                          >
                            {studentDisplay}
                          </button>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">#{sub.attemptNumber}</td>
                        <td className="py-3.5 px-4 text-slate-600">
                          {formatVietnamDateTime(sub.submittedAt)}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                              <CheckCircle2
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  String(sub.status) === 'GRADED' ? 'text-emerald-600' : 'text-slate-400'
                                }`}
                                aria-hidden="true"
                              />
                              {String(sub.status) === 'GRADED'
                                ? 'Graded'
                                : sub.status === 'SUBMITTED'
                                  ? 'Submitted'
                                  : sub.status === 'IN_PROGRESS'
                                    ? 'In progress'
                                    : String(sub.status).toLowerCase().replace(/_/g, ' ')}
                            </span>
                            {sub.isLate && (
                              <span className="text-xs font-medium text-amber-700">
                                · Late
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <ScoreDisplay score={sub.autoScore} />
                        </td>
                        <td className="py-3.5 px-4">
                          <ScoreDisplay score={sub.manualScore} />
                        </td>
                        <td className="py-3.5 px-4 font-bold">
                          <ScoreDisplay
                            score={sub.finalScore}
                            isOverridden={sub.overriddenScore !== null && sub.overriddenScore !== undefined}
                          />
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Check if attempt has essay questions */}
                            {sub.answers?.some((a) => a.textAnswer || a.fileId) && (
                              <button
                                type="button"
                                onClick={() => {
                                  selectAttempt(sub.id);
                                  openEssayGrading(sub);
                                }}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 font-semibold"
                                title="Grade Essay"
                              >
                                Grade Essay
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => openOverrideForAttempt(sub)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 font-semibold"
                              title="Override Score"
                            >
                              Override
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setSelectedGrantTarget({
                                  studentId: sub.studentId,
                                  studentName: studentDisplay,
                                })
                              }
                              className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 font-semibold"
                              title="Grant Attempts"
                            >
                              Grant +1
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
        </div>

        {/* Grade Essay Modal */}
        {selectedEssayTarget && (
          <GradeEssayModal
            isOpen={Boolean(selectedEssayTarget)}
            onClose={() => setSelectedEssayTarget(null)}
            onGrade={handleGradeEssay}
            questionTitle={selectedEssayTarget.questionTitle}
            questionId={selectedEssayTarget.questionId}
            maxPoints={selectedEssayTarget.maxPoints}
            currentScore={selectedEssayTarget.currentScore}
            currentFeedback={selectedEssayTarget.currentFeedback}
            isLoading={gradeEssayMutation.isPending}
          />
        )}

        {/* Unified Grade Override Drawer */}
        <div className="gb-workspace">
          <GradeOverrideSheet
            target={selectedOverrideTarget}
            onClose={() => setSelectedOverrideTarget(null)}
            onSuccess={(message) => {
              setActionError(null);
              setActionSuccess(message);
            }}
          />
        </div>

        {/* Grant Attempts Modal */}
        {selectedGrantTarget && (
          <GrantAttemptsModal
            isOpen={Boolean(selectedGrantTarget)}
            onClose={() => setSelectedGrantTarget(null)}
            onGrant={handleGrantAttempts}
            studentName={selectedGrantTarget.studentName}
            isLoading={grantAttemptsMutation.isPending}
          />
        )}

        {/* Rejudge Modal */}
        <RejudgeModal
          isOpen={isRejudgeModalOpen}
          onClose={() => setIsRejudgeModalOpen(false)}
          onRejudge={handleRejudge}
          assignmentTitle={assignment?.title || 'Assignment'}
          isLoading={rejudgeMutation.isPending}
        />
      </div>
    </>
  );
}
