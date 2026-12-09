import { useEffect, useState } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import type { PaginatedData } from '@/types/api';
import { ClassroomLayout } from '../components/ClassroomLayout';
import { BackendClassroomListView } from '../components/BackendClassroomListView';
import { ClassroomShell, useClassroomPrimaryOutlet } from '../components/ClassroomShell';
import { ClassroomStudentOverview } from '../components/ClassroomStudentOverview';
import { StudentClassmatesPanel } from '../components/StudentClassmatesPanel';
import { useClassroomSource } from '../context/ClassroomSourceContext';
import type { ClassroomShellModel } from '../hooks/useClassroomShellData';
import { classroomHref, normalizeClassroomSearch, resolveClassroomSection, type ClassroomSection } from '../navigation/classroomNavigation';
import { BackendClassroomPeoplePanel } from '../components/BackendClassroomPeoplePanel';
import { AdminClassroomMembersAuditPanel } from '../admin/components/AdminClassroomMembersAuditPanel';
import { ConfirmationModal } from '../components/ConfirmationModal';
import {
  classroomApi,
  classroomError,
  classroomKeys,
  type ClassroomMemberRecord,
  type ClassroomRecord,
  type InvitationNotificationRecord,
  type InvitationRecord,
  type JoinRequestRecord,
} from '../api/classroomApi';
import { useMarkNotificationRead, useNotifications } from '@/features/notification/hooks/useNotifications';
import { announcementError } from '../api/announcementApi';
import {
  useAnnouncementDetailQuery,
  useAnnouncementsQuery,
  useCreateAnnouncementMutation,
  useDeleteAnnouncementMutation,
  useTogglePinAnnouncementMutation,
  useUpdateAnnouncementMutation,
} from '../hooks/useAnnouncements';
import { ClassroomAnnouncementsList } from '../components/ClassroomAnnouncementsList';
import { ClassroomPolicyOverview } from '../components/ClassroomPolicyOverview';
import { ClassroomTeacherOverview } from '../components/ClassroomTeacherOverview';
import { adminAuditApi, adminAuditKeys } from '@/features/admin/api/adminAuditApi';
import { AdminClassroomInspectPanel } from '@/features/admin/components/AdminClassroomInspectPanel';
import { RecentClassroomAuditTrail } from '../components/ClassroomHeader';
import { AdminClassAnalyticsPanel } from '@/features/admin/components/AdminClassAnalyticsPanel';
import type { DemoPersona, DemoRole } from '../types';

function patchPaginatedFilter<T>(
  client: QueryClient,
  queryKey: readonly unknown[],
  predicate: (item: T) => boolean,
): void {
  client.setQueriesData<PaginatedData<T>>({ queryKey }, old => {
    if (!old) return old;
    const removed = old.items.some(item => !predicate(item));
    const items = old.items.filter(predicate);
    const size = Math.max(1, old.pagination.size);
    const totalElements = removed ? Math.max(0, old.pagination.totalElements - 1) : old.pagination.totalElements;
    const totalPages = totalElements === 0 ? 0 : Math.ceil(totalElements / size);
    return {
      items,
      pagination: {
        ...old.pagination,
        totalElements,
        totalPages,
        isLast: totalPages === 0 || old.pagination.page >= totalPages - 1,
      },
    };
  });
}

function prependClassroomRecord(client: QueryClient, created: ClassroomRecord | undefined): void {
  if (!created?.id) return;
  client.setQueryData(classroomKeys.detail(created.id), created);
  client.setQueriesData<PaginatedData<ClassroomRecord>>(
    { queryKey: [...classroomKeys.all, 'list'] },
    old => {
      if (!old) return old;
      if (old.items.some(item => item.id === created.id)) return old;
      const size = Math.max(1, old.pagination.size);
      const totalElements = old.pagination.totalElements + 1;
      const totalPages = Math.ceil(totalElements / size);
      const items = old.pagination.page === 0 ? [created, ...old.items].slice(0, size) : old.items;
      return {
        items,
        pagination: {
          ...old.pagination,
          totalElements,
          totalPages,
          isLast: totalPages === 0 || old.pagination.page >= totalPages - 1,
        },
      };
    },
  );
}

