import { AssignmentPendingValue } from '../components/shared/AssignmentPendingValue';
import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Plus, FileText, Copy, Trash2, Edit2, Users, Search } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ClassroomShell, useClassroomPrimaryOutlet } from '@/features/classroom/components/ClassroomShell';
import type { ClassroomShellModel } from '@/features/classroom/hooks/useClassroomShellData';
import { useClassroomSource } from '@/features/classroom/context/ClassroomSourceContext';
import { classroomHref } from '@/features/classroom/navigation/classroomNavigation';
import { StudentAssignmentsContent } from './StudentAssignmentsPage';
import {
  useAssignmentList,
  useCreateAssignment,
  useDeleteAssignment,
  useCloneAssignment,
} from '../hooks/useAssignments';
import type { AssignmentStatus, CreateAssignmentRequest } from '../types';
import { AssignmentFormModal } from '../components/teacher/AssignmentFormModal';
import { AssignmentStatusAction } from '../components/teacher/AssignmentStatusAction';
import { CloneAssignmentModal } from '../components/teacher/CloneAssignmentModal';
import { assignmentError } from '../api/assignmentApi';

function TeacherAssignmentsList({ classId, model }: { classId: string; model: ClassroomShellModel }) {
  const source = useClassroomSource();

  const { data: assignments = [], isLoading: queryLoading, isError, error, refetch } = useAssignmentList(classId, undefined, {
    enabled: model.canAccess && source.assessmentSupported && source.authRole === 'TEACHER',
  });

  const createMutation = useCreateAssignment(classId);
  const deleteMutation = useDeleteAssignment(classId);
  const cloneMutation = useCloneAssignment(classId);

  const [filter, setFilter] = useState<'ALL' | AssignmentStatus>('ALL');
  const [search, setSearch] = useState('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [cloneTargetAssignmentId, setCloneTargetAssignmentId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const filteredAssignments = assignments.filter((a) => {
    if (filter !== 'ALL' && a.status !== filter) return false;
    return a.title.toLowerCase().includes(search.trim().toLowerCase());
  });

  const handleCreateAssignment = async (data: CreateAssignmentRequest) => {
    if (source.isPreview) return;
    setActionError(null);
    try {
      await createMutation.mutateAsync(data);
    } catch (err) {
      setActionError(assignmentError(err));
      throw err;
    }
  };

  const handleDelete = async (assignmentId: string) => {
    if (source.isPreview) return;
    if (window.confirm('Delete this assignment? This cannot be undone if there are no student attempts.')) {
      setActionError(null);
      try {
        await deleteMutation.mutateAsync(assignmentId);
      } catch (err) {
        setActionError(assignmentError(err));
      }
    }
  };

  const handleClone = async (targetClassroomId: string) => {
    if (source.isPreview || !cloneTargetAssignmentId) return;
    setActionError(null);
    try {
      await cloneMutation.mutateAsync({
        assignmentId: cloneTargetAssignmentId,
        targetClassroomId,
      });
      alert('Assignment cloned successfully as draft.');
    } catch (err) {
      setActionError(assignmentError(err));
      throw err;
    }
  };

  const isLoading = model.isLoading || queryLoading;

  if (!source.assessmentSupported && !model.isLoading) return <p className="text-sm text-slate-600">Assignments are unavailable in demo mode.</p>;
  if (source.isPreview) {
    const href = classroomHref({ role: 'TEACHER', classId, section: 'assignments' });
    return <StudentAssignmentsContent
      items={assignments.filter(item => item.status !== 'DRAFT').map(item => ({
        ...item, myBestScore: null, myRemainingAttempts: null,
      }))}
      pending={isLoading} error={isError ? assignmentError(error) : undefined} onRetry={() => void refetch()}
      itemHref={item => `${href}/${encodeURIComponent(item.id)}?preview=student`} isPreview
    />;
  }

  return (
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Class Assignments</h1>
            <p className="text-xs text-slate-500 mt-1">
              Create, configure, and manage assignments for this classroom.
            </p>
          </div>

          <Button
            size="sm"
            onClick={() => setIsCreateModalOpen(true)}
            className="font-bold gap-1.5"
          >
            <Plus size={16} /> Create Assignment
          </Button>
        </div>

        {actionError && (
          <div role="alert" className="p-3 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-xl">
            {actionError}
          </div>
        )}

        {/* Filter Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
          <div className="flex items-center gap-1 overflow-x-auto">
          {(['ALL', 'DRAFT', 'SCHEDULED', 'PUBLISHED', 'CLOSED'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              aria-pressed={filter === tab}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                filter === tab
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {tab === 'ALL' ? 'All' : tab.charAt(0) + tab.slice(1).toLowerCase()}
            </button>
          ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search size={14} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search assignment title"
              placeholder="Search assignment title..."
              value={search}
              onChange={event => setSearch(event.target.value)}
              className="w-full rounded-lg border border-slate-200 pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-slate-800 focus:outline-hidden"
            />
          </div>
        </div>

        {isError && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
            Failed to load assignments: {assignmentError(error)}{' '}
            <button type="button" className="font-semibold underline" onClick={() => void refetch()}>Try again</button>
          </div>
        )}

        {/* Assignments List */}
        {!isLoading && !isError && filteredAssignments.length === 0 ? (
          <div className="p-12 rounded-3xl border border-dashed border-slate-300 bg-white text-center space-y-3 classroom-content-reveal">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
              <FileText size={24} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">No assignments found</h3>
              <p className="text-xs text-slate-500 mt-1">
                {search.trim() || filter !== 'ALL'
                  ? 'No assignments match your filter criteria.'
                  : 'Get started by creating your first assignment for this classroom.'}
              </p>
            </div>
            <Button size="sm" onClick={() => setIsCreateModalOpen(true)} className="gap-1.5 mt-2">
              <Plus size={14} /> Create Assignment
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3" aria-busy={isLoading}>
            {isLoading && <span className="sr-only" role="status">Loading assignments…</span>}
            {(isLoading ? [undefined, undefined, undefined] : filteredAssignments).map((assignment, index) => (
              <div
                key={assignment?.id ?? index}
                inert={!assignment}
                aria-hidden={!assignment || undefined}
                className={`p-5 rounded-2xl border border-slate-200 bg-white hover:border-slate-300 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs${assignment ? ' classroom-content-reveal' : ''}`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap text-xs text-slate-600">
                    {assignment ? (
                      <>
                        <span role="status" className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              assignment.status === 'PUBLISHED'
                                ? 'bg-emerald-500'
                                : assignment.status === 'CLOSED'
                                  ? 'bg-slate-400'
                                  : 'bg-amber-500'
                            }`}
                            aria-hidden="true"
                          />
                          {assignment.status === 'PUBLISHED' ? 'Published' : assignment.status === 'CLOSED' ? 'Closed' : assignment.status === 'SCHEDULED' ? 'Scheduled' : 'Draft'}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span>{String(assignment.type).replace(/_/g, ' ')}</span>
                        {assignment.deadline && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span>Due {new Date(assignment.deadline).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</span>
                          </>
                        )}
                      </>
                    ) : (
                      <AssignmentPendingValue className="w-40" />
                    )}
                  </div>

                  <Link
                    to={`/teacher/classrooms/${encodeURIComponent(classId)}/assignments/${encodeURIComponent(assignment?.id ?? '')}`}
                    className="text-base font-bold text-slate-900 hover:underline block truncate"
                  >
                    {assignment ? assignment.title : <AssignmentPendingValue className="w-56" />}
                  </Link>

                  <div className="flex items-center gap-4 text-xs text-slate-500">
                    <span>
                      {assignment ? (assignment.durationMinutes ? `${assignment.durationMinutes} mins` : 'Untimed') : <AssignmentPendingValue className="w-16" />}
                    </span>
                    <span>•</span>
                    <span>
                      {!assignment ? <AssignmentPendingValue className="w-28" /> : assignment.maxAttempts === 0
                        ? 'Unlimited attempts'
                        : `${assignment.maxAttempts} max attempts`}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {assignment && (
                    <AssignmentStatusAction classId={classId} assignment={assignment} onError={setActionError} />
                  )}
                  <Link
                    to={`/teacher/classrooms/${encodeURIComponent(classId)}/assignments/${encodeURIComponent(assignment?.id ?? '')}/submissions`}
                  >
                    <Button variant="outline" size="sm" className="gap-1 text-xs h-8 text-slate-700 border-slate-300 hover:bg-slate-100 hover:border-slate-400 focus-visible:ring-offset-white">
                      <Users size={13} /> Submissions
                    </Button>
                  </Link>

                  <Link
                    to={`/teacher/classrooms/${encodeURIComponent(classId)}/assignments/${encodeURIComponent(assignment?.id ?? '')}`}
                  >
                    <Button variant="outline" size="sm" className="gap-1 text-xs h-8 text-slate-700 border-slate-300 hover:bg-slate-100 hover:border-slate-400 focus-visible:ring-offset-white">
                      <Edit2 size={13} /> Edit
                    </Button>
                  </Link>

                  <button
                    type="button"
                    onClick={() => assignment && setCloneTargetAssignmentId(assignment.id)}
                    className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
                    title="Clone to another classroom"
                    aria-label="Clone assignment"
                  >
                    <Copy size={15} />
                  </button>

                  <button
                    type="button"
                    onClick={() => assignment && handleDelete(assignment.id)}
                    className="p-2 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                    title="Delete assignment"
                    aria-label="Delete assignment"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Creation Modal */}
        <AssignmentFormModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onSubmit={handleCreateAssignment}
          isLoading={createMutation.isPending}
        />

        {/* Clone Modal */}
        <CloneAssignmentModal
          key={cloneTargetAssignmentId}
          sourceClassroomId={classId}
          isOpen={Boolean(cloneTargetAssignmentId)}
          onClose={() => setCloneTargetAssignmentId(null)}
          onClone={handleClone}
          isLoading={cloneMutation.isPending}
        />
      </div>
  );
}

export const TeacherAssignmentsPage: React.FC = () => {
  const outletModel = useClassroomPrimaryOutlet();
  const { id: classId = '' } = useParams<{ id: string }>();
  if (outletModel) {
    return <TeacherAssignmentsList key={classId} classId={classId} model={outletModel} />;
  }
  return <ClassroomShell classId={classId} role="TEACHER" level="primary" section="assignments">
    {model => <TeacherAssignmentsList key={classId} classId={classId} model={model} />}
  </ClassroomShell>;
};
