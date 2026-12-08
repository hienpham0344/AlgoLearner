import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { AlertTriangle, ArrowLeft, CheckCircle2, ChevronDown, MoreHorizontal, Plus, RotateCcw, X } from 'lucide-react';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import type { ApiErrorResponse } from '@/types/api';
import {
  adminAccountKeys,
  adminAccountsApi,
  type AccountViolationView,
  type AdminAccountView,
} from '../api/adminAccountsApi';
import { useAdminMockStore } from '../store/adminMockStore';
import type { AccountViolationRecord, AdminAccountRecord } from '../types/admin';
import { formatUtcToVn } from '../utils/adminFormatters';
import {
  AdminSlideDrawer,
  ReasonConfirmModal,
  type AdminStatusPillProps,
} from './AdminEditorialPrimitives';
import '../styles/admin-account-dossier.css';

const MAX_VIOLATION_REASON_LENGTH = 500;

export interface AccountViolationFeedback {
  tone: 'success' | 'error';
  message: string;
}

export type AccountDetailSection = 'overview' | 'violations';

export interface AccountDetailAction {
  id: string;
  label: string;
  disabled?: boolean;
  onSelect: () => void;
}

export interface AccountViolationsDrawerProps {
  accountId: string | null;
  liveAccount?: AdminAccountView | null;
  isLiveMode?: boolean;
  open: boolean;
  onClose: () => void;
  initialSection?: AccountDetailSection;
  sectionRequestKey?: number;
  isProtected?: boolean;
  isCurrentUser?: boolean;
  quickActions?: readonly AccountDetailAction[];
  onLiveViolationCount?: (accountId: string, count: number) => void;
  onFeedback?: (feedback: AccountViolationFeedback) => void;
}

type DrawerAccountSummary = (AdminAccountRecord | AdminAccountView) &
  Partial<Pick<AdminAccountRecord, 'emailVerified' | 'lastLoginAt' | 'updatedAt' | 'deactivatedAt'>> &
  Pick<AdminAccountView, 'activeViolationCount'>;

interface DrawerViolationItem {
  id: string;
  accountId: string;
  requestId: string | null;
  reason: string;
  confirmedAt: string;
  revokedAt: string | null;
  revokeReason: string | null;
}

function createViolationRequestId(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  const stamp = Date.now().toString(16).padStart(12, '0');
  const random = Math.floor(Math.random() * 0xffffffff)
    .toString(16)
    .padStart(8, '0');
  return `${random}-${stamp.slice(0, 4)}-4${stamp.slice(4, 7)}-8${stamp.slice(7, 10)}-${stamp.slice(0, 12)}`;
}

function extractApiError(error: unknown, fallback: string): string {
  if (isAxiosError<ApiErrorResponse>(error)) {
    const data = error.response?.data;
    const fieldError = data?.errors?.[0]?.message;
    if (fieldError) return fieldError;
    if (data?.message) return data.message;
    return fallback;
  }
  return 'Unable to connect to the server.';
}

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

