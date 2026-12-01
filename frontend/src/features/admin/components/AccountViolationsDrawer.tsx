import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw, ShieldAlert, X } from 'lucide-react';
import { useAdminMockStore } from '../store/adminMockStore';
import type { AccountViolationRecord, AdminAccountRecord, AdminAccountStatus } from '../types/admin';
import { formatUtcToVn } from '../utils/adminFormatters';
import {
  AdminSlideDrawer,
  AdminStatusPill,
  ReasonConfirmModal,
  type AdminStatusPillProps,
} from './AdminEditorialPrimitives';

export interface AccountViolationFeedback {
  tone: 'success' | 'error';
  message: string;
}

export interface AccountViolationsDrawerProps {
  accountId: string | null;
  open: boolean;
  onClose: () => void;
  onFeedback?: (feedback: AccountViolationFeedback) => void;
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

function statusPillTone(status: AdminAccountStatus): AdminStatusPillProps['tone'] {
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
  }
}

function statusLabel(status: AdminAccountStatus): string {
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
  }
}

function sortViolationsNewestFirst(violations: readonly AccountViolationRecord[]): AccountViolationRecord[] {
  return [...violations].sort((left, right) => Date.parse(right.confirmedAt) - Date.parse(left.confirmedAt));
}

export function AccountViolationsDrawer({
  accountId,
  open,
  onClose,
  onFeedback,
}: AccountViolationsDrawerProps) {
  const { accounts, confirmViolation, revokeViolation } = useAdminMockStore();
  const account: AdminAccountRecord | null = accountId
    ? accounts.find((item) => item.id === accountId) ?? null
    : null;

  const formId = useId();
  const reasonInputRef = useRef<HTMLTextAreaElement>(null);

  const [reason, setReason] = useState('');
  const [requestId, setRequestId] = useState<string>(() => createViolationRequestId());
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<AccountViolationFeedback | null>(null);
  const [revokingViolation, setRevokingViolation] = useState<AccountViolationRecord | null>(null);
  const [revokeModalError, setRevokeModalError] = useState<string | null>(null);

  // Reset form attempt state only when switching to a different account or reopening for a new target.
  useEffect(() => {
    setReason('');
    setFormError(null);
    setFeedback(null);
    setRevokingViolation(null);
    setRevokeModalError(null);
    setRequestId(createViolationRequestId());
  }, [accountId]);

  const sortedViolations = account ? sortViolationsNewestFirst(account.violations) : [];
  const activeViolations = sortedViolations.filter((item) => !item.revokedAt);
  const revokedViolations = sortedViolations.filter((item) => Boolean(item.revokedAt));

  function handleRecordViolation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!account) return;

    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setFormError('Enter a violation reason before confirming.');
      reasonInputRef.current?.focus();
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

    const result = revokeViolation(account.id, revokingViolation.id, { reason: revokeReason });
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

  return (
    <>
      <AdminSlideDrawer
        open={open && Boolean(account)}
        onClose={onClose}
        width="lg"
        eyebrow="FR-ADM-002 · Account Violations"
        title={account ? `@${account.username}` : 'Account Violations'}
        subtitle={
          account
            ? `${account.fullName} · ${account.email} · Timestamps in UTC+7`
            : undefined
        }
        headerBadge={
          account ? (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <AdminStatusPill tone={account.role === 'TEACHER' ? 'sage' : 'ink'} mono>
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
                  <AdminStatusPill tone={activeViolations.length > 0 ? 'crimson' : 'sage'} mono>
                    {activeViolations.length} confirmed
                  </AdminStatusPill>
                </dd>
              </div>
              <div className="admin-detail-item">
                <dt>Revoked History</dt>
                <dd>
                  <AdminStatusPill tone="neutral" mono>
                    {revokedViolations.length} revoked
                  </AdminStatusPill>
                </dd>
              </div>
              <div className="admin-detail-item">
                <dt>Account Created (UTC+7)</dt>
                <dd style={{ fontFamily: 'var(--admin-mono)', fontSize: 12 }}>
                  {formatUtcToVn(account.createdAt)}
                </dd>
              </div>
              <div className="admin-detail-item">
                <dt>Last Login (UTC+7)</dt>
                <dd style={{ fontFamily: 'var(--admin-mono)', fontSize: 12 }}>
                  {account.lastLoginAt ? formatUtcToVn(account.lastLoginAt) : 'Never signed in'}
                </dd>
              </div>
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
                    required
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
                  <button type="submit" className="admin-btn admin-btn-danger">
                    <ShieldAlert size={14} aria-hidden="true" />
                    Confirm Violation
                  </button>
                </div>
              </form>
            </section>

            <section aria-labelledby={`${formId}-list-heading`} style={{ display: 'grid', gap: 10 }}>
              <div className="admin-card-header" style={{ marginBottom: 0 }}>
                <h3 id={`${formId}-list-heading`} className="admin-card-title">
                  Violation Ledger ({sortedViolations.length})
                </h3>
                <span style={{ color: 'var(--admin-secondary-ink)', fontSize: 12 }}>
                  Ordered newest first · UTC+7
                </span>
              </div>

              {sortedViolations.length === 0 ? (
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
                            <span className="role-mono-code">REQ {violation.requestId}</span>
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
        confirmLabel="Revoke Violation"
        errorMessage={revokeModalError}
      />
    </>
  );
}