export function BackendClassroomPage({ role }: { role: DemoRole }) {
  const outletModel = useClassroomPrimaryOutlet();
  const { id } = useParams<{ id: string }>();
  return id ? <BackendClassroomDetail role={role} id={id} outletModel={outletModel} /> : <BackendClassroomContent role={role} />;
}

function BackendClassroomDetail({ role, id, outletModel }: {
  role: DemoRole;
  id: string;
  outletModel: ClassroomShellModel | null;
}) {
  const source = useClassroomSource();
  const location = useLocation();
  const navigate = useNavigate();
  const requested = resolveClassroomSection({ ...location, role });
  const allowed = role === 'ADMIN' ? ['overview', 'members', 'inspect', 'analytics']
    : source.effectiveRole === 'STUDENT' ? ['overview', 'announcements', 'classmates', 'lessons', 'assignments', 'quizzes']
      : ['overview', 'announcements', 'members', 'lessons', 'assignments', 'quizzes'];
  const section = allowed.includes(requested) ? requested : 'overview';
  const search = normalizeClassroomSearch({ ...location, role, section });
  const canonical = classroomHref({ role, classId: id, section, search });
  useEffect(() => {
    if (`${location.pathname}${location.search}` !== canonical) navigate(canonical, { replace: true });
  }, [canonical, location.pathname, location.search, navigate]);
  const renderContent = (model: ClassroomShellModel) => (
    <BackendClassroomContent key={id} role={role} model={model} section={section}
      isPreview={source.isPreview} resourcesSupported={source.lesson !== 'lessons-demo'} />
  );
  if (outletModel) return renderContent(outletModel);
  return <ClassroomShell classId={id} role={role} level="primary" section={section}>
    {renderContent}
  </ClassroomShell>;
}

function BackendSectionPendingSkeleton({ section }: { section: ClassroomSection }) {
  const label = section === 'announcements' ? 'Loading classroom announcements…'
    : section === 'members' ? 'Loading classroom members…'
      : section === 'analytics' ? 'Loading class analytics…'
        : section === 'classmates' ? 'Loading classmates…'
          : 'Loading classroom section…';
  return (
    <div className="classroom-section-skeleton" role="status" aria-busy="true" aria-label={label}>
      <span className="sr-only">{label}</span>
      <div className="classroom-section-skeleton-header">
        <div className="classroom-section-skeleton-copy">
          <span className="classroom-section-skeleton-title" />
          <span className="classroom-section-skeleton-subtitle" />
        </div>
        <span className="classroom-section-skeleton-action" />
      </div>
      <div className="classroom-section-skeleton-list">
        {[0, 1, 2].map(row => (
          <div key={row} className="classroom-section-skeleton-card">
            <div className="classroom-section-skeleton-copy">
              <span className="classroom-section-skeleton-line classroom-section-skeleton-line--long" />
              <span className="classroom-section-skeleton-line classroom-section-skeleton-line--short" />
            </div>
            <span className="classroom-section-skeleton-pill" />
          </div>
        ))}
      </div>
    </div>
  );
}

