import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronRight,
  Flag,
  LockOpen,
  MoreHorizontal,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { LoadingScreen, LoadingValue } from '@/components/ui/LoadingScreen';
import { Select } from '@/components/ui/Select';
import type { ApiErrorResponse, PaginatedData } from '@/types/api';
import type { UserRole } from '@/features/auth/types';
import {
  adminAccountKeys,
  adminAccountsApi,
  createAdminAccount,
  type AdminAccountView,
  type CreateAdminAccountRequest,
} from '../api/adminAccountsApi';
import { adminAuditKeys } from '../api/adminAuditApi';
import { useAdminMockStore } from '../store/adminMockStore';
import type { AdminAccountRecord, AdminAccountRole, AdminAccountStatus } from '../types/admin';
import { formatUtcToVn } from '../utils/adminFormatters';
import {
  AdminPageHeader,
  AdminPrototypeBanner,
  ReasonConfirmModal,
} from '../components/AdminEditorialPrimitives';
import {
  AccountViolationsDrawer,
  type AccountDetailAction,
  type AccountDetailSection,
  type AccountViolationFeedback,
} from '../components/AccountViolationsDrawer';
import { AddAccountDrawer } from '../components/AddAccountDrawer';
import '@/features/dashboard/styles/role-dashboard.css';
import '@/features/classroom/styles/classroom.css';
import '../styles/admin-editorial.css';

const LIVE_PAGE_SIZE = 20;
const MAX_ACTION_REASON_LENGTH = 500;

const errorMessage = (error: unknown) => {
  if (isAxiosError<ApiErrorResponse>(error)) {
    const fieldMessage = error.response?.data?.errors?.[0]?.message;
    if (fieldMessage) return fieldMessage;
    return error.response?.data?.message || 'Unable to update account.';
  }
  return 'Unable to connect to the server.';
};

type LiveMutationAction =
  | { kind: 'suspend'; account: AdminAccountView; reason: string; endsAt: string | null }
  | { kind: 'unsuspend' | 'reactivate'; account: AdminAccountView; reason: string };

type LiveStatusTab =
  | 'ALL'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'TEMPORARILY_LOCKED'
  | 'DEACTIVATED'
  | 'PENDING_VERIFICATION';
type LiveRoleFilter = 'ALL' | UserRole;
type LiveActionKind = 'suspend' | 'unsuspend' | 'reactivate';

interface PendingLiveAction {
  kind: LiveActionKind;
  account: AdminAccountView;
}

type DefensivePagination = PaginatedData<AdminAccountView>['pagination'] & {
  first?: boolean;
  last?: boolean;
};

type DemoStatusTab = 'ALL' | 'ACTIVE' | 'SUSPENDED' | 'TEMPORARILY_LOCKED' | 'DEACTIVATED' | 'FLAGGED';
type RoleFilter = 'ALL' | AdminAccountRole;
type DemoMutationKind = 'suspend' | 'unsuspend' | 'unlock' | 'deactivate' | 'reactivate';

interface PendingDemoAction {
  kind: DemoMutationKind;
  account: AdminAccountRecord;
}

type AccountDrawerSelection = (
  | { mode: 'demo'; accountId: string }
  | { mode: 'live'; account: AdminAccountView }
) & { section: AccountDetailSection; requestKey: number };

const LIVE_STATUS_TABS: ReadonlyArray<{
  id: LiveStatusTab;
  label: string;
  tone?: StatusDotTone;
  title?: string;
}> = [
  { id: 'ALL', label: 'All' },
  { id: 'ACTIVE', label: 'Active', tone: 'sage' },
  { id: 'SUSPENDED', label: 'Suspended', tone: 'crimson' },
  { id: 'TEMPORARILY_LOCKED', label: 'Locked', tone: 'amber', title: 'Temporarily locked' },
  { id: 'DEACTIVATED', label: 'Deactivated', tone: 'neutral' },
  { id: 'PENDING_VERIFICATION', label: 'Pending', tone: 'ink' },
];

type StatusDotTone = 'sage' | 'crimson' | 'amber' | 'neutral' | 'ink';

function statusDotTone(status: string): StatusDotTone {
  switch (status) {
    case 'ACTIVE':
      return 'sage';
    case 'SUSPENDED':
      return 'crimson';
    case 'TEMPORARILY_LOCKED':
      return 'amber';
    case 'DEACTIVATED':
      return 'neutral';
    case 'PENDING_VERIFICATION':
      return 'ink';
    default:
      return 'neutral';
  }
}

function statusDisplayLabel(status: AdminAccountStatus | string): string {
  switch (status) {
    case 'ACTIVE':
      return 'Active';
    case 'SUSPENDED':
      return 'Suspended';
    case 'TEMPORARILY_LOCKED':
      return 'Temp. Locked';
    case 'DEACTIVATED':
      return 'Deactivated';
    case 'PENDING_VERIFICATION':
      return 'Pending';
    default:
      return status;
  }
}

function roleClassName(role: string): string {
  if (role === 'TEACHER') return 'admin-acct-role admin-acct-role--teacher';
  if (role === 'ADMIN') return 'admin-acct-role admin-acct-role--admin';
  return 'admin-acct-role admin-acct-role--student';
}

function roleLabel(role: string): string {
  if (role === 'TEACHER') return 'Teacher';
  if (role === 'ADMIN') return 'Admin';
  return 'Student';
}

function avatarClassName(role: string): string {
  if (role === 'TEACHER') return 'admin-acct-avatar admin-acct-avatar--teacher';
  if (role === 'ADMIN') return 'admin-acct-avatar admin-acct-avatar--admin';
  return 'admin-acct-avatar admin-acct-avatar--student';
}

function getInitials(fullName: string | null | undefined, username: string): string {
  const source = (fullName?.trim() || username.trim()).replace(/[_.-]+/g, ' ');
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase() || '?';
}

function countActiveViolations(account: AdminAccountRecord): number {
  return account.violations.reduce((total, violation) => (violation.revokedAt ? total : total + 1), 0);
}

