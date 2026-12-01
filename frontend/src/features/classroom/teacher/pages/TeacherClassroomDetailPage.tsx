import React, { useState } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { ClassroomLayout } from '../../components/ClassroomLayout';
import { ClassroomTeacherOverview } from '../../components/ClassroomTeacherOverview';
import { ClassroomSummaryCard } from '../../components/ClassroomSummaryCard';
import { ClassroomCodePanel } from '../../components/ClassroomCodePanel';
import { ClassroomMembersList } from '../../components/ClassroomMembersList';
import { ClassroomJoinRequestsPanel } from '../../components/ClassroomJoinRequestsPanel';
import { ClassroomInvitationsPanel } from '../../components/ClassroomInvitationsPanel';
import { ClassroomPeopleTabs } from '../../components/ClassroomPeopleTabs';
import { DirectAddStudentModal } from '../../components/DirectAddStudentModal';
import { InviteStudentModal } from '../../components/InviteStudentModal';
import { ConfirmationModal } from '../../components/ConfirmationModal';
import { ClassroomAnnouncementsList } from '../../components/ClassroomAnnouncementsList';
import { useClassroomStore } from '../../mock/useClassroomStore';
import { getLessonCountForClassroom, lessonMockStore } from '../../lessons/mock/lessonMockStore';
import {
  Users,
  KeyRound,
  BookOpen,
  BookOpenText,
  Settings,
  FileCode,
  CheckCircle2,
  Plus,
  Archive,
  RotateCcw,
  ShieldAlert,
  Bell,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';

export const TeacherClassroomDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();

  const {
    getClassroom,
    currentRole,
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
  } = useClassroomStore('TEACHER');

  const classroom = id ? getClassroom(id) : undefined;

  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab')?.toUpperCase();
  const announcementIdParam = searchParams.get('announcementId');

  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'ANNOUNCEMENTS' | 'MEMBERS' | 'CODE' | 'SETTINGS'>(() => {
    if (tabParam === 'ANNOUNCEMENTS' || announcementIdParam) return 'ANNOUNCEMENTS';
    if (tabParam === 'MEMBERS') return 'MEMBERS';
    if (tabParam === 'CODE') return 'CODE';
    if (tabParam === 'SETTINGS') return 'SETTINGS';
    return 'OVERVIEW';
  });

  React.useEffect(() => {
    if (tabParam === 'ANNOUNCEMENTS' || announcementIdParam) {
      setActiveTab('ANNOUNCEMENTS');
    }
  }, [tabParam, announcementIdParam]);
  const [membersSubTab, setMembersSubTab] = useState<'ROSTER' | 'REQUESTS' | 'INVITATIONS'>('ROSTER');

  // Modals
  const [isDirectAddModalOpen, setIsDirectAddModalOpen] = useState(false);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [isArchiveConfirmOpen, setIsArchiveConfirmOpen] = useState(false);
  const [isRestoreConfirmOpen, setIsRestoreConfirmOpen] = useState(false);
  const [isRegenerateConfirmOpen, setIsRegenerateConfirmOpen] = useState(false);

  // Edit settings form
  const [editName, setEditName] = useState(classroom?.name || '');
  const [editDescription, setEditDescription] = useState(classroom?.description || '');
  const [settingsSaved, setSettingsSaved] = useState(false);

  if (!classroom) {
    return (
      <ClassroomLayout breadcrumbChild="Not Found" role={currentRole} persona={currentPersona}>
        <div className="classroom-empty-state">
          <h2 className="text-xl font-bold text-slate-900 mb-2">Classroom Not Found</h2>
          <p className="text-sm text-slate-500 mb-6">
            The requested classroom does not exist or may have been removed.
          </p>
          <Link to="/teacher/classrooms">
            <Button size="sm">Back to My Classrooms</Button>
          </Link>
        </div>
      </ClassroomLayout>
    );
  }

  // Permission Check: Teacher must own the classroom (BR-CLS-001 & BR-CLS-013)
  const isOwner = classroom.ownerId === currentPersona.id;
  if (!isOwner) {
    return (
      <ClassroomLayout breadcrumbChild="Access Restricted" role={currentRole} persona={currentPersona}>
        <div className="classroom-empty-state">
          <div className="classroom-empty-icon bg-rose-50 text-rose-600">
            <ShieldAlert size={24} />
          </div>
          <h2 className="text-xl font-bold text-slate-900 mb-2">Access Restricted</h2>
          <p className="text-sm text-slate-500 max-w-md mb-6">
            Teacher accounts can only access and manage classrooms they own. This classroom belongs to {classroom.ownerName}.
          </p>
          <Link to="/teacher/classrooms">
            <Button size="sm">Return to My Classrooms</Button>
          </Link>
        </div>
      </ClassroomLayout>
    );
  }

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
    <ClassroomLayout breadcrumbChild={classroom.name} role={currentRole} persona={currentPersona}>
      {/* 01 / Prominent Classroom Summary Card */}
      <ClassroomSummaryCard
        classroom={classroom}
        currentRole="TEACHER"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {classroom.status === 'ACTIVE' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsDirectAddModalOpen(true)}
                className="text-xs font-semibold rounded-xl text-slate-700 hover:bg-slate-100"
              >
                <Plus size={14} className="mr-1.5 shrink-0" />
                Add Student
              </Button>
            )}

            {classroom.status === 'ACTIVE' ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsArchiveConfirmOpen(true)}
                className="text-xs font-semibold rounded-xl text-slate-600 hover:text-slate-900"
              >
                <Archive size={14} className="mr-1.5 shrink-0" />
                Archive
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsRestoreConfirmOpen(true)}
                className="text-xs font-semibold rounded-xl text-emerald-700 hover:text-emerald-900"
              >
                <RotateCcw size={14} className="mr-1.5 shrink-0" />
                Restore
              </Button>
            )}
          </div>
        }
      />

      {/* 02 / Subnavigation Tabs */}
      <nav className="classroom-subnav" role="tablist" aria-label="Classroom sections">
        <button
          type="button"
          className="classroom-subnav-link"
          data-active={activeTab === 'OVERVIEW'}
          onClick={() => {
            setActiveTab('OVERVIEW');
            setSearchParams({});
          }}
          role="tab"
          aria-selected={activeTab === 'OVERVIEW'}
        >
          <BookOpen size={16} aria-hidden="true" />
          <span>Overview & Modules</span>
        </button>

        <Link
          to={`/teacher/classrooms/${encodeURIComponent(classroom.id)}/lessons`}
          className="classroom-subnav-link"
          role="tab"
        >
          <BookOpenText size={16} aria-hidden="true" />
          <span>Class lessons</span>
          <span className="classroom-subnav-badge">
            {getLessonCountForClassroom(classroom.id, 'TEACHER')}
          </span>
        </Link>

        <Link
          to={`/teacher/classrooms/${encodeURIComponent(classroom.id)}/assignments`}
          className="classroom-subnav-link"
          role="tab"
        >
          <FileCode size={16} aria-hidden="true" />
          <span>Class assignments</span>
        </Link>

        <Link
          to={`/teacher/classrooms/${encodeURIComponent(classroom.id)}/quizzes`}
          className="classroom-subnav-link"
          role="tab"
        >
          <BookOpen size={16} aria-hidden="true" />
          <span>Class quizzes</span>
        </Link>

        <Link
          to={`/teacher/classrooms/${encodeURIComponent(classroom.id)}/practice`}
          className="classroom-subnav-link"
          role="tab"
        >
          <FileCode size={16} aria-hidden="true" />
          <span>Class practice</span>
        </Link>

        <button
          type="button"
          className="classroom-subnav-link"
          data-active={activeTab === 'ANNOUNCEMENTS'}
          onClick={() => {
            setActiveTab('ANNOUNCEMENTS');
            setSearchParams({ tab: 'announcements' });
          }}
          role="tab"
          aria-selected={activeTab === 'ANNOUNCEMENTS'}
        >
          <Bell size={16} aria-hidden="true" />
          <span>Announcements</span>
          <span className="classroom-subnav-badge">{classroomAnnouncements.length}</span>
        </button>

        <button
          type="button"
          className="classroom-subnav-link"
          data-active={activeTab === 'MEMBERS'}
          onClick={() => setActiveTab('MEMBERS')}
          role="tab"
          aria-selected={activeTab === 'MEMBERS'}
        >
          <Users size={16} aria-hidden="true" />
          <span>Members & Access</span>
          <span className="classroom-subnav-badge">{activeMembersCount}</span>
          {pendingRequestsCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-white">
              {pendingRequestsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          className="classroom-subnav-link"
          data-active={activeTab === 'CODE'}
          onClick={() => setActiveTab('CODE')}
          role="tab"
          aria-selected={activeTab === 'CODE'}
        >
          <KeyRound size={16} aria-hidden="true" />
          <span>Class Code & Security</span>
        </button>

        <button
          type="button"
          className="classroom-subnav-link"
          data-active={activeTab === 'SETTINGS'}
          onClick={() => setActiveTab('SETTINGS')}
          role="tab"
          aria-selected={activeTab === 'SETTINGS'}
        >
          <Settings size={16} aria-hidden="true" />
          <span>Settings</span>
        </button>
      </nav>

      {/* 03 / Tab Contents */}
      {activeTab === 'ANNOUNCEMENTS' && (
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

      {activeTab === 'OVERVIEW' && <ClassroomTeacherOverview
        classroom={classroom}
        lessons={teacherLessons}
        lessonTotal={teacherLessons.length}
        assignmentsCount={classroom.stats?.assignmentsCount}
        quizzesCount={classroom.stats?.quizzesCount}
        announcements={classroomAnnouncements}
        announcementsCount={classroomAnnouncements.length}
        onOpenAnnouncements={announcementId => {
          setActiveTab('ANNOUNCEMENTS');
          setSearchParams({ tab: 'announcements', ...(announcementId ? { announcementId } : {}) });
        }}
      />}

      {activeTab === 'MEMBERS' && (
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

      {activeTab === 'CODE' && (
        <ClassroomCodePanel
          classroom={classroom}
          isOwnerOrAdmin={true}
          onRegenerateCode={() => setIsRegenerateConfirmOpen(true)}
          onUpdateConfig={config => updateJoinConfig(classroom.id, config)}
        />
      )}

      {activeTab === 'SETTINGS' && (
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
    </ClassroomLayout>
  );
};