function BackendClassroomContent({ role, model, section = 'overview', isPreview = false, resourcesSupported = true }: {
  role: DemoRole;
  model?: ClassroomShellModel;
  section?: ClassroomSection;
  isPreview?: boolean;
  resourcesSupported?: boolean;
}) {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const announcementIdParam = searchParams.get('announcementId');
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
  const members = useQuery({
    queryKey: classroomKeys.members(id || '', memberPage),
    queryFn: () => classroomApi.members(id!, memberPage),
    enabled: Boolean(id) && resourcesSupported && !isPreview && role !== 'STUDENT',
  });
  const requests = useQuery({
    queryKey: classroomKeys.requests(id || '', requestPage),
    queryFn: () => classroomApi.requests(id!, requestPage),
    enabled: Boolean(id) && resourcesSupported && !isPreview && role === 'TEACHER',
  });
  const invitations = useQuery({
    queryKey: classroomKeys.invitations(id || '', invitationPage),
    queryFn: () => classroomApi.invitations(id!, invitationPage),
    enabled: Boolean(id) && resourcesSupported && !isPreview && role === 'TEACHER' && section === 'members',
  });
  const notifications = useNotifications(notificationPage, !id && role === 'STUDENT');
  const markNotificationRead = useMarkNotificationRead();
  const announcementsQuery = useAnnouncementsQuery(
    id || '',
    announcementPage,
    20,
    Boolean(id) && resourcesSupported && role !== 'ADMIN',
  );
  const announcementInCurrentPage = Boolean(
    announcementIdParam &&
      announcementsQuery.data?.items.some(item => item.id === announcementIdParam),
  );
  const announcementDetailQuery = useAnnouncementDetailQuery(
    id || '',
    announcementIdParam,
    Boolean(id && announcementIdParam) && resourcesSupported &&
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

  async function run<T>(
    action: () => Promise<T>,
    success: string | ((result: T) => string),
    next?: (result: T) => void,
    patchCache?: (result: T) => void,
  ) {
    setPending(true); setError(''); setNotice('');
    try {
      const result = await action();
      await Promise.all([
        client.cancelQueries({ queryKey: ['classrooms'] }),
        client.cancelQueries({ queryKey: ['notifications'] }),
      ]);
      patchCache?.(result);
      setNotice(typeof success === 'string' ? success : success(result));
      next?.(result);
      void Promise.all([
        client.invalidateQueries({ queryKey: ['classrooms'] }),
        client.invalidateQueries({ queryKey: ['notifications'] }),
        client.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      return true;
    } catch (failure) {
      setError(classroomError(failure));
      return false;
    } finally {
      setPending(false);
    }
  }

  const base = `/${role.toLowerCase()}/classrooms`;
  const content = model?.classroom;
  const auditPagination = role === 'ADMIN' && section === 'members'
    ? (members.data ?? client.getQueryData<PaginatedData<ClassroomMemberRecord>>(classroomKeys.members(id || '', 0)))?.pagination
    : undefined;
  const canManageEnrollment = Boolean(content && !isPreview && role === 'TEACHER' && content.ownerId === user?.id);
  if (!id) return <ClassroomLayout role={role} persona={persona} breadcrumbChild={content?.name}>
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
            created => prependClassroomRecord(client, created),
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
        markingNotificationId={markNotificationRead.isPending ? markNotificationRead.variables : undefined}
        onMarkNotificationRead={notificationId => {
          setError('');
          markNotificationRead.mutate(notificationId, { onError: failure => setError(classroomError(failure)) });
        }}
        onAcceptInvitation={(invitationId, classroomId) =>
          void run(
            () => classroomApi.acceptInvitation(invitationId),
            'Joined classroom.',
            () => {
              if (classroomId) navigate(`${base}/${classroomId}`);
            },
            () => {
              patchPaginatedFilter<InvitationRecord>(
                client,
                [...classroomKeys.all, 'my-invitations'],
                item => item.id !== invitationId,
              );
              patchPaginatedFilter<InvitationNotificationRecord>(
                client,
                ['notifications', 'invitations'],
                item => item.invitationId !== invitationId,
              );
            },
          )
        }
        onDeclineInvitation={invitationId =>
          void run(
            () => classroomApi.declineInvitation(invitationId),
            'Invitation declined.',
            undefined,
            () => {
              patchPaginatedFilter<InvitationRecord>(
                client,
                [...classroomKeys.all, 'my-invitations'],
                item => item.id !== invitationId,
              );
              patchPaginatedFilter<InvitationNotificationRecord>(
                client,
                ['notifications', 'invitations'],
                item => item.invitationId !== invitationId,
              );
            },
          )
        }
        onClearFeedback={() => {
          setError('');
          setNotice('');
        }}
      />
  </ClassroomLayout>;

  return <>
    {id && <div>
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      {!content && model?.isLoading && <BackendSectionPendingSkeleton section={section} />}
      {content && <>
          {/* Tab 1: OVERVIEW */}
          {section === 'overview' && role === 'ADMIN' && (
            <BackendAdminOverview classId={id}
              activeMembersCount={model?.counts.members.status === 'ready' ? model.counts.members.value : undefined} />
          )}
          {section === 'overview' && role === 'TEACHER' && !isPreview && (
            <div className={model?.lessonsPending ? undefined : 'classroom-content-reveal'}>
              <ClassroomTeacherOverview
                classroom={content}
                lessons={model?.lessons ?? []}
                lessonTotal={model?.counts.lessons.status === 'ready' ? model.counts.lessons.value : undefined}
                lessonsPending={model?.lessonsPending}
                lessonsError={model?.lessonsError}
                assignmentsPending={model?.counts.assignments.status === 'loading'}
                assignmentsCount={model?.counts.assignments.status === 'ready' ? model.counts.assignments.value : undefined}
                quizzesPending={model?.counts.quizzes.status === 'loading'}
                quizzesCount={model?.counts.quizzes.status === 'ready' ? model.counts.quizzes.value : undefined}
                announcements={announcementsQuery.data?.items ?? []}
                announcementsCount={announcementsQuery.data?.pagination.totalElements}
                announcementsPending={announcementsQuery.isPending}
                announcementsError={announcementsQuery.isError ? announcementError(announcementsQuery.error) : undefined}
                onOpenAnnouncements={announcementId => setSearchParams(announcementId ? { tab: 'announcements', announcementId } : { tab: 'announcements' })}
              />
            </div>
          )}
          {section === 'overview' && (role === 'STUDENT' || isPreview) && model && (
            <div className={model.lessonsPending ? undefined : 'classroom-content-reveal'}>
              <ClassroomStudentOverview model={model} />
            </div>
          )}
          {section === 'classmates' && (role === 'STUDENT' || isPreview) && (
            <div className="classroom-content-reveal">
              <StudentClassmatesPanel classId={id} />
            </div>
          )}

          {/* Tab: ANNOUNCEMENTS */}
          {section === 'announcements' && role !== 'ADMIN' && (() => {
            const canManageAnnouncements =
              role === 'TEACHER' && !isPreview && resourcesSupported &&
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
              <div className={announcementsQuery.isPending ? 'mt-6' : 'mt-6 classroom-content-reveal'}>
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

          {section === 'members' && role === 'ADMIN' && !isPreview && resourcesSupported && (
            <AdminClassroomMembersAuditPanel
              classroomCode={content.classCode ?? ''}
              ownerName={('ownerName' in content && content.ownerName) || content.ownerId}
              ownerEmail={'ownerEmail' in content ? content.ownerEmail : undefined}
              members={members.data?.items.map(({ studentId, username, email, status, joinedAt }) => ({
                studentId, fullName: username.trim() || email.trim() || studentId, username, email, status, joinedAt,
              })) ?? []}
              totalElements={auditPagination?.totalElements}
              activeTotalCount={model?.counts.members.status === 'ready' ? model.counts.members.value : undefined}
              page={memberPage}
              totalPages={auditPagination?.totalPages}
              onPageChange={setMemberPage}
              loading={members.isPending}
              error={members.isError ? classroomError(members.error) : undefined}
            />
          )}

          {section === 'members' && role === 'TEACHER' && !isPreview && resourcesSupported && (
            <div className={members.isPending && !members.data ? undefined : 'classroom-content-reveal'}>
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
                onRemove={studentId =>
                  run(
                    () => classroomApi.removeMember(id, studentId),
                    'Student removed.',
                    undefined,
                    () => patchPaginatedFilter<ClassroomMemberRecord>(
                      client,
                      [...classroomKeys.all, 'members', id],
                      member => member.studentId !== studentId,
                    ),
                  )
                }
                onDirectAdd={identity => run(() => classroomApi.directAdd(id, identity), 'Student added.')}
                onApprove={requestId =>
                  run(
                    () => classroomApi.approve(id, requestId),
                    'Join request approved.',
                    undefined,
                    () => patchPaginatedFilter<JoinRequestRecord>(
                      client,
                      [...classroomKeys.all, 'requests', id],
                      req => req.id !== requestId,
                    ),
                  )
                }
                onReject={requestId =>
                  run(
                    () => classroomApi.reject(id, requestId),
                    'Join request rejected.',
                    undefined,
                    () => patchPaginatedFilter<JoinRequestRecord>(
                      client,
                      [...classroomKeys.all, 'requests', id],
                      req => req.id !== requestId,
                    ),
                  )
                }
                onInvite={(email, expiresAt) => run(() => classroomApi.invite(id, email, expiresAt), 'Invitation created.')}
                onRevoke={invitationId =>
                  run(
                    () => classroomApi.revoke(id, invitationId),
                    'Invitation revoked.',
                    undefined,
                    () => client.setQueriesData<PaginatedData<InvitationRecord>>(
                      { queryKey: [...classroomKeys.all, 'invitations', id] },
                      old =>
                        old
                          ? {
                              ...old,
                              items: old.items.map(item =>
                                item.id === invitationId ? { ...item, status: 'REVOKED' } : item,
                              ),
                            }
                          : old,
                    ),
                  )
                }
              />
            </div>
          )}

          {section === 'inspect' && role === 'ADMIN' && (
            <AdminClassroomInspectPanel mode="backend" classroomId={id} classroomStatus={content.status} classroomName={content.name} />
          )}
          {section === 'analytics' && role === 'ADMIN' && (
            <div className="classroom-content-reveal">
              <AdminClassAnalyticsPanel
                classroomId={id}
                classroomName={content.name}
                classroomCode={content.classCode ?? undefined}
                teacherName={'ownerName' in content ? content.ownerName : undefined}
                studentCount={
                  members.data?.pagination.totalElements ??
                  (model?.counts.members.status === 'ready' ? model.counts.members.value : undefined) ??
                  ('members' in content
                    ? content.members.filter(member => member.status === 'ACTIVE').length
                    : undefined)
                }
              />
            </div>
          )}
      </>}
    </div>}
    {confirmation && <ConfirmationModal
      isOpen={true} title={confirmation.title} description={confirmation.description}
      confirmLabel={confirmation.confirmLabel} variant={confirmation.variant}
      isConfirming={pending} errorMessage={error || null}
      onConfirm={async () => { if (await confirmation.action()) setConfirmation(null); }}
      onCancel={() => { setConfirmation(null); setError(''); }}
    />}
  </>;
}


function BackendAdminOverview({ classId, activeMembersCount }: { classId: string; activeMembersCount?: number }) {
  const byClassroomParams = { classroomId: classId, page: 0, size: 5 };
  const byTargetParams = { q: classId, page: 0, size: 5 };
  const trail = useQuery({
    queryKey: [...adminAuditKeys.all, 'classroom-overview', classId] as const,
    queryFn: async ({ signal }) => {
      const [byClassroom, byTarget] = await Promise.all([
        adminAuditApi.list(byClassroomParams, signal),
        adminAuditApi.list(byTargetParams, signal),
      ]);
      const seen = new Map<string, typeof byClassroom.items[number]>();
      for (const entry of [...byClassroom.items, ...byTarget.items]) {
        const matchesClassroom = entry.classroomId === classId || entry.targetId === classId;
        if (matchesClassroom && !seen.has(entry.id)) seen.set(entry.id, entry);
      }
      return Array.from(seen.values())
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 5);
    },
    retry: false,
  });

  return <div className="classroom-content-reveal space-y-4">
    <ClassroomPolicyOverview canHardDelete={(activeMembersCount ?? 0) > 0 ? false : undefined} />
    <RecentClassroomAuditTrail
      href={`/admin/security-audit?q=${encodeURIComponent(classId)}`}
      loading={trail.isPending}
      onRetry={trail.isError ? () => void trail.refetch() : undefined}
      entries={(trail.data ?? []).map(entry => ({
        id: entry.id,
        action: entry.action,
        actor: `${entry.actorUsername || entry.actorId || 'System'}${entry.actorRole ? ` (${entry.actorRole})` : ''}`,
        outcome: entry.outcome,
        reason: entry.reason,
        target: [entry.targetType, entry.targetId].filter(Boolean).join(' · '),
        createdAt: entry.createdAt,
      }))}
    />
  </div>;
}
