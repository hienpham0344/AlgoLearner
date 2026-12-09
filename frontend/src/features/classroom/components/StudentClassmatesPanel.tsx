import { useClassroomSource } from '../context/ClassroomSourceContext';
import { useAuth } from '@/hooks/useAuth';
import { UserAvatar } from './UserAvatar';

export function StudentClassmatesPanel({ classId }: { classId: string }) {
  const source = useClassroomSource();
  const { user } = useAuth();
  const classroom = source.classroom === 'mock' ? source.mockStore?.getClassroom(classId) : undefined;
  const persona = source.mockStore?.currentPersona;
  const canView = Boolean(classroom && (source.isPreview && classroom.ownerId === persona?.id
    || source.authRole === 'STUDENT' && classroom.members.some(member => member.studentId === persona?.id && member.status === 'ACTIVE')));
  const members = canView ? classroom?.members.filter(member => member.status === 'ACTIVE') : undefined;
  return <section className="classroom-glass-card p-6">
    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
      <div><h2 className="text-base font-bold text-slate-900">Enrolled Classmates</h2><p className="text-xs text-slate-600">Peers participating in this classroom</p></div>
      {members && <span className="text-xs font-semibold px-2.5 py-1 bg-slate-100 text-slate-700 rounded-lg">{members.length} Active Students</span>}
    </div>
    {!members ? <p role="status" className="text-sm text-slate-600">Classmates are unavailable for this classroom.</p>
      : members.length === 0 ? <p className="text-sm text-slate-600">No active classmates.</p>
        : <div className="divide-y divide-slate-100">{members.map(member => <div key={member.studentId} className="py-3 flex items-center gap-3">
          <UserAvatar name={member.fullName} size="md" />
          <div><p className="text-sm font-semibold text-slate-900">{member.fullName}
            {!source.isPreview && member.studentId === (persona?.id ?? user?.id) && <span className="ml-2 text-xs font-medium text-[#d64527]">You</span>}
          </p><p className="text-xs text-slate-600">@{member.username}</p></div>
        </div>)}</div>}
  </section>;
}
