import { useEffect, useId, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  LockOpen,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { LoadingScreen, LoadingValue } from '@/components/ui/LoadingScreen';
import type { ApiErrorResponse, PaginatedData } from '@/types/api';
import type { UserRole } from '@/features/auth/types';
import {
  adminAccountKeys,
  adminAccountsApi,
  type AdminAccountView,
} from '../api/adminAccountsApi';
import { useAdminMockStore } from '../store/adminMockStore';
import type { AdminAccountRecord, AdminAccountRole, AdminAccountStatus } from '../types/admin';
import { formatUtcToVn } from '../utils/adminFormatters';
import {
  AdminKpiStrip,
  AdminPageHeader,
  AdminPrototypeBanner,
  AdminStatusPill,
  ReasonConfirmModal,
  type AdminKpiItem,
  type AdminStatusPillProps,
} from '../components/AdminEditorialPrimitives';
import {
  AccountViolationsDrawer,
  type AccountViolationFeedback,
} from '../components/AccountViolationsDrawer';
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

const LIVE_STATUS_TABS: ReadonlyArray<{ id: LiveStatusTab; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'ACTIVE', label: 'Active' },
  { id: 'SUSPENDED', label: 'Suspended' },
  { id: 'TEMPORARILY_LOCKED', label: 'Temp. Locked' },
  { id: 'DEACTIVATED', label: 'Deactivated' },
  { id: 'PENDING_VERIFICATION', label: 'Pending' },
];

function statusPillTone(status: string): AdminStatusPillProps['tone'] {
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
      return 'Pending Verification';
    default:
      return status;
  }
}

