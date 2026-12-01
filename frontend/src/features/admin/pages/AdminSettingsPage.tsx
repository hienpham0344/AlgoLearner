import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronRight,
  Code2,
  Cpu,
  HardDriveUpload,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import type { SupportedCodeLanguageConfig } from '../types/admin';
import { useAdminMockStore } from '../store/adminMockStore';
import { formatBytesToMb, formatUtcToVn } from '../utils/adminFormatters';
import {
  AdminPageHeader,
  AdminPrototypeBanner,
  AdminStatusPill,
  ReasonConfirmModal,
} from '../components/AdminEditorialPrimitives';

const PRESET_FILE_KINDS = ['PDF', 'ZIP', 'JAVA', 'PY', 'PNG', 'JPG', 'DOCX', 'CSV'] as const;
const BYTES_PER_MB = 1024 * 1024;
const MIN_UPLOAD_MB = 1;
const MAX_UPLOAD_MB = 100;

interface FeedbackNotice {
  tone: 'sage' | 'crimson';
  message: string;
}

interface PendingLanguageToggle {
  language: SupportedCodeLanguageConfig;
  nextEnabled: boolean;
}

function bytesToInitialMbString(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '10';
  const mb = Number((bytes / BYTES_PER_MB).toFixed(2));
  return String(mb);
}

