import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { AlertTriangle, CheckCircle2, RotateCcw, ShieldAlert, X } from 'lucide-react';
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
  AdminStatusPill,
  ReasonConfirmModal,
  type AdminStatusPillProps,
} from './AdminEditorialPrimitives';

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

const accountRoleLabels = { STUDENT: 'Student', TEACHER: 'Teacher', ADMIN: 'Admin' };

function AccountDetailDate({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <div className="admin-detail-item">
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
  const activeAccountIdRef = useRef<string | null>(accountId);
  activeAccountIdRef.current = accountId;

  const [reason, setReason] = useState('');
  const [requestId, setRequestId] = useState<string>(() => createViolationRequestId());
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<AccountViolationFeedback | null>(null);
  const [revokingViolation, setRevokingViolation] = useState<DrawerViolationItem | null>(null);
  const [revokeModalError, setRevokeModalError] = useState<string | null>(null);

  // Reset form attempt state only when switching target account or mode.
  useEffect(() => {
    setReason('');
    setFormError(null);
    setFeedback(null);
    setRevokingViolation(null);
    setRevokeModalError(null);
    setRequestId(createViolationRequestId());
  }, [accountId, liveMode]);

  useEffect(() => {
    if (!open || !account?.id || initialSection !== 'violations') return;
    // Run after the drawer shell applies its initial focus.
    const frame = window.requestAnimationFrame(() => {
      const heading = violationsHeadingRef.current;
      if (!heading) return;
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({
        block: 'start',
        behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, account?.id, initialSection, sectionRequestKey]);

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

  return (
    <>
      <AdminSlideDrawer
        open={open && Boolean(account)}
        onClose={onClose}
        width="lg"
        title={account?.fullName?.trim() || account?.username || 'Account details'}
        subtitle={account ? `@${account.username} · ${roleLabel}` : undefined}
      >
        {account && (
          <div className="admin-account-detail">
            <section className="admin-account-detail-section" aria-labelledby={`${formId}-overview`}>
              <h3 id={`${formId}-overview`} className="admin-card-title">Account Overview</h3>
              <dl className="admin-detail-grid admin-account-detail-grid">
                <div className="admin-detail-item">
                  <dt>Email</dt>
                  <dd>
                    {account.email}
                    {!liveMode && account.emailVerified === false && (
                      <span className="admin-account-unverified">Unverified</span>
                    )}
                  </dd>
                </div>
                <div className="admin-detail-item">
                  <dt>Role</dt>
                  <dd>{roleLabel}</dd>
                </div>
                <div className="admin-detail-item">
                  <dt>Status</dt>
                  <dd>
                    <span className="admin-acct-status">
                      <span className={`admin-mod-dot admin-mod-dot--${statusPillTone(account.status)}`} aria-hidden="true" />
                      {statusLabel(account.status)}
                    </span>
                  </dd>
                </div>
                <div className="admin-detail-item">
                  <dt>Account ID</dt>
                  <dd><code className="admin-account-id">{account.id}</code></dd>
                </div>
                <AccountDetailDate label="Created" value={account.createdAt} />
                <AccountDetailDate label="Last active" value={account.lastLoginAt} />
                <AccountDetailDate label="Updated" value={account.updatedAt} />
                <AccountDetailDate label="Deactivated" value={account.deactivatedAt} />
              </dl>
              {(readOnly || hasLoginLock || hasSuspension || hasDeactivation) && (
                <div className="admin-account-notice" role="note">
                  {readOnly && (
                    <p>
                      {isCurrentUser
                        ? 'Your current admin session. Self-modification is disabled.'
                        : 'Protected admin account. Status and violation controls are read-only.'}
                    </p>
                  )}
                  {hasLoginLock && <p>Login locked until {formatUtcToVn(hasLoginLock)}</p>}
                  {hasSuspension && (
                    <>
                      {account.suspensionReason && <p><strong>Suspension reason</strong><br />{account.suspensionReason}</p>}
                      <p>{account.suspensionEndsAt ? `Until ${formatUtcToVn(account.suspensionEndsAt)}` : 'Indefinite suspension'}</p>
                    </>
                  )}
                  {hasDeactivation && <p>Deactivated on {formatUtcToVn(hasDeactivation)}</p>}
                </div>
              )}
            </section>

            {!readOnly && quickActions.length > 0 && (
              <section className="admin-account-detail-section" aria-labelledby={`${formId}-actions`}>
                <h3 id={`${formId}-actions`} className="admin-card-title">Quick Actions</h3>
                <div className="admin-account-quick-actions">
                  {quickActions.map((action) => (
                    <button
                      key={action.id}
                      type="button"
                      className="admin-btn admin-btn-secondary"
                      disabled={action.disabled}
                      onClick={(event) => {
                        if (!open || readOnly) return;
                        event.currentTarget.focus();
                        action.onSelect();
                      }}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="admin-account-detail-section" aria-labelledby={`${formId}-list-heading`}>
              <div className="admin-account-history-header">
                <h3
                  id={`${formId}-list-heading`}
                  ref={violationsHeadingRef}
                  tabIndex={-1}
                  className="admin-card-title admin-account-history-heading"
                >
                  Violation History
                </h3>
                <p className="admin-account-history-count" aria-live="polite">
                  {activeCount !== undefined && `${activeCount} active`}
                  {hasViolationHistory && ` · ${revokedCount} revoked`}
                </p>
              </div>

              {feedback && (
                <div
                  role={feedback.tone === 'error' ? 'alert' : 'status'}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '10px 12px',
                    borderRadius: 9,
                    border: `1px solid ${feedback.tone === 'error' ? '#eed2d8' : '#d6e2d1'}`,
                    background:
                      feedback.tone === 'error'
                        ? 'var(--admin-crimson-surface)'
                        : 'var(--admin-sage-surface)',
                    color: feedback.tone === 'error' ? 'var(--admin-crimson)' : 'var(--admin-sage)',
                    fontSize: 12.5,
                    lineHeight: 1.5,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                    {feedback.tone === 'error' ? (
                      <AlertTriangle size={15} aria-hidden="true" />
                    ) : (
                      <CheckCircle2 size={15} aria-hidden="true" />
                    )}
                    {feedback.message}
                  </span>
                  <button
                    type="button"
                    className="admin-icon-btn"
                    aria-label="Dismiss violation status message"
                    onClick={() => setFeedback(null)}
                    style={{ width: 26, minHeight: 26 }}
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </div>
              )}

              {liveMode && liveViolationsQuery.isPending ? (
                <div className="admin-card admin-empty-state" role="status">
                  <h3>Loading violation history…</h3>
                  <p>Fetching confirmed and revoked records from the backend ledger.</p>
                </div>
              ) : liveMode && liveViolationsQuery.isError && !hasViolationHistory ? (
                <div className="admin-card admin-empty-state" role="alert">
                  <h3>Unable to load violation history</h3>
                  <p>{extractApiError(liveViolationsQuery.error, 'Could not fetch account violations.')}</p>
                  <button
                    type="button"
                    className="admin-btn admin-btn-secondary"
                    onClick={() => void liveViolationsQuery.refetch()}
                  >
                    Retry
                  </button>
                </div>
              ) : sortedViolations.length === 0 ? (
                <div className="admin-card admin-empty-state">
                  <h3>No recorded violations</h3>
                  <p>This account currently has a clean moderation record.</p>
                </div>
              ) : (
                <ul
                  className="role-ledger-list"
                  style={{ listStyle: 'none', margin: 0, padding: 0 }}
                  aria-label={`Violations for ${account.username}`}
                >
                  {sortedViolations.map((violation) => {
                    const isRevoked = Boolean(violation.revokedAt);
                    return (
                      <li
                        key={violation.id}
                        className="role-ledger-row"
                        style={{
                          alignItems: 'flex-start',
                          background: isRevoked ? 'var(--admin-paper)' : 'var(--admin-surface)',
                          padding: '14px 12px',
                        }}
                      >
                        <div className="role-ledger-main" style={{ display: 'grid', gap: 6 }}>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              flexWrap: 'wrap',
                              gap: 8,
                            }}
                          >
                            <AdminStatusPill tone={isRevoked ? 'neutral' : 'crimson'} dot>
                              {isRevoked ? 'Revoked' : 'Confirmed'}
                            </AdminStatusPill>
                            <span
                              style={{
                                font: '500 11px / 1.3 var(--admin-mono)',
                                color: 'var(--admin-secondary-ink)',
                              }}
                            >
                              Confirmed {formatUtcToVn(violation.confirmedAt)}
                            </span>
                          </div>

                          <p
                            style={{
                              margin: 0,
                              fontSize: 13.5,
                              fontWeight: 600,
                              lineHeight: 1.5,
                              color: isRevoked ? 'var(--admin-secondary-ink)' : 'var(--dash-ink)',
                              textDecoration: isRevoked ? 'line-through' : 'none',
                            }}
                          >
                            {violation.reason}
                          </p>

                          <div className="role-ledger-meta" style={{ marginTop: 0 }}>
                            <span className="role-mono-code">ID {violation.id}</span>
                            {violation.requestId && (
                              <span className="role-mono-code">REQ {violation.requestId}</span>
                            )}
                          </div>

                          {isRevoked && (
                            <div
                              style={{
                                marginTop: 2,
                                padding: '8px 10px',
                                borderRadius: 7,
                                border: '1px solid var(--dash-line)',
                                background: 'var(--admin-surface)',
                                fontSize: 12,
                                color: 'var(--admin-secondary-ink)',
                                lineHeight: 1.5,
                              }}
                            >
                              <strong style={{ color: 'var(--dash-ink)' }}>Revoked:</strong>{' '}
                              {formatUtcToVn(violation.revokedAt)}
                              {violation.revokeReason ? ` · ${violation.revokeReason}` : ''}
                            </div>
                          )}
                        </div>

                        {!readOnly && !isRevoked && (
                          <div style={{ flexShrink: 0 }}>
                            <button
                              type="button"
                              className="admin-btn admin-btn-secondary"
                              disabled={violationWritePending}
                              onClick={(event) => {
                                if (!open || readOnly || violationWritePending) return;
                                event.currentTarget.focus();
                                setRevokeModalError(null);
                                setRevokingViolation(violation);
                              }}
                            >
                              <RotateCcw size={13} aria-hidden="true" />
                              Revoke
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {!readOnly && (
                <form
                  className="admin-account-violation-form"
                  aria-labelledby={`${formId}-record-heading`}
                  onSubmit={handleRecordViolation}
                  noValidate
                >
                  <h4 id={`${formId}-record-heading`} className="admin-card-title">Record New Violation</h4>
                  <label htmlFor={`${formId}-reason`} className="admin-field-label">Violation reason</label>
                  <textarea
                    ref={reasonInputRef}
                    id={`${formId}-reason`}
                    className="admin-input admin-reason-input"
                    rows={3}
                    maxLength={MAX_VIOLATION_REASON_LENGTH}
                    required
                    disabled={violationWritePending}
                    aria-invalid={Boolean(formError) || undefined}
                    aria-describedby={formError ? `${formId}-error` : undefined}
                    value={reason}
                    onChange={(event) => {
                      setReason(event.target.value);
                      if (formError && event.target.value.trim()) setFormError(null);
                    }}
                  />
                  {formError && (
                    <p id={`${formId}-error`} className="admin-field-error" role="alert">{formError}</p>
                  )}
                  <button type="submit" className="admin-btn admin-btn-danger" disabled={violationWritePending}>
                    <ShieldAlert size={14} aria-hidden="true" />
                    {liveMode && confirmMutation.isPending ? 'Confirming…' : 'Confirm Violation'}
                  </button>
                </form>
              )}
            </section>
          </div>
        )}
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
