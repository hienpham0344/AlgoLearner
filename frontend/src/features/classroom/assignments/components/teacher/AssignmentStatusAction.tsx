import { useState } from 'react';
import { Lock, Send } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { StatusChangeConfirm } from '@/features/classroom/components/StatusChangeConfirm';
import { assignmentError } from '../../api/assignmentApi';
import { useCloseAssignment, usePublishAssignment } from '../../hooks/useAssignments';
import type { AssignmentSummaryView } from '../../types';

interface AssignmentStatusActionProps {
  classId: string;
  assignment: AssignmentSummaryView;
  onError: (message: string | null) => void;
}

export function AssignmentStatusAction({ classId, assignment, onError }: AssignmentStatusActionProps) {
  const publishMutation = usePublishAssignment(classId, assignment.id);
  const closeMutation = useCloseAssignment(classId, assignment.id);
  const isDraft = assignment.status === 'DRAFT';
  const isClosed = assignment.status === 'CLOSED';
  const isPending = publishMutation.isPending || closeMutation.isPending;
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = isClosed ? 'Reopen' : isDraft ? 'Publish' : 'Close';

  const handleStatusChange = async () => {
    if (isPending) return;
    setError(null);
    onError(null);
    try {
      if (isDraft || isClosed) {
        await publishMutation.mutateAsync();
      } else {
        await closeMutation.mutateAsync();
      }
      setConfirming(false);
    } catch (error) {
      setError(assignmentError(error));
    }
  };

  return (
    <><Button
      size="sm"
      variant="outline"
      onClick={() => { onError(null); setError(null); setConfirming(true); }}
      isLoading={isPending}
      leftIcon={isDraft || isClosed ? <Send size={13} aria-hidden="true" /> : <Lock size={13} aria-hidden="true" />}
      aria-label={`${label} assignment ${assignment.title}`}
      className="gap-1 text-xs h-8 text-slate-700 border-slate-300 hover:bg-slate-100 hover:border-slate-400 focus-visible:ring-offset-white"
    >
      {label}
    </Button>
    {confirming && <StatusChangeConfirm title={`${label} assignment?`}
      message={`“${assignment.title}”: ${isDraft || isClosed
        ? 'Students can start attempts and submit according to the configured schedule, deadline and attempt limits. Existing work and grades are preserved.'
        : 'Students will no longer be able to start new attempts or submit. Existing work and grades are preserved.'}`}
      pending={isPending} error={error} onConfirm={() => void handleStatusChange()} onCancel={() => setConfirming(false)} />}</>
  );
}
