import { useQuery } from '@tanstack/react-query';
import { assignmentApi } from '../api/assignmentApi';
import { assignmentKeys } from '../api/assignmentKeys';
import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { History } from 'lucide-react';
import { ClassroomShell } from '@/features/classroom/components/ClassroomShell';
import type { ClassroomShellModel } from '@/features/classroom/hooks/useClassroomShellData';
import { useClassroomSource } from '@/features/classroom/context/ClassroomSourceContext';
import { useAssignmentDetail } from '../hooks/useAssignments';
import { formatVietnamDateTime } from '../utils/timeUtils';
import { AssignmentPendingValue } from '../components/shared/AssignmentPendingValue';
import { StudentAttemptDetail } from '../components/student/StudentAttemptDetail';

export const StudentAttemptsHistoryPage: React.FC = () => {
  const { id: classId = '', assignmentId = '' } = useParams<{ id: string; assignmentId: string }>();
  const { data: assignment } = useAssignmentDetail(classId, assignmentId, { enabled: false });
  return <ClassroomShell classId={classId} role="STUDENT" level="detail" section="assignments" breadcrumbChild={assignment ? `${assignment.title} — Attempts` : 'Attempts'}>
    {model => <StudentAttemptsHistoryContent model={model} />}
  </ClassroomShell>;
};

function StudentAttemptsHistoryContent({ model }: { model: ClassroomShellModel }) {
  const source = useClassroomSource();
  const enabled = model.canAccess && source.assessmentSupported;
  const { id: classId = '', assignmentId = '' } = useParams<{ id: string; assignmentId: string }>();

  const { data: assignment } = useAssignmentDetail(classId, assignmentId, { enabled });
  const { data: attempts = [], isLoading: attemptsLoading } = useQuery({
    queryKey: assignmentKeys.ownAttempts(classId, assignmentId),
    queryFn: ({ signal }) => assignmentApi.getOwnAttempts(classId, assignmentId, signal),
    enabled: Boolean(classId && assignmentId) && enabled,
    staleTime: 15_000,
  });

  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);

  const isLoading = model.isLoading || attemptsLoading;
  const activeSelectedAttempt = attempts.find((a) => a.id === selectedAttemptId) || attempts[0];

  if (!source.assessmentSupported && !model.isLoading) return <p role="status" className="text-sm text-slate-600">Assignments are unavailable in demo mode.</p>;

  return (
    <>
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Submission History</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            View all official attempts and review evaluation feedback for {assignment ? assignment.title : <AssignmentPendingValue className="w-32" />}.
          </p>
        </div>

        {isLoading ? (
          <div className="space-y-6" aria-busy="true">
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {[0, 1].map(row => <button key={row} disabled type="button" className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 shrink-0 ${row === 0 ? 'border-slate-900 bg-slate-900 text-white shadow-xs' : 'border-slate-200 bg-white text-slate-700'}`}>
                <span>Attempt #<AssignmentPendingValue className="w-3" /></span><span className="opacity-70 text-[10px]"><AssignmentPendingValue className="w-28" /></span>
              </button>)}
            </div>
            <StudentAttemptDetail />
          </div>
        ) : attempts.length === 0 ? (
          <div className="p-12 rounded-3xl border border-dashed border-slate-300 bg-white text-center space-y-2">
            <History size={24} className="text-slate-400 mx-auto" />
            <h3 className="text-sm font-bold text-slate-900">No official submissions yet</h3>
            <p className="text-xs text-slate-500">You have not submitted any official attempts for this assignment.</p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Attempts Selector Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {attempts.map((att) => {
                const isSelected = activeSelectedAttempt?.id === att.id;

                return (
                  <button
                    key={att.id}
                    type="button"
                    onClick={() => setSelectedAttemptId(att.id)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 shrink-0 ${
                      isSelected
                        ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span>Attempt #{att.attemptNumber}</span>
                    <span className="opacity-70 text-[10px]">
                      {formatVietnamDateTime(att.submittedAt)}
                    </span>
                    {att.finalScore !== null && att.finalScore !== undefined && (
                      <span className="px-1.5 py-0.2 rounded bg-white/20 text-white text-[10px]">
                        {att.finalScore} pts
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Selected Attempt Details */}
            {activeSelectedAttempt && (
              <StudentAttemptDetail
                attempt={activeSelectedAttempt}
                questions={assignment?.questions}
              />
            )}
          </div>
        )}
      </div>
    </>
  );
}