function convertVnDateTimeLocalToUtcIso(localValue: string): string | null {
  const trimmed = localValue.trim();
  if (!trimmed) return null;
  const normalized = trimmed.length === 16 ? `${trimmed}:00+07:00` : `${trimmed}+07:00`;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function getModalMeta(action: { kind: DemoMutationKind; account: { username: string } }): {
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'crimson' | 'sage' | 'amber';
} {
  const handle = `@${action.account.username}`;
  switch (action.kind) {
    case 'suspend':
      return {
        title: `Suspend ${handle}`,
        description:
          'Suspending blocks sign-in and active sessions immediately. Leave expiry blank for an indefinite suspension. Recorded in Security Audit Log.',
        confirmLabel: 'Confirm Suspension',
        tone: 'crimson',
      };
    case 'unsuspend':
      return {
        title: `Unsuspend ${handle}`,
        description:
          'Restores account access according to its email verification status and records the reason in Security Audit Log.',
        confirmLabel: 'Unsuspend Account',
        tone: 'sage',
      };
    case 'unlock':
      return {
        title: `Unlock ${handle}`,
        description:
          'Clears the temporary login lock immediately so the user can authenticate again. Recorded in Security Audit Log.',
        confirmLabel: 'Unlock Account',
        tone: 'sage',
      };
    case 'deactivate':
      return {
        title: `Deactivate ${handle}`,
        description:
          'Deactivates the account without changing its assigned role (Student/Teacher role switching is never permitted). Recorded in Security Audit Log.',
        confirmLabel: 'Deactivate Account',
        tone: 'crimson',
      };
    case 'reactivate':
      return {
        title: `Reactivate ${handle}`,
        description:
          'Restores a deactivated account to active service and records the decision in Security Audit Log.',
        confirmLabel: 'Reactivate Account',
        tone: 'sage',
      };
  }
}

interface AccountRowActionItem extends AccountDetailAction {
  tone?: 'default' | 'sage' | 'amber' | 'crimson';
  icon: 'details' | 'violations' | DemoMutationKind;
  dividerBefore?: boolean;
}

const ACCOUNT_STATUS_ACTIONS: ReadonlyArray<{
  kind: DemoMutationKind;
  label: string;
  tone: AccountRowActionItem['tone'];
  eligible: (status: string) => boolean;
}> = [
  { kind: 'unlock', label: 'Unlock login', tone: 'sage', eligible: (status) => status === 'TEMPORARILY_LOCKED' },
  { kind: 'unsuspend', label: 'Unsuspend account', tone: 'sage', eligible: (status) => status === 'SUSPENDED' },
  { kind: 'reactivate', label: 'Reactivate account', tone: 'sage', eligible: (status) => status === 'DEACTIVATED' },
  { kind: 'suspend', label: 'Suspend account…', tone: 'amber', eligible: (status) => status === 'ACTIVE' || status === 'TEMPORARILY_LOCKED' },
  { kind: 'deactivate', label: 'Deactivate account…', tone: 'crimson', eligible: (status) => status !== 'DEACTIVATED' },
];

function isProtectedAccount(account: { id: string; role: string }, currentUserId?: string) {
  return account.role === 'ADMIN' || account.id === currentUserId;
}

function isLiveAction(kind: DemoMutationKind): kind is LiveActionKind {
  return kind !== 'unlock' && kind !== 'deactivate';
}

function accountMenuItems(
  activeViolations: number,
  openDetails: (section: AccountDetailSection) => void,
  actions: readonly AccountRowActionItem[],
): AccountRowActionItem[] {
  return [
    { id: 'details', label: 'View details', icon: 'details', onSelect: () => openDetails('overview') },
    {
      id: 'violations',
      label: activeViolations ? `Manage violations (${activeViolations})` : 'Manage violations',
      icon: 'violations',
      onSelect: () => openDetails('violations'),
    },
    ...actions,
  ];
}

function handleAccountRowClick(event: ReactMouseEvent<HTMLLIElement>, onOpen: () => void) {
  if (
    (event.target instanceof Element &&
      event.target.closest('button, a, [role="menu"], [role="menuitem"], input')) ||
    window.getSelection()?.toString().trim()
  ) return;

  event.currentTarget.querySelector<HTMLButtonElement>('.admin-acct-name')?.focus();
  onOpen();
}

function AccountNameButton({ name, username, selected, onOpen }: {
  name: string;
  username: string;
  selected: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className="admin-acct-name"
      aria-label={`View details for ${name} (@${username})`}
      aria-expanded={selected}
      onClick={(event) => {
        event.stopPropagation();
        event.currentTarget.focus();
        onOpen();
      }}
    >
      {name}
    </button>
  );
}

interface AccountRowActionsProps {
  username: string;
  isOpen: boolean;
  flipUp: boolean;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  menuItems: readonly AccountRowActionItem[];
}

const enabledMenuItemSelector = 'button[role="menuitem"]:not(:disabled)';

function renderActionIcon(icon: AccountRowActionItem['icon']) {
  switch (icon) {
    case 'details':
      return <ChevronRight size={13} aria-hidden="true" />;
    case 'violations':
      return <ShieldAlert size={13} aria-hidden="true" />;
    case 'unlock':
      return <LockOpen size={13} aria-hidden="true" />;
    case 'unsuspend':
      return <ShieldCheck size={13} aria-hidden="true" />;
    case 'reactivate':
      return <UserCheck size={13} aria-hidden="true" />;
    case 'suspend':
      return <Ban size={13} aria-hidden="true" />;
    case 'deactivate':
      return <UserMinus size={13} aria-hidden="true" />;
  }
}

function AccountRowActions({
  username,
  isOpen,
  flipUp,
  onToggleMenu,
  onCloseMenu,
  menuItems,
}: AccountRowActionsProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (isOpen) {
      menuRef.current?.querySelector<HTMLButtonElement>(enabledMenuItemSelector)?.focus();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        onCloseMenu();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [isOpen, onCloseMenu]);

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (!isOpen) return;

    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
      }
      // Let native Tab navigation continue from the trigger after closing the menu.
      triggerRef.current?.focus();
      onCloseMenu();
      return;
    }

    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(enabledMenuItemSelector) ?? [],
    );
    if (items.length === 0) return;

    const currentIndex = items.findIndex((item) => item === event.target);
    let nextIndex: number;
    switch (event.key) {
      case 'ArrowDown':
        nextIndex = (currentIndex + 1) % items.length;
        break;
      case 'ArrowUp':
        nextIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = items.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    items[nextIndex]?.focus();
  }

  if (menuItems.length === 0) {
    return <div className="admin-acct-actions" />;
  }

  return (
    <div
      ref={containerRef}
      className="admin-acct-actions"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={handleKeyDown}
      onBlur={(event) => {
        if (isOpen && !containerRef.current?.contains(event.relatedTarget)) {
          onCloseMenu();
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="admin-acct-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        aria-label={`Actions for ${username}`}
        onClick={onToggleMenu}
      >
        <MoreHorizontal size={16} aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={`Account actions for ${username}`}
          className={`admin-acct-menu${flipUp ? ' admin-acct-menu--up' : ''}`}
        >
          {menuItems.map((item) => (
            <div key={item.id}>
              {item.dividerBefore && <div className="admin-acct-menu-divider" role="separator" />}
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={item.disabled}
                className={`admin-acct-menu-item${
                  item.tone && item.tone !== 'default'
                    ? ` admin-acct-menu-item--${item.tone}`
                    : ''
                }`}
                onClick={() => {
                  triggerRef.current?.focus();
                  onCloseMenu();
                  item.onSelect();
                }}
              >
                {renderActionIcon(item.icon)}
                <span>{item.label}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AccountLedgerHeader({ timeLabel }: { timeLabel: string }) {
  return (
    <div className="admin-acct-head-bar" aria-hidden="true">
      <span>User</span>
      <span>Role</span>
      <span>Status</span>
      <span className="admin-acct-head-right admin-acct-head-time">{timeLabel}</span>
      <span />
    </div>
  );
}

function LiveAccountSkeletonRow() {
  return (
    <li className="admin-acct-row">
      <div className="admin-acct-user">
        <span className="admin-acct-avatar admin-acct-avatar--student" aria-hidden="true" />
        <div className="admin-acct-main">
          <div className="admin-acct-identity">
            <span className="admin-acct-name">
              <LoadingValue width="13ch" />
            </span>
          </div>
          <div className="admin-acct-email">
            <LoadingValue width="24ch" />
          </div>
        </div>
      </div>
      <div className="admin-acct-role">
        <LoadingValue width="7ch" />
      </div>
      <div className="admin-acct-status-cell">
        <LoadingValue width="10ch" />
      </div>
      <div className="admin-acct-time">
        <LoadingValue width="13ch" />
      </div>
      <div className="admin-acct-actions" />
    </li>
  );
}

export function AdminAccountsPage() {
  const { user, isLoading } = useAuth();
  const isDemoMode = useIsDemoMode();
  const queryClient = useQueryClient();
  const controlId = useId();
  const directoryRef = useRef<HTMLDivElement>(null);
  const [createDrawerMode, setCreateDrawerMode] = useState<'demo' | 'live' | null>(null);

  // Live backend state (!isDemoMode)
  const [page, setPage] = useState(0);
  const [liveStatusTab, setLiveStatusTab] = useState<LiveStatusTab>('ALL');
  const [liveRoleFilter, setLiveRoleFilter] = useState<LiveRoleFilter>('ALL');
  const [liveSearchInput, setLiveSearchInput] = useState('');
  const [debouncedLiveSearch, setDebouncedLiveSearch] = useState('');
  const [drawerSelection, setDrawerSelection] = useState<AccountDrawerSelection | null>(null);
  const drawerRequestKey = useRef(0);
  const [pendingLiveAction, setPendingLiveAction] = useState<PendingLiveAction | null>(null);
  const [liveSuspendEndsAtLocal, setLiveSuspendEndsAtLocal] = useState('');
  const [liveModalError, setLiveModalError] = useState<string | null>(null);
  const [liveFeedback, setLiveFeedback] = useState<AccountViolationFeedback | null>(null);
  const [openMenuAccountId, setOpenMenuAccountId] = useState<string | null>(null);

  useEffect(() => {
    setCreateDrawerMode(null);
    setDrawerSelection(null);
    setPendingAction(null);
    setPendingLiveAction(null);
  }, [isDemoMode]);

  useEffect(() => {
    const trimmed = liveSearchInput.trim();
    if (trimmed === debouncedLiveSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedLiveSearch(trimmed);
      setPage(0);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [liveSearchInput, debouncedLiveSearch]);

  const liveListParams = useMemo(
    () => ({
      page,
      size: LIVE_PAGE_SIZE,
      q: debouncedLiveSearch,
      role: liveRoleFilter,
      status: liveStatusTab,
    }),
    [debouncedLiveSearch, liveRoleFilter, liveStatusTab, page],
  );

  const accountsQuery = useQuery({
    queryKey: adminAccountKeys.list(liveListParams),
    queryFn: () => adminAccountsApi.list(liveListParams),
    enabled: user?.role === 'ADMIN' && !isDemoMode,
    retry: false,
  });

  const liveCreateMutation = useMutation({
    mutationFn: createAdminAccount,
    retry: false,
    gcTime: 0,
    onSuccess: (account) => {
      resetLiveFilters();
      void queryClient.invalidateQueries({ queryKey: adminAccountKeys.all });
      void queryClient.invalidateQueries({ queryKey: adminAuditKeys.all });
      setLiveFeedback({
        tone: 'success',
        message: `Account @${account.username} created as ${roleLabel(account.role)}.`,
      });
    },
  });

  const liveMutation = useMutation({
    mutationFn: (action: LiveMutationAction) => {
      if (action.kind === 'suspend') {
        return adminAccountsApi.suspend(action.account.id, {
          reason: action.reason,
          endsAt: action.endsAt,
        });
      }
      if (action.kind === 'unsuspend') {
        return adminAccountsApi.unsuspend(action.account.id, action.reason);
      }
      return adminAccountsApi.reactivate(action.account.id, action.reason);
    },
    onSuccess: async (updated, action) => {
      applyLiveAccountPatch(updated.id, updated);
      await queryClient.invalidateQueries({ queryKey: adminAccountKeys.all });
      const message =
        action.kind === 'suspend'
          ? `Suspended @${action.account.username}${
              action.endsAt ? ` until ${formatUtcToVn(action.endsAt)}` : ' indefinitely'
            } and recorded entry in Security Audit Log.`
          : action.kind === 'unsuspend'
            ? `Unsuspended @${action.account.username} and recorded entry in Security Audit Log.`
            : `Reactivated @${action.account.username} and recorded entry in Security Audit Log.`;
      setLiveFeedback({ tone: 'success', message });
      setPendingLiveAction(null);
      setLiveSuspendEndsAtLocal('');
      setLiveModalError(null);
    },
    onError: (error) => {
      setLiveModalError(errorMessage(error));
    },
  });

  // Demo mode local store state (isDemoMode)
  const {
    accounts: demoAccounts,
    createDemoAdminAccount,
    suspendAccount,
    unsuspendAccount,
    unlockAccount,
    deactivateAccount,
    reactivateAccount,
    resetAdminMockStore,
  } = useAdminMockStore();

  const [statusTab, setStatusTab] = useState<DemoStatusTab>('ALL');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingAction, setPendingAction] = useState<PendingDemoAction | null>(null);
  const [suspendEndsAtLocal, setSuspendEndsAtLocal] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [demoFeedback, setDemoFeedback] = useState<AccountViolationFeedback | null>(null);

  useEffect(() => {
    setOpenMenuAccountId(null);
  }, [
    statusTab,
    roleFilter,
    searchQuery,
    liveStatusTab,
    liveRoleFilter,
    debouncedLiveSearch,
    page,
    isDemoMode,
  ]);

  const liveItems = useMemo(() => accountsQuery.data?.items ?? [], [accountsQuery.data]);
  const livePagination = accountsQuery.data?.pagination as DefensivePagination | undefined;
  const liveHasActiveFilters =
    liveStatusTab !== 'ALL' || liveRoleFilter !== 'ALL' || liveSearchInput.trim().length > 0;

  const liveMetrics = useMemo(
    () => ({
      totalElements: livePagination?.totalElements ?? liveItems.length,
      totalPages: Math.max(1, livePagination?.totalPages ?? 1),
    }),
    [liveItems.length, livePagination],
  );

  const demoDrawerAccount =
    isDemoMode && drawerSelection?.mode === 'demo'
      ? demoAccounts.find((account) => account.id === drawerSelection.accountId)
      : undefined;
  const liveDrawerSnapshot = !isDemoMode && drawerSelection?.mode === 'live' ? drawerSelection.account : null;
  const listedLiveDrawerAccount = liveDrawerSnapshot
    ? liveItems.find((item) => item.id === liveDrawerSnapshot.id)
    : undefined;
  const resolvedLiveDrawerAccount = listedLiveDrawerAccount ?? liveDrawerSnapshot;

  useEffect(() => {
    if (!listedLiveDrawerAccount) return;
    setDrawerSelection((current) => (
      current?.mode === 'live' && current.account.id === listedLiveDrawerAccount.id &&
        current.account !== listedLiveDrawerAccount
        ? { ...current, account: listedLiveDrawerAccount }
        : current
    ));
  }, [listedLiveDrawerAccount]);

  const metrics = useMemo(() => {
    let activeCount = 0;
    let suspendedCount = 0;
    let lockedCount = 0;
    let deactivatedCount = 0;
    let flaggedCount = 0;

    for (const account of demoAccounts) {
      if (account.status === 'ACTIVE') activeCount += 1;
      else if (account.status === 'SUSPENDED') suspendedCount += 1;
      else if (account.status === 'TEMPORARILY_LOCKED') lockedCount += 1;
      else if (account.status === 'DEACTIVATED') deactivatedCount += 1;

      if (countActiveViolations(account) > 0) flaggedCount += 1;
    }

    return {
      total: demoAccounts.length,
      activeCount,
      suspendedCount,
      lockedCount,
      deactivatedCount,
      flaggedCount,
    };
  }, [demoAccounts]);

  const statusTabs: ReadonlyArray<{
    id: DemoStatusTab;
    label: string;
    count: number;
    tone?: StatusDotTone;
    title?: string;
  }> = useMemo(
    () => [
      { id: 'ALL', label: 'All', count: metrics.total },
      { id: 'ACTIVE', label: 'Active', count: metrics.activeCount, tone: 'sage' },
      { id: 'SUSPENDED', label: 'Suspended', count: metrics.suspendedCount, tone: 'crimson' },
      {
        id: 'TEMPORARILY_LOCKED',
        label: 'Locked',
        count: metrics.lockedCount,
        tone: 'amber',
        title: 'Temporarily locked',
      },
      { id: 'DEACTIVATED', label: 'Deactivated', count: metrics.deactivatedCount, tone: 'neutral' },
    ],
    [metrics],
  );

  const filteredDemoAccounts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return demoAccounts.filter((account) => {
      if (statusTab === 'FLAGGED') {
        if (countActiveViolations(account) === 0) return false;
      } else if (statusTab !== 'ALL' && account.status !== statusTab) {
        return false;
      }

      if (roleFilter !== 'ALL' && account.role !== roleFilter) return false;

      if (query) {
        const matches =
          account.username.toLowerCase().includes(query) ||
          account.email.toLowerCase().includes(query) ||
          account.fullName.toLowerCase().includes(query);
        if (!matches) return false;
      }

      return true;
    });
  }, [demoAccounts, roleFilter, searchQuery, statusTab]);

  const hasActiveFilters = statusTab !== 'ALL' || roleFilter !== 'ALL' || searchQuery.trim().length > 0;

  function openAccountDetails(account: AdminAccountRecord | AdminAccountView, section: AccountDetailSection) {
    const request = { section, requestKey: ++drawerRequestKey.current };
    setOpenMenuAccountId(null);
    setDrawerSelection('violations' in account
      ? { ...request, mode: 'demo', accountId: account.id }
      : { ...request, mode: 'live', account });
  }

  function closeAccountDetails() {
    setDrawerSelection(null);
    if (drawerSelection) {
      window.requestAnimationFrame(() => {
        if (document.activeElement === document.body) {
          directoryRef.current?.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.focus();
        }
      });
    }
  }

  function applyLiveAccountPatch(accountId: string, patch: Partial<AdminAccountView>) {
    setDrawerSelection((current) => (
      current?.mode === 'live' && current.account.id === accountId
        ? { ...current, account: { ...current.account, ...patch } }
        : current
    ));
    queryClient.setQueriesData<PaginatedData<AdminAccountView>>(
      { queryKey: [...adminAccountKeys.all, 'list'] },
      (data) => data?.items.some((item) => item.id === accountId)
        ? { ...data, items: data.items.map((item) => item.id === accountId ? { ...item, ...patch } : item) }
        : data,
    );
  }

  function getAccountActions(account: AdminAccountRecord | AdminAccountView): AccountRowActionItem[] {
    if (isProtectedAccount(account, user?.id)) return [];
    const actionItems: AccountRowActionItem[] = [];
    for (const { kind, label, tone, eligible } of ACCOUNT_STATUS_ACTIONS) {
      if (!eligible(account.status)) continue;
      let onSelect: () => void;
      if ('violations' in account) {
        onSelect = () => openDemoActionModal(kind, account);
      } else if (isLiveAction(kind)) {
        onSelect = () => openLiveActionModal(kind, account);
      } else {
        continue;
      }
      actionItems.push({
        id: kind,
        label,
        tone,
        icon: kind,
        dividerBefore: kind === 'suspend' || (kind === 'deactivate' && !actionItems.some((item) => item.id === 'suspend')),
        disabled: !isDemoMode && liveMutation.isPending,
        onSelect,
      });
    }
    return actionItems;
  }

  function openLiveActionModal(kind: LiveActionKind, account: AdminAccountView) {
    if (isProtectedAccount(account, user?.id)) return;
    setLiveModalError(null);
    setLiveSuspendEndsAtLocal('');
    setPendingLiveAction({ kind, account });
  }

  function closeLiveActionModal() {
    if (liveMutation.isPending) return;
    setPendingLiveAction(null);
    setLiveSuspendEndsAtLocal('');
    setLiveModalError(null);
  }

  function handleConfirmLiveAction(reason: string) {
    if (!pendingLiveAction || liveMutation.isPending) return;
    const { kind, account } = pendingLiveAction;
    if (isProtectedAccount(account, user?.id)) return;
    const trimmedReason = reason.trim();

    if (trimmedReason.length > MAX_ACTION_REASON_LENGTH) {
      setLiveModalError(`Reason must be ${MAX_ACTION_REASON_LENGTH} characters or fewer.`);
      return;
    }

    if (kind === 'suspend') {
      let endsAtUtc: string | null = null;
      if (liveSuspendEndsAtLocal.trim()) {
        endsAtUtc = convertVnDateTimeLocalToUtcIso(liveSuspendEndsAtLocal);
        if (!endsAtUtc) {
          setLiveModalError('Enter a valid UTC+7 expiry date and time.');
          return;
        }
        if (Date.parse(endsAtUtc) <= Date.now()) {
          setLiveModalError('Suspension expiry must be in the future.');
          return;
        }
      }
      setLiveModalError(null);
      liveMutation.mutate({
        kind: 'suspend',
        account,
        reason: trimmedReason,
        endsAt: endsAtUtc,
      });
      return;
    }

    setLiveModalError(null);
    liveMutation.mutate({
      kind,
      account,
      reason: trimmedReason,
    });
  }

  function resetLiveFilters() {
    setLiveStatusTab('ALL');
    setLiveRoleFilter('ALL');
    setLiveSearchInput('');
    setDebouncedLiveSearch('');
    setPage(0);
  }

  function handleOpenCreateDrawer() {
    setOpenMenuAccountId(null);
    setCreateDrawerMode(isDemoMode ? 'demo' : 'live');
  }

  function closeCreateDrawer() {
    setCreateDrawerMode(null);
  }

  function handleCreateDemoAccount(input: CreateAdminAccountRequest) {
    const result = createDemoAdminAccount(input);
    if (!result.ok) return result;

    setStatusTab('ALL');
    setRoleFilter('ALL');
    setSearchQuery('');
    setDemoFeedback({
      tone: 'success',
      message: `Account @${result.account.username} created as ${roleLabel(result.account.role)}.`,
    });
  }

  async function handleCreateLiveAccount(input: CreateAdminAccountRequest) {
    try {
      await liveCreateMutation.mutateAsync(input);
    } finally {
      liveCreateMutation.reset();
    }
  }

  function openDemoActionModal(kind: DemoMutationKind, account: AdminAccountRecord) {
    if (isProtectedAccount(account, user?.id)) return;
    setModalError(null);
    setSuspendEndsAtLocal('');
    setPendingAction({ kind, account });
  }

  function closeDemoActionModal() {
    setPendingAction(null);
    setSuspendEndsAtLocal('');
    setModalError(null);
  }

  function handleConfirmDemoAction(reason: string) {
    if (!pendingAction) return;
    const { kind, account } = pendingAction;
    if (isProtectedAccount(account, user?.id)) return;

    if (kind === 'suspend') {
      let endsAtUtc: string | null = null;
      if (suspendEndsAtLocal.trim()) {
        endsAtUtc = convertVnDateTimeLocalToUtcIso(suspendEndsAtLocal);
        if (!endsAtUtc) {
          setModalError('Enter a valid UTC+7 expiry date and time.');
          return;
        }
      }
      const result = suspendAccount(account.id, { reason, endsAt: endsAtUtc });
      if (!result.ok) {
        setModalError(result.error);
        return;
      }
      setDemoFeedback({
        tone: 'success',
        message: `Suspended @${account.username}${endsAtUtc ? ` until ${formatUtcToVn(endsAtUtc)}` : ' indefinitely'}.`,
      });
      closeDemoActionModal();
      return;
    }

    const result =
      kind === 'unsuspend'
        ? unsuspendAccount(account.id, { reason })
        : kind === 'unlock'
          ? unlockAccount(account.id, { reason })
          : kind === 'deactivate'
            ? deactivateAccount(account.id, { reason })
            : reactivateAccount(account.id, { reason });

    if (!result.ok) {
      setModalError(result.error);
      return;
    }

    const actionVerb =
      kind === 'unsuspend'
        ? 'Unsuspended'
        : kind === 'unlock'
          ? 'Unlocked'
          : kind === 'deactivate'
            ? 'Deactivated'
            : 'Reactivated';
    setDemoFeedback({
      tone: 'success',
      message: `${actionVerb} @${account.username} and recorded entry in Security Audit Log.`,
    });
    closeDemoActionModal();
  }

  function handleResetDemoData() {
    resetAdminMockStore();
    setStatusTab('ALL');
    setRoleFilter('ALL');
    setSearchQuery('');
    closeAccountDetails();
    closeDemoActionModal();
    setDemoFeedback({
      tone: 'success',
      message: 'Restored default demo accounts and violation history.',
    });
  }

  if (isLoading) return <LoadingScreen variant="page" message="Loading admin accounts…" />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'ADMIN') return <Navigate to="/dashboard" replace />;

  const breadcrumb = (
    <>
      <span>Workspace</span>
      <ChevronRight size={13} aria-hidden="true" />
      <span>Accounts</span>
    </>
  );

  const modalMeta = pendingAction ? getModalMeta(pendingAction) : null;
  const suspendPreviewUtc =
    pendingAction?.kind === 'suspend' && suspendEndsAtLocal.trim()
      ? convertVnDateTimeLocalToUtcIso(suspendEndsAtLocal)
      : null;

  const liveModalMeta = pendingLiveAction ? getModalMeta(pendingLiveAction) : null;
  const liveSuspendPreviewUtc =
    pendingLiveAction?.kind === 'suspend' && liveSuspendEndsAtLocal.trim()
      ? convertVnDateTimeLocalToUtcIso(liveSuspendEndsAtLocal)
      : null;

  const isFirstLivePage = livePagination
    ? (livePagination.isFirst ?? livePagination.first ?? page === 0)
    : page === 0;
  const isLastLivePage = livePagination
    ? (livePagination.isLast ?? livePagination.last ?? page + 1 >= Math.max(1, livePagination.totalPages))
    : true;

  const addAccountAction = (
    <button
      type="button"
      className="admin-btn admin-btn--primary"
      aria-haspopup="dialog"
      disabled={!isDemoMode && liveCreateMutation.isPending}
      onClick={handleOpenCreateDrawer}
    >
      <UserPlus size={15} aria-hidden="true" /> Add account
    </button>
  );

  return (
    <WorkspaceLayout role="ADMIN" breadcrumb={breadcrumb}>
      <div className="admin-page" ref={directoryRef}>
        {isDemoMode ? (
          <>
            <AdminPrototypeBanner onReset={handleResetDemoData} />

            <AdminPageHeader
              eyebrow="FR-ADM-002 · IDENTITY GOVERNANCE"
              title="Accounts"
              subtitle="Manage student and teacher access, violations, and account lifecycle."
              meta="Student / Teacher · Status changes are audited"
              actions={addAccountAction}
            />
            {createDrawerMode === 'demo' && (
              <AddAccountDrawer onClose={closeCreateDrawer} onCreate={handleCreateDemoAccount} />
            )}

            {demoFeedback && (
              <div
                role={demoFeedback.tone === 'error' ? 'alert' : 'status'}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '10px 14px',
                  borderRadius: 10,
                  border: `1px solid ${demoFeedback.tone === 'error' ? '#eed2d8' : '#d6e2d1'}`,
                  background:
                    demoFeedback.tone === 'error'
                      ? 'var(--admin-crimson-surface)'
                      : 'var(--admin-sage-surface)',
                  color:
                    demoFeedback.tone === 'error' ? 'var(--admin-crimson)' : 'var(--admin-sage)',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  {demoFeedback.tone === 'error' ? (
                    <AlertTriangle size={15} aria-hidden="true" />
                  ) : (
                    <CheckCircle2 size={15} aria-hidden="true" />
                  )}
                  {demoFeedback.message}
                </span>
                <button
                  type="button"
                  className="admin-icon-btn"
                  aria-label="Dismiss status message"
                  onClick={() => setDemoFeedback(null)}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            )}

            <section
              className="admin-card admin-acct-card"
              aria-label="Account directory and moderation controls"
            >
              <div className="admin-acct-tabbar">
                <div
                  className="admin-acct-tabs"
                  role="tablist"
                  aria-label="Filter accounts by status"
                >
                  <div className="admin-acct-tab-rail" role="none">
                    {statusTabs.map((tab) => {
                      const active = statusTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          title={tab.title}
                          data-tone={tab.tone}
                          className="admin-acct-tab"
                          onClick={() => setStatusTab(tab.id)}
                        >
                          <span>{tab.label}</span>
                          <span
                            className={`admin-acct-tab-count${
                              tab.count === 0 ? ' admin-acct-tab-count--zero' : ''
                            }`}
                          >
                            {tab.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <span className="admin-acct-tab-divider" aria-hidden="true" />

                  <button
                    type="button"
                    role="tab"
                    aria-selected={statusTab === 'FLAGGED'}
                    className="admin-acct-tab admin-acct-tab--flagged"
                    onClick={() => setStatusTab('FLAGGED')}
                  >
                    <Flag size={12} aria-hidden="true" className="admin-acct-tab-flag-icon" />
                    <span>Flagged</span>
                    <span
                      className={`admin-acct-tab-count${
                        metrics.flaggedCount === 0 ? ' admin-acct-tab-count--zero' : ''
                      }`}
                    >
                      {metrics.flaggedCount}
                    </span>
                  </button>
                </div>

                <span className="admin-acct-summary">
                  {filteredDemoAccounts.length === demoAccounts.length
                    ? `${demoAccounts.length} accounts`
                    : `${filteredDemoAccounts.length} of ${demoAccounts.length}`}
                </span>
              </div>

              <div className="admin-acct-controls">
                <div className="admin-acct-search">
                  <Search
                    size={14}
                    aria-hidden="true"
                    className="admin-acct-search-icon"
                  />
                  <label htmlFor={`${controlId}-search`} className="sr-only">
                    Search accounts by username or email
                  </label>
                  <input
                    id={`${controlId}-search`}
                    type="search"
                    className="admin-acct-search-input"
                    placeholder="Search name, username, or email…"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                  />
                </div>

                <Select
                  id={`${controlId}-role`}
                  size="sm"
                  className="form-select-trigger--inline"
                  aria-label="Filter by role"
                  value={roleFilter}
                  onValueChange={(value) => setRoleFilter(value as RoleFilter)}
                >
                  <option value="ALL">All Roles</option>
                  <option value="STUDENT">Student</option>
                  <option value="TEACHER">Teacher</option>
                </Select>

                {hasActiveFilters && (
                  <button
                    type="button"
                    className="admin-btn admin-btn-ghost"
                    onClick={() => {
                      setStatusTab('ALL');
                      setRoleFilter('ALL');
                      setSearchQuery('');
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>

              {filteredDemoAccounts.length === 0 ? (
                <div className="admin-empty-state">
                  <h2>No matching accounts</h2>
                  <p>Adjust your status tab, role filter, or search query to inspect other accounts.</p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      className="admin-btn admin-btn-secondary"
                      onClick={() => {
                        setStatusTab('ALL');
                        setRoleFilter('ALL');
                        setSearchQuery('');
                      }}
                    >
                      Reset Filters
                    </button>
                  )}
                </div>
              ) : (
                <div className="admin-acct-ledger">
                  <AccountLedgerHeader timeLabel="Last active" />
                  <ul
                    style={{ listStyle: 'none', margin: 0, padding: 0 }}
                    aria-label="Managed user accounts"
                  >
                    {filteredDemoAccounts.map((account, index) => {
                      const activeViolations = countActiveViolations(account);
                      const revokedViolations = account.violations.length - activeViolations;
                      const isSelected = demoDrawerAccount?.id === account.id;
                      const isMenuOpen = openMenuAccountId === account.id;
                      const flipUp =
                        filteredDemoAccounts.length > 2 &&
                        index >= filteredDemoAccounts.length - 2;
                      const openDetails = (section: AccountDetailSection) => openAccountDetails(account, section);
                      const isProtected = isProtectedAccount(account, user.id);
                      const menuItems = isProtected ? [] : accountMenuItems(activeViolations, openDetails, getAccountActions(account));

                      const lastLoginDisplay = account.lastLoginAt
                        ? formatUtcToVn(account.lastLoginAt)
                        : 'Never';
                      const updatedDisplay = formatUtcToVn(account.updatedAt);
                      const primaryName =
                        account.fullName && account.fullName.trim().length > 0
                          ? account.fullName
                          : account.username;
                      const showHandle = primaryName !== account.username;

                      const statusDetail = account.suspensionReason
                        ? `Until ${
                            account.suspensionEndsAt
                              ? formatUtcToVn(account.suspensionEndsAt)
                              : 'indefinite'
                          } — ${account.suspensionReason}`
                        : account.loginLockedUntil
                          ? `Locked until ${formatUtcToVn(account.loginLockedUntil)}`
                          : account.deactivatedAt
                            ? `On ${formatUtcToVn(account.deactivatedAt)}`
                            : !account.emailVerified
                              ? 'Email unverified'
                              : null;

                      return (
                        <li
                          key={account.id}
                          className={`admin-acct-row admin-acct-row--interactive${
                            isMenuOpen ? ' admin-acct-row--menu-open' : ''
                          }${isSelected ? ' admin-acct-row--selected' : ''}`}
                          onClick={(event) => handleAccountRowClick(event, () => openDetails('overview'))}
                        >
                          <div className="admin-acct-user">
                            <span className={avatarClassName(account.role)} aria-hidden="true">
                              {getInitials(account.fullName, account.username)}
                            </span>
                            <div className="admin-acct-main">
                              <div className="admin-acct-identity">
                                <AccountNameButton
                                  name={primaryName}
                                  username={account.username}
                                  selected={isSelected}
                                  onOpen={() => openDetails('overview')}
                                />
                                {showHandle && (
                                  <span className="admin-acct-handle">@{account.username}</span>
                                )}
                              </div>
                              <span className="admin-acct-email" title={account.email}>
                                {account.email}
                              </span>
                            </div>
                          </div>

                          <span className={roleClassName(account.role)}>
                            {roleLabel(account.role)}
                          </span>

                          <div className="admin-acct-status-cell">
                            <div className="admin-acct-status-top">
                              <span className="admin-acct-status">
                                <span
                                  className={`admin-mod-dot admin-mod-dot--${statusDotTone(
                                    account.status,
                                  )}`}
                                  aria-hidden="true"
                                />
                                <span>{statusDisplayLabel(account.status)}</span>
                              </span>

                              {activeViolations > 0 && (
                                <button
                                  type="button"
                                  className="admin-acct-viol-link admin-acct-viol-link--flagged"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    event.currentTarget.focus();
                                    openDetails('violations');
                                  }}
                                  title={
                                    revokedViolations > 0
                                      ? `${activeViolations} active, ${revokedViolations} revoked`
                                      : `${activeViolations} active violation${
                                          activeViolations === 1 ? '' : 's'
                                        }`
                                  }
                                >
                                  · {activeViolations}{' '}
                                  {activeViolations === 1 ? 'violation' : 'violations'}
                                </button>
                              )}
                            </div>

                            {statusDetail && (
                              <span className="admin-acct-status-detail" title={statusDetail}>
                                {statusDetail}
                              </span>
                            )}
                          </div>

                          <span
                            className="admin-acct-time"
                            title={`Last login (UTC+7): ${lastLoginDisplay} · Updated: ${updatedDisplay}`}
                          >
                            <span className="sr-only">Last active: </span>
                            {lastLoginDisplay}
                          </span>

                          <AccountRowActions
                            username={account.username}
                            isOpen={isMenuOpen}
                            flipUp={flipUp}
                            onToggleMenu={() =>
                              setOpenMenuAccountId((current) =>
                                current === account.id ? null : account.id,
                              )
                            }
                            onCloseMenu={() => setOpenMenuAccountId(null)}
                            menuItems={menuItems}
                          />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </section>

            <AccountViolationsDrawer
              key="demo-account-details"
              accountId={demoDrawerAccount?.id ?? null}
              isLiveMode={false}
              open={Boolean(demoDrawerAccount)}
              onClose={closeAccountDetails}
              initialSection={drawerSelection?.section}
              sectionRequestKey={drawerSelection?.requestKey}
              isProtected={demoDrawerAccount && isProtectedAccount(demoDrawerAccount, user.id)}
              isCurrentUser={demoDrawerAccount?.id === user.id}
              quickActions={demoDrawerAccount && getAccountActions(demoDrawerAccount)}
              onFeedback={setDemoFeedback}
            />

            <ReasonConfirmModal
              open={Boolean(pendingAction && modalMeta)}
              onClose={closeDemoActionModal}
              onConfirm={handleConfirmDemoAction}
              tone={modalMeta?.tone ?? 'ink'}
              title={modalMeta?.title ?? 'Confirm account update'}
              description={modalMeta?.description}
              confirmLabel={modalMeta?.confirmLabel ?? 'Confirm'}
              errorMessage={modalError}
            >
              {pendingAction?.kind === 'suspend' && (
                <div style={{ display: 'grid', gap: 4, marginBottom: 6 }}>
                  <label htmlFor={`${controlId}-suspend-ends`} className="admin-field-label">
                    Suspension expiry (optional · UTC+7)
                  </label>
                  <input
                    id={`${controlId}-suspend-ends`}
                    type="datetime-local"
                    className="admin-input"
                    value={suspendEndsAtLocal}
                    onChange={(event) => {
                      setSuspendEndsAtLocal(event.target.value);
                      if (modalError) setModalError(null);
                    }}
                  />
                  <span
                    style={{
                      fontSize: 11.5,
                      color: 'var(--admin-secondary-ink)',
                      fontFamily: 'var(--admin-mono)',
                    }}
                  >
                    {suspendEndsAtLocal.trim()
                      ? suspendPreviewUtc
                        ? `UTC ISO: ${suspendPreviewUtc}`
                        : 'Invalid date/time format.'
                      : 'Leave blank for an indefinite suspension.'}
                  </span>
                </div>
              )}
            </ReasonConfirmModal>
          </>
        ) : (
          <>
            <AdminPageHeader
              eyebrow="FR-ADM-002 · IDENTITY GOVERNANCE"
              title="Accounts"
              subtitle="Manage student and teacher access, violations, and account lifecycle."
              meta="Student / Teacher · Status changes are audited"
              actions={addAccountAction}
            />
            {createDrawerMode === 'live' && (
              <AddAccountDrawer onClose={closeCreateDrawer} onCreate={handleCreateLiveAccount} />
            )}

            {liveFeedback && (
              <div
                role={liveFeedback.tone === 'error' ? 'alert' : 'status'}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '10px 14px',
                  borderRadius: 10,
                  border: `1px solid ${liveFeedback.tone === 'error' ? '#eed2d8' : '#d6e2d1'}`,
                  background:
                    liveFeedback.tone === 'error'
                      ? 'var(--admin-crimson-surface)'
                      : 'var(--admin-sage-surface)',
                  color:
                    liveFeedback.tone === 'error' ? 'var(--admin-crimson)' : 'var(--admin-sage)',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  {liveFeedback.tone === 'error' ? (
                    <AlertTriangle size={15} aria-hidden="true" />
                  ) : (
                    <CheckCircle2 size={15} aria-hidden="true" />
                  )}
                  {liveFeedback.message}
                </span>
                <button
                  type="button"
                  className="admin-icon-btn"
                  aria-label="Dismiss status message"
                  onClick={() => setLiveFeedback(null)}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            )}

            <section className="admin-card admin-acct-card" aria-label="Live accounts directory">
              <div className="admin-acct-tabbar">
                <div
                  className="admin-acct-tabs"
                  role="tablist"
                  aria-label="Filter accounts by status"
                >
                  <div className="admin-acct-tab-rail" role="none">
                    {LIVE_STATUS_TABS.map((tab) => {
                      const active = liveStatusTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          title={tab.title}
                          data-tone={tab.tone}
                          className="admin-acct-tab"
                          onClick={() => {
                            setLiveStatusTab(tab.id);
                            setPage(0);
                          }}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <span className="admin-acct-summary">
                  {accountsQuery.isPending
                    ? 'Loading…'
                    : `${liveMetrics.totalElements} ${
                        liveMetrics.totalElements === 1 ? 'account' : 'accounts'
                      }`}
                </span>
              </div>

              <div className="admin-acct-controls">
                <div className="admin-acct-search">
                  <Search
                    size={14}
                    aria-hidden="true"
                    className="admin-acct-search-icon"
                  />
                  <label htmlFor={`${controlId}-live-search`} className="sr-only">
                    Search accounts by username, full name, or email
                  </label>
                  <input
                    id={`${controlId}-live-search`}
                    type="search"
                    maxLength={255}
                    className="admin-acct-search-input"
                    placeholder="Search name, username, or email…"
                    value={liveSearchInput}
                    onChange={(event) => setLiveSearchInput(event.target.value)}
                  />
                </div>

                <Select
                  id={`${controlId}-live-role`}
                  size="sm"
                  className="form-select-trigger--inline"
                  aria-label="Filter by role"
                  value={liveRoleFilter}
                  onValueChange={(value) => {
                    setLiveRoleFilter(value as LiveRoleFilter);
                    setPage(0);
                  }}
                >
                  <option value="ALL">All Roles</option>
                  <option value="STUDENT">Student</option>
                  <option value="TEACHER">Teacher</option>
                  <option value="ADMIN">Admin</option>
                </Select>

                {liveHasActiveFilters && (
                  <button
                    type="button"
                    className="admin-btn admin-btn-ghost"
                    onClick={resetLiveFilters}
                  >
                    Clear
                  </button>
                )}
              </div>

              {accountsQuery.isPending ? (
                <div role="status" className="admin-acct-ledger">
                  <span className="sr-only">Loading accounts…</span>
                  <AccountLedgerHeader timeLabel="Created" />
                  <ul
                    aria-busy="true"
                    style={{ listStyle: 'none', margin: 0, padding: 0 }}
                  >
                    {[0, 1, 2].map((row) => (
                      <LiveAccountSkeletonRow key={row} />
                    ))}
                  </ul>
                </div>
              ) : accountsQuery.isError ? (
                <div className="admin-empty-state" role="alert">
                  <h2>Unable to load accounts</h2>
                  <p>{errorMessage(accountsQuery.error)}</p>
                  <button
                    type="button"
                    className="admin-btn admin-btn-secondary"
                    onClick={() => void accountsQuery.refetch()}
                  >
                    Retry
                  </button>
                </div>
              ) : liveItems.length === 0 ? (
                <div className="admin-empty-state">
                  <h2>No matching accounts</h2>
                  <p>Adjust your status tab, role filter, or search query to inspect other accounts.</p>
                  {liveHasActiveFilters && (
                    <button
                      type="button"
                      className="admin-btn admin-btn-secondary"
                      onClick={resetLiveFilters}
                    >
                      Reset Filters
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="admin-acct-ledger">
                    <AccountLedgerHeader timeLabel="Created" />
                    <ul
                      style={{ listStyle: 'none', margin: 0, padding: 0 }}
                      aria-label="Managed user accounts"
                    >
                      {liveItems.map((account, index) => {
                        const isOwnAccount = account.id === user.id;
                        const isProtectedAdmin = isProtectedAccount(account, user.id);
                        const isSelected = resolvedLiveDrawerAccount?.id === account.id;
                        const activeViolations = account.activeViolationCount ?? 0;
                        const isMenuOpen = openMenuAccountId === account.id;
                        const flipUp = liveItems.length > 2 && index >= liveItems.length - 2;
                        const openDetails = (section: AccountDetailSection) => openAccountDetails(account, section);
                        const menuItems = isProtectedAdmin ? [] : accountMenuItems(activeViolations, openDetails, getAccountActions(account));

                        const primaryName =
                          account.fullName && account.fullName.trim().length > 0
                            ? account.fullName
                            : account.username;
                        const showHandle = primaryName !== account.username;

                        const statusDetail =
                          account.suspensionReason || account.suspensionEndsAt
                            ? `Until ${
                                account.suspensionEndsAt
                                  ? formatUtcToVn(account.suspensionEndsAt)
                                  : 'indefinite'
                              }${account.suspensionReason ? ` — ${account.suspensionReason}` : ''}`
                            : account.loginLockedUntil
                              ? `Locked until ${formatUtcToVn(account.loginLockedUntil)}`
                              : account.status === 'PENDING_VERIFICATION'
                                ? 'Email unverified'
                                : null;

                        return (
                          <li
                            key={account.id}
                            className={`admin-acct-row admin-acct-row--interactive${
                              isMenuOpen ? ' admin-acct-row--menu-open' : ''
                            }${isSelected ? ' admin-acct-row--selected' : ''}`}
                            onClick={(event) => handleAccountRowClick(event, () => openDetails('overview'))}
                          >
                            <div className="admin-acct-user">
                              <span className={avatarClassName(account.role)} aria-hidden="true">
                                {getInitials(account.fullName, account.username)}
                              </span>
                              <div className="admin-acct-main">
                                <div className="admin-acct-identity">
                                  <AccountNameButton
                                    name={primaryName}
                                    username={account.username}
                                    selected={isSelected}
                                    onOpen={() => openDetails('overview')}
                                  />
                                  {showHandle && (
                                    <span className="admin-acct-handle">@{account.username}</span>
                                  )}
                                </div>
                                <span className="admin-acct-email" title={account.email}>
                                  {account.email}
                                </span>
                              </div>
                            </div>

                            <span className={roleClassName(account.role)}>
                              {roleLabel(account.role)}
                            </span>

                            <div className="admin-acct-status-cell">
                              <div className="admin-acct-status-top">
                                <span className="admin-acct-status">
                                  <span
                                    className={`admin-mod-dot admin-mod-dot--${statusDotTone(
                                      account.status,
                                    )}`}
                                    aria-hidden="true"
                                  />
                                  <span>{statusDisplayLabel(account.status)}</span>
                                </span>

                                {activeViolations > 0 && (
                                  <button
                                    type="button"
                                    className="admin-acct-viol-link admin-acct-viol-link--flagged"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      event.currentTarget.focus();
                                      openDetails('violations');
                                    }}
                                  >
                                    · {activeViolations}{' '}
                                    {activeViolations === 1 ? 'violation' : 'violations'}
                                  </button>
                                )}
                              </div>

                              {statusDetail && (
                                <span className="admin-acct-status-detail" title={statusDetail}>
                                  {statusDetail}
                                </span>
                              )}
                            </div>

                            <time
                              className="admin-acct-time"
                              dateTime={account.createdAt}
                              title={`Created (UTC+7): ${formatUtcToVn(account.createdAt)}`}
                            >
                              <span className="sr-only">Created: </span>
                              {formatUtcToVn(account.createdAt)}
                            </time>

                            {isProtectedAdmin ? (
                              <div className="admin-acct-actions">
                                <span
                                  className="admin-acct-protected"
                                  role="note"
                                  aria-label={
                                    isOwnAccount ? 'Current admin session' : 'Protected admin account'
                                  }
                                >
                                  {isOwnAccount ? 'You' : 'Protected'}
                                </span>
                              </div>
                            ) : (
                              <AccountRowActions
                                username={account.username}
                                isOpen={isMenuOpen}
                                flipUp={flipUp}
                                onToggleMenu={() =>
                                  setOpenMenuAccountId((current) =>
                                    current === account.id ? null : account.id,
                                  )
                                }
                                onCloseMenu={() => setOpenMenuAccountId(null)}
                                menuItems={menuItems}
                              />
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  <div className="admin-acct-pagination">
                    <span
                      style={{
                        color: 'var(--admin-secondary-ink)',
                        fontFamily: 'var(--admin-mono)',
                        fontSize: 12,
                      }}
                    >
                      Page {page + 1} of {liveMetrics.totalPages} · {liveMetrics.totalElements}{' '}
                      {liveMetrics.totalElements === 1 ? 'account' : 'accounts'}
                    </span>

                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        className="admin-btn admin-btn-secondary"
                        disabled={isFirstLivePage || accountsQuery.isFetching}
                        onClick={() => setPage((current) => Math.max(0, current - 1))}
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        className="admin-btn admin-btn-secondary"
                        disabled={isLastLivePage || accountsQuery.isFetching}
                        onClick={() => setPage((current) => current + 1)}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </>
              )}
            </section>

            <AccountViolationsDrawer
              key="live-account-details"
              accountId={resolvedLiveDrawerAccount?.id ?? null}
              liveAccount={resolvedLiveDrawerAccount}
              isLiveMode={true}
              open={Boolean(resolvedLiveDrawerAccount)}
              onClose={closeAccountDetails}
              initialSection={drawerSelection?.section}
              sectionRequestKey={drawerSelection?.requestKey}
              isProtected={resolvedLiveDrawerAccount ? isProtectedAccount(resolvedLiveDrawerAccount, user.id) : false}
              isCurrentUser={resolvedLiveDrawerAccount?.id === user.id}
              quickActions={resolvedLiveDrawerAccount ? getAccountActions(resolvedLiveDrawerAccount) : undefined}
              onLiveViolationCount={(accountId, activeViolationCount) => applyLiveAccountPatch(accountId, { activeViolationCount })}
              onFeedback={setLiveFeedback}
            />

            <ReasonConfirmModal
              open={Boolean(pendingLiveAction && liveModalMeta)}
              onClose={closeLiveActionModal}
              onConfirm={handleConfirmLiveAction}
              tone={liveModalMeta?.tone ?? 'ink'}
              title={liveModalMeta?.title ?? 'Confirm account update'}
              description={liveModalMeta?.description}
              confirmLabel={
                liveMutation.isPending ? 'Saving…' : (liveModalMeta?.confirmLabel ?? 'Confirm')
              }
              errorMessage={liveModalError}
            >
              {pendingLiveAction?.kind === 'suspend' && (
                <div style={{ display: 'grid', gap: 4, marginBottom: 6 }}>
                  <label htmlFor={`${controlId}-live-suspend-ends`} className="admin-field-label">
                    Suspension expiry (optional · UTC+7)
                  </label>
                  <input
                    id={`${controlId}-live-suspend-ends`}
                    type="datetime-local"
                    className="admin-input"
                    disabled={liveMutation.isPending}
                    value={liveSuspendEndsAtLocal}
                    onChange={(event) => {
                      setLiveSuspendEndsAtLocal(event.target.value);
                      if (liveModalError) setLiveModalError(null);
                    }}
                  />
                  <span
                    style={{
                      fontSize: 11.5,
                      color: 'var(--admin-secondary-ink)',
                      fontFamily: 'var(--admin-mono)',
                    }}
                  >
                    {liveSuspendEndsAtLocal.trim()
                      ? liveSuspendPreviewUtc
                        ? `UTC ISO: ${liveSuspendPreviewUtc}`
                        : 'Invalid date/time format.'
                      : 'Leave blank for an indefinite suspension.'}
                  </span>
                </div>
              )}
            </ReasonConfirmModal>
          </>
        )}
      </div>
    </WorkspaceLayout>
  );
}
