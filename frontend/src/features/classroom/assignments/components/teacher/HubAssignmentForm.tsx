import { assignmentError } from '../../api/assignmentApi';
import { useCreateAssignment } from '../../hooks/useAssignments';
import { AssignmentFormModal } from './AssignmentFormModal';

export function HubAssignmentForm({ classroomId, classroomName, onCreated, onClose }: {
  classroomId: string;
  classroomName: string;
  onCreated: () => void;
  onClose: () => void;
}) {
  const create = useCreateAssignment(classroomId);
  return <AssignmentFormModal isOpen classroomName={classroomName} isLoading={create.isPending}
      errorMessage={create.isError ? assignmentError(create.error) : undefined}
      onClose={() => { if (!create.isPending) onClose(); }}
      onSubmit={async request => { await create.mutateAsync(request); onCreated(); }} />;
}
