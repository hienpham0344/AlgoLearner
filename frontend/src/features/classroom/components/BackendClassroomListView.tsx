import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, CheckCircle2, Clock, Plus, Search } from 'lucide-react';
import type { PaginatedData } from '@/types/api';
import { notificationHref } from '@/features/notification/notificationLinks';
import { LoadingValue } from '@/components/ui/LoadingScreen';
import { Button } from '@/components/ui/Button';
import { adminAccountsApi } from '@/features/admin/api/adminAccountsApi';
import { classroomApi, classroomError, type ClassroomRecord, type InvitationNotificationRecord } from '../api/classroomApi';
import { AdminClassroomTable, type AdminClassroomRow } from '../admin/components/AdminClassroomTable';
import { AdminTransferOwnerModal } from '../admin/components/AdminTransferOwnerModal';
import type { DemoRole } from '../types';
import { BackendCreateClassroomModal, type BackendCreateClassroomInput } from './BackendCreateClassroomModal';
import { JoinClassroomModal } from './JoinClassroomModal';
import { ClassroomCardSkeleton, ClassroomCardView } from './ClassroomCardView';
import { ClassroomPageHeader } from './ClassroomPageHeader';
import { ClassroomStatsGrid, type StatCardItem } from './ClassroomStatsGrid';
import { ConfirmationModal } from './ConfirmationModal';
import './classroom-notifications.css';

type StatusFilter = 'ALL' | 'ACTIVE' | 'ARCHIVED';
type DirectoryTeacher = { id: string; name: string; email: string };

interface BackendClassroomListViewProps {
  role: DemoRole;
  base: string;
  pending: boolean;
  error: string;
  notice: string;
  listData?: PaginatedData<ClassroomRecord>;
  listPending: boolean;
  listIsError: boolean;
  listError: unknown;
  onRetryList: () => void;
  pageNumber: number;
  onPageChange: (page: number) => void;
  notificationsData?: PaginatedData<InvitationNotificationRecord>;
  notificationsPending: boolean;
  notificationsIsError: boolean;
  notificationsError: unknown;
  notificationPage: number;
  onNotificationPageChange: (page: number) => void;
  onCreateClassroom: (
    input: BackendCreateClassroomInput,
    onCreated: (created: ClassroomRecord) => void,
  ) => void;
  onJoinByCode: (classCode: string, onJoined?: () => void) => void;
  onMarkNotificationRead: (notificationId: string) => void;
  markingNotificationId?: string;
  onAcceptInvitation: (invitationId: string, classroomId: string | null) => void;
  onDeclineInvitation: (invitationId: string) => void;
  onClearFeedback: () => void;
  teacherDirectory?: DirectoryTeacher[];
  onTransferClassroom?: (classroomId: string, targetTeacherId: string) => Promise<void>;
  onArchiveClassroom?: (classroomId: string) => Promise<void>;
  onUnarchiveClassroom?: (classroomId: string) => Promise<void>;
}

function MinimalPageControls({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-between border-t border-[#EAEAEA] pt-4 text-xs text-[#787774]">
      <span className="font-mono text-[11px]">
        Page {page + 1} of {totalPages}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page === 0}
          onClick={() => onPage(page - 1)}
          className="rounded-md border border-[#EAEAEA] bg-white px-3 py-1.5 text-xs font-medium text-[#2F3437] transition-colors hover:bg-[#F7F6F3] disabled:opacity-40"
        >
          Previous
        </button>
        <button
          type="button"
          disabled={page + 1 >= totalPages}
          onClick={() => onPage(page + 1)}
          className="rounded-md border border-[#EAEAEA] bg-white px-3 py-1.5 text-xs font-medium text-[#2F3437] transition-colors hover:bg-[#F7F6F3] disabled:opacity-40"
        >
          Next
        </button>
      </div>
    </div>
  );
}

export function BackendClassroomListView(props: BackendClassroomListViewProps) {
  if (props.role === 'ADMIN') return <BackendAdminClassroomList {...props} />;
  return <BackendRoleClassroomList {...props} role={props.role} />;
}

type AdminDialog = { type: 'create' } | { type: 'transfer' | 'archive'; row: AdminClassroomRow };

