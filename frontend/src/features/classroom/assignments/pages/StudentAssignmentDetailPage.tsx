import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { ClassroomShell } from '@/features/classroom/components/ClassroomShell';
import type { ClassroomShellModel } from '@/features/classroom/hooks/useClassroomShellData';
import { useClassroomSource } from '@/features/classroom/context/ClassroomSourceContext';
import { useAssignmentDetail } from '../hooks/useAssignments';
import { useActiveAttempt, useStartAttempt } from '../hooks/useStudentAttempt';
import { StudentAssignmentBriefing } from '../components/student/StudentAssignmentBriefing';
import { assignmentError } from '../api/assignmentApi';

export const StudentAssignmentDetailPage: React.FC = () => {
  const { id: classId = '', assignmentId = '' } = useParams<{ id: string; assignmentId: string }>();
  const { data: assignment } = useAssignmentDetail(classId, assignmentId, { enabled: false });
  return <ClassroomShell classId={classId} role="STUDENT" level="detail" section="assignments" breadcrumbChild={assignment?.title ?? 'Assignment'}>
    {model => <StudentAssignmentDetailContent model={model} />}
  </ClassroomShell>;
};

function StudentAssignmentDetailContent({ model }: { model: ClassroomShellModel }) {
  const source = useClassroomSource();
  const enabled = model.canAccess && source.assessmentSupported;
  const { id: classId = '', assignmentId = '' } = useParams<{ id: string; assignmentId: string }>();
  const navigate = useNavigate();

  const { data: assignment, isLoading: detailLoading, error } = useAssignmentDetail(classId, assignmentId, { enabled });
  const { data: activeAttempt } = useActiveAttempt(classId, assignmentId, enabled);

  const startMutation = useStartAttempt(classId, assignmentId);
  const [startError, setStartError] = useState<string | null>(null);

  const handleStartAttempt = async () => {
    setStartError(null);
    try {
      await startMutation.mutateAsync();
      navigate(`/student/classrooms/${encodeURIComponent(classId)}/assignments/${encodeURIComponent(assignmentId)}/workspace`);
    } catch (err) {
      setStartError(assignmentError(err));
    }
  };

  const isLoading = model.isLoading || detailLoading;
  if (!source.assessmentSupported && !model.isLoading) return <p role="status" className="text-sm text-slate-600">Assignments are unavailable in demo mode.</p>;

  if (error || (!isLoading && !assignment)) {
    return (
      <>
        <div role="alert" className="p-12 text-center text-rose-600 text-xs">
          Failed to load assignment. {error ? assignmentError(error) : ''}
        </div>
      </>
    );
  }

  return (
    <>
      <div className="space-y-4">
        {startError && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-xl flex items-center gap-2 max-w-4xl mx-auto">
            <AlertCircle size={16} className="shrink-0 text-rose-600" />
            <span>{startError}</span>
          </div>
        )}

        <StudentAssignmentBriefing
          assignment={assignment}
          activeAttempt={activeAttempt}
          onStart={handleStartAttempt}
          isStarting={startMutation.isPending}
        />
      </div>
    </>
  );
}
