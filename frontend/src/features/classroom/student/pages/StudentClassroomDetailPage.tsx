import React from 'react';
import { useParams, useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ClassroomShell, useClassroomPrimaryOutlet } from '../../components/ClassroomShell';
import type { ClassroomShellModel } from '../../hooks/useClassroomShellData';
import { ClassroomStudentOverview } from '../../components/ClassroomStudentOverview';
import { StudentClassmatesPanel } from '../../components/StudentClassmatesPanel';
import { ClassroomAnnouncementsList } from '../../components/ClassroomAnnouncementsList';
import { useClassroomSource } from '../../context/ClassroomSourceContext';
import { classroomHref, normalizeClassroomSearch, resolveClassroomSection } from '../../navigation/classroomNavigation';

export const StudentClassroomDetailPage: React.FC = () => {
  const outletModel = useClassroomPrimaryOutlet();
  const { id = '' } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const requested = resolveClassroomSection({ ...location, role: 'STUDENT' });
  const section = ['overview', 'announcements', 'classmates', 'lessons', 'assignments', 'quizzes'].includes(requested) ? requested : 'overview';
  const search = normalizeClassroomSearch({ ...location, role: 'STUDENT', section });
  const canonical = classroomHref({ role: 'STUDENT', classId: id, section, search });
  React.useEffect(() => {
    if (`${location.pathname}${location.search}` !== canonical) navigate(canonical, { replace: true });
  }, [canonical, location.pathname, location.search, navigate]);
  const renderBody = (model: ClassroomShellModel) => (
    <>
      <StudentAnnouncementNotification classId={id} />
      {section === 'overview' && <ClassroomStudentOverview model={model} />}
      {section === 'announcements' && <ClassroomAnnouncementsList classroomId={id} isTeacherOrAdmin={false}
        announcements={model.announcements} highlightedId={new URLSearchParams(location.search).get('announcementId')} />}
      {section === 'classmates' && <StudentClassmatesPanel classId={id} />}
    </>
  );
  if (outletModel) return renderBody(outletModel);
  return <ClassroomShell classId={id} role="STUDENT" level="primary" section={section}>
    {renderBody}
  </ClassroomShell>;
};

function StudentAnnouncementNotification({ classId }: { classId: string }) {
  const { currentPersona, getStudentNotifications, markNotificationRead } = useClassroomSource().mockStore!;
  const [, setSearchParams] = useSearchParams();
  const unreadAnnouncementNotif = getStudentNotifications(currentPersona.id).find(n => n.classroomId === classId && !n.isRead);
  return <>
      {/* In-App Announcement Notification Alert Banner (FR-ANN-003 & BR-ANN-002) */}
      {unreadAnnouncementNotif && (
        <aside
          aria-label="New Course Announcement Alert"
          className="mb-5 p-4 rounded-xl bg-blue-50/90 border border-blue-200/90 text-blue-900 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in"
        >
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Bell size={16} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-blue-900 uppercase tracking-wider">
                  New Course Announcement
                </span>
                <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse" />
              </div>
              <p className="text-xs text-blue-800 font-medium mt-0.5">
                {unreadAnnouncementNotif.message}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-center">
            <Button
              size="sm"
              onClick={() => {
                markNotificationRead(unreadAnnouncementNotif.id);
                setSearchParams({ tab: 'announcements', announcementId: unreadAnnouncementNotif.announcementId });
              }}
              className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl h-8 px-3"
            >
              View Announcement →
            </Button>
            <button
              type="button"
              onClick={() => markNotificationRead(unreadAnnouncementNotif.id)}
              className="text-xs font-medium text-blue-600 hover:text-blue-900 px-2 py-1"
            >
              Dismiss
            </button>
          </div>
        </aside>
      )}

  </>;
}
