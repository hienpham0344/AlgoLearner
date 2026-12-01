import React, { useEffect, useState } from 'react';
import { useParams, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ClassroomShell, useClassroomPrimaryOutlet } from '../../components/ClassroomShell';
import type { ClassroomShellModel } from '../../hooks/useClassroomShellData';
import { ClassroomStudentOverview } from '../../components/ClassroomStudentOverview';
import { StudentClassmatesPanel } from '../../components/StudentClassmatesPanel';
import { useClassroomSource } from '../../context/ClassroomSourceContext';
import { classroomHref, normalizeClassroomSearch, resolveClassroomSection, type ClassroomSection } from '../../navigation/classroomNavigation';
import { ClassroomTeacherOverview } from '../../components/ClassroomTeacherOverview';
import { ClassroomCodePanel } from '../../components/ClassroomCodePanel';
import { ClassroomMembersList } from '../../components/ClassroomMembersList';
import { ClassroomJoinRequestsPanel } from '../../components/ClassroomJoinRequestsPanel';
import { ClassroomInvitationsPanel } from '../../components/ClassroomInvitationsPanel';
import { ClassroomPeopleTabs } from '../../components/ClassroomPeopleTabs';
import { DirectAddStudentModal } from '../../components/DirectAddStudentModal';
import { InviteStudentModal } from '../../components/InviteStudentModal';
import { ConfirmationModal } from '../../components/ConfirmationModal';
import { ClassroomAnnouncementsList } from '../../components/ClassroomAnnouncementsList';
import { lessonMockStore } from '../../lessons/mock/lessonMockStore';
import { CheckCircle2, Archive, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export const TeacherClassroomDetailPage: React.FC = () => {
  const outletModel = useClassroomPrimaryOutlet();
  const { id = '' } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const preview = new URLSearchParams(location.search).get('preview') === 'student';
  const requested = resolveClassroomSection({ ...location, role: 'TEACHER' });
  const section = preview && !['overview', 'announcements', 'classmates', 'lessons', 'assignments', 'quizzes'].includes(requested) ? 'overview' : requested;
  const search = normalizeClassroomSearch({ ...location, role: 'TEACHER', section });
  const canonical = classroomHref({ role: 'TEACHER', classId: id, section, search });
  useEffect(() => {
    if (`${location.pathname}${location.search}` !== canonical) navigate(canonical, { replace: true });
  }, [canonical, location.pathname, location.search, navigate]);
  const renderBody = (model: ClassroomShellModel) => (
    preview ? <>
      {section === 'overview' && <ClassroomStudentOverview model={model} />}
      {section === 'announcements' && <ClassroomAnnouncementsList classroomId={id} isTeacherOrAdmin={false}
        announcements={model.announcements} highlightedId={new URLSearchParams(location.search).get('announcementId')} />}
      {section === 'classmates' && <StudentClassmatesPanel classId={id} />}
    </> : <TeacherClassroomContent key={id} id={id} section={section} />
  );
  if (outletModel) return renderBody(outletModel);
  return <ClassroomShell classId={id} role="TEACHER" level="primary" section={section}>
    {renderBody}
  </ClassroomShell>;
};

function TeacherClassroomContent({ id, section }: { id: string; section: ClassroomSection }) {
  const {
    getClassroom,
    currentPersona,
    students,
    updateClassroom,
    archiveClassroom,
    restoreClassroom,
    regenerateCode,
    updateJoinConfig,
    directAddMember,
    removeMember,
    approveJoinRequest,
    rejectJoinRequest,
    createInvitation,
    revokeInvitation,
    getAnnouncements,
    createAnnouncement,
    updateAnnouncement,
    deleteAnnouncement,
    togglePinAnnouncement,
  } = useClassroomSource().mockStore!;

  const classroom = id ? getClassroom(id) : undefined;

  const [searchParams, setSearchParams] = useSearchParams();
  const announcementIdParam = searchParams.get('announcementId');
  const [membersSubTab, setMembersSubTab] = useState<'ROSTER' | 'REQUESTS' | 'INVITATIONS'>('ROSTER');

  // Modals
  const [isDirectAddModalOpen, setIsDirectAddModalOpen] = useState(false);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [isArchiveConfirmOpen, setIsArchiveConfirmOpen] = useState(false);
  const [isRestoreConfirmOpen, setIsRestoreConfirmOpen] = useState(false);
  const [isRegenerateConfirmOpen, setIsRegenerateConfirmOpen] = useState(false);

  useEffect(() => {
    const action = searchParams.get('action');
    if (section !== 'members' || (action !== 'add' && action !== 'invite')) return;
    if (action === 'add') setIsDirectAddModalOpen(true);
    else setIsInviteModalOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete('action');
    setSearchParams(next, { replace: true });
  }, [searchParams, section, setSearchParams]);

  // Edit settings form
  const [editName, setEditName] = useState(classroom?.name || '');
  const [editDescription, setEditDescription] = useState(classroom?.description || '');
  const [settingsSaved, setSettingsSaved] = useState(false);

  if (!classroom) return null;

  const classroomAnnouncements = getAnnouncements(classroom.id);
  const teacherLessons = lessonMockStore.list(classroom.id, 'TEACHER', currentPersona.id, 0).items;
  const isArchived = classroom.status === 'ARCHIVED';
  const pendingRequestsCount = classroom.joinRequests.filter(
    r => r.status === 'PENDING_APPROVAL',
  ).length;
  const activeMembersCount = classroom.members.filter(m => m.status === 'ACTIVE').length;

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;
    updateClassroom(classroom.id, {
      name: editName.trim(),
      description: editDescription.trim(),
    });
    setSettingsSaved(true);
    setTimeout(() => setSettingsSaved(false), 2500);
  };

  return (
    <>
      {/* 03 / Tab Contents */}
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

      {section === 'overview' && <ClassroomTeacherOverview
        classroom={classroom}
        lessons={teacherLessons}
        lessonTotal={teacherLessons.length}
        assignmentsCount={classroom.stats?.assignmentsCount}
        quizzesCount={classroom.stats?.quizzesCount}
        announcements={classroomAnnouncements}
        announcementsCount={classroomAnnouncements.length}
        onOpenAnnouncements={announcementId => {
          setSearchParams({ tab: 'announcements', ...(announcementId ? { announcementId } : {}) });
        }}
      />}

      {section === 'members' && (
        <div className="space-y-6">
          <ClassroomPeopleTabs
            active={membersSubTab}
            onChange={setMembersSubTab}
            rosterCount={activeMembersCount}
            requestCount={pendingRequestsCount}
            invitationCount={classroom.invitations.length}
          />

          {membersSubTab === 'ROSTER' && (
            <ClassroomMembersList
              members={classroom.members}
              isOwnerOrAdmin={true}
              isArchived={isArchived}
              onRemoveMember={studentId => removeMember(classroom.id, studentId)}
              onOpenDirectAddModal={() => setIsDirectAddModalOpen(true)}
            />
          )}

          {membersSubTab === 'REQUESTS' && (
            <ClassroomJoinRequestsPanel
              requests={classroom.joinRequests}
              isOwnerOrAdmin={true}
              isArchived={isArchived}
              onApprove={requestId => approveJoinRequest(classroom.id, requestId)}
              onReject={requestId => rejectJoinRequest(classroom.id, requestId)}
            />
          )}

          {membersSubTab === 'INVITATIONS' && (
            <ClassroomInvitationsPanel
              invitations={classroom.invitations}
              isOwnerOrAdmin={true}
              isArchived={isArchived}
              onRevokeInvitation={invitationId =>
                revokeInvitation(classroom.id, invitationId)
              }
              onOpenInviteModal={() => setIsInviteModalOpen(true)}
            />
          )}
        </div>
      )}

      {section === 'settings' && (
        <div className="space-y-8">
          <form
            onSubmit={handleSaveSettings}
            className="classroom-glass-card p-6 space-y-4"
          >
            <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Classroom Information
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Update course title and syllabus description.
                </p>
              </div>
              {settingsSaved && (
                <span className="text-xs text-emerald-600 font-semibold flex items-center gap-1">
                  <CheckCircle2 size={14} /> Saved Successfully
                </span>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="teacher-edit-name" className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                Classroom Name *
              </label>
              <input
                id="teacher-edit-name"
                type="text"
                disabled={isArchived}
                required
                maxLength={150}
                value={editName}
                onChange={e => setEditName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="teacher-edit-desc" className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                Classroom Description
              </label>
              <textarea
                id="teacher-edit-desc"
                rows={4}
                disabled={isArchived}
                maxLength={2000}
                value={editDescription}
                onChange={e => setEditDescription(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-900 resize-none"
              />
            </div>

            <div className="flex justify-end pt-2">
              <Button
                type="submit"
                size="sm"
                disabled={isArchived}
                className="bg-slate-900 text-white"
              >
                Save Changes
              </Button>
            </div>
          </form>

          <ClassroomCodePanel
            classroom={classroom}
            isOwnerOrAdmin={true}
            onRegenerateCode={() => setIsRegenerateConfirmOpen(true)}
            onUpdateConfig={config => updateJoinConfig(classroom.id, config)}
          />

          <div className="bg-white rounded-2xl border border-rose-200 p-6 space-y-4">
            <h3 className="text-sm font-bold text-rose-900">
              Classroom Lifecycle Management
            </h3>

            <div className="flex items-center justify-between gap-4 py-3 border-t border-rose-100">
              <div>
                <strong className="text-xs font-bold text-slate-900 block">
                  {isArchived ? 'Restore Classroom' : 'Archive Classroom'}
                </strong>
                <span className="text-xs text-slate-500">
                  {isArchived
                    ? 'Reactivates this classroom so teachers can publish/edit lessons and students can participate again.'
                    : 'Transitions this classroom to read-only status while preserving all student submissions and grades.'}
                </span>
              </div>
              {isArchived ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsRestoreConfirmOpen(true)}
                  className="text-emerald-700 hover:bg-emerald-50 border-emerald-300 shrink-0"
                >
                  <RotateCcw size={14} className="mr-1.5" />
                  Restore Classroom
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsArchiveConfirmOpen(true)}
                  className="text-amber-700 hover:bg-amber-50 border-amber-300 shrink-0"
                >
                  <Archive size={14} className="mr-1.5" />
                  Archive Classroom
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <DirectAddStudentModal
        isOpen={isDirectAddModalOpen}
        students={students}
        onClose={() => setIsDirectAddModalOpen(false)}
        onDirectAdd={identifier => directAddMember(classroom.id, identifier)}
      />

      <InviteStudentModal
        isOpen={isInviteModalOpen}
        students={students}
        onClose={() => setIsInviteModalOpen(false)}
        onInvite={(email, expiresAt) =>
          createInvitation(classroom.id, email, expiresAt)
        }
      />

      <ConfirmationModal
        isOpen={isArchiveConfirmOpen}
        title="Archive Classroom?"
        description="Archiving sets this classroom to read-only status. All student rosters, past submissions, and gradebook evaluations remain permanently preserved."
        confirmLabel="Archive Classroom"
        variant="danger"
        onConfirm={() => {
          archiveClassroom(classroom.id);
          setIsArchiveConfirmOpen(false);
        }}
        onCancel={() => setIsArchiveConfirmOpen(false)}
      />

      <ConfirmationModal
        isOpen={isRestoreConfirmOpen}
        title="Restore Classroom?"
        description="Restoring reactivates this classroom so teachers can manage lessons and students can join or continue coursework."
        confirmLabel="Restore Classroom"
        variant="default"
        onConfirm={() => {
          restoreClassroom(classroom.id);
          setIsRestoreConfirmOpen(false);
        }}
        onCancel={() => setIsRestoreConfirmOpen(false)}
      />

      <ConfirmationModal
        isOpen={isRegenerateConfirmOpen}
        title="Regenerate Class Code?"
        description="Generating a new Class Code immediately invalidates the previous code. Existing enrolled students are not affected."
        confirmLabel="Regenerate Now"
        variant="default"
        onConfirm={() => {
          regenerateCode(classroom.id);
          setIsRegenerateConfirmOpen(false);
        }}
        onCancel={() => setIsRegenerateConfirmOpen(false)}
      />
    </>
  );
};
