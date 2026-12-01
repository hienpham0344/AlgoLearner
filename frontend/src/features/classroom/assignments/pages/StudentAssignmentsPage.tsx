import { AssignmentPendingBadge, AssignmentPendingValue } from '../components/shared/AssignmentPendingValue';
import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { FileText, ArrowRight } from 'lucide-react';
import { ClassroomShell, useClassroomPrimaryOutlet } from '@/features/classroom/components/ClassroomShell';
import type { ClassroomShellModel } from '@/features/classroom/hooks/useClassroomShellData';
import { useClassroomSource } from '@/features/classroom/context/ClassroomSourceContext';
import { classroomHref } from '@/features/classroom/navigation/classroomNavigation';
import { assignmentError } from '../api/assignmentApi';
import type { AssignmentSummaryView } from '../types';
import { useAssignmentList } from '../hooks/useAssignments';
import { AssignmentStatusBadge } from '../components/shared/AssignmentStatusBadge';
import { AssignmentTypeBadge } from '../components/shared/AssignmentTypeBadge';
import { DeadlineBadge } from '../components/shared/DeadlineBadge';
import { ScoreDisplay } from '../components/shared/ScoreDisplay';

export interface StudentAssignmentsContentProps {
  items: AssignmentSummaryView[];
  pending: boolean;
  error?: string;
  onRetry: () => void;
  itemHref: (item: AssignmentSummaryView) => string;
  isPreview: boolean;
}

export function StudentAssignmentsContent({ items, pending, error, onRetry, itemHref, isPreview }: StudentAssignmentsContentProps) {
  const [filter, setFilter] = useState<'ALL' | 'OPEN' | 'UPCOMING' | 'COMPLETED'>('ALL');

  const filteredAssignments = items.filter((a) => {
    if (filter === 'ALL') return true;
    if (filter === 'OPEN') return a.status === 'PUBLISHED';
    if (filter === 'UPCOMING') return a.status === 'SCHEDULED';
    if (filter === 'COMPLETED') return a.myBestScore !== null && a.myBestScore !== undefined;
    return true;
  });

  return (
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="pb-4 border-b border-slate-200">
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Classroom Assignments</h1>
          <p className="text-xs text-slate-500 mt-1">
            Browse and complete problem sets, quizzes, and programming evaluations assigned to your class.
          </p>
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {(['ALL', 'OPEN', 'UPCOMING', 'COMPLETED'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              aria-pressed={filter === tab}
              className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold transition-colors ${
                filter === tab
                  ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab === 'ALL'
                ? 'All Assignments'
                : tab === 'OPEN'
                ? 'Open Now'
                : tab === 'UPCOMING'
                ? 'Upcoming'
                : 'Completed'}
            </button>
          ))}
        </div>

        {/* Assignments Cards */}
        {error ? (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
            Failed to load assignments: {error}{' '}
            <button type="button" className="font-semibold underline" onClick={onRetry}>Try again</button>
          </div>
        ) : !pending && filteredAssignments.length === 0 ? (
          <div className="p-12 rounded-3xl border border-dashed border-slate-300 bg-white text-center space-y-2 classroom-content-reveal">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
              <FileText size={24} />
            </div>
            <h3 className="text-sm font-bold text-slate-900">No assignments found</h3>
            <p className="text-xs text-slate-500">There are no assignments matching your current filter.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3" aria-busy={pending}>
            {pending && <span className="sr-only" role="status">Loading assignments…</span>}
            {(pending ? [undefined, undefined, undefined] : filteredAssignments).map((assignment, index) => (
              <Link
                key={assignment?.id ?? index}
                inert={!assignment}
                aria-hidden={!assignment || undefined}
                to={assignment ? itemHref(assignment) : '#'}
                className={`p-5 rounded-2xl border border-slate-200 bg-white hover:border-slate-300 hover:shadow-xs transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 block group${assignment ? ' classroom-content-reveal' : ''}`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {assignment ? <>
                    <AssignmentTypeBadge type={assignment.type} />
                    <AssignmentStatusBadge
                      status={assignment.status}
                      startTime={assignment.startTime}
                      deadline={assignment.deadline}
                    />
                    <DeadlineBadge deadline={assignment.deadline} />
                    </> : <AssignmentPendingBadge className="w-40" />}
                  </div>

                  <h3 className="text-base font-bold text-slate-900 group-hover:text-blue-600 group-hover:underline truncate">
                    {assignment ? assignment.title : <AssignmentPendingValue className="w-56" />}
                  </h3>

                  <div className="flex items-center gap-4 text-xs text-slate-500">
                    <span>
                      {assignment ? (assignment.durationMinutes ? `${assignment.durationMinutes} mins` : 'Untimed') : <AssignmentPendingValue className="w-16" />}
                    </span>
                    <span>•</span>
                    <span>
                      {!assignment ? <AssignmentPendingValue className="w-28" /> : assignment.maxAttempts === 0
                        ? 'Unlimited attempts'
                        : isPreview ? `${assignment.maxAttempts} max attempts`
                        : `${assignment.myRemainingAttempts ?? assignment.maxAttempts} attempts left`}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-6 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                  <div className="text-right">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Best Score</span>
                    {assignment ? <ScoreDisplay score={isPreview ? null : assignment.myBestScore} /> : <AssignmentPendingValue className="w-12" />}
                  </div>

                  <span className="p-2 rounded-xl bg-slate-50 text-slate-400 group-hover:bg-slate-900 group-hover:text-white transition-colors">
                    <ArrowRight size={16} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
  );
}

function StudentAssignmentsList({ classId, model }: { classId: string; model: ClassroomShellModel }) {
  const source = useClassroomSource();
  // Share the shell's list key; the backend derives the role from authentication.
  const { data: items = [], isLoading: queryLoading, isError, error, refetch } = useAssignmentList(classId, undefined, {
    enabled: model.canAccess && source.assessmentSupported && source.authRole === 'STUDENT',
  });
  const isLoading = model.isLoading || queryLoading;

  if (!source.assessmentSupported && !model.isLoading) return <p className="text-sm text-slate-600">Assignments are unavailable in demo mode.</p>;
  const href = classroomHref({ role: 'STUDENT', classId, section: 'assignments' });
  return <StudentAssignmentsContent items={items} pending={isLoading} error={isError ? assignmentError(error) : undefined}
    onRetry={() => void refetch()} itemHref={item => `${href}/${encodeURIComponent(item.id)}`} isPreview={false} />;
}

export const StudentAssignmentsPage: React.FC = () => {
  const outletModel = useClassroomPrimaryOutlet();
  const { id: classId = '' } = useParams<{ id: string }>();
  if (outletModel) {
    return <StudentAssignmentsList key={classId} classId={classId} model={outletModel} />;
  }
  return <ClassroomShell classId={classId} role="STUDENT" level="primary" section="assignments">
    {model => <StudentAssignmentsList key={classId} classId={classId} model={model} />}
  </ClassroomShell>;
};
