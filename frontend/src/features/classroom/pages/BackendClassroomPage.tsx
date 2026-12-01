import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { ClassroomLayout } from '../components/ClassroomLayout';
import { BackendClassroomListView } from '../components/BackendClassroomListView';
import { ClassroomSummaryCard } from '../components/ClassroomSummaryCard';
import { ClassroomCodePanel } from '../components/ClassroomCodePanel';
import { BackendClassroomPeoplePanel } from '../components/BackendClassroomPeoplePanel';
import { ConfirmationModal } from '../components/ConfirmationModal';
import { Button } from '@/components/ui/Button';
import { ClassroomActivityListSkeleton, ClassroomModuleSkeleton, ClassroomPendingText } from '../components/ClassroomContentSkeletons';
import { classroomApi, classroomError, classroomKeys } from '../api/classroomApi';
import { announcementError } from '../api/announcementApi';
import {
  useAnnouncementDetailQuery,
  useAnnouncementsQuery,
  useCreateAnnouncementMutation,
  useDeleteAnnouncementMutation,
  useTogglePinAnnouncementMutation,
  useUpdateAnnouncementMutation,
} from '../hooks/useAnnouncements';
import { lessonApi, lessonKeys } from '../lessons/api/lessonApi';
import { assignmentApi } from '../assignments/api/assignmentApi';
import { assignmentKeys } from '../assignments/api/assignmentKeys';
import { quizApi } from '../quizzes/api/quizApi';
import { quizKeys } from '../quizzes/api/quizKeys';
import { teacherPracticeApi } from '../practice/api/teacherPracticeApi';
import { teacherPracticeKeys } from '../practice/api/teacherPracticeKeys';
import { AvailabilityBadge } from '../components/AvailabilityBadge';
import { ClassroomAnnouncementsList } from '../components/ClassroomAnnouncementsList';
import { ClassroomAnnouncementPreview } from '../components/ClassroomAnnouncementPreview';
import { ClassroomPolicyOverview } from '../components/ClassroomPolicyOverview';
import { ClassroomTeacherOverview } from '../components/ClassroomTeacherOverview';
import { ClassroomAccessSummary } from '../components/ClassroomAccessSummary';
import type { DemoPersona, DemoRole } from '../types';
import {
  Bell,
  BookOpen,
  BookOpenText,
  ClipboardCheck,
  Code2,
  FileCode2,
  Users,
  Settings,
  KeyRound,
  Archive,
  LogOut,
  Plus,
  Share2,
  Trash2,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ShieldAlert,
} from 'lucide-react';

const field = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900';
const button = 'rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';

