import React, { useState } from 'react';
import { Link, useParams, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ClassroomShell, useClassroomPrimaryOutlet } from '../../components/ClassroomShell';
import { useClassroomSource } from '../../context/ClassroomSourceContext';
import { classroomHref, normalizeClassroomSearch, resolveClassroomSection, type ClassroomSection } from '../../navigation/classroomNavigation';
import { ClassroomPolicyOverview } from '../../components/ClassroomPolicyOverview';
import { ClassroomAccessSummary } from '../../components/ClassroomAccessSummary';
import { UserAvatar } from '../../components/UserAvatar';
import { TransferOwnershipModal } from '../../components/TransferOwnershipModal';
import { ClassroomAnnouncementsList } from '../../components/ClassroomAnnouncementsList';
import { AdminClassAnalyticsPanel } from '../../../admin/components/AdminClassAnalyticsPanel';
import { Calendar, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export const AdminClassroomDetailPage: React.FC = () => {
  const outletModel = useClassroomPrimaryOutlet();
  const { id = '' } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const requested = resolveClassroomSection({ ...location, role: 'ADMIN' });
  const section = ['overview', 'announcements', 'members', 'security', 'analytics'].includes(requested) ? requested : 'overview';
  const search = normalizeClassroomSearch({ ...location, role: 'ADMIN', section });
  const canonical = classroomHref({ role: 'ADMIN', classId: id, section, search });
  React.useEffect(() => {
    if (`${location.pathname}${location.search}` !== canonical) navigate(canonical, { replace: true });
  }, [canonical, location.pathname, location.search, navigate]);
  if (outletModel) {
    if (outletModel.isLoading) {
      return <p role="status" className="text-sm text-slate-600">Loading classroom…</p>;
    }
    return <AdminClassroomContent key={id} id={id} section={section} />;
  }
  return <ClassroomShell classId={id} role="ADMIN" level="primary" section={section}>
    <AdminClassroomContent key={id} id={id} section={section} />
  </ClassroomShell>;
};

function AdminClassroomContent({ id, section }: { id: string; section: ClassroomSection }) {
  const {
    teachers,
    getClassroom,
    transferOwnership,
    getAnnouncements,
    createAnnouncement,
    updateAnnouncement,
    deleteAnnouncement,
    togglePinAnnouncement,
  } = useClassroomSource().mockStore!;

  const [searchParams] = useSearchParams();
  const announcementIdParam = searchParams.get('announcementId');
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);

  const classroom = id ? getClassroom(id) : undefined;

  if (!classroom) return null;

  const classroomAnnouncements = getAnnouncements(classroom.id);
  const canHardDelete = classroom.members.length === 0;

  return (
    <>
      {/* 04 / Tab Panels */}
      {section === 'announcements' && (
        <ClassroomAnnouncementsList
          classroomId={classroom.id}
          isTeacherOrAdmin={true}
          announcements={classroomAnnouncements}
          highlightedId={announcementIdParam}
          onCreate={data => createAnnouncement({ classroomId: classroom.id, ...data })}
          onUpdate={(annId, data) => updateAnnouncement(annId, data)}
          onDelete={annId => deleteAnnouncement(annId)}
          onTogglePin={annId => togglePinAnnouncement(annId)}
        />
      )}

      {section === 'overview' && (
        <div className="space-y-6">
          <ClassroomPolicyOverview historicalMemberCount={classroom.members.length} canHardDelete={canHardDelete} />
          <Link className="text-sm font-semibold text-slate-900 underline" to={classroomHref({ role: 'ADMIN', classId: id, section: 'announcements' })}>
            Announcements ({classroomAnnouncements.length})
          </Link>
        </div>
      )}

      {section === 'members' && (
        <div className="classroom-glass-card p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Membership Audit</h2>
              <p className="text-xs text-slate-500">
                Active and historical enrollment records for this classroom
              </p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 bg-slate-100 text-slate-700 rounded-lg">
              {classroom.members.length} Total Records
            </span>
          </div>

          {classroom.members.length === 0 ? (
            <div className="text-center py-10 text-slate-400 text-xs">
              No students have enrolled in this classroom yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {classroom.members.map(m => (
                <div
                  key={m.studentId}
                  className="py-3 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3">
                    <UserAvatar
                      name={m.fullName}
                      size="md"
                      presence={m.status === 'ACTIVE' ? 'ACTIVE' : 'OFFLINE'}
                    />
                    <div>
                      <span className="text-sm font-semibold text-slate-900 block">
                        {m.fullName}
                      </span>
                      <span className="text-xs text-slate-400">{m.email}</span>
                    </div>
                  </div>

                  <div className="text-right text-xs text-slate-500">
                    <span className="flex items-center gap-1 justify-end font-medium">
                      <Calendar size={12} className="text-slate-400" />
                      Joined {new Date(m.joinedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' })}
                    </span>
                    {m.endedAt && (
                      <span className="text-rose-600 block text-[11px] font-medium">
                        Left on {new Date(m.endedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' })}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {section === 'security' && <div className="space-y-6">
        <ClassroomAccessSummary classroom={classroom} />
        <Button variant="outline" size="sm" onClick={() => setIsTransferModalOpen(true)}>
          <Share2 size={14} className="mr-1.5" aria-hidden="true" />Transfer Owner
        </Button>
      </div>}

      {section === 'analytics' && (
        <AdminClassAnalyticsPanel
          classroomId={classroom.id}
          classroomName={classroom.name}
          classroomCode={classroom.classCode}
          teacherName={classroom.ownerName}
          studentCount={classroom.members.filter(m => m.status === 'ACTIVE').length}
        />
      )}

      {/* Transfer Ownership Modal */}
      <TransferOwnershipModal
        isOpen={isTransferModalOpen}
        classroom={classroom}
        teachers={teachers}
        onClose={() => setIsTransferModalOpen(false)}
        onTransfer={targetTeacherId => {
          transferOwnership(classroom.id, targetTeacherId);
          setIsTransferModalOpen(false);
        }}
      />

    </>
  );
}