function rolePillTone(role: string): AdminStatusPillProps['tone'] {
  if (role === 'TEACHER') return 'sage';
  if (role === 'ADMIN') return 'amber';
  return 'ink';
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

function LiveAccountSkeletonRow() {
  return (
    <li className="role-ledger-row" style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
      <div className="role-ledger-main" style={{ display: 'grid', gap: 6 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 720 }}>
            <LoadingValue width="15ch" />
          </span>
          <span className="admin-pill admin-pill--neutral">
            <LoadingValue width="8ch" />
          </span>
          <span className="admin-pill admin-pill--neutral">
            <LoadingValue width="9ch" />
          </span>
        </div>
        <div className="role-ledger-meta" style={{ marginTop: 0 }}>
          <LoadingValue width="26ch" />
        </div>
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <span className="admin-pill admin-pill--neutral">
          <LoadingValue width="11ch" />
        </span>
      </div>
    </li>
  );
}

export function AdminAccountsPage() {
  const { user, isLoading } = useAuth();
  const isDemoMode = useIsDemoMode();
  const queryClient = useQueryClient();
  const controlId = useId();

  // Live backend state (!isDemoMode)
  const [page, setPage] = useState(0);
  const [liveStatusTab, setLiveStatusTab] = useState<LiveStatusTab>('ALL');
  const [liveRoleFilter, setLiveRoleFilter] = useState<LiveRoleFilter>('ALL');
  const [liveSearchInput, setLiveSearchInput] = useState('');
  const [debouncedLiveSearch, setDebouncedLiveSearch] = useState('');
  const [activeLiveDrawerAccount, setActiveLiveDrawerAccount] = useState<AdminAccountView | null>(null);
  const [pendingLiveAction, setPendingLiveAction] = useState<PendingLiveAction | null>(null);
  const [liveSuspendEndsAtLocal, setLiveSuspendEndsAtLocal] = useState('');
  const [liveModalError, setLiveModalError] = useState<string | null>(null);
  const [liveFeedback, setLiveFeedback] = useState<AccountViolationFeedback | null>(null);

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
    onSuccess: async (_updated, action) => {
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
  const [activeDrawerAccountId, setActiveDrawerAccountId] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingDemoAction | null>(null);
  const [suspendEndsAtLocal, setSuspendEndsAtLocal] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [demoFeedback, setDemoFeedback] = useState<AccountViolationFeedback | null>(null);

  const liveItems = useMemo(() => accountsQuery.data?.items ?? [], [accountsQuery.data]);
  const livePagination = accountsQuery.data?.pagination as DefensivePagination | undefined;
  const liveHasActiveFilters =
    liveStatusTab !== 'ALL' || liveRoleFilter !== 'ALL' || liveSearchInput.trim().length > 0;

  const liveMetrics = useMemo(() => {
    let studentCount = 0;
    let teacherCount = 0;
    let adminCount = 0;
    let activeCount = 0;
    let pendingCount = 0;
    let suspendedCount = 0;
    let lockedCount = 0;
    let flaggedCount = 0;
    let totalActiveViolations = 0;

    for (const account of liveItems) {
      if (account.role === 'STUDENT') studentCount += 1;
      else if (account.role === 'TEACHER') teacherCount += 1;
      else adminCount += 1;

      if (account.status === 'ACTIVE') activeCount += 1;
      else if (account.status === 'PENDING_VERIFICATION') pendingCount += 1;
      else if (account.status === 'SUSPENDED') suspendedCount += 1;
      else if (account.status === 'TEMPORARILY_LOCKED') lockedCount += 1;

      const violationCount = account.activeViolationCount ?? 0;
      if (violationCount > 0) flaggedCount += 1;
      totalActiveViolations += violationCount;
    }

    return {
      totalElements: livePagination?.totalElements ?? liveItems.length,
      totalPages: Math.max(1, livePagination?.totalPages ?? 1),
      loadedCount: liveItems.length,
      studentCount,
      teacherCount,
      adminCount,
      activeCount,
      pendingCount,
      suspendedCount,
      lockedCount,
      flaggedCount,
      totalActiveViolations,
    };
  }, [liveItems, livePagination]);

  const liveKpiItems: readonly AdminKpiItem[] = useMemo(() => {
    const isPending = accountsQuery.isPending;
    return [
      {
        id: 'live-total',
        label: liveHasActiveFilters ? 'Matching Accounts' : 'Total Accounts',
        value: isPending ? '—' : liveMetrics.totalElements,
        detail: isPending
          ? 'Loading directory…'
          : `${liveMetrics.studentCount} students · ${liveMetrics.teacherCount} teachers${
              liveMetrics.adminCount > 0 ? ` · ${liveMetrics.adminCount} admin` : ''
            } on page`,
        icon: <Users size={15} />,
      },
      {
        id: 'live-active',
        label: 'Active on Page',
        value: isPending ? '—' : liveMetrics.activeCount,
        detail: isPending
          ? 'Checking verification states…'
          : liveMetrics.pendingCount > 0
            ? `${liveMetrics.pendingCount} pending email verification`
            : `Of ${liveMetrics.loadedCount} loaded on page ${page + 1}`,
        icon: <UserCheck size={15} />,
      },
      {
        id: 'live-restricted',
        label: 'Suspended / Locked',
        value: isPending ? '—' : liveMetrics.suspendedCount + liveMetrics.lockedCount,
        detail: isPending
          ? 'Checking moderation status…'
          : `${liveMetrics.suspendedCount} suspended · ${liveMetrics.lockedCount} temp. locked`,
        icon: <ShieldAlert size={15} />,
      },
      {
        id: 'live-flagged',
        label: 'Flagged with Violations',
        value: isPending ? '—' : liveMetrics.flaggedCount,
        detail: isPending
          ? 'Checking violation ledger…'
          : `${liveMetrics.totalActiveViolations} active violations on page`,
        icon: <AlertTriangle size={15} />,
      },
    ];
  }, [accountsQuery.isPending, liveHasActiveFilters, liveMetrics, page]);

  const resolvedLiveDrawerAccount = useMemo(() => {
    if (!activeLiveDrawerAccount) return null;
    return (
      liveItems.find((item) => item.id === activeLiveDrawerAccount.id) ?? activeLiveDrawerAccount
    );
  }, [activeLiveDrawerAccount, liveItems]);

  const metrics = useMemo(() => {
    let studentCount = 0;
    let teacherCount = 0;
    let activeCount = 0;
    let pendingCount = 0;
    let suspendedCount = 0;
    let lockedCount = 0;
    let deactivatedCount = 0;
    let flaggedCount = 0;
    let totalActiveViolations = 0;
    let totalRevokedViolations = 0;

    for (const account of demoAccounts) {
      if (account.role === 'STUDENT') studentCount += 1;
      else teacherCount += 1;

      if (account.status === 'ACTIVE') activeCount += 1;
      else if (account.status === 'PENDING_VERIFICATION') pendingCount += 1;
      else if (account.status === 'SUSPENDED') suspendedCount += 1;
      else if (account.status === 'TEMPORARILY_LOCKED') lockedCount += 1;
      else if (account.status === 'DEACTIVATED') deactivatedCount += 1;

      const activeViolations = countActiveViolations(account);
      const revokedViolations = account.violations.length - activeViolations;
      if (activeViolations > 0) flaggedCount += 1;
      totalActiveViolations += activeViolations;
      totalRevokedViolations += revokedViolations;
    }

    return {
      total: demoAccounts.length,
      studentCount,
      teacherCount,
      activeCount,
      pendingCount,
      suspendedCount,
      lockedCount,
      deactivatedCount,
      flaggedCount,
      totalActiveViolations,
      totalRevokedViolations,
    };
  }, [demoAccounts]);

  const kpiItems: readonly AdminKpiItem[] = useMemo(
    () => [
      {
        id: 'total',
        label: 'Total Accounts',
        value: metrics.total,
        detail: `${metrics.studentCount} students · ${metrics.teacherCount} teachers`,
        icon: <Users size={15} />,
      },
      {
        id: 'active',
        label: 'Active',
        value: metrics.activeCount,
        detail:
          metrics.pendingCount > 0
            ? `${metrics.pendingCount} pending email verification`
            : 'Verified & active accounts',
        icon: <UserCheck size={15} />,
      },
      {
        id: 'restricted',
        label: 'Suspended / Locked',
        value: metrics.suspendedCount + metrics.lockedCount,
        detail: `${metrics.suspendedCount} suspended · ${metrics.lockedCount} temp. locked`,
        icon: <ShieldAlert size={15} />,
      },
      {
        id: 'flagged',
        label: 'Flagged with Violations',
        value: metrics.flaggedCount,
        detail: `${metrics.totalActiveViolations} active · ${metrics.totalRevokedViolations} revoked`,
        icon: <AlertTriangle size={15} />,
      },
    ],
    [metrics],
  );

  const statusTabs: ReadonlyArray<{ id: DemoStatusTab; label: string; count: number }> = useMemo(
    () => [
      { id: 'ALL', label: 'All', count: metrics.total },
      { id: 'ACTIVE', label: 'Active', count: metrics.activeCount },
      { id: 'SUSPENDED', label: 'Suspended', count: metrics.suspendedCount },
      { id: 'TEMPORARILY_LOCKED', label: 'Temp. Locked', count: metrics.lockedCount },
      { id: 'DEACTIVATED', label: 'Deactivated', count: metrics.deactivatedCount },
      { id: 'FLAGGED', label: 'Flagged', count: metrics.flaggedCount },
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

  function openLiveActionModal(kind: LiveActionKind, account: AdminAccountView) {
    if (account.role === 'ADMIN' || account.id === user?.id) return;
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

  function openDemoActionModal(kind: DemoMutationKind, account: AdminAccountRecord) {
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
    setActiveDrawerAccountId(null);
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

  return (
    <WorkspaceLayout role="ADMIN" breadcrumb={breadcrumb}>
      <div className="admin-page">
        {isDemoMode ? (
          <>
            <AdminPrototypeBanner onReset={handleResetDemoData} />

            <p
              role="status"
              style={{
                margin: 0,
                padding: '9px 12px',
                borderRadius: 8,
                border: '1px solid var(--dash-line)',
                background: 'var(--admin-surface)',
                color: 'var(--admin-secondary-ink)',
                fontSize: 12,
                lineHeight: 1.5,
              }}
            >
              Backend connection is required to manage accounts on the live server — running interactive local prototype store.
            </p>

            <AdminPageHeader
              eyebrow="SRS 4.14 · FR-ADM-002"
              title="Account Management"
              subtitle="Review student and teacher account statuses, manage confirmed violations, and enforce suspension, unlock, or deactivation controls. Role switching between Student and Teacher is strictly prohibited."
              meta="Displayed in UTC+7 (Asia/Ho_Chi_Minh) · Stored as ISO-8601 UTC"
            />

            <AdminKpiStrip items={kpiItems} columns={4} />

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

            <section className="admin-card" aria-label="Account directory and moderation controls">
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  marginBottom: 14,
                }}
              >
                <div
                  className="classroom-tabs"
                  role="tablist"
                  aria-label="Filter accounts by status"
                  style={{ flexWrap: 'wrap' }}
                >
                  {statusTabs.map((tab) => {
                    const active = statusTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        data-active={active ? 'true' : undefined}
                        className="classroom-tab-btn"
                        onClick={() => setStatusTab(tab.id)}
                      >
                        {tab.label}{' '}
                        <span
                          style={{
                            marginLeft: 4,
                            fontFamily: 'var(--admin-mono)',
                            fontSize: 11,
                            opacity: active ? 0.9 : 0.7,
                          }}
                        >
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <span
                  style={{
                    color: 'var(--admin-secondary-ink)',
                    font: '500 11px / 1.4 var(--admin-mono)',
                  }}
                >
                  Showing {filteredDemoAccounts.length} of {demoAccounts.length}
                </span>
              </div>

              <div className="admin-toolbar">
                <div className="admin-toolbar-search" style={{ position: 'relative' }}>
                  <Search
                    size={15}
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--admin-secondary-ink)',
                      pointerEvents: 'none',
                    }}
                  />
                  <label htmlFor={`${controlId}-search`} className="sr-only">
                    Search accounts by username or email
                  </label>
                  <input
                    id={`${controlId}-search`}
                    type="search"
                    className="admin-input"
                    style={{ paddingLeft: 32 }}
                    placeholder="Search username, full name, or email…"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                  />
                </div>

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <label htmlFor={`${controlId}-role`} className="admin-field-label" style={{ fontSize: 12 }}>
                    Role
                  </label>
                  <select
                    id={`${controlId}-role`}
                    className="admin-select"
                    aria-label="Filter by role"
                    value={roleFilter}
                    onChange={(event) => setRoleFilter(event.target.value as RoleFilter)}
                  >
                    <option value="ALL">All Roles</option>
                    <option value="STUDENT">Student</option>
                    <option value="TEACHER">Teacher</option>
                  </select>
                </div>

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
                    Clear Filters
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
                <ul
                  className="role-ledger-list"
                  style={{ listStyle: 'none', margin: 0, padding: 0 }}
                  aria-label="Managed user accounts"
                >
                  {filteredDemoAccounts.map((account) => {
                    const activeViolations = countActiveViolations(account);
                    const revokedViolations = account.violations.length - activeViolations;
                    const canSuspend =
                      account.status === 'ACTIVE' || account.status === 'TEMPORARILY_LOCKED';
                    const canUnsuspend = account.status === 'SUSPENDED';
                    const canUnlock = account.status === 'TEMPORARILY_LOCKED';
                    const canDeactivate = account.status !== 'DEACTIVATED';
                    const canReactivate = account.status === 'DEACTIVATED';

                    return (
                      <li
                        key={account.id}
                        className="role-ledger-row"
                        style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}
                      >
                        <div className="role-ledger-main" style={{ display: 'grid', gap: 6 }}>
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              gap: 8,
                            }}
                          >
                            <h2
                              style={{
                                margin: 0,
                                fontSize: 15,
                                fontWeight: 720,
                                lineHeight: 1.3,
                                color: 'var(--dash-ink)',
                              }}
                            >
                              {account.username}
                            </h2>
                            {account.fullName && account.fullName !== account.username && (
                              <span style={{ fontSize: 12.5, color: 'var(--admin-secondary-ink)' }}>
                                {account.fullName}
                              </span>
                            )}
                            <AdminStatusPill tone={account.role === 'TEACHER' ? 'sage' : 'ink'} mono>
                              {account.role}
                            </AdminStatusPill>
                            <AdminStatusPill tone={statusPillTone(account.status)} dot>
                              {statusDisplayLabel(account.status)}
                            </AdminStatusPill>
                            <AdminStatusPill
                              tone={activeViolations > 0 ? 'crimson' : 'neutral'}
                              mono
                            >
                              {activeViolations}{' '}
                              {activeViolations === 1 ? 'violation' : 'violations'}
                              {revokedViolations > 0 ? ` (${revokedViolations} revoked)` : ''}
                            </AdminStatusPill>
                          </div>

                          <div className="role-ledger-meta" style={{ marginTop: 0 }}>
                            <span>{account.email}</span>
                            {!account.emailVerified && <span>Unverified email</span>}
                            <span>
                              Last login:{' '}
                              <span className="role-mono-code">
                                {account.lastLoginAt ? formatUtcToVn(account.lastLoginAt) : 'Never'}
                              </span>
                            </span>
                            <span>
                              Updated:{' '}
                              <span className="role-mono-code">{formatUtcToVn(account.updatedAt)}</span>
                            </span>
                          </div>

                          {(account.suspensionReason ||
                            account.loginLockedUntil ||
                            account.deactivatedAt) && (
                            <div
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                gap: '4px 14px',
                                padding: '7px 10px',
                                borderRadius: 7,
                                border: '1px solid var(--dash-line)',
                                background: 'var(--admin-paper)',
                                fontSize: 12,
                                lineHeight: 1.45,
                                color: 'var(--dash-ink)',
                              }}
                            >
                              {account.suspensionReason && (
                                <span>
                                  <strong>Suspension:</strong> {account.suspensionReason}{' '}
                                  <span className="role-mono-code">
                                    (Until:{' '}
                                    {account.suspensionEndsAt
                                      ? formatUtcToVn(account.suspensionEndsAt)
                                      : 'Indefinite'}
                                    )
                                  </span>
                                </span>
                              )}
                              {account.loginLockedUntil && (
                                <span>
                                  <strong>Login locked until:</strong>{' '}
                                  <span className="role-mono-code">
                                    {formatUtcToVn(account.loginLockedUntil)}
                                  </span>
                                </span>
                              )}
                              {account.deactivatedAt && (
                                <span>
                                  <strong>Deactivated:</strong>{' '}
                                  <span className="role-mono-code">
                                    {formatUtcToVn(account.deactivatedAt)}
                                  </span>
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'flex-end',
                            gap: 6,
                          }}
                          aria-label={`Actions for ${account.username}`}
                        >
                          <button
                            type="button"
                            className="admin-btn admin-btn-secondary"
                            onClick={() => setActiveDrawerAccountId(account.id)}
                          >
                            <ShieldAlert size={13} aria-hidden="true" />
                            Manage Violations
                            {activeViolations > 0 && (
                              <span
                                style={{
                                  fontFamily: 'var(--admin-mono)',
                                  fontSize: 11,
                                  color: 'var(--admin-crimson)',
                                }}
                              >
                                ({activeViolations})
                              </span>
                            )}
                          </button>

                          {canUnlock && (
                            <button
                              type="button"
                              className="admin-btn admin-btn-sage"
                              onClick={() => openDemoActionModal('unlock', account)}
                            >
                              <LockOpen size={13} aria-hidden="true" />
                              Unlock
                            </button>
                          )}

                          {canSuspend && (
                            <button
                              type="button"
                              className="admin-btn admin-btn-amber"
                              onClick={() => openDemoActionModal('suspend', account)}
                            >
                              Suspend
                            </button>
                          )}

                          {canUnsuspend && (
                            <button
                              type="button"
                              className="admin-btn admin-btn-sage"
                              onClick={() => openDemoActionModal('unsuspend', account)}
                            >
                              <ShieldCheck size={13} aria-hidden="true" />
                              Unsuspend
                            </button>
                          )}

                          {canDeactivate && (
                            <button
                              type="button"
                              className="admin-btn admin-btn-danger"
                              onClick={() => openDemoActionModal('deactivate', account)}
                            >
                              <UserMinus size={13} aria-hidden="true" />
                              Deactivate
                            </button>
                          )}

                          {canReactivate && (
                            <button
                              type="button"
                              className="admin-btn admin-btn-sage"
                              onClick={() => openDemoActionModal('reactivate', account)}
                            >
                              <UserCheck size={13} aria-hidden="true" />
                              Reactivate
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <AccountViolationsDrawer
              accountId={activeDrawerAccountId}
              isLiveMode={false}
              open={Boolean(activeDrawerAccountId)}
              onClose={() => setActiveDrawerAccountId(null)}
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
              eyebrow="SRS 4.14 · FR-ADM-002"
              title="Account Management"
              subtitle="Review student and teacher account statuses, manage confirmed violations, and enforce suspension or reactivation controls. Role switching between Student and Teacher is strictly prohibited."
              meta="Displayed in UTC+7 (Asia/Ho_Chi_Minh) · Stored as ISO-8601 UTC"
            />

            <AdminKpiStrip items={liveKpiItems} columns={4} />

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

            <section className="admin-card" aria-label="Live accounts directory">
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  marginBottom: 14,
                }}
              >
                <div
                  className="classroom-tabs"
                  role="tablist"
                  aria-label="Filter accounts by status"
                  style={{ flexWrap: 'wrap' }}
                >
                  {LIVE_STATUS_TABS.map((tab) => {
                    const active = liveStatusTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        data-active={active ? 'true' : undefined}
                        className="classroom-tab-btn"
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

                <span
                  style={{
                    color: 'var(--admin-secondary-ink)',
                    font: '500 11px / 1.4 var(--admin-mono)',
                  }}
                >
                  {accountsQuery.isPending
                    ? 'Loading accounts…'
                    : `Showing ${liveItems.length} of ${liveMetrics.totalElements}`}
                </span>
              </div>

              <div className="admin-toolbar">
                <div className="admin-toolbar-search" style={{ position: 'relative' }}>
                  <Search
                    size={15}
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--admin-secondary-ink)',
                      pointerEvents: 'none',
                    }}
                  />
                  <label htmlFor={`${controlId}-live-search`} className="sr-only">
                    Search accounts by username, full name, or email
                  </label>
                  <input
                    id={`${controlId}-live-search`}
                    type="search"
                    maxLength={255}
                    className="admin-input"
                    style={{ paddingLeft: 32 }}
                    placeholder="Search username, full name, or email…"
                    value={liveSearchInput}
                    onChange={(event) => setLiveSearchInput(event.target.value)}
                  />
                </div>

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <label
                    htmlFor={`${controlId}-live-role`}
                    className="admin-field-label"
                    style={{ fontSize: 12 }}
                  >
                    Role
                  </label>
                  <select
                    id={`${controlId}-live-role`}
                    className="admin-select"
                    aria-label="Filter by role"
                    value={liveRoleFilter}
                    onChange={(event) => {
                      setLiveRoleFilter(event.target.value as LiveRoleFilter);
                      setPage(0);
                    }}
                  >
                    <option value="ALL">All Roles</option>
                    <option value="STUDENT">Student</option>
                    <option value="TEACHER">Teacher</option>
                    <option value="ADMIN">Admin</option>
                  </select>
                </div>

                {liveHasActiveFilters && (
                  <button
                    type="button"
                    className="admin-btn admin-btn-ghost"
                    onClick={resetLiveFilters}
                  >
                    Clear Filters
                  </button>
                )}
              </div>

              {accountsQuery.isPending ? (
                <div role="status">
                  <span className="sr-only">Loading accounts…</span>
                  <ul
                    className="role-ledger-list"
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
                  <ul
                    className="role-ledger-list"
                    style={{ listStyle: 'none', margin: 0, padding: 0 }}
                    aria-label="Managed user accounts"
                  >
                    {liveItems.map((account) => {
                      const isOwnAccount = account.id === user.id;
                      const isProtectedAdmin = account.role === 'ADMIN' || isOwnAccount;
                      const activeViolations = account.activeViolationCount ?? 0;
                      const canSuspend =
                        !isProtectedAdmin &&
                        (account.status === 'ACTIVE' || account.status === 'TEMPORARILY_LOCKED');
                      const canUnsuspend = !isProtectedAdmin && account.status === 'SUSPENDED';
                      const canReactivate = !isProtectedAdmin && account.status === 'DEACTIVATED';

                      return (
                        <li
                          key={account.id}
                          className="role-ledger-row"
                          style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}
                        >
                          <div className="role-ledger-main" style={{ display: 'grid', gap: 6 }}>
                            <div
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                gap: 8,
                              }}
                            >
                              <h2
                                style={{
                                  margin: 0,
                                  fontSize: 15,
                                  fontWeight: 720,
                                  lineHeight: 1.3,
                                  color: 'var(--dash-ink)',
                                }}
                              >
                                {account.username}
                              </h2>
                              {account.fullName && account.fullName !== account.username && (
                                <span style={{ fontSize: 12.5, color: 'var(--admin-secondary-ink)' }}>
                                  {account.fullName}
                                </span>
                              )}
                              <AdminStatusPill tone={rolePillTone(account.role)} mono>
                                {account.role}
                              </AdminStatusPill>
                              <AdminStatusPill tone={statusPillTone(account.status)} dot>
                                {statusDisplayLabel(account.status)}
                              </AdminStatusPill>
                              {account.role !== 'ADMIN' && (
                                <AdminStatusPill
                                  tone={activeViolations > 0 ? 'crimson' : 'neutral'}
                                  mono
                                >
                                  {activeViolations}{' '}
                                  {activeViolations === 1 ? 'violation' : 'violations'}
                                </AdminStatusPill>
                              )}
                            </div>

                            <div className="role-ledger-meta" style={{ marginTop: 0 }}>
                              <span>{account.email}</span>
                              <span>
                                Created:{' '}
                                <span className="role-mono-code">
                                  {formatUtcToVn(account.createdAt)}
                                </span>
                              </span>
                            </div>

                            {(account.suspensionReason ||
                              account.suspensionEndsAt ||
                              account.loginLockedUntil) && (
                              <div
                                style={{
                                  display: 'flex',
                                  flexWrap: 'wrap',
                                  gap: '4px 14px',
                                  padding: '7px 10px',
                                  borderRadius: 7,
                                  border: '1px solid var(--dash-line)',
                                  background: 'var(--admin-paper)',
                                  fontSize: 12,
                                  lineHeight: 1.45,
                                  color: 'var(--dash-ink)',
                                }}
                              >
                                {(account.suspensionReason || account.suspensionEndsAt) && (
                                  <span>
                                    <strong>Suspension:</strong>{' '}
                                    {account.suspensionReason || 'Active suspension'}{' '}
                                    <span className="role-mono-code">
                                      (Until:{' '}
                                      {account.suspensionEndsAt
                                        ? formatUtcToVn(account.suspensionEndsAt)
                                        : 'Indefinite'}
                                      )
                                    </span>
                                  </span>
                                )}
                                {account.loginLockedUntil && (
                                  <span>
                                    <strong>Login locked until:</strong>{' '}
                                    <span className="role-mono-code">
                                      {formatUtcToVn(account.loginLockedUntil)}
                                    </span>
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              justifyContent: 'flex-end',
                              gap: 6,
                            }}
                            aria-label={`Actions for ${account.username}`}
                          >
                            {isProtectedAdmin ? (
                              <AdminStatusPill tone="neutral" mono>
                                {isOwnAccount ? 'Current admin session' : 'Protected Admin account'}
                              </AdminStatusPill>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="admin-btn admin-btn-secondary"
                                  onClick={() => setActiveLiveDrawerAccount(account)}
                                >
                                  <ShieldAlert size={13} aria-hidden="true" />
                                  Manage Violations
                                  {activeViolations > 0 && (
                                    <span
                                      style={{
                                        fontFamily: 'var(--admin-mono)',
                                        fontSize: 11,
                                        color: 'var(--admin-crimson)',
                                      }}
                                    >
                                      ({activeViolations})
                                    </span>
                                  )}
                                </button>

                                {canSuspend && (
                                  <button
                                    type="button"
                                    className="admin-btn admin-btn-amber"
                                    disabled={liveMutation.isPending}
                                    onClick={() => openLiveActionModal('suspend', account)}
                                  >
                                    Suspend
                                  </button>
                                )}

                                {canUnsuspend && (
                                  <button
                                    type="button"
                                    className="admin-btn admin-btn-sage"
                                    disabled={liveMutation.isPending}
                                    onClick={() => openLiveActionModal('unsuspend', account)}
                                  >
                                    <ShieldCheck size={13} aria-hidden="true" />
                                    Unsuspend
                                  </button>
                                )}

                                {canReactivate && (
                                  <button
                                    type="button"
                                    className="admin-btn admin-btn-sage"
                                    disabled={liveMutation.isPending}
                                    onClick={() => openLiveActionModal('reactivate', account)}
                                  >
                                    <UserCheck size={13} aria-hidden="true" />
                                    Reactivate
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  <div
                    style={{
                      marginTop: 16,
                      paddingTop: 14,
                      borderTop: '1px solid var(--dash-line)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 12,
                      fontSize: 13,
                    }}
                  >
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
              accountId={resolvedLiveDrawerAccount?.id ?? null}
              liveAccount={resolvedLiveDrawerAccount}
              isLiveMode={true}
              open={Boolean(resolvedLiveDrawerAccount)}
              onClose={() => setActiveLiveDrawerAccount(null)}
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
