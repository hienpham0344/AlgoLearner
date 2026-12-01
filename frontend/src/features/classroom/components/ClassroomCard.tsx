import React from 'react';
import type { Classroom, DemoRole, DemoPersona } from '../types';
import { getClassroomLessonSummary } from '../lessons/mock/lessonMockStore';
import { ClassroomCardView } from './ClassroomCardView';

interface ClassroomCardProps {
  classroom: Classroom;
  currentRole: DemoRole;
  currentPersona: DemoPersona;
  onArchive?: (id: string) => void;
  onLeave?: (id: string) => void;
  onTransfer?: (id: string) => void;
}

/** Prototype adapter; real API lists use ClassroomCardView directly. */
export const ClassroomCard: React.FC<ClassroomCardProps> = ({ classroom, currentRole, currentPersona, onArchive, onLeave, onTransfer }) => (
  <ClassroomCardView
    classroom={classroom}
    destinationUrl={`/${currentRole.toLowerCase()}/classrooms/${encodeURIComponent(classroom.id)}`}
    showClassCode={currentRole !== 'STUDENT'}
    isEnrolled={currentRole === 'STUDENT' && classroom.members.some(member => member.studentId === currentPersona.id && member.status === 'ACTIVE')}
    isPendingApproval={currentRole === 'STUDENT' && classroom.joinRequests.some(request => request.studentId === currentPersona.id && request.status === 'PENDING_APPROVAL')}
    ownerName={classroom.ownerName}
    activeMembersCount={classroom.members.filter(member => member.status === 'ACTIVE').length}
    lessonSummary={getClassroomLessonSummary(classroom.id, currentRole === 'ADMIN' ? 'TEACHER' : currentRole, currentPersona.id)}
    onArchive={(classroom.ownerId === currentPersona.id || currentRole === 'ADMIN') && onArchive ? () => onArchive(classroom.id) : undefined}
    onLeave={onLeave ? () => onLeave(classroom.id) : undefined}
    onTransfer={currentRole === 'ADMIN' && onTransfer ? () => onTransfer(classroom.id) : undefined}
  />
);