function BackendAdminClassroomList({
  base, pending, error, notice, listData, listPending, listIsError, listError, onRetryList,
  pageNumber, onPageChange, onCreateClassroom, onClearFeedback, teacherDirectory,
  onTransferClassroom = classroomApi.transferOwner,
  onArchiveClassroom = classroomApi.archive,
  onUnarchiveClassroom = classroomApi.unarchive,
}: BackendClassroomListViewProps) {
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<AdminDialog | null>(null);
  const [fetchedTeachers, setFetchedTeachers] = useState<DirectoryTeacher[] | null>(null);
  const [actionPending, setActionPending] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const inFlight = useRef(false);

  useEffect(() => {
    if (teacherDirectory !== undefined) return;
    let cancelled = false;
    setFetchedTeachers(null);
    void adminAccountsApi.list({ role: 'TEACHER', status: 'ACTIVE', size: 100 }).then(result => {
      if (cancelled) return;
      setFetchedTeachers(result.items.map(account => ({
        id: account.id,
        name: account.fullName?.trim() || account.username,
        email: account.email,
      })));
    }).catch(() => {
      if (!cancelled) setFetchedTeachers([]);
    });
    return () => { cancelled = true; };
  }, [teacherDirectory]);

  const teachers = teacherDirectory ?? fetchedTeachers ?? [];
  const ownerById = new Map(teachers.map(teacher => [teacher.id, teacher]));
  const rows = (listData?.items ?? []).map((record): AdminClassroomRow => ({
    id: record.id,
    name: record.name,
    description: record.description,
    classCode: record.classCode,
    status: record.status,
    owner: ownerById.get(record.ownerId) ?? { id: record.ownerId },
    activeStudentCount: null,
  }));
  const totalPages = listData?.pagination.totalPages ?? 0;
  const totalClassrooms = listData?.pagination.totalElements ?? rows.length;
  const activeClassrooms = rows.filter(row => row.status === 'ACTIVE').length;
  const transferTarget = dialog?.type === 'transfer' ? dialog.row : null;
  const archiveTarget = dialog?.type === 'archive' ? dialog.row : null;
  const archiveAction = archiveTarget?.status === 'ARCHIVED' ? 'Unarchive' : 'Archive';

  function clearFeedback() {
    setActionNotice('');
    setActionError('');
    onClearFeedback();
  }

  function openDialog(next: AdminDialog) {
    if (dialog) return;
    clearFeedback();
    setDialog(next);
  }

  function closeDialog() {
    if (inFlight.current || pending) return;
    clearFeedback();
    setDialog(null);
  }

  async function runAction(request: () => Promise<void>, successMessage: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setActionPending(true);
    setActionError('');
    try {
      await request();
    } catch (failure) {
      setActionError(classroomError(failure));
      return;
    } finally {
      inFlight.current = false;
      setActionPending(false);
    }
    setDialog(null);
    setActionNotice(successMessage);
    onRetryList();
  }

  return (
    <>
      <AdminClassroomTable
        base={base}
        rows={rows}
        metrics={{
          totalClassrooms,
          activeClassrooms,
          archivedClassrooms: rows.length - activeClassrooms,
          totalActiveStudents: null,
          pageScopeNote: totalPages > 1 || totalClassrooms > rows.length ? 'Showing this page' : undefined,
        }}
        isLoading={listPending && !listData}
        isError={listIsError}
        listError={listIsError ? classroomError(listError) : undefined}
        onRetry={onRetryList}
        notice={actionNotice || notice}
        error={dialog?.type === 'create' ? undefined : error}
        onClearFeedback={clearFeedback}
        actionsDisabled={pending || actionPending}
        dialogOpen={Boolean(dialog)}
        onCreateForTeacher={() => openDialog({ type: 'create' })}
        onTransfer={row => openDialog({ type: 'transfer', row })}
        onToggleArchive={row => openDialog({ type: 'archive', row })}
        footer={totalPages > 1 && <MinimalPageControls page={pageNumber} totalPages={totalPages} onPage={onPageChange} />}
      />
      <BackendCreateClassroomModal
        isOpen={dialog?.type === 'create'}
        role="ADMIN"
        pending={pending}
        error={error}
        onClose={closeDialog}
        onSubmit={input => onCreateClassroom(input, created => {
          setDialog(null);
          navigate(`${base}/${encodeURIComponent(created.id)}`);
        })}
      />
      {transferTarget && (
        <AdminTransferOwnerModal
          isOpen
          classroom={{ id: transferTarget.id, name: transferTarget.name, ownerId: transferTarget.owner.id, ownerName: ownerById.get(transferTarget.owner.id)?.name }}
          teachers={teachers}
          teachersLoading={teacherDirectory === undefined && fetchedTeachers === null}
          pending={actionPending}
          error={actionError}
          onClose={closeDialog}
          onSubmit={teacherId => void runAction(
            () => onTransferClassroom(transferTarget.id, teacherId),
            `Ownership transferred for ${transferTarget.name}.`,
          )}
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
          isConfirming={actionPending}
          errorMessage={actionError}
          onCancel={closeDialog}
          onConfirm={() => runAction(
            () => archiveTarget.status === 'ACTIVE' ? onArchiveClassroom(archiveTarget.id) : onUnarchiveClassroom(archiveTarget.id),
            `Classroom ${archiveTarget.status === 'ACTIVE' ? 'archived' : 'unarchived'}: ${archiveTarget.name}.`,
          )}
        />
      )}
    </>
  );
}

