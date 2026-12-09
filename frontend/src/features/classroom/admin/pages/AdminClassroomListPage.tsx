import { useState } from 'react';
import { ClassroomLayout } from '../../components/ClassroomLayout';
import { CreateClassroomModal } from '../../components/CreateClassroomModal';
import { TransferOwnershipModal } from '../../components/TransferOwnershipModal';
import { ConfirmationModal } from '../../components/ConfirmationModal';
import { useClassroomStore } from '../../mock/useClassroomStore';
import { AdminClassroomTable, type AdminClassroomRow } from '../components/AdminClassroomTable';

export function AdminClassroomListPage() {
  const {
    classrooms, currentRole, currentPersona, teachers,
    createClassroom, archiveClassroom, restoreClassroom, transferOwnership,
  } = useClassroomStore('ADMIN');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [transferId, setTransferId] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<AdminClassroomRow | null>(null);
  const [notice, setNotice] = useState('');

  const rows = classrooms.map((classroom): AdminClassroomRow => ({
    id: classroom.id,
    name: classroom.name,
    description: classroom.description,
    classCode: classroom.classCode,
    owner: { id: classroom.ownerId, name: classroom.ownerName, email: classroom.ownerEmail },
    status: classroom.status,
    activeStudentCount: classroom.members.filter(member => member.status === 'ACTIVE').length,
  }));
  const activeClassrooms = rows.filter(row => row.status === 'ACTIVE').length;
  const transferTarget = classrooms.find(classroom => classroom.id === transferId);
  const archiveAction = archiveTarget?.status === 'ARCHIVED' ? 'Unarchive' : 'Archive';

  function confirmArchive() {
    if (!archiveTarget) return;
    if (archiveTarget.status === 'ACTIVE') {
      archiveClassroom(archiveTarget.id);
      setNotice(`Classroom archived: ${archiveTarget.name}.`);
    } else {
      restoreClassroom(archiveTarget.id);
      setNotice(`Classroom unarchived: ${archiveTarget.name}.`);
    }
    setArchiveTarget(null);
  }

  return (
    <ClassroomLayout role={currentRole} persona={currentPersona}>
      <AdminClassroomTable
        base="/admin/classrooms"
        rows={rows}
        metrics={{
          totalClassrooms: rows.length,
          activeClassrooms,
          archivedClassrooms: rows.length - activeClassrooms,
          totalActiveStudents: rows.reduce((total, row) => total + (row.activeStudentCount ?? 0), 0),
        }}
        notice={notice}
        onClearFeedback={() => setNotice('')}
        dialogOpen={isCreateOpen || Boolean(transferTarget || archiveTarget)}
        onCreateForTeacher={() => setIsCreateOpen(true)}
        onTransfer={row => setTransferId(row.id)}
        onToggleArchive={setArchiveTarget}
      />
      <CreateClassroomModal
        isOpen={isCreateOpen}
        currentRole="ADMIN"
        teachers={teachers}
        onClose={() => setIsCreateOpen(false)}
        onSubmit={input => {
          const created = createClassroom(input);
          setNotice(`Classroom created: ${created.name}.`);
        }}
      />
      {transferTarget && (
        <TransferOwnershipModal
          key={transferTarget.id}
          isOpen
          classroom={transferTarget}
          teachers={teachers}
          onClose={() => setTransferId(null)}
          onTransfer={targetTeacherId => {
            transferOwnership(transferTarget.id, targetTeacherId);
            setNotice(`Ownership transferred for ${transferTarget.name}.`);
          }}
        />
      )}
      {archiveTarget && (
        <ConfirmationModal
          isOpen
          title={archiveTarget.status === 'ARCHIVED' ? 'Restore classroom' : `${archiveAction} Classroom`}
          message={archiveTarget.status === 'ACTIVE'
            ? `Archive “${archiveTarget.name}”? The classroom will become read-only and students will be unable to join.`
            : 'This will return the classroom to active status.'}
          confirmLabel={archiveTarget.status === 'ARCHIVED' ? 'Restore classroom' : `${archiveAction} Classroom`}
          restoreClassroomName={archiveTarget.status === 'ARCHIVED' ? archiveTarget.name : undefined}
          variant={archiveTarget.status === 'ACTIVE' ? 'warning' : 'default'}
          brandConfirm={archiveTarget.status === 'ACTIVE'}
          onConfirm={confirmArchive}
          onCancel={() => setArchiveTarget(null)}
        />
      )}
    </ClassroomLayout>
  );
}