export function AdminSettingsPage() {
  const {
    codeLanguages,
    fileUploadPolicy,
    toggleCodeLanguage,
    updateFileUploadPolicy,
  } = useAdminMockStore();

  const [feedback, setFeedback] = useState<FeedbackNotice | null>(null);

  // Section 1: Language toggle confirmation modal state
  const [pendingToggle, setPendingToggle] = useState<PendingLanguageToggle | null>(null);
  const [toggleModalError, setToggleModalError] = useState<string | null>(null);

  // Section 2: File Upload Policy draft form state
  const [maxSizeMbInput, setMaxSizeMbInput] = useState<string>(() =>
    bytesToInitialMbString(fileUploadPolicy.maxBytes),
  );
  const [selectedKinds, setSelectedKinds] = useState<string[]>(() => [
    ...fileUploadPolicy.allowedKinds,
  ]);
  const [policyReason, setPolicyReason] = useState<string>('');
  const [sizeError, setSizeError] = useState<string | null>(null);
  const [kindsError, setKindsError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);

  // Sync draft state when store snapshot changes (e.g. after save or Reset Demo Data)
  useEffect(() => {
    setMaxSizeMbInput(bytesToInitialMbString(fileUploadPolicy.maxBytes));
    setSelectedKinds([...fileUploadPolicy.allowedKinds]);
    setSizeError(null);
    setKindsError(null);
    setReasonError(null);
  }, [fileUploadPolicy.maxBytes, fileUploadPolicy.allowedKinds, fileUploadPolicy.updatedAt]);

  const availableFileKinds = useMemo(() => {
    const merged = new Set<string>(PRESET_FILE_KINDS);
    for (const kind of fileUploadPolicy.allowedKinds) {
      merged.add(kind.toUpperCase());
    }
    return Array.from(merged);
  }, [fileUploadPolicy.allowedKinds]);

  const parsedMaxMb = Number(maxSizeMbInput);
  const isMaxMbValid =
    maxSizeMbInput.trim() !== '' &&
    Number.isFinite(parsedMaxMb) &&
    parsedMaxMb >= MIN_UPLOAD_MB &&
    parsedMaxMb <= MAX_UPLOAD_MB;
  const computedMaxBytes = isMaxMbValid ? Math.round(parsedMaxMb * BYTES_PER_MB) : null;

  const handleConfirmLanguageToggle = (reason: string) => {
    if (!pendingToggle) return;
    const result = toggleCodeLanguage(
      pendingToggle.language.id,
      pendingToggle.nextEnabled,
      reason,
    );
    if (!result.ok) {
      setToggleModalError(result.error);
      return;
    }

    setToggleModalError(null);
    setPendingToggle(null);
    setFeedback({
      tone: 'sage',
      message: `${result.data.name} (${result.data.version}) ${
        result.data.enabled ? 'enabled' : 'disabled'
      } and recorded in the Security Audit Log.`,
    });
  };

  const handleToggleFileKind = (kind: string) => {
    setSelectedKinds((prev) => {
      const exists = prev.includes(kind);
      const next = exists ? prev.filter((item) => item !== kind) : [...prev, kind];
      if (next.length > 0 && kindsError) setKindsError(null);
      return next;
    });
  };

  const handleResetPolicyForm = () => {
    setMaxSizeMbInput(bytesToInitialMbString(fileUploadPolicy.maxBytes));
    setSelectedKinds([...fileUploadPolicy.allowedKinds]);
    setPolicyReason('');
    setSizeError(null);
    setKindsError(null);
    setReasonError(null);
  };

  const handleSavePolicy = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);

    let hasError = false;
    if (!isMaxMbValid || computedMaxBytes === null || computedMaxBytes <= 0) {
      setSizeError(`Enter a valid file size between ${MIN_UPLOAD_MB} and ${MAX_UPLOAD_MB} MB.`);
      hasError = true;
    } else {
      setSizeError(null);
    }

    if (selectedKinds.length === 0) {
      setKindsError('Select at least one allowed file kind.');
      hasError = true;
    } else {
      setKindsError(null);
    }

    const trimmedReason = policyReason.trim();
    if (!trimmedReason) {
      setReasonError('Change reason is required to record this update in the Security Audit Log.');
      hasError = true;
    } else {
      setReasonError(null);
    }

    if (hasError || computedMaxBytes === null) return;

    const result = updateFileUploadPolicy({
      maxBytes: computedMaxBytes,
      allowedKinds: selectedKinds,
      reason: trimmedReason,
    });

    if (!result.ok) {
      setFeedback({ tone: 'crimson', message: result.error });
      return;
    }

    setPolicyReason('');
    setFeedback({
      tone: 'sage',
      message: `File upload policy updated to ${formatBytesToMb(result.data.maxBytes)} (${result.data.allowedKinds.length} allowed kinds) and recorded in the Security Audit Log.`,
    });
  };

  return (
    <WorkspaceLayout
      role="ADMIN"
      breadcrumb={
        <>
          <span>Workspace</span>
          <ChevronRight size={13} aria-hidden="true" />
          <span>System Config</span>
        </>
      }
    >
      <div className="admin-page">
        <AdminPrototypeBanner />

        <AdminPageHeader
          eyebrow="FR-ADM-007 · PLATFORM GOVERNANCE"
          title="System Config"
          subtitle="MVP system configuration · All changes are recorded in Security Audit Log"
        />

        {feedback && (
          <div
            role={feedback.tone === 'crimson' ? 'alert' : 'status'}
            aria-live="polite"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px',
              padding: '11px 14px',
              borderRadius: '9px',
              border:
                feedback.tone === 'sage'
                  ? '1px solid #c5d7bd'
                  : '1px solid #e6bcc3',
              background:
                feedback.tone === 'sage'
                  ? 'var(--admin-sage-surface)'
                  : 'var(--admin-crimson-surface)',
              color:
                feedback.tone === 'sage'
                  ? 'var(--admin-sage)'
                  : 'var(--admin-crimson)',
              fontSize: '12.5px',
              fontWeight: 600,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              {feedback.tone === 'sage' ? (
                <CheckCircle2 size={15} aria-hidden="true" />
              ) : (
                <AlertCircle size={15} aria-hidden="true" />
              )}
              {feedback.message}
            </span>
            {feedback.tone === 'sage' && (
              <Link
                to="/admin/security-audit?category=CONFIG"
                style={{
                  color: 'inherit',
                  fontFamily: 'var(--admin-mono)',
                  fontSize: '11px',
                  textDecoration: 'underline',
                  textUnderlineOffset: '3px',
                }}
              >
                Inspect Audit Entry →
              </Link>
            )}
          </div>
        )}

        {/* SECTION 1: SUPPORTED CODE LANGUAGES (FR-ADM-007) */}
        <section className="admin-card" aria-labelledby="supported-languages-heading">
          <div className="admin-card-header">
            <div>
              <p className="admin-eyebrow" style={{ marginBottom: '4px' }}>
                FR-ADM-007 · CODE JUDGE RUNTIMES
              </p>
              <h2 id="supported-languages-heading" className="admin-card-title">
                Supported Code Languages
              </h2>
              <p className="admin-page-subtitle" style={{ marginTop: '4px' }}>
                Toggle execution runtimes available for classroom assignments and public coding practice.
              </p>
            </div>
            <AdminStatusPill tone="neutral" mono>
              <Code2 size={12} aria-hidden="true" />
              {codeLanguages.filter((lang) => lang.enabled).length} / {codeLanguages.length} Active
            </AdminStatusPill>
          </div>

          <div style={{ display: 'grid', gap: '12px' }}>
            {codeLanguages.map((language) => {
              const cannotEnable = !language.enabled && !language.judgeSupported;
              const ruleNoteId = `judge-rule-${language.id}`;

              return (
                <article
                  key={language.id}
                  style={{
                    border: '1px solid var(--dash-line)',
                    borderRadius: '9px',
                    padding: '15px 16px',
                    background: language.judgeSupported
                      ? 'var(--admin-surface)'
                      : 'var(--admin-paper)',
                    display: 'grid',
                    gap: '10px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '12px',
                    }}
                  >
                    <div style={{ display: 'grid', gap: '6px', minWidth: 0, flex: '1 1 320px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                        <h3
                          style={{
                            margin: 0,
                            fontSize: '15px',
                            fontWeight: 720,
                            letterSpacing: '-0.02em',
                            color: 'var(--dash-ink)',
                          }}
                        >
                          {language.name}
                        </h3>
                        <span
                          style={{
                            fontFamily: 'var(--admin-mono)',
                            fontSize: '11px',
                            fontWeight: 600,
                            color: 'var(--admin-secondary-ink)',
                            padding: '1px 7px',
                            borderRadius: '6px',
                            border: '1px solid var(--dash-line)',
                            background: 'var(--admin-paper)',
                          }}
                        >
                          Runtime {language.version}
                        </span>
                        {language.judgeSupported ? (
                          <AdminStatusPill tone="sage" dot>
                            Judge Verified
                          </AdminStatusPill>
                        ) : (
                          <AdminStatusPill tone="amber" dot>
                            Unsupported by Judge
                          </AdminStatusPill>
                        )}
                        <AdminStatusPill
                          tone={language.enabled ? 'sage' : 'neutral'}
                          mono
                        >
                          {language.enabled ? 'ENABLED' : 'DISABLED'}
                        </AdminStatusPill>
                      </div>

                      <p
                        style={{
                          margin: 0,
                          fontSize: '12.5px',
                          color: 'var(--admin-secondary-ink)',
                          lineHeight: 1.5,
                        }}
                      >
                        {language.notes}
                      </p>

                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '8px 18px',
                          fontFamily: 'var(--admin-mono)',
                          fontSize: '11px',
                          color: 'var(--admin-secondary-ink)',
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <Cpu size={12} aria-hidden="true" />
                          Time limit: {language.defaultTimeLimitMs} ms
                        </span>
                        <span>Memory limit: {language.defaultMemoryLimitMb} MB</span>
                        <span title={`UTC: ${language.updatedAt}`}>
                          Updated {formatUtcToVn(language.updatedAt)} · {language.updatedBy}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                      <button
                        type="button"
                        className={`admin-btn ${
                          language.enabled ? 'admin-btn-secondary' : 'admin-btn-sage'
                        }`}
                        disabled={cannotEnable}
                        aria-describedby={cannotEnable ? ruleNoteId : undefined}
                        onClick={() => {
                          if (cannotEnable) return;
                          setToggleModalError(null);
                          setFeedback(null);
                          setPendingToggle({
                            language,
                            nextEnabled: !language.enabled,
                          });
                        }}
                      >
                        {language.enabled ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  </div>

                  {!language.judgeSupported && (
                    <p
                      id={ruleNoteId}
                      style={{
                        margin: 0,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '8px 11px',
                        borderRadius: '7px',
                        border: '1px solid #ead4a3',
                        background: 'var(--admin-amber-surface)',
                        color: 'var(--admin-amber)',
                        fontSize: '12px',
                        fontWeight: 600,
                      }}
                    >
                      <AlertCircle size={14} aria-hidden="true" style={{ flex: 'none' }} />
                      Cannot enable a language that Code Judge Service cannot currently execute.
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        </section>

        {/* SECTION 2: FILE UPLOAD POLICY (FR-ADM-007) */}
        <section
          aria-labelledby="file-upload-policy-heading"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '16px',
            alignItems: 'start',
          }}
        >
          {/* Left Column: Policy Editor Card */}
          <div className="admin-card" style={{ flex: '1.35 1 420px', minWidth: 0 }}>
            <div className="admin-card-header">
              <div>
                <p className="admin-eyebrow" style={{ marginBottom: '4px' }}>
                  FR-ADM-007 · ATTACHMENT LIMITS
                </p>
                <h2 id="file-upload-policy-heading" className="admin-card-title">
                  File Upload Policy
                </h2>
                <p className="admin-page-subtitle" style={{ marginTop: '4px' }}>
                  Applies to lesson materials, assignment submissions, and editorial assets.
                </p>
              </div>
              <HardDriveUpload
                size={18}
                aria-hidden="true"
                style={{ color: 'var(--admin-sage)', flex: 'none' }}
              />
            </div>

            <form onSubmit={handleSavePolicy} noValidate style={{ display: 'grid', gap: '18px' }}>
              {/* Maximum File Size (MB) */}
              <div style={{ display: 'grid', gap: '6px' }}>
                <label htmlFor="upload-max-size-mb" className="admin-field-label">
                  Maximum File Size (MB)
                </label>
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <input
                    id="upload-max-size-mb"
                    type="number"
                    min={MIN_UPLOAD_MB}
                    max={MAX_UPLOAD_MB}
                    step={1}
                    className="admin-input"
                    style={{ width: '140px', fontFamily: 'var(--admin-mono)' }}
                    value={maxSizeMbInput}
                    onChange={(event) => {
                      setMaxSizeMbInput(event.target.value);
                      if (sizeError) setSizeError(null);
                    }}
                    aria-invalid={Boolean(sizeError) || undefined}
                    aria-describedby={
                      sizeError
                        ? 'upload-max-size-bytes upload-max-size-error'
                        : 'upload-max-size-bytes'
                    }
                  />
                  <span
                    id="upload-max-size-bytes"
                    style={{
                      fontFamily: 'var(--admin-mono)',
                      fontSize: '11.5px',
                      color: 'var(--admin-secondary-ink)',
                    }}
                  >
                    {computedMaxBytes !== null
                      ? `API value: ${computedMaxBytes.toLocaleString('en-US')} bytes`
                      : `Allowed range: ${MIN_UPLOAD_MB}–${MAX_UPLOAD_MB} MB`}
                  </span>
                </div>
                {sizeError && (
                  <p id="upload-max-size-error" className="admin-field-error" role="alert">
                    {sizeError}
                  </p>
                )}
              </div>

              {/* Allowed File Kinds multi-select toggle chips */}
              <fieldset style={{ border: 'none', margin: 0, padding: 0, display: 'grid', gap: '8px' }}>
                <legend className="admin-field-label" style={{ padding: 0 }}>
                  Allowed File Kinds ({selectedKinds.length} selected)
                </legend>
                <div
                  role="group"
                  aria-label="Allowed file kinds"
                  style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}
                >
                  {availableFileKinds.map((kind) => {
                    const selected = selectedKinds.includes(kind);
                    return (
                      <button
                        key={kind}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleToggleFileKind(kind)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          minHeight: '32px',
                          padding: '5px 11px',
                          borderRadius: '999px',
                          border: selected
                            ? '1px solid var(--admin-sage)'
                            : '1px solid var(--dash-line)',
                          background: selected
                            ? 'var(--admin-sage-surface)'
                            : 'var(--admin-surface)',
                          color: selected
                            ? 'var(--admin-sage)'
                            : 'var(--admin-secondary-ink)',
                          fontFamily: 'var(--admin-mono)',
                          fontSize: '11.5px',
                          fontWeight: 650,
                          cursor: 'pointer',
                          transition: 'all 140ms ease',
                        }}
                      >
                        {selected && <Check size={12} aria-hidden="true" />}
                        {kind}
                      </button>
                    );
                  })}
                </div>
                {kindsError && (
                  <p className="admin-field-error" role="alert">
                    {kindsError}
                  </p>
                )}
              </fieldset>

              {/* Mandatory Change Reason */}
              <div style={{ display: 'grid', gap: '6px' }}>
                <label htmlFor="upload-policy-reason" className="admin-field-label">
                  Change Reason (Required for Audit Log){' '}
                  <span style={{ color: 'var(--admin-crimson)' }} aria-hidden="true">
                    *
                  </span>
                </label>
                <textarea
                  id="upload-policy-reason"
                  className="admin-input admin-reason-input"
                  rows={3}
                  placeholder="Describe why this upload limit or file type allowlist is being updated..."
                  value={policyReason}
                  onChange={(event) => {
                    setPolicyReason(event.target.value);
                    if (reasonError && event.target.value.trim()) setReasonError(null);
                  }}
                  aria-required="true"
                  aria-invalid={Boolean(reasonError) || undefined}
                  aria-describedby={reasonError ? 'upload-policy-reason-error' : undefined}
                />
                {reasonError && (
                  <p id="upload-policy-reason-error" className="admin-field-error" role="alert">
                    {reasonError}
                  </p>
                )}
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  flexWrap: 'wrap',
                  gap: '10px',
                  paddingTop: '12px',
                  borderTop: '1px solid var(--dash-line)',
                }}
              >
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  onClick={handleResetPolicyForm}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  Reset
                </button>
                <button type="submit" className="admin-btn admin-btn-sage">
                  <ShieldCheck size={14} aria-hidden="true" />
                  Save Policy Changes
                </button>
              </div>
            </form>
          </div>

          {/* Right Column: Active Policy Snapshot */}
          <aside
            className="admin-card"
            aria-labelledby="active-policy-snapshot-heading"
            style={{ flex: '0.95 1 280px', minWidth: 0, display: 'grid', gap: '14px' }}
          >
            <div className="admin-card-header" style={{ marginBottom: 0, alignItems: 'center' }}>
              <h3 id="active-policy-snapshot-heading" className="admin-card-title" style={{ fontSize: '15.5px' }}>
                Active Policy Snapshot
              </h3>
              <AdminStatusPill tone="sage" dot mono>
                LIVE
              </AdminStatusPill>
            </div>

            <dl style={{ margin: 0, display: 'grid', gap: '2px' }}>
              <div className="admin-detail-item">
                <dt>Maximum File Size</dt>
                <dd>
                  <span>{formatBytesToMb(fileUploadPolicy.maxBytes)}</span>
                  <div
                    style={{
                      marginTop: '2px',
                      fontFamily: 'var(--admin-mono)',
                      fontSize: '11px',
                      fontWeight: 500,
                      color: 'var(--admin-secondary-ink)',
                    }}
                  >
                    {fileUploadPolicy.maxBytes.toLocaleString('en-US')} bytes
                  </div>
                </dd>
              </div>

              <div className="admin-detail-item">
                <dt>Allowed Kinds</dt>
                <dd style={{ display: 'grid', gap: '8px' }}>
                  <span>{fileUploadPolicy.allowedKinds.length} active file kinds</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                    {fileUploadPolicy.allowedKinds.map((kind) => (
                      <AdminStatusPill key={kind} tone="neutral" mono>
                        {kind}
                      </AdminStatusPill>
                    ))}
                  </div>
                </dd>
              </div>

              <div className="admin-detail-item">
                <dt>Last Updated (UTC+7)</dt>
                <dd>
                  <time
                    dateTime={fileUploadPolicy.updatedAt}
                    title={`UTC: ${fileUploadPolicy.updatedAt}`}
                  >
                    {formatUtcToVn(fileUploadPolicy.updatedAt)}
                  </time>
                </dd>
              </div>

              <div className="admin-detail-item" style={{ borderBottom: 'none' }}>
                <dt>Updated By</dt>
                <dd style={{ fontFamily: 'var(--admin-mono)', fontSize: '12px' }}>
                  {fileUploadPolicy.updatedBy}
                </dd>
              </div>
            </dl>

            <div style={{ paddingTop: '12px', borderTop: '1px solid var(--dash-line)' }}>
              <Link
                to="/admin/security-audit?category=CONFIG"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '12.5px',
                  fontWeight: 650,
                  color: 'var(--admin-sage)',
                  textDecoration: 'none',
                }}
              >
                View policy history in Audit Log →
              </Link>
            </div>
          </aside>
        </section>

        {/* Reason Confirmation Modal for Supported Code Language Toggle */}
        <ReasonConfirmModal
          open={Boolean(pendingToggle)}
          onClose={() => {
            setPendingToggle(null);
            setToggleModalError(null);
          }}
          onConfirm={handleConfirmLanguageToggle}
          title={
            pendingToggle
              ? `${pendingToggle.nextEnabled ? 'Enable' : 'Disable'} ${pendingToggle.language.name} (${pendingToggle.language.version})`
              : 'Confirm Language Update'
          }
          description={
            pendingToggle
              ? pendingToggle.nextEnabled
                ? `Allow students and teachers to submit ${pendingToggle.language.name} code to the Judge Service. This change is logged immutably.`
                : `Prevent new ${pendingToggle.language.name} submissions across classrooms and practice. Existing historical submissions remain readable.`
              : undefined
          }
          tone={pendingToggle?.nextEnabled ? 'sage' : 'crimson'}
          confirmLabel={
            pendingToggle
              ? `${pendingToggle.nextEnabled ? 'Enable' : 'Disable'} ${pendingToggle.language.name}`
              : 'Confirm'
          }
          errorMessage={toggleModalError}
        />
      </div>
    </WorkspaceLayout>
  );
}