/**
 * Utilitarian Minimalist (Linear-style) classroom list workspace connected to real backend APIs.
 */
function BackendRoleClassroomList({
  role,
  base,
  pending,
  error,
  notice,
  listData,
  listPending,
  listIsError,
  listError,
  onRetryList,
  pageNumber,
  onPageChange,
  notificationsData,
  notificationsPending,
  notificationsIsError,
  notificationsError,
  notificationPage,
  onNotificationPageChange,
  onCreateClassroom,
  onJoinByCode,
  onMarkNotificationRead,
  markingNotificationId,
  onAcceptInvitation,
  onDeclineInvitation,
  onClearFeedback,
}: BackendClassroomListViewProps & { role: Exclude<DemoRole, 'ADMIN'> }) {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isJoinOpen, setIsJoinOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const items = listData?.items ?? [];
  const totalElements = listData?.pagination.totalElements ?? items.length;
  const activeCount = useMemo(
    () => items.filter(c => c.status === 'ACTIVE').length,
    [items],
  );
  const archivedCount = useMemo(
    () => items.filter(c => c.status === 'ARCHIVED').length,
    [items],
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(classroom => {
      if (statusFilter !== 'ALL' && classroom.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        classroom.name.toLowerCase().includes(q) ||
        (classroom.description || '').toLowerCase().includes(q) ||
        (classroom.classCode || '').toLowerCase().includes(q)
      );
    });
  }, [items, search, statusFilter]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isCreateOpen) return;
      const target = event.target as HTMLElement | null;
      const isEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);

      if (event.key === 'Escape' && search) {
        setSearch('');
        return;
      }
      if (isEditable || event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === '/') {
        event.preventDefault();
        searchInputRef.current?.focus();
      } else if ((event.key === 'n' || event.key === 'N') && role !== 'STUDENT') {
        event.preventDefault();
        onClearFeedback();
        setIsCreateOpen(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCreateOpen, onClearFeedback, role, search]);

  return (
    <div className="classroom-workspace-shell">
      <ClassroomPageHeader
        eyebrow={role === 'TEACHER' ? 'INSTRUCTOR WORKSPACE' : 'STUDENT WORKSPACE'}
        title={role === 'TEACHER' ? 'Classrooms & Teaching Spaces' : 'My Classrooms & Learning Spaces'}
        description={role === 'TEACHER' ? 'Manage your courses, enrolled student rosters, and join settings.' : 'Access your enrolled courses, view lessons, and track your learning progress.'}
        primaryAction={<Button size="sm" disabled={pending} onClick={() => {
          onClearFeedback();
          if (role === 'STUDENT') setIsJoinOpen(true); else setIsCreateOpen(true);
        }} className="h-10 px-4 bg-slate-900 text-white hover:bg-slate-800 rounded-xl font-semibold text-xs shadow-xs">
          <Plus size={15} className="mr-1.5 shrink-0" aria-hidden="true" />
          {role === 'STUDENT' ? 'Join Class' : 'Create Class'}
        </Button>}
      />
      {(listData || listPending) && <ClassroomStatsGrid loading={listPending && !listData} stats={[
        { id: 'all-classes', label: role === 'STUDENT' ? 'Enrolled Workspaces' : 'All Classrooms', value: totalElements, helperText: role === 'TEACHER' ? 'Teaching spaces you own' : role === 'STUDENT' ? 'Your enrolled learning spaces' : 'Classrooms available to your account', icon: <BookOpen size={16} /> },
        { id: 'active-classes', label: 'Active Classes', value: activeCount, helperText: 'On this page', icon: <CheckCircle2 size={16} /> },
        { id: 'archived-classes', label: 'Archived Classes', value: archivedCount, helperText: 'On this page', icon: <Clock size={16} /> },
      ] satisfies StatCardItem[]} />}

      {/* Alerts & Status Feedback */}
      {error && !isCreateOpen && (
        <p
          role="alert"
          className="mt-4 rounded-md border border-[#F5C2C4] bg-[#FDEBEC] px-3.5 py-2.5 text-xs text-[#9F2F2D]"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="mt-4 rounded-md border border-[#C6DEC3] bg-[#EDF3EC] px-3.5 py-2.5 text-xs text-[#346538]"
        >
          {notice}
        </p>
      )}

      {/* Loading & Error States */}
      {listIsError && (
        <p
          role="alert"
          className="mt-6 rounded-md border border-[#F5C2C4] bg-[#FDEBEC] px-4 py-3 text-xs text-[#9F2F2D]"
        >
          {classroomError(listError)}{' '}
          <button
            type="button"
            className="ml-2 font-semibold underline"
            onClick={onRetryList}
          >
            Retry
          </button>
        </p>
      )}

      {/* Filter Bar & Classroom List */}
      {(listData || listPending) && (
        <section className="mt-5">
          <div className="classroom-toolbar">
            <div className="classroom-tabs" role="tablist" aria-label="Classroom status filter">
              {([
                { id: 'ALL', label: role === 'STUDENT' ? 'Enrolled Classes' : 'All Classes', count: items.length },
                { id: 'ACTIVE', label: 'Active', count: activeCount },
                { id: 'ARCHIVED', label: 'Archived', count: archivedCount },
              ] as const).map((tabItem, index, listTabs) => (
                <button
                  key={tabItem.id}
                  type="button"
                  role="tab"
                  tabIndex={statusFilter === tabItem.id ? 0 : -1}
                  aria-selected={statusFilter === tabItem.id}
                  data-active={statusFilter === tabItem.id}
                  onClick={() => setStatusFilter(tabItem.id)}
                  onKeyDown={event => {
                    let nextIndex: number | null = null;
                    if (event.key === 'ArrowRight') nextIndex = (index + 1) % listTabs.length;
                    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + listTabs.length) % listTabs.length;
                    else if (event.key === 'Home') nextIndex = 0;
                    else if (event.key === 'End') nextIndex = listTabs.length - 1;
                    if (nextIndex === null) return;
                    event.preventDefault();
                    setStatusFilter(listTabs[nextIndex].id);
                    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus();
                  }}
                  className="classroom-tab-btn"
                >
                  {tabItem.label} ({listData ? tabItem.count : <span className="loading-bone inline-block! w-2 h-[1em]! align-middle" aria-hidden="true" />})
                </button>
              ))}
            </div>
            <div className="classroom-search-box">
              <Search size={14} className="classroom-search-icon" aria-hidden="true" />
              <input ref={searchInputRef} type="text" aria-label="Search classrooms" aria-describedby="classroom-page-filter-note" placeholder="Search classes by name or code..." value={search} onChange={event => setSearch(event.target.value)} className="classroom-search-input" />
            </div>
          </div>
          <p id="classroom-page-filter-note" className="mb-4 text-xs text-slate-600">Search and status filters apply to this page. Showing {listData ? filteredItems.length : <span className="loading-bone inline-block! w-2 h-[1em]! align-middle" aria-hidden="true" />} of {listData ? items.length : <span className="loading-bone inline-block! w-2 h-[1em]! align-middle" aria-hidden="true" />} classrooms on this page; {listData ? totalElements : <span className="loading-bone inline-block! w-2 h-[1em]! align-middle" aria-hidden="true" />} total.</p>

          {/* Canonical demo empty and no-match presentation. */}
          {listPending && !listData ? (
            <div role="status" aria-live="polite">
              <span className="sr-only">Loading classrooms…</span>
              <div className="classroom-card-grid" aria-busy="true">
                {[0, 1, 2].map(index => <ClassroomCardSkeleton key={index} showClassCode={role !== 'STUDENT'} isEnrolled={role === 'STUDENT'} />)}
              </div>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="classroom-empty-state">
              <div className="classroom-empty-icon"><BookOpen size={24} aria-hidden="true" /></div>
              <h3 className="classroom-empty-title">
                {role === 'TEACHER' ? 'No teaching classrooms found' : items.length === 0 ? 'You are not enrolled in any classes' : 'No courses found'}
              </h3>
              <p className="classroom-empty-desc">
                {items.length > 0
                  ? 'No classroom matches your search or status filter on this page.'
                  : role === 'STUDENT'
                    ? 'Enter an 8-character class code provided by your instructor to join a classroom.'
                    : 'You have not created any classrooms yet. Click "Create Class" to set up your first course.'}
              </p>
              {items.length === 0 ? (
                <Button size="sm" className="mt-4 bg-slate-900 text-white hover:bg-slate-800 rounded-xl font-semibold text-xs" onClick={() => {
                  onClearFeedback();
                  if (role === 'STUDENT') setIsJoinOpen(true);
                  else setIsCreateOpen(true);
                }}>
                  <Plus size={14} className="mr-1.5" aria-hidden="true" />
                  {role === 'STUDENT' ? 'Join with Class Code' : 'Create Class'}
                </Button>
              ) : (
                <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => {
                  setSearch('');
                  setStatusFilter('ALL');
                }}>Reset filters</Button>
              )}
            </div>
          ) : (
            <div className="classroom-card-grid">
              {filteredItems.map(classroom => {
                const destination = `${base}/${encodeURIComponent(classroom.id)}`;
                return <ClassroomCardView
                  key={classroom.id}
                  classroom={classroom}
                  destinationUrl={destination}
                  showClassCode={role !== 'STUDENT'}
                  isEnrolled={role === 'STUDENT'}
                  additionalAction={role !== 'STUDENT' && classroom.status === 'ACTIVE' ? <Link to={`${destination}?tab=settings`} className="text-xs font-semibold text-slate-600 hover:text-slate-900">Settings</Link> : undefined}
                />;
              })}
            </div>
          )}

          <MinimalPageControls
            page={pageNumber}
            totalPages={listData?.pagination.totalPages ?? 0}
            onPage={onPageChange}
          />
        </section>
      )}

      {/* Student Notifications / Invitations Section */}
      {role === 'STUDENT' && (
        <section id="invitations" className="mt-8 rounded-md border border-[#EAEAEA] bg-white p-5">
          <div className="flex items-center justify-between border-b border-[#EAEAEA] pb-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#111111]">
              Notifications
            </h2>
            {(notificationsData || notificationsPending) && (
              <span className="font-mono text-[11px] text-slate-600">
                {notificationsPending && !notificationsData ? <LoadingValue width="2ch" /> : notificationsData?.pagination.totalElements}
              </span>
            )}
          </div>

          {notificationsPending && !notificationsData && (
            <div role="status">
              <span className="sr-only">Loading notifications…</span>
              <ul className="classroom-notification-list" aria-busy="true" aria-hidden="true">
                {[0, 1, 2].map(row => <li key={row} className="classroom-notification-item">
                  <span className="classroom-notification-indicator" />
                  <div className="classroom-notification-copy">
                    <strong className="classroom-notification-title"><LoadingValue width="24ch" /></strong>
                    <p className="classroom-notification-message"><LoadingValue width="32ch" /></p>
                  </div>
                  <div className="classroom-notification-actions"><LoadingValue width="18ch" /></div>
                </li>)}
              </ul>
            </div>
          )}
          {notificationsIsError && (
            <p role="alert" className="mt-3 text-xs text-[#9F2F2D]">
              {classroomError(notificationsError)}
            </p>
          )}
          {notificationsData && (
            <>
              {notificationsData.items.length === 0 && (
                <p className="pt-4 text-xs text-[#787774]">No notifications yet.</p>
              )}
              <ul className="classroom-notification-list" aria-label="Classroom notifications">
                {notificationsData.items.map(item => (
                  <li
                    key={item.id}
                    className="classroom-notification-item"
                    data-unread={!item.readAt}
                    data-notification-id={item.id}
                  >
                    <span className="classroom-notification-indicator" aria-hidden="true" />
                    <div className="classroom-notification-copy">
                      <span className="sr-only">{item.readAt ? 'Read notification: ' : 'Unread notification: '}</span>
                      <strong className="classroom-notification-title">
                        {item.title ?? item.classroomName}
                      </strong>
                      {item.message && <p className="classroom-notification-message">{item.message}</p>}
                      {item.expiresAt && (
                        <p className="font-mono text-[11px] text-[#787774]">
                          Status: {item.status} · Expires:{' '}
                          {new Intl.DateTimeFormat('en-US', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                            timeZone: 'Asia/Ho_Chi_Minh',
                          }).format(new Date(item.expiresAt))}
                        </p>
                      )}
                      {(item.status === 'REVOKED' || item.status === 'EXPIRED') && (
                        <p className="text-[11px] text-[#9F2F2D]">Invitation has expired.</p>
                      )}
                    </div>

                    <div className="classroom-notification-actions">
                      {item.readAt ? <span className="classroom-notification-read-label">Read</span> : (
                        <button
                          type="button"
                          disabled={markingNotificationId === item.id}
                          onClick={() => onMarkNotificationRead(item.id)}
                          className="classroom-notification-mark"
                        >
                          Mark as read
                        </button>
                      )}
                      {item.status === 'PENDING' && item.invitationId && (
                        <>
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => onAcceptInvitation(item.invitationId!, item.classroomId)}
                            className="rounded-md bg-[#111111] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2F3437] disabled:opacity-50"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => onDeclineInvitation(item.invitationId!)}
                            className="rounded-md border border-[#EAEAEA] bg-white px-3 py-1.5 text-xs font-medium text-[#787774] hover:bg-[#F7F6F3] hover:text-[#111111] disabled:opacity-50"
                          >
                            Decline
                          </button>
                        </>
                      )}
                      {item.type !== 'CLASS_INVITATION' && item.actionUrl && (
                        <Link
                          to={notificationHref(item.actionUrl, role)}
                          className="text-xs font-medium text-[#111111] underline underline-offset-2"
                        >
                          View details
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <MinimalPageControls
                page={notificationPage}
                totalPages={notificationsData.pagination.totalPages}
                onPage={onNotificationPageChange}
              />
            </>
          )}
        </section>
      )}

      {/* Keyboard Shortcuts Footer Hint */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-600">
        <span>
          {role !== 'STUDENT' ? (
            <>
              Press{' '}
              <kbd className="rounded border border-[#EAEAEA] bg-[#F7F6F3] px-1 text-slate-600">
                N
              </kbd>{' '}
              to create classroom ·{' '}
            </>
          ) : null}
          Press{' '}
          <kbd className="rounded border border-[#EAEAEA] bg-[#F7F6F3] px-1 text-slate-600">
            /
          </kbd>{' '}
          to search ·{' '}
          <kbd className="rounded border border-[#EAEAEA] bg-[#F7F6F3] px-1 text-slate-600">
            Esc
          </kbd>{' '}
          to clear
        </span>
      </div>

      {/* Shared segmented-code dialog; the API adapter closes only after success. */}
      {role === 'STUDENT' && <JoinClassroomModal
        isOpen={isJoinOpen}
        pending={pending}
        error={error}
        onClose={() => {
          if (pending) return;
          onClearFeedback();
          setIsJoinOpen(false);
        }}
        onJoin={code => onJoinByCode(code, () => setIsJoinOpen(false))}
      />}

      {/* Create Classroom Modal (Teacher / Admin) */}
      <BackendCreateClassroomModal
        isOpen={isCreateOpen}
        role={role}
        pending={pending}
        error={error}
        onClose={() => {
          onClearFeedback();
          setIsCreateOpen(false);
        }}
        onSubmit={input =>
          onCreateClassroom(input, created => {
            setIsCreateOpen(false);
            navigate(`${base}/${created.id}`);
          })
        }
      />
    </div>
  );
}
