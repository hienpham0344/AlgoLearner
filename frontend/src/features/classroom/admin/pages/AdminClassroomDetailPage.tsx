import { useEffect } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { AdminClassAnalyticsPanel } from '@/features/admin/components/AdminClassAnalyticsPanel';
import { AdminClassroomInspectPanel } from '@/features/admin/components/AdminClassroomInspectPanel';
import { AdminStatusPill } from '@/features/admin/components/AdminEditorialPrimitives';
import { formatVnDateOnly } from '@/features/admin/utils/adminFormatters';
import { RecentClassroomAuditTrail } from '../../components/ClassroomHeader';
import { ClassroomPolicyOverview } from '../../components/ClassroomPolicyOverview';
import { ClassroomShell, useClassroomPrimaryOutlet } from '../../components/ClassroomShell';
import { UserAvatar } from '../../components/UserAvatar';
import { useClassroomSource } from '../../context/ClassroomSourceContext';
import { classroomHref, normalizeClassroomSearch, resolveClassroomSection, type ClassroomSection } from '../../navigation/classroomNavigation';

export function AdminClassroomDetailPage() {
  const outletModel = useClassroomPrimaryOutlet();
  const { id = '' } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const section = resolveClassroomSection({ ...location, role: 'ADMIN' });
  const search = normalizeClassroomSearch({ ...location, role: 'ADMIN', section });
  const canonical = classroomHref({ role: 'ADMIN', classId: id, section, search });
  useEffect(() => {
    if (`${location.pathname}${location.search}` !== canonical) navigate(canonical + location.hash, { replace: true });
  }, [canonical, location.pathname, location.search, location.hash, navigate]);
  if (outletModel) {
    if (outletModel.isLoading) return <p role="status" className="text-sm text-slate-600">Loading classroom…</p>;
    return <AdminClassroomContent key={id} id={id} section={section} />;
  }
  return <ClassroomShell classId={id} role="ADMIN" level="primary" section={section}>
    <AdminClassroomContent key={id} id={id} section={section} />
  </ClassroomShell>;
}

function AdminClassroomContent({ id, section }: { id: string; section: ClassroomSection }) {
  const classroom = useClassroomSource().mockStore?.getClassroom(id);
  if (!classroom) return null;

  if (section === 'inspect') return <AdminClassroomInspectPanel mode="demo" classroomId={classroom.id}
    classroomStatus={classroom.status} classroomName={classroom.name} />;

  if (section === 'analytics') return <AdminClassAnalyticsPanel classroomId={classroom.id}
    classroomName={classroom.name} classroomCode={classroom.classCode} teacherName={classroom.ownerName}
    studentCount={classroom.members.filter(member => member.status === 'ACTIVE').length} />;

  if (section === 'members') return (
    <section className="admin-card space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="admin-card-title">Members Audit</h2>
          <p className="text-sm text-slate-700">Active and historical enrollment records</p>
        </div>
        <AdminStatusPill tone="neutral">{classroom.members.length} records</AdminStatusPill>
      </div>
      {classroom.members.length === 0 ? <p className="text-sm text-slate-700">No enrollment records.</p>
        : <ul className="divide-y divide-slate-200">
          {classroom.members.map(member => <li key={member.studentId} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <UserAvatar name={member.fullName} size="md" presence={member.status === 'ACTIVE' ? 'ACTIVE' : 'OFFLINE'} />
              <div className="min-w-0 break-words">
                <strong className="block text-sm">{member.fullName}</strong>
                <span className="text-xs text-slate-700">{member.email}</span>
              </div>
            </div>
            <div className="space-y-1 text-xs text-slate-700">
              <AdminStatusPill tone={member.status === 'ACTIVE' ? 'sage' : 'neutral'}>{member.status}</AdminStatusPill>
              <p>Joined {formatVnDateOnly(member.joinedAt)}</p>
              {member.endedAt && <p>Ended {formatVnDateOnly(member.endedAt)}</p>}
            </div>
          </li>)}
        </ul>}
    </section>
  );

  const canHardDelete = classroom.members.length === 0;
  const auditEntries = [
    { id: 'rejudge', action: 'Assignment rejudge requested', actor: 'Demo Admin', createdAt: classroom.updatedAt, reason: 'Review Graph Traversal Lab scoring' },
    { id: 'status', action: classroom.status === 'ARCHIVED' ? 'Classroom archived' : 'Classroom restored', actor: 'Demo Admin', createdAt: classroom.updatedAt, reason: 'Classroom lifecycle review' },
    { id: 'created', action: 'Classroom created', actor: classroom.ownerName, createdAt: classroom.createdAt, reason: '' },
  ].map(entry => ({ ...entry, outcome: 'SUCCESS' as const, target: classroom.name }));
  return <div className="space-y-4">
    <ClassroomPolicyOverview historicalMemberCount={classroom.members.length} canHardDelete={canHardDelete} />
    <section className={`rounded-lg border p-4 text-sm ${canHardDelete ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
      <h2 className="font-bold">Delete eligibility</h2>
      <p>{canHardDelete ? 'This demo classroom has no retained student records and can be permanently deleted.'
        : 'This classroom has retained student records. Archive it to preserve enrollment history.'}</p>
    </section>
    <RecentClassroomAuditTrail entries={auditEntries} href="/admin/audit-logs" demo />
  </div>;
}
