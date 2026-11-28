import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, CheckCircle2, Clock, Plus, Search } from 'lucide-react';
import type { PaginatedData } from '@/types/api';
import { LoadingValue } from '@/components/ui/LoadingScreen';
import { Button } from '@/components/ui/Button';
import { classroomError, type ClassroomRecord, type InvitationNotificationRecord } from '../api/classroomApi';
import type { DemoRole } from '../types';
import { BackendCreateClassroomModal, type BackendCreateClassroomInput } from './BackendCreateClassroomModal';
import { JoinClassroomModal } from './JoinClassroomModal';
import { ClassroomCardSkeleton, ClassroomCardView } from './ClassroomCardView';
import { ClassroomPageHeader } from './ClassroomPageHeader';
import { ClassroomStatsGrid, type StatCardItem } from './ClassroomStatsGrid';

type StatusFilter = 'ALL' | 'ACTIVE' | 'ARCHIVED';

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
  onAcceptInvitation: (invitationId: string, classroomId: string | null) => void;
  onDeclineInvitation: (invitationId: string) => void;
  onClearFeedback: () => void;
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

/**
 * Utilitarian Minimalist (Linear-style) classroom list workspace connected to real backend APIs.
 */
export function BackendClassroomListView({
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
  onAcceptInvitation,
  onDeclineInvitation,
  onClearFeedback,
}: BackendClassroomListViewProps) {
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
        eyebrow={role === 'TEACHER' ? 'INSTRUCTOR WORKSPACE' : role === 'ADMIN' ? 'ADMINISTRATION' : 'STUDENT WORKSPACE'}
        title={role === 'TEACHER' ? 'Classrooms & Teaching Spaces' : role === 'ADMIN' ? 'Global Classroom Administration' : 'My Classrooms & Learning Spaces'}
        description={role === 'TEACHER' ? 'Manage your courses, enrolled student rosters, and join settings.' : role === 'ADMIN' ? 'Overview and governance across institutional classrooms.' : 'Access your enrolled courses, view lessons, and track your learning progress.'}
        primaryAction={<Button size="sm" disabled={pending} onClick={() => {
          onClearFeedback();
          if (role === 'STUDENT') setIsJoinOpen(true); else setIsCreateOpen(true);
        }} className="h-10 px-4 bg-slate-900 text-white hover:bg-slate-800 rounded-xl font-semibold text-xs shadow-xs">
          <Plus size={15} className="mr-1.5 shrink-0" aria-hidden="true" />
          {role === 'STUDENT' ? 'Join Class' : role === 'ADMIN' ? 'Create for Teacher' : 'Create Class'}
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
              ] as const).map(tabItem => <button key={tabItem.id} type="button" role="tab" aria-selected={statusFilter === tabItem.id} data-active={statusFilter === tabItem.id} onClick={() => setStatusFilter(tabItem.id)} className="classroom-tab-btn">{tabItem.label} ({listData ? tabItem.count : <span className="loading-bone inline-block! w-2 h-[1em]! align-middle" aria-hidden="true" />})</button>)}
            </div>
            <div className="classroom-search-box">
              <Search size={14} className="classroom-search-icon" aria-hidden="true" />
              <input ref={searchInputRef} type="text" aria-label="Search classrooms" aria-describedby="classroom-page-filter-note" placeholder="Search classes by name or code..." value={search} onChange={event => setSearch(event.target.value)} className="classroom-search-input" />
            </div>
          </div>
          <p id="classroom-page-filter-note" className="mb-4 text-xs text-slate-500">Search and status filters apply to this page. Showing {listData ? filteredItems.length : <span className="loading-bone inline-block! w-2 h-[1em]! align-middle" aria-hidden="true" />} of {listData ? items.length : <span className="loading-bone inline-block! w-2 h-[1em]! align-middle" aria-hidden="true" />} classrooms on this page; {listData ? totalElements : <span className="loading-bone inline-block! w-2 h-[1em]! align-middle" aria-hidden="true" />} total.</p>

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
                {role === 'TEACHER' ? 'No teaching classrooms found' : role === 'ADMIN' ? 'No classrooms found' : items.length === 0 ? 'You are not enrolled in any classes' : 'No courses found'}
              </h3>
              <p className="classroom-empty-desc">
                {items.length > 0
                  ? role === 'ADMIN' ? 'No classroom records matched your administrative query on this page.' : 'No classroom matches your search or status filter on this page.'
                  : role === 'STUDENT'
                    ? 'Enter an 8-character class code provided by your instructor to join a classroom.'
                    : role === 'ADMIN'
                      ? 'There are currently no classrooms configured on the platform.'
                      : 'You have not created any classrooms yet. Click "Create Class" to set up your first course.'}
              </p>
              {items.length === 0 ? (
                <Button size="sm" className="mt-4 bg-slate-900 text-white hover:bg-slate-800 rounded-xl font-semibold text-xs" onClick={() => {
                  onClearFeedback();
                  if (role === 'STUDENT') setIsJoinOpen(true);
                  else setIsCreateOpen(true);
                }}>
                  <Plus size={14} className="mr-1.5" aria-hidden="true" />
                  {role === 'STUDENT' ? 'Join with Class Code' : role === 'ADMIN' ? 'Create First Classroom' : 'Create Class'}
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
              <span className="font-mono text-[11px] text-[#A5A4A0]">
                {notificationsPending && !notificationsData ? <LoadingValue width="2ch" /> : notificationsData?.pagination.totalElements}
              </span>
            )}
          </div>

          {notificationsPending && !notificationsData && (
            <div role="status">
              <span className="sr-only">Loading notifications…</span>
              <ul className="divide-y divide-[#EAEAEA]" aria-busy="true" aria-hidden="true">
                {[0, 1, 2].map(row => <li key={row} className="flex flex-col justify-between gap-3 py-3.5 text-xs sm:flex-row sm:items-center">
                  <div className="space-y-1 min-w-0">
                    <strong className="font-semibold text-[#111111]"><LoadingValue width="24ch" /></strong>
                    <p className="text-[#787774]"><LoadingValue width="32ch" /></p>
                    <p className="font-mono text-[11px] text-[#787774]">Status: <LoadingValue width="8ch" /> · Expires: <LoadingValue width="15ch" /></p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2"><LoadingValue width="18ch" /></div>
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
              <ul className="divide-y divide-[#EAEAEA]">
                {notificationsData.items.map(item => (
                  <li
                    key={item.id}
                    className="flex flex-col justify-between gap-3 py-3.5 text-xs sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <strong className="font-semibold text-[#111111]">
                        {item.title ?? item.classroomName}
                      </strong>
                      {item.message && <p className="text-[#787774]">{item.message}</p>}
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

                    <div className="flex flex-wrap items-center gap-2">
                      {!item.readAt && (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => onMarkNotificationRead(item.id)}
                          className="text-xs font-medium text-[#787774] underline underline-offset-2 hover:text-[#111111]"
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
                          to={item.actionUrl}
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
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#A5A4A0]">
        <span>
          {role !== 'STUDENT' ? (
            <>
              Press{' '}
              <kbd className="rounded border border-[#EAEAEA] bg-[#F7F6F3] px-1 text-[#787774]">
                N
              </kbd>{' '}
              to create classroom ·{' '}
            </>
          ) : null}
          Press{' '}
          <kbd className="rounded border border-[#EAEAEA] bg-[#F7F6F3] px-1 text-[#787774]">
            /
          </kbd>{' '}
          to search ·{' '}
          <kbd className="rounded border border-[#EAEAEA] bg-[#F7F6F3] px-1 text-[#787774]">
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