function statusLabel(status: string): string {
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

function accountInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.length > 1 ? `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase() : name.slice(0, 2).toUpperCase();
}

const accountRoleLabels = { STUDENT: 'Student', TEACHER: 'Teacher', ADMIN: 'Admin' };

function AccountDetailDate({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <div className="admin-dossier-info-row">
      <dt>{label}</dt>
      <dd><time dateTime={value}>{formatUtcToVn(value)}</time></dd>
    </div>
  );
}

function mapDemoViolation(item: AccountViolationRecord): DrawerViolationItem {
  return {
    id: item.id,
    accountId: item.accountId,
    requestId: item.requestId,
    reason: item.reason,
    confirmedAt: item.confirmedAt,
    revokedAt: item.revokedAt,
    revokeReason: item.revokeReason,
  };
}

function mapLiveViolation(item: AccountViolationView): DrawerViolationItem {
  return {
    id: item.violationId,
    accountId: item.accountId,
    requestId: item.requestId,
    reason: item.reason,
    confirmedAt: item.confirmedAt,
    revokedAt: item.revokedAt,
    revokeReason: item.revokeReason,
  };
}

function sortViolationsNewestFirst(violations: readonly DrawerViolationItem[]): DrawerViolationItem[] {
  return [...violations].sort((left, right) => Date.parse(right.confirmedAt) - Date.parse(left.confirmedAt));
}

export function AccountViolationsDrawer({
  accountId,
  liveAccount,
  isLiveMode,
  open,
  onClose,
  initialSection = 'overview',
  sectionRequestKey,
  isProtected,
  isCurrentUser,
  quickActions = [],
  onLiveViolationCount,
  onFeedback,
}: AccountViolationsDrawerProps) {
  const isDemoMode = useIsDemoMode();
  const liveMode = isLiveMode ?? !isDemoMode;
  const queryClient = useQueryClient();

  const { accounts: demoAccounts, confirmViolation, revokeViolation } = useAdminMockStore();

  const demoAccount: AdminAccountRecord | null =
    !liveMode && accountId ? demoAccounts.find((item) => item.id === accountId) ?? null : null;

  const account: DrawerAccountSummary | null = liveMode
    ? liveAccount && liveAccount.id === accountId ? liveAccount : null
    : demoAccount;
  const readOnly = isProtected || isCurrentUser || account?.role === 'ADMIN';

  const liveViolationsQuery = useQuery({
    queryKey: adminAccountKeys.violations(accountId ?? ''),
    queryFn: () => adminAccountsApi.listViolations(accountId as string),
    enabled: open && liveMode && Boolean(account),
    retry: false,
  });

  const formId = useId();
  const reasonInputRef = useRef<HTMLTextAreaElement>(null);
  const violationsHeadingRef = useRef<HTMLHeadingElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const manageMenuRef = useRef<HTMLDivElement>(null);
  const manageTriggerRef = useRef<HTMLButtonElement>(null);
  const violationMenuRef = useRef<HTMLDivElement>(null);
  const violationTriggerRef = useRef<HTMLButtonElement>(null);
  const discardKeepRef = useRef<HTMLButtonElement>(null);
  const activeAccountIdRef = useRef<string | null>(accountId);
  activeAccountIdRef.current = accountId;

  const [reason, setReason] = useState('');
  const [requestId, setRequestId] = useState<string>(() => createViolationRequestId());
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<AccountViolationFeedback | null>(null);
  const [revokingViolation, setRevokingViolation] = useState<DrawerViolationItem | null>(null);
  const [revokeModalError, setRevokeModalError] = useState<string | null>(null);
  const [section, setSection] = useState<AccountDetailSection>(initialSection);
  const [returnSection, setReturnSection] = useState<AccountDetailSection>('overview');
  const [composerOpen, setComposerOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [openViolationMenuId, setOpenViolationMenuId] = useState<string | null>(null);
  const [discardIntent, setDiscardIntent] = useState<'back' | 'close' | null>(null);

  // Reset form attempt state only when switching target account or mode.
  useEffect(() => {
    setReason('');
    setFormError(null);
    setFeedback(null);
    setRevokingViolation(null);
    setRevokeModalError(null);
    setRequestId(createViolationRequestId());
    setDiscardIntent(null);
    setComposerOpen(false);
    setManageOpen(false);
    setOpenViolationMenuId(null);
  }, [accountId, liveMode]);

  useEffect(() => {
    if (!open || !account?.id) return;
    setSection(initialSection);
    setComposerOpen(false);
    setManageOpen(false);
    setOpenViolationMenuId(null);
    if (contentRef.current) contentRef.current.scrollTop = 0;
    if (initialSection !== 'violations') return;
    const frame = window.requestAnimationFrame(() => {
      const heading = violationsHeadingRef.current;
      if (!heading) return;
      heading.focus({ preventScroll: true });
      if (contentRef.current) contentRef.current.scrollTop = 0;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, account?.id, initialSection, sectionRequestKey]);

  useEffect(() => {
    if (!composerOpen) return;
    const frame = window.requestAnimationFrame(() => reasonInputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [composerOpen]);

  useEffect(() => {
    if (!manageOpen && !openViolationMenuId) return;
    function dismiss(event: PointerEvent) {
      if (!(event.target instanceof Node)) return;
      if (manageOpen && !manageMenuRef.current?.contains(event.target)) setManageOpen(false);
      if (openViolationMenuId && !violationMenuRef.current?.contains(event.target)) setOpenViolationMenuId(null);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [manageOpen, openViolationMenuId]);

  useEffect(() => {
    if (discardIntent) discardKeepRef.current?.focus();
  }, [discardIntent]);

  useEffect(() => {
    if (!manageOpen && !openViolationMenuId) return;
    const frame = window.requestAnimationFrame(() => {
      const container = manageOpen ? manageMenuRef.current : violationMenuRef.current;
      container?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [manageOpen, openViolationMenuId]);

  async function refreshLiveViolations(updated: AccountViolationView) {
    const key = adminAccountKeys.violations(updated.accountId);
    await queryClient.cancelQueries({ queryKey: key });
    const cached = queryClient.setQueryData<AccountViolationView[]>(key, (records) =>
      records && [...records.filter((record) => record.violationId !== updated.violationId), updated],
    );
    if (cached) {
      onLiveViolationCount?.(updated.accountId, cached.filter((record) => !record.revokedAt).length);
    }
    await queryClient.invalidateQueries({ queryKey: adminAccountKeys.all });
    const refreshed = queryClient.getQueryData<AccountViolationView[]>(key);
    if (refreshed && refreshed !== cached) {
      onLiveViolationCount?.(updated.accountId, refreshed.filter((record) => !record.revokedAt).length);
    }
  }

  const confirmMutation = useMutation({
    mutationFn: (vars: { targetId: string; targetUsername: string; requestId: string; reason: string }) =>
      adminAccountsApi.confirmViolation(vars.targetId, {
        requestId: vars.requestId,
        reason: vars.reason,
      }),
    onSuccess: async (updated, vars) => {
      await refreshLiveViolations(updated);
      const nextFeedback: AccountViolationFeedback = {
        tone: 'success',
        message: `Confirmed violation for @${vars.targetUsername} and logged to Security Audit Log.`,
      };
      if (activeAccountIdRef.current === vars.targetId) {
        setReason('');
        setFormError(null);
        setRequestId(createViolationRequestId());
        setFeedback(nextFeedback);
        setComposerOpen(false);
        setSection('violations');
        setDiscardIntent(null);
        window.requestAnimationFrame(() => document.getElementById(`${formId}-violations-tab`)?.focus());
      }
      onFeedback?.(nextFeedback);
    },
    onError: (error, vars) => {
      // Preserve requestId across failed attempts so retries stay idempotent.
      const message = extractApiError(error, 'Unable to confirm account violation.');
      const nextFeedback: AccountViolationFeedback = { tone: 'error', message };
      if (activeAccountIdRef.current === vars.targetId) {
        setFormError(message);
        setFeedback(nextFeedback);
      }
      onFeedback?.(nextFeedback);
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (vars: { targetId: string; targetUsername: string; violationId: string; reason: string }) =>
      adminAccountsApi.revokeViolation(vars.targetId, vars.violationId, {
        reason: vars.reason,
      }),
    onSuccess: async (updated, vars) => {
      await refreshLiveViolations(updated);
      const nextFeedback: AccountViolationFeedback = {
        tone: 'success',
        message: `Revoked violation for @${vars.targetUsername} and logged to Security Audit Log.`,
      };
      if (activeAccountIdRef.current === vars.targetId) {
        setRevokingViolation(null);
        setRevokeModalError(null);
        setFeedback(nextFeedback);
      }
      onFeedback?.(nextFeedback);
    },
    onError: (error, vars) => {
      const message = extractApiError(error, 'Unable to revoke account violation.');
      const nextFeedback: AccountViolationFeedback = { tone: 'error', message };
      if (activeAccountIdRef.current === vars.targetId) {
        setRevokeModalError(message);
        setFeedback(nextFeedback);
      }
      onFeedback?.(nextFeedback);
    },
  });

  const sortedViolations: DrawerViolationItem[] = useMemo(() => {
    if (liveMode) {
      return sortViolationsNewestFirst((liveViolationsQuery.data ?? []).map(mapLiveViolation));
    }
    return demoAccount ? sortViolationsNewestFirst(demoAccount.violations.map(mapDemoViolation)) : [];
  }, [demoAccount, liveMode, liveViolationsQuery.data]);

  const hasViolationHistory = !liveMode || liveViolationsQuery.data !== undefined;
  const revokedCount = sortedViolations.filter((item) => item.revokedAt).length;
  const activeCount = hasViolationHistory
    ? sortedViolations.length - revokedCount
    : account?.activeViolationCount;
  const violationWritePending = liveMode && (confirmMutation.isPending || revokeMutation.isPending);

  function handleRecordViolation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!open || !account || readOnly || violationWritePending) return;

    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setFormError('Enter a violation reason before confirming.');
      reasonInputRef.current?.focus();
      return;
    }

    if (trimmedReason.length > MAX_VIOLATION_REASON_LENGTH) {
      setFormError(`Violation reason must be ${MAX_VIOLATION_REASON_LENGTH} characters or fewer.`);
      reasonInputRef.current?.focus();
      return;
    }

    if (liveMode) {
      setFormError(null);
      confirmMutation.mutate({
        targetId: account.id,
        targetUsername: account.username,
        requestId,
        reason: trimmedReason,
      });
      return;
    }

    const result = confirmViolation(account.id, {
      requestId,
      reason: trimmedReason,
    });

    if (!result.ok) {
      // Preserve requestId across failed attempts for idempotency.
      setFormError(result.error);
      const nextFeedback: AccountViolationFeedback = { tone: 'error', message: result.error };
      setFeedback(nextFeedback);
      onFeedback?.(nextFeedback);
      return;
    }

    const nextFeedback: AccountViolationFeedback = {
      tone: 'success',
      message: result.data.deduplicated
        ? 'Violation submission was already recorded (idempotent duplicate skipped).'
        : `Confirmed violation for @${account.username} and logged to Security Audit Log.`,
    };
    setReason('');
    setFormError(null);
    setRequestId(createViolationRequestId());
    setFeedback(nextFeedback);
    setComposerOpen(false);
    setSection('violations');
    setDiscardIntent(null);
    window.requestAnimationFrame(() => document.getElementById(`${formId}-violations-tab`)?.focus());
    onFeedback?.(nextFeedback);
  }

  function handleConfirmRevoke(revokeReason: string) {
    if (!open || !account || readOnly || violationWritePending ||
      !revokingViolation || revokingViolation.accountId !== account.id || revokingViolation.revokedAt) return;

    const trimmedReason = revokeReason.trim();
    if (trimmedReason.length > MAX_VIOLATION_REASON_LENGTH) {
      setRevokeModalError(`Revoke reason must be ${MAX_VIOLATION_REASON_LENGTH} characters or fewer.`);
      return;
    }

    if (liveMode) {
      setRevokeModalError(null);
      revokeMutation.mutate({
        targetId: account.id,
        targetUsername: account.username,
        violationId: revokingViolation.id,
        reason: trimmedReason,
      });
      return;
    }

    const result = revokeViolation(account.id, revokingViolation.id, { reason: trimmedReason });
    if (!result.ok) {
      setRevokeModalError(result.error);
      const nextFeedback: AccountViolationFeedback = { tone: 'error', message: result.error };
      setFeedback(nextFeedback);
      onFeedback?.(nextFeedback);
      return;
    }

    const nextFeedback: AccountViolationFeedback = {
      tone: 'success',
      message: `Revoked violation for @${account.username} and logged to Security Audit Log.`,
    };
    setRevokingViolation(null);
    setRevokeModalError(null);
    setFeedback(nextFeedback);
    onFeedback?.(nextFeedback);
  }

  const roleLabel = account && accountRoleLabels[account.role];
  const hasLoginLock = account?.status === 'TEMPORARILY_LOCKED' && account.loginLockedUntil;
  const hasSuspension = account?.status === 'SUSPENDED';
  const hasDeactivation = account?.status === 'DEACTIVATED' && account.deactivatedAt;
  const accountName = account?.fullName?.trim() || account?.username || 'Account details';
  const composerValid = reason.trim().length > 0 && reason.trim().length <= MAX_VIOLATION_REASON_LENGTH;

  function selectSection(next: AccountDetailSection) {
    setSection(next);
    setManageOpen(false);
    setOpenViolationMenuId(null);
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }

  function openComposer() {
    if (!account || readOnly || violationWritePending) return;
    setReturnSection(section);
    setComposerOpen(true);
    setManageOpen(false);
    setOpenViolationMenuId(null);
    setFormError(null);
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }

  function requestComposerExit(intent: 'back' | 'close') {
    if (violationWritePending) return;
    if (reason.trim()) {
      setDiscardIntent(intent);
      return;
    }
    setComposerOpen(false);
    setDiscardIntent(null);
    if (intent === 'close') onClose();
    else {
      selectSection(returnSection);
      window.requestAnimationFrame(() => document.getElementById(`${formId}-${returnSection}-tab`)?.focus());
    }
  }

  function confirmDiscard() {
    const intent = discardIntent;
    setReason('');
    setFormError(null);
    setRequestId(createViolationRequestId());
    setDiscardIntent(null);
    setComposerOpen(false);
    if (intent === 'close') onClose();
    else {
      selectSection(returnSection);
      window.requestAnimationFrame(() => document.getElementById(`${formId}-${returnSection}-tab`)?.focus());
    }
  }

  function handleMenuKeys(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setManageOpen(false);
      setOpenViolationMenuId(null);
      (openViolationMenuId ? violationTriggerRef : manageTriggerRef).current?.focus();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')];
    if (!items.length) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : event.key === 'ArrowDown' ? (current + 1) % items.length
        : (current - 1 + items.length) % items.length;
    items[next]?.focus();
  }

  function handleTabKeys(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next: AccountDetailSection = event.key === 'Home' || event.key === 'ArrowLeft' ? 'overview' : 'violations';
    selectSection(next);
    document.getElementById(`${formId}-${next}-tab`)?.focus();
  }

  return (
    <>
      <AdminSlideDrawer
        open={open && Boolean(account)}
        onClose={() => composerOpen ? requestComposerExit('close') : onClose()}
        closeDisabled={composerOpen && violationWritePending}
        closeLabel="Close account details"
        width="lg"
        panelClassName={`admin-account-dossier${composerOpen ? ' admin-account-dossier--composing' : ''}`}
        backdropClassName="admin-dossier-backdrop"
        title={composerOpen ? `Record violation for ${accountName}` : accountName}
        bodyRef={contentRef}
        headerContent={account && (composerOpen ? (
          <div className="admin-dossier-composer-heading">
            <button type="button" className="admin-dossier-back" onClick={() => requestComposerExit('back')} disabled={violationWritePending} aria-label="Back to account details">
              <ArrowLeft size={18} aria-hidden="true" />
            </button>
            <span>Record violation</span>
          </div>
        ) : (
          <div className="admin-dossier-header-content">
            <span className="admin-dossier-eyebrow">Account details</span>
            <div className="admin-dossier-identity">
              <span className="admin-dossier-avatar" aria-hidden="true">{accountInitials(accountName)}</span>
              <div className="admin-dossier-identity-copy">
                <strong className="admin-dossier-name">{accountName}</strong>
                <span>@{account.username} <span aria-hidden="true">·</span> {roleLabel}</span>
              </div>
            </div>
            <div className="admin-dossier-status-line">
              <span className={`admin-dossier-status admin-dossier-status--${statusPillTone(account.status)}`}>
                <span className="admin-dossier-status-dot" aria-hidden="true" />{statusLabel(account.status)} account
              </span>
              <code title={`Account ID: ${account.id}`}>ID: {account.id}</code>
            </div>
            {hasLoginLock && <p className="admin-dossier-header-note">Login locked until {formatUtcToVn(hasLoginLock)}</p>}
            {hasSuspension && <p className="admin-dossier-header-note">{account.suspensionEndsAt ? `Suspended until ${formatUtcToVn(account.suspensionEndsAt)}` : 'Indefinite suspension'}</p>}
          </div>
        ))}
        navigation={account && !composerOpen ? (
          <div className="admin-dossier-tabs" role="tablist" aria-label="Account details sections">
            <button id={`${formId}-overview-tab`} type="button" role="tab" aria-selected={section === 'overview'} aria-controls={`${formId}-overview-panel`} tabIndex={section === 'overview' ? 0 : -1} onClick={() => selectSection('overview')} onKeyDown={handleTabKeys}>Overview</button>
            <button id={`${formId}-violations-tab`} type="button" role="tab" aria-selected={section === 'violations'} aria-controls={`${formId}-violations-panel`} tabIndex={section === 'violations' ? 0 : -1} onClick={() => selectSection('violations')} onKeyDown={handleTabKeys}>Violations <span>{hasViolationHistory ? sortedViolations.length : '…'}</span></button>
            <span className="admin-dossier-tab-indicator" style={{ transform: section === 'overview' ? 'translateX(0)' : 'translateX(100%)' }} aria-hidden="true" />
          </div>
        ) : undefined}
        footer={account && (composerOpen ? (
          discardIntent ? <div className="admin-dossier-discard" role="alert">
            <span>Discard the unsaved violation reason?</span>
            <div>
              <button ref={discardKeepRef} type="button" className="admin-dossier-button admin-dossier-button--secondary" onClick={() => { setDiscardIntent(null); reasonInputRef.current?.focus(); }}>Keep editing</button>
              <button type="button" className="admin-dossier-button admin-dossier-button--danger" onClick={confirmDiscard}>Discard draft</button>
            </div>
          </div> : <>
            <button type="button" className="admin-dossier-button admin-dossier-button--secondary" onClick={() => requestComposerExit('back')} disabled={violationWritePending}>Cancel</button>
            <button type="submit" form={`${formId}-record-form`} className="admin-dossier-button admin-dossier-button--confirm" disabled={!composerValid || violationWritePending}>
              {liveMode && confirmMutation.isPending ? 'Confirming…' : 'Confirm violation'}
            </button>
          </>
        ) : readOnly ? (
          <span className="admin-dossier-read-only">Account controls are read-only.</span>
        ) : <>
          {quickActions.length > 0 && <div className="admin-dossier-manage" ref={manageMenuRef}>
            <button ref={manageTriggerRef} type="button" className="admin-dossier-button admin-dossier-button--secondary" aria-haspopup="menu" aria-expanded={manageOpen} onClick={() => setManageOpen((current) => !current)} onKeyDown={(event) => { if (event.key === 'Escape' && manageOpen) { event.preventDefault(); event.stopPropagation(); setManageOpen(false); } }}>
              Manage account <ChevronDown size={15} aria-hidden="true" />
            </button>
            {manageOpen && <div className="admin-dossier-menu" role="menu" aria-label="Manage account actions" onKeyDown={handleMenuKeys}>
              {quickActions.map((action) => <button key={action.id} type="button" role="menuitem" disabled={action.disabled} className={action.id === 'suspend' || action.id === 'deactivate' ? 'admin-dossier-menu-danger' : undefined} onClick={() => { manageTriggerRef.current?.focus(); setManageOpen(false); action.onSelect(); }}>{action.label}</button>)}
            </div>}
          </div>}
          <button type="button" className="admin-dossier-button admin-dossier-button--primary" onClick={openComposer} disabled={violationWritePending}>
            <Plus size={16} aria-hidden="true" /> Record violation
          </button>
        </>)}
      >
        {account && (composerOpen ? (
          <div className="admin-dossier-composer" key="composer">
            <div className="admin-dossier-context">
              <span className="admin-dossier-context-avatar" aria-hidden="true">{accountInitials(accountName)}</span>
              <div><strong>{accountName}</strong><span>@{account.username} <span aria-hidden="true">·</span> {roleLabel}</span></div>
            </div>
            <form id={`${formId}-record-form`} className="admin-dossier-record-form" onSubmit={handleRecordViolation} noValidate>
              <h3>Record a violation</h3>
              <p>Describe the reason for this violation.</p>
              <label htmlFor={`${formId}-reason`}>Violation reason <span aria-hidden="true">*</span></label>
              <textarea ref={reasonInputRef} id={`${formId}-reason`} name="reason" rows={5} maxLength={MAX_VIOLATION_REASON_LENGTH} required disabled={violationWritePending} aria-invalid={Boolean(formError) || undefined} aria-describedby={formError ? `${formId}-error` : undefined} placeholder="Enter a clear and specific reason..." value={reason} onBlur={() => { if (reason && !reason.trim()) setFormError('Enter a violation reason before confirming.'); }} onChange={(event) => { setReason(event.target.value); if (formError && event.target.value.trim()) setFormError(null); }} />
              <div className="admin-dossier-form-meta"><span>{reason.length} / {MAX_VIOLATION_REASON_LENGTH}</span></div>
              {formError && <p id={`${formId}-error`} className="admin-field-error" role="alert">{formError}</p>}
            </form>
          </div>
        ) : <div className="admin-account-detail" key={section}>
          <section id={`${formId}-overview-panel`} role="tabpanel" aria-labelledby={`${formId}-overview-tab`} hidden={section !== 'overview'} className="admin-dossier-panel">
            <div className="admin-dossier-section">
              <h3>Account information</h3>
              <dl className="admin-dossier-info-list">
                <div className="admin-dossier-info-row"><dt>Email address</dt><dd>{account.email}{!liveMode && account.emailVerified === false && <span className="admin-account-unverified">Unverified</span>}</dd></div>
                <div className="admin-dossier-info-row"><dt>Role</dt><dd>{roleLabel}</dd></div>
                <AccountDetailDate label="Created" value={account.createdAt} />
                <AccountDetailDate label="Last active" value={account.lastLoginAt} />
                <AccountDetailDate label="Last updated" value={account.updatedAt} />
                <AccountDetailDate label="Deactivated" value={account.deactivatedAt} />
              </dl>
              {(readOnly || hasLoginLock || hasSuspension || hasDeactivation) && <div className="admin-dossier-restriction" role="note">
                {readOnly && <p>{isCurrentUser ? 'Your current admin session. Self-modification is disabled.' : 'Protected admin account. Status and violation controls are read-only.'}</p>}
                {hasLoginLock && <p>Login locked until {formatUtcToVn(hasLoginLock)}</p>}
                {hasSuspension && <>{account.suspensionReason && <p><strong>Suspension reason</strong><br />{account.suspensionReason}</p>}<p>{account.suspensionEndsAt ? `Until ${formatUtcToVn(account.suspensionEndsAt)}` : 'Indefinite suspension'}</p></>}
                {hasDeactivation && <p>Deactivated on {formatUtcToVn(hasDeactivation)}</p>}
              </div>}
            </div>
            <div className="admin-dossier-section admin-dossier-moderation">
              <h3>Moderation record</h3>
              <dl className="admin-dossier-metrics">
                <div><dt>Active violations</dt><dd>{activeCount === undefined ? '—' : activeCount}</dd></div>
                <div><dt>Revoked</dt><dd>{hasViolationHistory ? revokedCount : '—'}</dd></div>
              </dl>
              {liveMode && liveViolationsQuery.isPending ? <p className="admin-dossier-inline-state" role="status">Checking moderation history…</p>
                : liveMode && liveViolationsQuery.isError && !hasViolationHistory ? <button type="button" className="admin-dossier-text-action" onClick={() => void liveViolationsQuery.refetch()}>Unable to load history. Retry</button>
                  : sortedViolations.length === 0 ? <div className="admin-dossier-clean"><CheckCircle2 size={17} aria-hidden="true" /><div><strong>No recorded violations</strong><span>This account has a clean moderation record.</span></div></div>
                    : <button type="button" className="admin-dossier-text-action" onClick={() => selectSection('violations')}>View violation history <span aria-hidden="true">→</span></button>}
            </div>
          </section>

          <section id={`${formId}-violations-panel`} role="tabpanel" aria-labelledby={`${formId}-violations-tab`} hidden={section !== 'violations'} className="admin-dossier-panel">
            <div className="admin-dossier-history-heading">
              <h3 ref={violationsHeadingRef} tabIndex={-1} className="admin-account-history-heading">Violation History</h3>
              <p aria-live="polite">{activeCount === undefined ? 'History unavailable' : `${activeCount} active · ${revokedCount} revoked`}</p>
            </div>
            {feedback && <div className={`admin-dossier-feedback admin-dossier-feedback--${feedback.tone}`} role={feedback.tone === 'error' ? 'alert' : 'status'}>
              {feedback.tone === 'error' ? <AlertTriangle size={16} aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}
              <span>{feedback.message}</span>
              <button type="button" aria-label="Dismiss violation status message" onClick={() => setFeedback(null)}><X size={15} aria-hidden="true" /></button>
            </div>}
            {liveMode && liveViolationsQuery.isPending ? <p className="admin-dossier-inline-state" role="status">Loading violation history…</p>
              : liveMode && liveViolationsQuery.isError && !hasViolationHistory ? <div className="admin-dossier-inline-state" role="alert"><p>{extractApiError(liveViolationsQuery.error, 'Could not fetch account violations.')}</p><button type="button" className="admin-dossier-text-action" onClick={() => void liveViolationsQuery.refetch()}>Retry</button></div>
                : sortedViolations.length === 0 ? <div className="admin-dossier-clean"><CheckCircle2 size={17} aria-hidden="true" /><div><strong>No recorded violations</strong><span>This account has a clean moderation record.</span></div></div>
                  : <ul className="admin-dossier-timeline" aria-label={`Violations for ${account.username}`}>
                    {sortedViolations.map((violation) => {
                      const revoked = Boolean(violation.revokedAt);
                      return <li key={violation.id} className={`admin-dossier-timeline-item${revoked ? ' admin-dossier-timeline-item--revoked' : ''}`}>
                        <span className="admin-dossier-timeline-marker" aria-hidden="true" />
                        <div className="admin-dossier-timeline-content">
                          <div className="admin-dossier-timeline-top"><time dateTime={violation.confirmedAt}>{formatUtcToVn(violation.confirmedAt)}</time><span>{revoked ? 'Revoked' : 'Active'}</span></div>
                          <p className="admin-dossier-timeline-reason">{violation.reason}</p>
                          {revoked && <p className="admin-dossier-timeline-revocation"><strong>Revoked {formatUtcToVn(violation.revokedAt)}</strong>{violation.revokeReason ? ` — ${violation.revokeReason}` : ''}</p>}
                          <details className="admin-dossier-record-ids"><summary>Record IDs</summary><code>ID {violation.id}</code>{violation.requestId && <code>REQ {violation.requestId}</code>}</details>
                        </div>
                        {!readOnly && !revoked && <div className="admin-dossier-violation-menu" ref={openViolationMenuId === violation.id ? violationMenuRef : undefined}>
                          <button ref={openViolationMenuId === violation.id ? violationTriggerRef : undefined} type="button" aria-label={`Actions for violation recorded ${formatUtcToVn(violation.confirmedAt)}`} aria-haspopup="menu" aria-expanded={openViolationMenuId === violation.id} disabled={violationWritePending} onClick={() => setOpenViolationMenuId((current) => current === violation.id ? null : violation.id)} onKeyDown={(event) => { if (event.key === 'Escape' && openViolationMenuId === violation.id) { event.preventDefault(); event.stopPropagation(); setOpenViolationMenuId(null); } }}><MoreHorizontal size={18} aria-hidden="true" /></button>
                          {openViolationMenuId === violation.id && <div role="menu" aria-label="Violation actions" onKeyDown={handleMenuKeys}><button type="button" role="menuitem" disabled={violationWritePending} onClick={() => { violationTriggerRef.current?.focus(); setOpenViolationMenuId(null); setRevokeModalError(null); setRevokingViolation(violation); }}><RotateCcw size={14} aria-hidden="true" /> Revoke violation</button></div>}
                        </div>}
                      </li>;
                    })}
                  </ul>}
          </section>
        </div>)}
      </AdminSlideDrawer>

      <ReasonConfirmModal
        open={Boolean(open && revokingViolation && account?.id === revokingViolation.accountId && !readOnly)}
        onClose={() => {
          if (liveMode && revokeMutation.isPending) return;
          setRevokingViolation(null);
          setRevokeModalError(null);
        }}
        onConfirm={handleConfirmRevoke}
        tone="sage"
        title={account ? `Revoke violation for @${account.username}` : 'Revoke violation'}
        description={
          revokingViolation
            ? `Revoking marks "${revokingViolation.reason}" as revoked while keeping the entry in the immutable Security Audit Log.`
            : undefined
        }
        confirmLabel={liveMode && revokeMutation.isPending ? 'Revoking…' : 'Revoke Violation'}
        errorMessage={revokeModalError}
      />
    </>
  );
}
