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

export interface AccountViolationsDrawerProps {
  accountId: string | null;
  liveAccount?: AdminAccountView | null;
  isLiveMode?: boolean;
  open: boolean;
  onClose: () => void;
  onFeedback?: (feedback: AccountViolationFeedback) => void;
}

interface DrawerAccountSummary {
  id: string;
  username: string;
  fullName: string | null;
  email: string;
  role: string;
  status: string;
  createdAt: string;
  lastLoginAt: string | null;
  suspensionEndsAt: string | null;
  loginLockedUntil: string | null;
  activeViolationCount?: number;
}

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

function rolePillTone(role: string): AdminStatusPillProps['tone'] {
  if (role === 'TEACHER') return 'sage';
  if (role === 'ADMIN') return 'amber';
  return 'ink';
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
  onFeedback,
}: AccountViolationsDrawerProps) {
  const isDemoMode = useIsDemoMode();
  const liveMode = isLiveMode ?? !isDemoMode;
  const queryClient = useQueryClient();

  const { accounts: demoAccounts, confirmViolation, revokeViolation } = useAdminMockStore();

  const demoAccount: AdminAccountRecord | null =
    !liveMode && accountId ? demoAccounts.find((item) => item.id === accountId) ?? null : null;

  const account: DrawerAccountSummary | null = useMemo(() => {
    if (!accountId) return null;
    if (liveMode) {
      if (liveAccount && liveAccount.id === accountId) {
        return {
          id: liveAccount.id,
          username: liveAccount.username,
          fullName: liveAccount.fullName ?? null,
          email: liveAccount.email,
          role: liveAccount.role,
          status: liveAccount.status,
          createdAt: liveAccount.createdAt,
          lastLoginAt: null,
          suspensionEndsAt: liveAccount.suspensionEndsAt ?? null,
          loginLockedUntil: liveAccount.loginLockedUntil ?? null,
          activeViolationCount: liveAccount.activeViolationCount,
        };
      }
      return {
        id: accountId,
        username: accountId,
        fullName: null,
        email: '',
        role: 'STUDENT',
        status: 'ACTIVE',
        createdAt: '',
        lastLoginAt: null,
        suspensionEndsAt: null,
        loginLockedUntil: null,
      };
    }

    if (!demoAccount) return null;
    return {
      id: demoAccount.id,
      username: demoAccount.username,
      fullName: demoAccount.fullName,
      email: demoAccount.email,
      role: demoAccount.role,
      status: demoAccount.status,
      createdAt: demoAccount.createdAt,
      lastLoginAt: demoAccount.lastLoginAt,
      suspensionEndsAt: demoAccount.suspensionEndsAt,
      loginLockedUntil: demoAccount.loginLockedUntil,
    };
  }, [accountId, demoAccount, liveAccount, liveMode]);

  const liveViolationsQuery = useQuery({
    queryKey: adminAccountKeys.violations(accountId ?? ''),
    queryFn: () => adminAccountsApi.listViolations(accountId as string),
    enabled: open && liveMode && Boolean(accountId),
    retry: false,
  });

  const formId = useId();
  const reasonInputRef = useRef<HTMLTextAreaElement>(null);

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

  const confirmMutation = useMutation({
    mutationFn: (vars: { targetId: string; targetUsername: string; requestId: string; reason: string }) =>
      adminAccountsApi.confirmViolation(vars.targetId, {
        requestId: vars.requestId,
        reason: vars.reason,
      }),
    onSuccess: async (_data, vars) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminAccountKeys.violations(vars.targetId) }),
        queryClient.invalidateQueries({ queryKey: adminAccountKeys.all }),
      ]);
      const nextFeedback: AccountViolationFeedback = {
        tone: 'success',
        message: `Confirmed violation for @${vars.targetUsername} and logged to Security Audit Log.`,
      };
      setReason('');
      setFormError(null);
      setRequestId(createViolationRequestId());
      setFeedback(nextFeedback);
      onFeedback?.(nextFeedback);
    },
    onError: (error) => {
      // Preserve requestId across failed attempts so retries stay idempotent.
      const message = extractApiError(error, 'Unable to confirm account violation.');
      setFormError(message);
      const nextFeedback: AccountViolationFeedback = { tone: 'error', message };
      setFeedback(nextFeedback);
      onFeedback?.(nextFeedback);
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (vars: { targetId: string; targetUsername: string; violationId: string; reason: string }) =>
      adminAccountsApi.revokeViolation(vars.targetId, vars.violationId, {
        reason: vars.reason,
      }),
    onSuccess: async (_data, vars) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminAccountKeys.violations(vars.targetId) }),
        queryClient.invalidateQueries({ queryKey: adminAccountKeys.all }),
      ]);
      const nextFeedback: AccountViolationFeedback = {
        tone: 'success',
        message: `Revoked violation for @${vars.targetUsername} and logged to Security Audit Log.`,
      };
      setRevokingViolation(null);
      setRevokeModalError(null);
      setFeedback(nextFeedback);
      onFeedback?.(nextFeedback);
    },
    onError: (error) => {
      const message = extractApiError(error, 'Unable to revoke account violation.');
      setRevokeModalError(message);
      const nextFeedback: AccountViolationFeedback = { tone: 'error', message };
      setFeedback(nextFeedback);
      onFeedback?.(nextFeedback);
    },
  });

  const sortedViolations: DrawerViolationItem[] = useMemo(() => {
    if (liveMode) {
      return sortViolationsNewestFirst((liveViolationsQuery.data ?? []).map(mapLiveViolation));
    }
    return demoAccount ? sortViolationsNewestFirst(demoAccount.violations.map(mapDemoViolation)) : [];
  }, [demoAccount, liveMode, liveViolationsQuery.data]);

  const activeViolations = useMemo(
    () => sortedViolations.filter((item) => !item.revokedAt),
    [sortedViolations],
  );
  const revokedViolations = useMemo(
    () => sortedViolations.filter((item) => Boolean(item.revokedAt)),
    [sortedViolations],
  );

  const isAdminTarget = account?.role === 'ADMIN';
  const displayedActiveCount =
    liveMode && liveViolationsQuery.isPending && typeof account?.activeViolationCount === 'number'
      ? account.activeViolationCount
      : activeViolations.length;

  function handleRecordViolation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!account || isAdminTarget) return;
    if (liveMode && confirmMutation.isPending) return;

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
    if (!account || !revokingViolation) return;
    if (liveMode && revokeMutation.isPending) return;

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

  const subtitleText = account
    ? [account.fullName, account.email, 'Timestamps in UTC+7'].filter(Boolean).join(' · ')
    : undefined;

  return (
    <>
      <AdminSlideDrawer
        open={open && Boolean(account)}
        onClose={onClose}
        width="lg"
        eyebrow="FR-ADM-002 · Account Violations"
        title={account ? `@${account.username}` : 'Account Violations'}
        subtitle={subtitleText}
        headerBadge={
          account ? (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <AdminStatusPill tone={rolePillTone(account.role)} mono>
                {account.role}
              </AdminStatusPill>
              <AdminStatusPill tone={statusPillTone(account.status)} dot>
                {statusLabel(account.status)}
              </AdminStatusPill>
            </div>
          ) : undefined
        }
        footer={
          <button type="button" className="admin-btn admin-btn-secondary" onClick={onClose}>
            Close Drawer
          </button>
        }
      >
        {account && (
          <div style={{ display: 'grid', gap: 20 }}>
            <dl className="admin-detail-grid" aria-label="Account violation summary">
              <div className="admin-detail-item">
                <dt>Active Violations</dt>
                <dd>
                  <AdminStatusPill tone={displayedActiveCount > 0 ? 'crimson' : 'sage'} mono>
                    {displayedActiveCount} confirmed
                  </AdminStatusPill>
                </dd>
              </div>
              <div className="admin-detail-item">
                <dt>Revoked History</dt>
                <dd>
                  <AdminStatusPill tone="neutral" mono>
                    {liveMode && liveViolationsQuery.isPending ? '—' : `${revokedViolations.length} revoked`}
                  </AdminStatusPill>
                </dd>
              </div>
              <div className="admin-detail-item">
                <dt>Account Created (UTC+7)</dt>
                <dd style={{ fontFamily: 'var(--admin-mono)', fontSize: 12 }}>
                  {formatUtcToVn(account.createdAt)}
                </dd>
              </div>
              {liveMode ? (
                <div className="admin-detail-item">
                  <dt>Active Restriction</dt>
                  <dd style={{ fontFamily: 'var(--admin-mono)', fontSize: 12 }}>
                    {account.suspensionEndsAt
                      ? `Suspended until ${formatUtcToVn(account.suspensionEndsAt)}`
                      : account.status === 'SUSPENDED'
                        ? 'Suspended (Indefinite)'
                        : account.loginLockedUntil
                          ? `Login locked until ${formatUtcToVn(account.loginLockedUntil)}`
                          : 'None'}
                  </dd>
                </div>
              ) : (
                <div className="admin-detail-item">
                  <dt>Last Login (UTC+7)</dt>
                  <dd style={{ fontFamily: 'var(--admin-mono)', fontSize: 12 }}>
                    {account.lastLoginAt ? formatUtcToVn(account.lastLoginAt) : 'Never signed in'}
                  </dd>
                </div>
              )}
            </dl>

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

            <section className="admin-card" aria-labelledby={`${formId}-heading`}>
              <div className="admin-card-header" style={{ marginBottom: 10 }}>
                <div>
                  <h3 id={`${formId}-heading`} className="admin-card-title">
                    Record New Violation
                  </h3>
                  <p className="admin-page-subtitle" style={{ marginTop: 4 }}>
                    Confirmed violations are immutable until explicitly revoked and carry a stable idempotency request ID.
                  </p>
                </div>
              </div>

              {isAdminTarget ? (
                <p
                  role="note"
                  style={{
                    margin: 0,
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid #ead4a3',
                    background: 'var(--admin-amber-surface)',
                    color: 'var(--admin-amber)',
                    fontSize: 12.5,
                    fontWeight: 600,
                  }}
                >
                  Violations cannot be confirmed against Admin accounts.
                </p>
              ) : (
                <form onSubmit={handleRecordViolation} style={{ display: 'grid', gap: 10 }} noValidate>
                  <div style={{ display: 'grid', gap: 6 }}>
                    <label htmlFor={`${formId}-reason`} className="admin-field-label">
                      Violation Reason <span aria-hidden="true">*</span>
                    </label>
                    <textarea
                      ref={reasonInputRef}
                      id={`${formId}-reason`}
                      className="admin-input admin-reason-input"
                      rows={3}
                      maxLength={MAX_VIOLATION_REASON_LENGTH}
                      required
                      disabled={liveMode && confirmMutation.isPending}
                      aria-required="true"
                      aria-invalid={Boolean(formError) || undefined}
                      aria-describedby={formError ? `${formId}-error ${formId}-req` : `${formId}-req`}
                      placeholder="Describe the verified policy or academic integrity violation..."
                      value={reason}
                      onChange={(event) => {
                        setReason(event.target.value);
                        if (formError && event.target.value.trim()) {
                          setFormError(null);
                        }
                      }}
                    />
                    {formError && (
                      <p id={`${formId}-error`} className="admin-field-error" role="alert">
                        {formError}
                      </p>
                    )}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 10,
                      paddingTop: 4,
                    }}
                  >
                    <span
                      id={`${formId}-req`}
                      style={{
                        color: 'var(--admin-secondary-ink)',
                        font: '500 11px / 1.4 var(--admin-mono)',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      Idempotency key: <strong style={{ color: 'var(--dash-ink)' }}>{requestId}</strong>
                    </span>
                    <button
                      type="submit"
                      className="admin-btn admin-btn-danger"
                      disabled={liveMode && confirmMutation.isPending}
                    >
                      <ShieldAlert size={14} aria-hidden="true" />
                      {liveMode && confirmMutation.isPending ? 'Confirming…' : 'Confirm Violation'}
                    </button>
                  </div>
                </form>
              )}
            </section>

            <section aria-labelledby={`${formId}-list-heading`} style={{ display: 'grid', gap: 10 }}>
              <div className="admin-card-header" style={{ marginBottom: 0 }}>
                <h3 id={`${formId}-list-heading`} className="admin-card-title">
                  Violation Ledger ({liveMode && liveViolationsQuery.isPending ? '…' : sortedViolations.length})
                </h3>
                <span style={{ color: 'var(--admin-secondary-ink)', fontSize: 12 }}>
                  Ordered newest first · UTC+7
                </span>
              </div>

              {liveMode && liveViolationsQuery.isPending ? (
                <div className="admin-card admin-empty-state" role="status">
                  <h3>Loading violation history…</h3>
                  <p>Fetching confirmed and revoked records from the backend ledger.</p>
                </div>
              ) : liveMode && liveViolationsQuery.isError ? (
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

                        {!isRevoked && (
                          <div style={{ flexShrink: 0 }}>
                            <button
                              type="button"
                              className="admin-btn admin-btn-secondary"
                              disabled={liveMode && revokeMutation.isPending}
                              onClick={() => {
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
            </section>
          </div>
        )}
      </AdminSlideDrawer>

      <ReasonConfirmModal
        open={Boolean(revokingViolation && account)}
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