export function BackendClassroomPage({ role }: { role: DemoRole }) {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab')?.toUpperCase();
  const announcementIdParam = searchParams.get('announcementId');
  const resolveTab = () => {
    if ((tabParam === 'ANNOUNCEMENTS' || announcementIdParam) && role !== 'ADMIN') return 'ANNOUNCEMENTS';
    if (role !== 'STUDENT' && tabParam === 'MEMBERS') return 'MEMBERS';
    if (role === 'TEACHER' && tabParam === 'CODE') return 'CODE';
    if (role === 'TEACHER' && tabParam === 'PRACTICE') return 'PRACTICE';
    if (role === 'TEACHER' && tabParam === 'SETTINGS') return 'SETTINGS';
    if (role === 'ADMIN' && (tabParam === 'SECURITY' || tabParam === 'SETTINGS')) return 'SECURITY';
    if (role !== 'ADMIN' && (tabParam === 'LESSONS' || tabParam === 'ASSIGNMENTS' || tabParam === 'QUIZZES')) return tabParam;
    return 'OVERVIEW';
  };
  const [activeTab, setActiveTab] = useState(resolveTab);
  useEffect(() => {
    setActiveTab(resolveTab());
  }, [tabParam, announcementIdParam, role]);

  const { user } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [pageNumber, setPageNumber] = useState(0);
  const [announcementPage, setAnnouncementPage] = useState(0);
  const [memberPage, setMemberPage] = useState(0);
  const [requestPage, setRequestPage] = useState(0);
  const [invitationPage, setInvitationPage] = useState(0);
  const [notificationPage, setNotificationPage] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [confirmation, setConfirmation] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    variant?: 'danger' | 'warning';
    action: () => Promise<boolean>;
  } | null>(null);

  useEffect(() => { setConfirmation(null); }, [id]);

  const persona: DemoPersona = {
    id: user?.id || '', username: user?.username || '', email: user?.email || '',
    fullName: user?.fullName || user?.username || role, role,
  };
  const list = useQuery({
    queryKey: classroomKeys.list(pageNumber),
    queryFn: () => classroomApi.list(pageNumber),
    enabled: !id,
  });
  const detail = useQuery({
    queryKey: classroomKeys.detail(id || ''),
    queryFn: () => classroomApi.get(id!),
    enabled: Boolean(id),
  });
  const members = useQuery({
    queryKey: classroomKeys.members(id || '', memberPage),
    queryFn: () => classroomApi.members(id!, memberPage),
    enabled: Boolean(id) && role !== 'STUDENT',
  });
  const requests = useQuery({
    queryKey: classroomKeys.requests(id || '', requestPage),
    queryFn: () => classroomApi.requests(id!, requestPage),
    enabled: Boolean(id) && role === 'TEACHER',
  });
  const invitations = useQuery({
    queryKey: classroomKeys.invitations(id || '', invitationPage),
    queryFn: () => classroomApi.invitations(id!, invitationPage),
    enabled: Boolean(id) && role === 'TEACHER',
  });
  const notifications = useQuery({
    queryKey: classroomKeys.notifications(notificationPage),
    queryFn: () => classroomApi.notifications(notificationPage),
    enabled: !id && role === 'STUDENT',
  });
  const lessonsQuery = useQuery({
    queryKey: lessonKeys.list(user?.id || '', id || '', 0),
    queryFn: ({ signal }) => lessonApi.list(id!, 0, signal),
    enabled: Boolean(id && user?.id) && role !== 'ADMIN',
    retry: false,
  });
  const assignmentsQuery = useQuery({
    queryKey: assignmentKeys.list(id || ''),
    queryFn: ({ signal }) => assignmentApi.list(id!, signal),
    enabled: Boolean(id && user?.id) && role !== 'ADMIN',
    retry: false,
  });
  const quizzesQuery = useQuery({
    queryKey: quizKeys.list(id || '', 0, 20),
    queryFn: ({ signal }) => quizApi.list(id!, 0, 20, signal),
    enabled: Boolean(id && user?.id) && role !== 'ADMIN',
    retry: false,
  });
  const practicesQuery = useQuery({
    queryKey: teacherPracticeKeys.classList(id || '', 0),
    queryFn: ({ signal }) => teacherPracticeApi.list(id!, 0, 20, signal),
    enabled: Boolean(id && user?.id) && role === 'TEACHER',
    retry: false,
  });
  const announcementsQuery = useAnnouncementsQuery(
    id || '',
    announcementPage,
    20,
    Boolean(id) && role !== 'ADMIN',
  );
  const announcementInCurrentPage = Boolean(
    announcementIdParam &&
      announcementsQuery.data?.items.some(item => item.id === announcementIdParam),
  );
  const announcementDetailQuery = useAnnouncementDetailQuery(
    id || '',
    announcementIdParam,
    Boolean(id && announcementIdParam) &&
      role !== 'ADMIN' &&
      !announcementsQuery.isPending &&
      !announcementInCurrentPage,
  );
  const createAnnouncementMutation = useCreateAnnouncementMutation(id || '');
  const updateAnnouncementMutation = useUpdateAnnouncementMutation(id || '');
  const deleteAnnouncementMutation = useDeleteAnnouncementMutation(id || '');
  const togglePinAnnouncementMutation = useTogglePinAnnouncementMutation(id || '');

  useEffect(() => {
    setAnnouncementPage(0);
  }, [id]);

  useEffect(() => {
    const classroom = detail.data;
    if (!classroom) return;
    setName(classroom.name);
    setDescription(classroom.description || '');
  }, [detail.data]);

  async function run<T>(action: () => Promise<T>, success: string | ((result: T) => string), next?: (result: T) => void) {
    setPending(true); setError(''); setNotice('');
    try {
      const result = await action();
      await Promise.all([
        client.invalidateQueries({ queryKey: ['classrooms'] }),
        client.invalidateQueries({ queryKey: ['notifications'] }),
        client.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      setNotice(typeof success === 'string' ? success : success(result));
      next?.(result);
      return true;
    } catch (failure) {
      setError(classroomError(failure));
      return false;
    } finally {
      setPending(false);
    }
  }

  function submit<T>(event: FormEvent<HTMLFormElement>, action: () => Promise<T>, success: string | ((result: T) => string), next?: (result: T) => void) {
    event.preventDefault();
    void run(action, success, next);
  }

  const base = `/${role.toLowerCase()}/classrooms`;
  const content = id ? detail.data : undefined;
  const canManage = Boolean(content && (role === 'ADMIN' || role === 'TEACHER' && content.ownerId === user?.id));
  const canManageEnrollment = Boolean(content && role === 'TEACHER' && content.ownerId === user?.id);
  const openMembers = (action?: 'add' | 'invite') => {
    setActiveTab('MEMBERS');
    setSearchParams({ tab: 'members', ...(action ? { action } : {}) });
  };
  const requestArchive = () => {
    if (!id || !canManage) return;
    setError('');
    setConfirmation({
      title: 'Archive Classroom?',
      description: 'The classroom will become read-only. Existing learning records will be preserved.',
      confirmLabel: 'Archive Classroom', variant: 'warning',
      action: () => run(() => classroomApi.archive(id), 'Classroom archived.'),
    });
  };
  const requestDelete = () => {
    if (!id || role !== 'ADMIN') return;
    setError('');
    setConfirmation({
      title: 'Permanently Delete Classroom?',
      description: 'This action cannot be undone. The server will refuse deletion when retained classroom data must be preserved.',
      confirmLabel: 'Delete Classroom', variant: 'danger',
      action: () => run(() => classroomApi.remove(id), 'Classroom deleted.', () => navigate(base)),
    });
  };
  const requestLeave = () => {
    if (!id || role !== 'STUDENT') return;
    setError('');
    setConfirmation({
      title: 'Leave Classroom?',
      description: 'You will lose access to this classroom. Your previous learning records will be preserved.',
      confirmLabel: 'Leave Classroom', variant: 'danger',
      action: () => run(() => classroomApi.leave(id), 'Left classroom.', () => navigate(base)),
    });
  };

  return <ClassroomLayout role={role} persona={persona} breadcrumbChild={content?.name}>
    {!id && (
      <BackendClassroomListView
        role={role}
        base={base}
        pending={pending}
        error={error}
        notice={notice}
        listData={list.data}
        listPending={list.isPending}
        listIsError={list.isError}
        listError={list.error}
        onRetryList={() => void list.refetch()}
        pageNumber={pageNumber}
        onPageChange={setPageNumber}
        notificationsData={notifications.data}
        notificationsPending={notifications.isPending}
        notificationsIsError={notifications.isError}
        notificationsError={notifications.error}
        notificationPage={notificationPage}
        onNotificationPageChange={setNotificationPage}
        onCreateClassroom={(input, onCreated) =>
          void run(
            () =>
              classroomApi.create({
                name: input.name,
                description: input.description,
                joinMode: input.joinMode,
                codeExpiresAt: input.codeExpiresAt,
                ...(input.ownerId ? { ownerId: input.ownerId } : {}),
              }),
            created => `Classroom created: ${created.name}`,
            onCreated,
          )
        }
        onJoinByCode={(code, onJoined) =>
          void run(
            () => classroomApi.join(code),
            result =>
              result.outcome === 'JOINED'
                ? 'Joined classroom.'
                : 'Request sent for teacher approval.',
            result => {
              onJoined?.();
              if (result.outcome === 'JOINED') {
                navigate(`${base}/${result.classroomId}`);
              }
            },
          )
        }
        onMarkNotificationRead={notificationId =>
          void run(() => classroomApi.markNotificationRead(notificationId), 'Marked as read.')
        }
        onAcceptInvitation={(invitationId, classroomId) =>
          void run(
            () => classroomApi.acceptInvitation(invitationId),
            'Joined classroom.',
            () => {
              if (classroomId) navigate(`${base}/${classroomId}`);
            },
          )
        }
        onDeclineInvitation={invitationId =>
          void run(() => classroomApi.declineInvitation(invitationId), 'Invitation declined.')
        }
        onClearFeedback={() => {
          setError('');
          setNotice('');
        }}
      />
    )}

    {id && <div>
      <div className="mb-4">
        <Link className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors" to={base}>
          <ArrowLeft size={14} aria-hidden="true" />
          {role === 'ADMIN' ? 'Back to Global Classroom List' : 'Back to My Classrooms'}
        </Link>
      </div>
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      <>
        {detail.isPending && <>
          <ClassroomSummaryCard loading currentRole={role} />
          <nav className="classroom-subnav" aria-label="Classroom sections">
            {(role === 'ADMIN' ? [{ label: 'Administrative Overview', Icon: BookOpen }, { label: 'Membership Audit', Icon: Users }] : [{ label: role === 'TEACHER' ? 'Overview & Modules' : 'Overview', Icon: BookOpen }, { label: 'Class lessons', Icon: BookOpenText }, { label: 'Class assignments', Icon: FileCode2 }, { label: 'Class quizzes', Icon: ClipboardCheck }, { label: 'Announcements', Icon: Bell }, ...(role === 'TEACHER' ? [{ label: 'Members & Access', Icon: Users }] : [])]).map(({ label, Icon }, index) => <button type="button" className="classroom-subnav-link" data-active={index === 0 && activeTab === 'OVERVIEW'} disabled key={label}><Icon size={16} aria-hidden="true" /><span>{label}</span></button>)}
          </nav>
        </>}
        {detail.isError && <p role="alert">{classroomError(detail.error)} <button type="button" className="underline" onClick={() => detail.refetch()}>Retry</button></p>}
        {content && <>
          <ClassroomSummaryCard
            classroom={{ ...content, classCode: role === 'STUDENT' ? null : content.classCode, description: content.description || '',
              ...(content.ownerId === user?.id ? { ownerName: persona.fullName } : {}) }}
            currentRole={role}
            currentUserId={user?.id}
            memberCount={role === 'STUDENT' ? null : members.data?.pagination.totalElements ?? null}
            memberCountLoading={role !== 'STUDENT' && members.isPending}
            pendingRequestCount={requests.data?.pagination.totalElements ?? 0}
            actions={<div className="flex flex-wrap items-center gap-2">
              {canManageEnrollment && content.status === 'ACTIVE' && <Button
                variant="outline" size="sm" onClick={() => openMembers('add')} disabled={pending}
                className="text-xs font-semibold rounded-xl"
              ><Plus size={14} className="mr-1.5" aria-hidden="true" />Add Student</Button>}
              {canManage && content.status === 'ACTIVE' && <Button
                variant="outline" size="sm" onClick={requestArchive} disabled={pending}
                className="text-xs font-semibold rounded-xl"
              ><Archive size={14} className="mr-1.5" aria-hidden="true" />Archive</Button>}
              {role === 'ADMIN' && <Button
                variant="outline" size="sm" onClick={() => { setActiveTab('SECURITY'); setSearchParams({ tab: 'security' }); }}
                className="text-xs font-semibold rounded-xl"
              ><Share2 size={14} className="mr-1.5" aria-hidden="true" />Transfer Owner</Button>}
              {role === 'ADMIN' && <Button
                variant="outline" size="sm" onClick={requestDelete} disabled={pending}
                className="text-xs font-semibold rounded-xl"
              ><Trash2 size={14} className="mr-1.5" aria-hidden="true" />Delete Classroom</Button>}
              {role === 'STUDENT' && <Button
                variant="outline" size="sm" onClick={requestLeave} disabled={pending}
                className="text-xs font-semibold rounded-xl"
              ><LogOut size={14} className="mr-1.5" aria-hidden="true" />Leave Classroom</Button>}
            </div>}
          />

          <nav className="classroom-subnav" role="tablist" aria-label="Classroom sections">
            <button type="button" role="tab" aria-selected={activeTab === 'OVERVIEW'}
              className="classroom-subnav-link" data-active={activeTab === 'OVERVIEW'}
              onClick={() => { setActiveTab('OVERVIEW'); setSearchParams({}); }}>
              <BookOpen size={16} aria-hidden="true" />
              <span>{role === 'ADMIN' ? 'Administrative Overview' : role === 'TEACHER' ? 'Overview & Modules' : 'Overview'}</span>
            </button>
            {role !== 'ADMIN' && <>
              <Link to={`${base}/${encodeURIComponent(id)}/lessons`} className="classroom-subnav-link" role="tab">
                <BookOpenText size={16} aria-hidden="true" /><span>Class lessons</span>
                {lessonsQuery.data && <span className="classroom-subnav-badge">{lessonsQuery.data.pagination.totalElements}</span>}
              </Link>
              <Link to={`${base}/${encodeURIComponent(id)}/assignments`} className="classroom-subnav-link" role="tab">
                <FileCode2 size={16} aria-hidden="true" /><span>Class assignments</span>
              </Link>
              <Link to={`${base}/${encodeURIComponent(id)}/quizzes`} className="classroom-subnav-link" role="tab">
                <ClipboardCheck size={16} aria-hidden="true" /><span>Class quizzes</span>
              </Link>
              <button type="button" role="tab" aria-selected={activeTab === 'ANNOUNCEMENTS'}
                className="classroom-subnav-link" data-active={activeTab === 'ANNOUNCEMENTS'}
                onClick={() => { setActiveTab('ANNOUNCEMENTS'); setSearchParams({ tab: 'announcements' }); }}>
                <Bell size={16} aria-hidden="true" /><span>Announcements</span>
                {announcementsQuery.data && <span className="classroom-subnav-badge">{announcementsQuery.data.pagination.totalElements}</span>}
              </button>
            </>}
            {role === 'TEACHER' && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'PRACTICE'}
                className="classroom-subnav-link"
                data-active={activeTab === 'PRACTICE'}
                onClick={() => {
                  setActiveTab('PRACTICE');
                  setSearchParams({ tab: 'practice' });
                }}
              >
                <Code2 size={16} aria-hidden="true" />
                <span>Practice</span>
                {typeof practicesQuery.data?.pagination?.totalElements === 'number' && (
                  <span className="classroom-subnav-badge">
                    {practicesQuery.data.pagination.totalElements}
                  </span>
                )}
              </button>
            )}
            {role !== 'STUDENT' && <button type="button" role="tab" aria-selected={activeTab === 'MEMBERS'}
              className="classroom-subnav-link" data-active={activeTab === 'MEMBERS'} onClick={() => openMembers()}>
              <Users size={16} aria-hidden="true" /><span>{role === 'ADMIN' ? 'Membership Audit' : 'Members & Access'}</span>
              {members.data && <span className="classroom-subnav-badge">{members.data.pagination.totalElements}</span>}
              {!!requests.data?.pagination.totalElements && <span className="classroom-subnav-badge bg-amber-100 text-amber-800">{requests.data.pagination.totalElements} pending</span>}
            </button>}
            {canManageEnrollment && <button type="button" role="tab" aria-selected={activeTab === 'CODE'}
              className="classroom-subnav-link" data-active={activeTab === 'CODE'}
              onClick={() => { setActiveTab('CODE'); setSearchParams({ tab: 'code' }); }}>
              <KeyRound size={16} aria-hidden="true" /><span>Class Code & Security</span>
            </button>}
            {canManage && <button type="button" role="tab" aria-selected={activeTab === (role === 'ADMIN' ? 'SECURITY' : 'SETTINGS')}
              className="classroom-subnav-link" data-active={activeTab === (role === 'ADMIN' ? 'SECURITY' : 'SETTINGS')}
              onClick={() => { setActiveTab(role === 'ADMIN' ? 'SECURITY' : 'SETTINGS'); setSearchParams({ tab: role === 'ADMIN' ? 'security' : 'settings' }); }}>
              <Settings size={16} aria-hidden="true" /><span>{role === 'ADMIN' ? 'Security & Access Settings' : 'Settings'}</span>
            </button>}
          </nav>

          {/* Tab 1: OVERVIEW */}
          {activeTab === 'OVERVIEW' && role === 'ADMIN' && <ClassroomPolicyOverview />}
          {activeTab === 'OVERVIEW' && role === 'TEACHER' && <ClassroomTeacherOverview
            classroom={content}
            lessons={lessonsQuery.data?.items ?? []}
            lessonTotal={lessonsQuery.data?.pagination.totalElements}
            lessonsPending={lessonsQuery.isPending}
            lessonsError={lessonsQuery.isError ? 'Classroom lessons could not be loaded.' : undefined}
            assignmentsPending={assignmentsQuery.isPending}
            assignmentsCount={assignmentsQuery.isSuccess ? assignmentsQuery.data.length : undefined}
            quizzesPending={quizzesQuery.isPending}
            quizzesCount={quizzesQuery.isSuccess ? quizzesQuery.data.pagination.totalElements : undefined}
            announcements={announcementsQuery.data?.items ?? []}
            announcementsCount={announcementsQuery.data?.pagination.totalElements}
            announcementsPending={announcementsQuery.isPending}
            announcementsError={announcementsQuery.isError ? announcementError(announcementsQuery.error) : undefined}
            onOpenAnnouncements={announcementId => { setActiveTab('ANNOUNCEMENTS'); setSearchParams(announcementId ? { tab: 'announcements', announcementId } : { tab: 'announcements' }); }}
          />}
          {activeTab === 'OVERVIEW' && role === 'STUDENT' && (() => {
            const allLessons = lessonsQuery.data?.items || [];
            const visibleLessons = allLessons.filter(lesson => lesson.status === 'PUBLISHED');
            const isPartialLessonPage = (lessonsQuery.data?.pagination.totalElements ?? 0) > allLessons.length;
            const completedLessonsCount = visibleLessons.filter(lesson => Boolean(lesson.progress?.completed)).length;
            const nextLesson = visibleLessons.find(lesson => !lesson.progress?.completed) || null;
            const progressPercent = visibleLessons.length > 0
              ? Math.round((completedLessonsCount / visibleLessons.length) * 100)
              : 0;

            return (
              <div className="classroom-detail-grid mt-6">
                <div className="classroom-detail-main">
                    <div className="classroom-glass-card p-6">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                        <div>
                          <h2 className="text-base font-bold text-slate-900">Learning Modules &amp; Practice</h2>
                          <p className="text-xs text-slate-600 mt-0.5">
                            Published curriculum lessons synced with this classroom
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-slate-700 font-semibold px-2.5 py-1 rounded-full bg-slate-100 border border-slate-300 font-mono">
                            {lessonsQuery.isPending ? <ClassroomPendingText className="w-5" /> : lessonsQuery.data?.pagination.totalElements ?? '—'} {role === 'STUDENT' ? 'Published' : 'Total'}
                            {role === 'STUDENT' && lessonsQuery.isSuccess ? ` · ${completedLessonsCount} Completed${isPartialLessonPage ? ' on this page' : ''}` : ''}
                          </span>
                          <Link
                            to={`${base}/${encodeURIComponent(id)}/lessons`}
                            className="text-xs font-bold text-slate-900 hover:underline inline-flex items-center gap-1"
                          >
                            View all →
                          </Link>
                        </div>
                      </div>

                      {lessonsQuery.isPending ? (
                        <ClassroomModuleSkeleton student />
                      ) : lessonsQuery.isError ? (
                        <p role="alert" className="text-xs text-rose-700 py-4">Classroom lessons could not be loaded.</p>
                      ) : visibleLessons.length === 0 ? (
                        <div className="p-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center">
                          <p className="text-sm font-semibold text-slate-800">No published lessons yet</p>
                          <p className="text-xs text-slate-600 mt-1">
                            Lessons published by the instructor will appear here automatically.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {visibleLessons.slice(0, 6).map((lesson, idx) => {
                            const isDone = Boolean(lesson.progress?.completed);
                            const materialCount = lesson.materialCount ?? lesson.attachments.length;
                            const subtitle = `${
                              lesson.completionMode === 'MANUAL'
                                ? 'Manual completion'
                                : 'Linked activity required'
                            } · ${materialCount} ${materialCount === 1 ? 'material' : 'materials'}`;

                            return (
                              <Link
                                key={lesson.id}
                                to={`${base}/${encodeURIComponent(id)}/lessons/${encodeURIComponent(lesson.id)}`}
                                className="p-4 rounded-xl border border-slate-200 bg-white/70 hover:bg-white hover:border-slate-300 flex items-center justify-between gap-3 transition-all"
                              >
                                <div className="flex items-center gap-3.5 min-w-0">
                                  <div className="classroom-module-number-card" aria-hidden="true">
                                    {String(idx + 1).padStart(2, '0')}
                                  </div>
                                  <div className="min-w-0">
                                    <h3 className="text-sm font-bold text-slate-900 truncate">
                                      {lesson.title}
                                    </h3>
                                    <p className="text-xs text-slate-600 truncate">{subtitle}</p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  {role === 'STUDENT' && isDone ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                                      <CheckCircle2 size={12} aria-hidden="true" />
                                      Completed
                                    </span>
                                  ) : (
                                    <AvailabilityBadge status="AVAILABLE" />
                                  )}
                                  <ArrowUpRight size={15} className="text-slate-500" aria-hidden="true" />
                                </div>
                              </Link>
                            );
                          })}
                        </div>
                      )}
                    </div>

                  <section className="classroom-glass-card p-6">
                    <h2 className="text-base font-bold text-slate-900 mb-2">Class Syllabus &amp; Description</h2>
                    <p className="text-sm text-slate-600 whitespace-pre-wrap leading-relaxed">
                      {content.description || 'No description provided yet.'}
                    </p>
                  </section>
                </div>

                <aside className="classroom-detail-rail">
                  {role === 'STUDENT' && (lessonsQuery.isSuccess || lessonsQuery.isPending) && (
                    <div className="classroom-glass-card p-5 space-y-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-slate-500">
                          {isPartialLessonPage ? 'Lesson progress · this page' : 'Course Progress'}
                        </span>
                        <span className="text-lg font-extrabold text-slate-900 font-mono">
                          {lessonsQuery.isPending ? <ClassroomPendingText className="w-10" /> : `${progressPercent}%`}
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden" aria-hidden="true">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${lessonsQuery.isPending ? <ClassroomPendingText className="w-10" /> : `${progressPercent}%`}`,
                            backgroundColor: progressPercent >= 100 && visibleLessons.length > 0 ? '#059669' : '#18181b',
                          }}
                        />
                      </div>
                      <p className="text-xs text-slate-600">
                        {lessonsQuery.isPending ? <ClassroomPendingText className="w-5" /> : completedLessonsCount} of {lessonsQuery.isPending ? <ClassroomPendingText className="w-5" /> : visibleLessons.length} published lessons completed{isPartialLessonPage ? ' on this page' : ''}
                      </p>

                      {nextLesson && (
                        <div className="pt-3 border-t border-slate-200 space-y-2.5">
                          <span className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-slate-500 block">
                            Up next
                          </span>
                          <p className="text-xs font-bold text-slate-900 line-clamp-2">
                            {nextLesson.title}
                          </p>
                          <Link
                            to={`${base}/${encodeURIComponent(id)}/lessons/${encodeURIComponent(nextLesson.id)}`}
                            className="inline-flex items-center justify-center gap-1.5 w-full px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors"
                          >
                            <span>Continue next lesson</span>
                            <ArrowUpRight size={14} aria-hidden="true" />
                          </Link>
                        </div>
                      )}
                    </div>
                  )}

                  <ClassroomAnnouncementPreview
                    mode="student"
                    announcements={announcementsQuery.data?.items ?? []}
                    totalCount={announcementsQuery.data?.pagination.totalElements}
                    loading={announcementsQuery.isPending}
                    error={announcementsQuery.isError ? announcementError(announcementsQuery.error) : undefined}
                    onViewAll={() => { setActiveTab('ANNOUNCEMENTS'); setSearchParams({ tab: 'announcements' }); }}
                    onOpen={announcementId => { setActiveTab('ANNOUNCEMENTS'); setSearchParams({ tab: 'announcements', announcementId }); }}
                  />

                  <section className="classroom-glass-card p-6">
                    <h2 className="text-base font-bold text-slate-900 mb-4">Classroom Snapshot</h2>
                    <dl className="space-y-3 text-xs">
                      <div className="flex justify-between py-1.5 border-b border-slate-100">
                        <dt className="text-slate-500">Status</dt>
                        <dd className="font-semibold text-emerald-700">{content.status}</dd>
                      </div>
                      <div className="flex justify-between py-1.5 border-b border-slate-100">
                        <dt className="text-slate-500">Join Mode</dt>
                        <dd className="font-semibold text-slate-800">{content.joinMode}</dd>
                      </div>
                    </dl>

                  </section>
                </aside>
              </div>
            );
          })()}

          {/* Tab: ANNOUNCEMENTS */}
          {activeTab === 'ANNOUNCEMENTS' && role !== 'ADMIN' && (() => {
            const canManageAnnouncements =
              role === 'TEACHER' &&
              Boolean(user?.id && content.ownerId === user.id) &&
              content.status === 'ACTIVE';
            const readOnlyNotice =
              role === 'TEACHER' && content.status !== 'ACTIVE'
                ? 'This classroom is archived. Announcements are read-only and cannot be created, edited, deleted, or pinned.'
                : null;
            const currentItems = announcementsQuery.data?.items ?? [];
            const linkedFallback =
              announcementIdParam && !announcementInCurrentPage
                ? announcementDetailQuery.data ?? null
                : null;

            return (
              <div className="mt-6">
                <ClassroomAnnouncementsList
                  classroomId={id}
                  isTeacherOrAdmin={canManageAnnouncements}
                  announcements={currentItems}
                  highlightedId={announcementIdParam}
                  highlightedAnnouncement={linkedFallback}
                  isLoading={announcementsQuery.isPending}
                  isFetching={announcementsQuery.isFetching}
                  error={announcementsQuery.isError ? announcementError(announcementsQuery.error) : null}
                  onRetry={() => void announcementsQuery.refetch()}
                  pagination={announcementsQuery.data?.pagination}
                  onPageChange={setAnnouncementPage}
                  isCreating={createAnnouncementMutation.isPending}
                  isUpdating={updateAnnouncementMutation.isPending}
                  isDeleting={deleteAnnouncementMutation.isPending}
                  pinningId={
                    togglePinAnnouncementMutation.isPending
                      ? togglePinAnnouncementMutation.variables?.id ?? null
                      : null
                  }
                  readOnlyNotice={readOnlyNotice}
                  onCreate={
                    canManageAnnouncements
                      ? async data => {
                          await createAnnouncementMutation.mutateAsync({
                            title: data.title,
                            content: data.content,
                          });
                          setAnnouncementPage(0);
                        }
                      : undefined
                  }
                  onUpdate={
                    canManageAnnouncements
                      ? async (annId, data) => {
                          await updateAnnouncementMutation.mutateAsync({
                            announcementId: annId,
                            input: { title: data.title, content: data.content },
                          });
                        }
                      : undefined
                  }
                  onDelete={
                    canManageAnnouncements
                      ? async annId => {
                          await deleteAnnouncementMutation.mutateAsync(annId);
                          if (announcementPage > 0 && currentItems.length <= 1) {
                            setAnnouncementPage(prev => Math.max(0, prev - 1));
                          }
                        }
                      : undefined
                  }
                  onTogglePin={
                    canManageAnnouncements
                      ? async annId => {
                          const target =
                            currentItems.find(item => item.id === annId) ||
                            (linkedFallback?.id === annId ? linkedFallback : undefined);
                          if (!target) return;
                          await togglePinAnnouncementMutation.mutateAsync({
                            id: target.id,
                            isPinned: target.isPinned,
                          });
                        }
                      : undefined
                  }
                />
              </div>
            );
          })()}

          {/* Tab 2: LESSONS */}
          {activeTab === 'LESSONS' && (
            <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm space-y-4">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <BookOpenText size={24} />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">Class Lessons & Automated Evaluations</h2>
                <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                  Manage interactive course lessons, assign LeetCode-style programming tasks with isolated sandbox test runners, and track student submissions.
                </p>
              </div>
              <div className="pt-2">
                <Link
                  to={`${base}/${encodeURIComponent(id)}/lessons`}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 transition"
                >
                  <span>Open Class Lessons Workspace</span>
                  <ArrowRight size={16} />
                </Link>
              </div>
            </div>
          )}

          {/* Tab: ASSIGNMENTS */}
          {activeTab === 'ASSIGNMENTS' && role !== 'ADMIN' && (
            <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Class Assignments</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {role === 'TEACHER'
                      ? 'Author multi-part assignments (code, objective, essay), manage deadlines, and review submissions.'
                      : 'Complete assigned programming, objective, and written tasks before their deadlines.'}
                  </p>
                </div>
                <Link
                  to={`${base}/${encodeURIComponent(id)}/assignments`}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 transition"
                >
                  <span>Open Assignments Workspace</span>
                  <ArrowRight size={14} />
                </Link>
              </div>

              {assignmentsQuery.isPending ? (
                <ClassroomActivityListSkeleton message="Loading assignments…" />
              ) : !assignmentsQuery.data || assignmentsQuery.data.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  No assignments available in this classroom yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {assignmentsQuery.data.slice(0, 6).map(asg => (
                    <li key={asg.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                      <div className="min-w-0">
                        <Link
                          to={`${base}/${encodeURIComponent(id)}/assignments/${encodeURIComponent(asg.id)}`}
                          className="font-semibold text-slate-900 hover:underline truncate block"
                        >
                          {asg.title}
                        </Link>
                        <span className="text-xs text-slate-500">
                          Status: {asg.status}
                        </span>
                      </div>
                      <Link
                        to={`${base}/${encodeURIComponent(id)}/assignments/${encodeURIComponent(asg.id)}`}
                        className="text-xs font-semibold text-indigo-600 hover:underline shrink-0"
                      >
                        Open →
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Tab: QUIZZES */}
          {activeTab === 'QUIZZES' && role !== 'ADMIN' && (
            <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Classroom Quizzes</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {role === 'TEACHER'
                      ? 'Configure timed objective quizzes, publish official grades, and review student attempts.'
                      : 'Take timed multiple-choice and true/false assessments with automatic answer saving.'}
                  </p>
                </div>
                <Link
                  to={`${base}/${encodeURIComponent(id)}/quizzes`}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 transition"
                >
                  <span>Open Quizzes Workspace</span>
                  <ArrowRight size={14} />
                </Link>
              </div>

              {quizzesQuery.isPending ? (
                <ClassroomActivityListSkeleton message="Loading quizzes…" />
              ) : !quizzesQuery.data || quizzesQuery.data.items.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  No quizzes available in this classroom yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {quizzesQuery.data.items.slice(0, 6).map(quiz => (
                    <li key={quiz.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                      <div className="min-w-0">
                        <Link
                          to={`${base}/${encodeURIComponent(id)}/quizzes/${encodeURIComponent(quiz.id)}`}
                          className="font-semibold text-slate-900 hover:underline truncate block"
                        >
                          {quiz.title}
                        </Link>
                        <span className="text-xs text-slate-500">
                          {quiz.status} · {quiz.kind} · Max attempts: {quiz.maxAttempts}
                        </span>
                      </div>
                      <Link
                        to={`${base}/${encodeURIComponent(id)}/quizzes/${encodeURIComponent(quiz.id)}`}
                        className="text-xs font-semibold text-indigo-600 hover:underline shrink-0"
                      >
                        Open →
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Tab: PRACTICE (Teacher SRS 4.8) */}
          {activeTab === 'PRACTICE' && role === 'TEACHER' && (
            <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Classroom Coding Practice</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Author ungraded coding exercises, configure sample/hidden judge testcases, and inspect student submissions.
                  </p>
                </div>
                <Link
                  to={`${base}/${encodeURIComponent(id)}/practice`}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 transition"
                >
                  <span>Open Practice Studio</span>
                  <ArrowRight size={14} />
                </Link>
              </div>

              {practicesQuery.isPending ? (
                <LoadingScreen variant="inline" message="Loading practice problems…" />
              ) : practicesQuery.isError ? (
                <p className="py-6 text-center text-sm text-rose-700" role="alert">
                  Could not load coding practices for this classroom. Try opening Practice Studio directly.
                </p>
              ) : !practicesQuery.data || !Array.isArray(practicesQuery.data.items) || practicesQuery.data.items.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  No coding practices created for this classroom yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {practicesQuery.data.items.slice(0, 6).map(practice => (
                    <li key={practice.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                      <div className="min-w-0">
                        <Link
                          to={`${base}/${encodeURIComponent(id)}/practice/${encodeURIComponent(practice.id)}`}
                          className="font-semibold text-slate-900 hover:underline truncate block"
                        >
                          {practice.title}
                        </Link>
                        <span className="text-xs text-slate-500">
                          {practice.status} · {practice.problemType} · {practice.allowedLanguages.join(', ')}
                        </span>
                      </div>
                      <Link
                        to={`${base}/${encodeURIComponent(id)}/practice/${encodeURIComponent(practice.id)}`}
                        className="text-xs font-semibold text-slate-900 hover:underline shrink-0"
                      >
                        Open →
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {activeTab === 'MEMBERS' && role !== 'STUDENT' && (
            <BackendClassroomPeoplePanel
              role={role}
              isArchived={content.status === 'ARCHIVED' || !canManageEnrollment}
              pending={pending}
              error={error}
              members={members.data} membersLoading={members.isPending}
              membersError={members.isError ? classroomError(members.error) : undefined}
              memberPage={memberPage} onMemberPage={setMemberPage}
              requests={requests.data} requestsLoading={requests.isPending}
              requestsError={requests.isError ? classroomError(requests.error) : undefined}
              requestPage={requestPage} onRequestPage={setRequestPage}
              invitations={invitations.data} invitationsLoading={invitations.isPending}
              invitationsError={invitations.isError ? classroomError(invitations.error) : undefined}
              invitationPage={invitationPage} onInvitationPage={setInvitationPage}
              initialAction={searchParams.get('action') === 'add' ? 'add' : searchParams.get('action') === 'invite' ? 'invite' : null}
              onActionHandled={() => { const next = new URLSearchParams(searchParams); next.delete('action'); setSearchParams(next, { replace: true }); }}
              onRemove={studentId => run(() => classroomApi.removeMember(id, studentId), 'Student removed.')}
              onDirectAdd={identity => run(() => classroomApi.directAdd(id, identity), 'Student added.')}
              onApprove={requestId => run(() => classroomApi.approve(id, requestId), 'Join request approved.')}
              onReject={requestId => run(() => classroomApi.reject(id, requestId), 'Join request rejected.')}
              onInvite={(email, expiresAt) => run(() => classroomApi.invite(id, email, expiresAt), 'Invitation created.')}
              onRevoke={invitationId => run(() => classroomApi.revoke(id, invitationId), 'Invitation revoked.')}
            />
          )}

          {activeTab === 'CODE' && canManageEnrollment && content.classCode && (
            <ClassroomCodePanel
              key={`${content.id}-${content.updatedAt}`}
              classroom={{ ...content, classCode: content.classCode }}
              isOwnerOrAdmin={true}
              pending={pending}
              errorMessage={error}
              onRegenerateCode={() => {
                setError('');
                setConfirmation({ title: 'Regenerate Class Code?',
                  description: 'The existing class code will stop working. Enrolled students will keep their access.',
                  confirmLabel: 'Regenerate Code', variant: 'warning',
                  action: () => run(() => classroomApi.regenerateCode(id), 'Class code regenerated.') });
              }}
              onUpdateConfig={config => run(() => classroomApi.configure(id, config), 'Join settings saved.')}
            />
          )}

          {/* Tab 4: SETTINGS */}
          {(activeTab === 'SETTINGS' || activeTab === 'SECURITY') && canManage && (
            <div className="mt-6 space-y-8">
              {/* Card 1: General Information */}
              <section className="classroom-glass-card p-6">
                <div className="border-b border-slate-100 pb-3 mb-5">
                  <h2 className="text-base font-bold text-slate-900">Edit classroom</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Update classroom name and public syllabus description.</p>
                </div>
                <form
                  className="grid gap-4"
                  onSubmit={event => submit(event, () => classroomApi.update(id, { name: name.trim(), description: description.trim() }), 'Classroom updated.')}
                >
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">Classroom Name *</label>
                    <input
                      className={field}
                      aria-label="Classroom name"
                      maxLength={150}
                      required
                      value={name}
                      disabled={pending || content.status === 'ARCHIVED'}
                      onChange={event => setName(event.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">Description & Syllabus</label>
                    <textarea
                      rows={4}
                      className={field}
                      aria-label="Description"
                      maxLength={2000}
                      value={description}
                      disabled={pending || content.status === 'ARCHIVED'}
                      onChange={event => setDescription(event.target.value)}
                    />
                    <div className="flex justify-between items-center text-xs text-slate-400 mt-1">
                      <span>Markdown supported.</span>
                      <span>{description.length} / 2000 characters</span>
                    </div>
                  </div>
                  <div className="flex justify-end pt-2">
                    <button className={button} disabled={pending || content.status === 'ARCHIVED'}>Save Changes</button>
                  </div>
                </form>
              </section>

              {role === 'ADMIN' && <>
                <p className="text-xs text-slate-600">Enrollment settings are managed by the classroom's teacher.</p>
                <ClassroomAccessSummary classroom={content} />
              </>}

              {/* Card 3: Danger Zone */}
              <section className="classroom-glass-card p-6 border-rose-200">
                <div className="border-b border-rose-100 pb-3 mb-5">
                  <h2 className="text-base font-bold text-rose-900 flex items-center gap-2">
                    <ShieldAlert size={18} className="text-rose-600" />
                    Danger Zone
                  </h2>
                  <p className="text-xs text-rose-600 mt-0.5">Actions that affect the overall classroom lifecycle and access.</p>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">Archive this classroom</div>
                    <div className="text-xs text-slate-500 mt-0.5">Locks the classroom into read-only mode for all students.</div>
                  </div>
                  {content.status === 'ACTIVE' && (
                    <button
                      className="rounded-lg border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 shadow-sm transition disabled:opacity-50 whitespace-nowrap"
                      type="button"
                      disabled={pending}
                      onClick={requestArchive}
                    >
                      Archive classroom
                    </button>
                  )}
                </div>

                {role === 'ADMIN' && (
                  <>
                    <div className="mt-5 pt-4 border-t border-rose-100">
                      <h3 className="mb-2 text-sm font-bold text-slate-900">Transfer ownership</h3>
                      <form
                        className="flex gap-3"
                        onSubmit={event => {
                          event.preventDefault();
                          setError('');
                          setConfirmation({ title: 'Transfer Classroom Ownership?',
                            description: 'The selected teacher will become the classroom owner. Existing student learning records will be preserved.',
                            confirmLabel: 'Transfer Ownership', variant: 'warning',
                            action: () => run(() => classroomApi.transferOwner(id, ownerId.trim()), 'Ownership transferred.') });
                        }}
                      >
                        <input
                          className={field}
                          aria-label="New teacher account UUID"
                          placeholder="New teacher account UUID"
                          required
                          value={ownerId}
                          onChange={event => setOwnerId(event.target.value)}
                        />
                        <button className={button} disabled={pending}>Transfer</button>
                      </form>
                    </div>

                    <div className="mt-5 pt-4 border-t border-rose-100 flex items-center justify-between">
                      <div>
                        <div className="text-sm font-bold text-rose-900">Permanently delete classroom</div>
                        <div className="text-xs text-rose-600">Deletion is permanent and is only allowed when no retained classroom data depends on this classroom.</div>
                      </div>
                      <button
                        className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition disabled:opacity-50"
                        type="button"
                        disabled={pending}
                        onClick={requestDelete}
                      >
                        Delete classroom
                      </button>
                    </div>
                  </>
                )}
              </section>
            </div>
          )}
        </>}
      </>
    </div>}
    {confirmation && <ConfirmationModal
      isOpen={true} title={confirmation.title} description={confirmation.description}
      confirmLabel={confirmation.confirmLabel} variant={confirmation.variant}
      isConfirming={pending} errorMessage={error || null}
      onConfirm={async () => { if (await confirmation.action()) setConfirmation(null); }}
      onCancel={() => { setConfirmation(null); setError(''); }}
    />}
  </ClassroomLayout>;
}
