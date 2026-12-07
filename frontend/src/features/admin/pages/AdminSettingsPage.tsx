import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronRight,
  Code2,
  HardDriveUpload,
  Lock,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import type { ApiErrorResponse } from '@/types/api';
import {
  adminSettingsApi,
  adminSettingsKeys,
  BACKEND_FILE_KINDS,
  isBackendFileKind,
  type CodeLanguageView,
  type FilePolicyView,
} from '../api/adminSettingsApi';
import type { SupportedCodeLanguageConfig } from '../types/admin';
import { useAdminMockStore } from '../store/adminMockStore';
import { formatBytesToMb, formatUtcToVn } from '../utils/adminFormatters';
import {
  bytesToMbInput,
  computeValidMaxBytes,
  DEMO_PRESET_FILE_KINDS,
  formatOutputBytes,
  formatRuntimeVersionLabel,
  isPolicyDraftDirty,
  MAX_POLICY_REASON_LENGTH,
  MIN_UPLOAD_MB,
  validatePolicyDraft,
} from '../utils/systemConfigModel';
import {
  AdminPageHeader,
  AdminPrototypeBanner,
  AdminStatusPill,
  ReasonConfirmModal,
} from '../components/AdminEditorialPrimitives';
import '../styles/admin-runtime-switchboard.css';

interface FeedbackNotice {
  tone: 'sage' | 'crimson';
  message: string;
}

interface PendingLanguageToggle {
  language: SupportedCodeLanguageConfig;
  nextEnabled: boolean;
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

interface RuntimeModuleProps {
  language: CodeLanguageView | SupportedCodeLanguageConfig;
  warningId: string;
  onToggle?: () => void;
}

function RuntimeModule({ language, warningId, onToggle }: RuntimeModuleProps) {
  const unavailable = !language.enabled && !language.judgeSupported;
  const isLive = 'readOnly' in language;

  return (
    <article
      className="admin-system-runtime-module"
      data-enabled={language.enabled}
      data-supported={language.judgeSupported}
    >
      <div className="admin-system-runtime-identity">
        <span className="admin-system-runtime-version">{formatRuntimeVersionLabel(language)}</span>
        {onToggle ? (
          <button
            type="button"
            className="admin-system-runtime-switch"
            aria-label={`${language.enabled ? 'Disable' : 'Enable'} ${language.name}`}
            aria-pressed={language.enabled}
            aria-describedby={!language.judgeSupported ? warningId : undefined}
            disabled={unavailable}
            onClick={onToggle}
          >
            <span aria-hidden="true" />
          </button>
        ) : (
          <span
            className="admin-system-runtime-switch"
            data-readonly="true"
            data-enabled={language.enabled}
            aria-hidden="true"
            title="Server-managed by JudgeGateway"
          >
            <span />
          </span>
        )}
        <h3>{language.name}</h3>
      </div>

      <div className="admin-system-runtime-technical">
        <div className="admin-system-runtime-state">
          <span className={language.judgeSupported ? 'is-verified' : 'is-unsupported'}>
            <span aria-hidden="true" />
            {language.judgeSupported ? 'Judge verified' : 'Unsupported by Judge'}
          </span>
          <span>{language.enabled ? 'Enabled' : 'Disabled'}</span>
        </div>
        <div className="admin-system-runtime-metrics">
          <div>
            <span>Time limit</span>
            <strong>{language.defaultTimeLimitMs} ms</strong>
          </div>
          <div>
            <span>Memory limit</span>
            <strong>{language.defaultMemoryLimitMb} MB</strong>
          </div>
        </div>
        <p className="admin-system-runtime-note">{language.notes}</p>
        <div className="admin-system-runtime-meta">
          {'updatedAt' in language && language.updatedAt && (
            <span title={`UTC: ${language.updatedAt}`}>
              Updated {formatUtcToVn(language.updatedAt)}
              {language.updatedBy ? ` · ${language.updatedBy}` : ''}
            </span>
          )}
          {isLive && (
            <>
              {typeof language.defaultCompileTimeoutSeconds === 'number' && (
                <span>Compile timeout: {language.defaultCompileTimeoutSeconds}s</span>
              )}
              <span>Max output: {formatOutputBytes(language.maxOutputBytes)}</span>
              <span>Image: {language.runtimeImage ?? 'Not provisioned'}</span>
              {language.readOnly && (
                <span>
                  <Lock size={11} aria-hidden="true" /> Server-managed capability
                </span>
              )}
            </>
          )}
        </div>
      </div>
    </article>
  );
}

export function AdminSettingsPage() {
  const isDemoMode = useIsDemoMode();
  const queryClient = useQueryClient();

  const {
    codeLanguages: demoCodeLanguages,
    fileUploadPolicy: demoFileUploadPolicy,
    toggleCodeLanguage,
    updateFileUploadPolicy,
  } = useAdminMockStore();

  const liveCodeLanguagesQuery = useQuery({
    queryKey: adminSettingsKeys.codeLanguages(),
    queryFn: adminSettingsApi.listCodeLanguages,
    enabled: !isDemoMode,
    retry: false,
  });

  const liveFilePolicyQuery = useQuery({
    queryKey: adminSettingsKeys.filePolicy(),
    queryFn: adminSettingsApi.getFilePolicy,
    enabled: !isDemoMode,
    retry: false,
  });

  const [feedback, setFeedback] = useState<FeedbackNotice | null>(null);
  const [pendingToggle, setPendingToggle] = useState<PendingLanguageToggle | null>(null);
  const [toggleModalError, setToggleModalError] = useState<string | null>(null);

  const [maxSizeMbInput, setMaxSizeMbInput] = useState<string>(() =>
    bytesToMbInput(demoFileUploadPolicy.maxBytes),
  );
  const [selectedKinds, setSelectedKinds] = useState<string[]>(() => [
    ...demoFileUploadPolicy.allowedKinds,
  ]);
  const [policyReason, setPolicyReason] = useState<string>('');
  const [sizeError, setSizeError] = useState<string | null>(null);
  const [kindsError, setKindsError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);

  const updateLivePolicyMutation = useMutation({
    mutationFn: adminSettingsApi.updateFilePolicy,
    onSuccess: async (updated: FilePolicyView) => {
      queryClient.setQueryData(adminSettingsKeys.filePolicy(), updated);
      await queryClient.invalidateQueries({ queryKey: adminSettingsKeys.filePolicy() });
      setPolicyReason('');
      setSizeError(null);
      setKindsError(null);
      setReasonError(null);
      setFeedback({
        tone: 'sage',
        message: `File upload policy updated to ${formatBytesToMb(updated.maxBytes)} (${updated.allowedKinds.length} allowed kinds) and recorded in the Security Audit Log.`,
      });
    },
    onError: (error) => {
      setFeedback({
        tone: 'crimson',
        message: extractApiError(
          error,
          'Unable to update file upload policy. Check size limits, allowed kinds, and reason.',
        ),
      });
    },
  });

  const livePolicyMaxBytes = liveFilePolicyQuery.data?.maxBytes;
  const livePolicyAllowedKindsKey = liveFilePolicyQuery.data?.allowedKinds
    ? BACKEND_FILE_KINDS.filter((kind) => liveFilePolicyQuery.data.allowedKinds.includes(kind)).join(',')
    : '';
  const livePolicyUpdatedAt = liveFilePolicyQuery.data?.updatedAt ?? null;

  useEffect(() => {
    if (isDemoMode) {
      setMaxSizeMbInput(bytesToMbInput(demoFileUploadPolicy.maxBytes));
      setSelectedKinds([...demoFileUploadPolicy.allowedKinds]);
      setSizeError(null);
      setKindsError(null);
      setReasonError(null);
      return;
    }

    if (typeof livePolicyMaxBytes === 'number') {
      setMaxSizeMbInput(bytesToMbInput(livePolicyMaxBytes));
      setSelectedKinds(
        livePolicyAllowedKindsKey
          ? livePolicyAllowedKindsKey.split(',').filter(isBackendFileKind)
          : [],
      );
      setSizeError(null);
      setKindsError(null);
      setReasonError(null);
    }
  }, [
    isDemoMode,
    demoFileUploadPolicy.maxBytes,
    demoFileUploadPolicy.allowedKinds,
    demoFileUploadPolicy.updatedAt,
    livePolicyMaxBytes,
    livePolicyAllowedKindsKey,
    livePolicyUpdatedAt,
  ]);

  const availableFileKinds: readonly string[] = useMemo(() => {
    if (!isDemoMode) return BACKEND_FILE_KINDS;
    const merged = new Set<string>(DEMO_PRESET_FILE_KINDS);
    for (const kind of demoFileUploadPolicy.allowedKinds) {
      merged.add(kind.toUpperCase());
    }
    return Array.from(merged);
  }, [demoFileUploadPolicy.allowedKinds, isDemoMode]);

  const { maxUploadMb, computedBytes: computedMaxBytes } = computeValidMaxBytes(
    maxSizeMbInput,
    isDemoMode,
  );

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
    if (isDemoMode) {
      setMaxSizeMbInput(bytesToMbInput(demoFileUploadPolicy.maxBytes));
      setSelectedKinds([...demoFileUploadPolicy.allowedKinds]);
    } else if (liveFilePolicyQuery.data) {
      setMaxSizeMbInput(bytesToMbInput(liveFilePolicyQuery.data.maxBytes));
      setSelectedKinds(
        liveFilePolicyQuery.data.allowedKinds.filter((kind) => isBackendFileKind(kind)),
      );
    }
    setPolicyReason('');
    setSizeError(null);
    setKindsError(null);
    setReasonError(null);
    setFeedback(null);
  };

  const handleSavePolicy = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isDemoMode && updateLivePolicyMutation.isPending) return;
    setFeedback(null);

    const validation = validatePolicyDraft({
      maxSizeMbInput,
      selectedKinds,
      reason: policyReason,
      isDemoMode,
    });
    setSizeError(validation.sizeError);
    setKindsError(validation.kindsError);
    setReasonError(validation.reasonError);

    if (!validation.isValid || validation.computedMaxBytes === null) return;

    if (!isDemoMode) {
      updateLivePolicyMutation.mutate({
        policy: {
          maxBytes: validation.computedMaxBytes,
          allowedKinds: validation.validLiveKinds,
        },
        reason: validation.trimmedReason,
      });
      return;
    }

    const result = updateFileUploadPolicy({
      maxBytes: validation.computedMaxBytes,
      allowedKinds: selectedKinds,
      reason: validation.trimmedReason,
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

  const liveLanguages: readonly CodeLanguageView[] = liveCodeLanguagesQuery.data ?? [];
  const activeLanguageCount = isDemoMode
    ? demoCodeLanguages.filter((lang) => lang.enabled).length
    : liveLanguages.filter((lang) => lang.enabled).length;
  const totalLanguageCount = isDemoMode ? demoCodeLanguages.length : liveLanguages.length;

  const activePolicySnapshot = isDemoMode
    ? {
        maxBytes: demoFileUploadPolicy.maxBytes,
        allowedKinds: demoFileUploadPolicy.allowedKinds,
        updatedAt: demoFileUploadPolicy.updatedAt,
        updatedBy: demoFileUploadPolicy.updatedBy,
      }
    : liveFilePolicyQuery.data
      ? {
          maxBytes: liveFilePolicyQuery.data.maxBytes,
          allowedKinds: liveFilePolicyQuery.data.allowedKinds,
          updatedAt: liveFilePolicyQuery.data.updatedAt ?? null,
          updatedBy: 'Server Policy Store',
        }
      : null;

  const hasUnsavedPolicyChanges = isPolicyDraftDirty({
    savedMaxBytes: activePolicySnapshot?.maxBytes ?? null,
    savedAllowedKinds: activePolicySnapshot?.allowedKinds ?? null,
    draftMaxSizeMbInput: maxSizeMbInput,
    draftAllowedKinds: selectedKinds,
    isDemoMode,
  });

  const isLivePolicyFormDisabled =
    !isDemoMode &&
    (liveFilePolicyQuery.isPending || liveFilePolicyQuery.isError || updateLivePolicyMutation.isPending);

  const displayedLanguages = isDemoMode ? demoCodeLanguages : liveLanguages;
  const unsupportedLanguages = displayedLanguages.filter((language) => !language.judgeSupported);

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
      <div className="admin-page admin-system-config-page">
        {isDemoMode && <AdminPrototypeBanner />}

        <AdminPageHeader
          title={
            <>
              System Config<span className="admin-system-title-dot">.</span>
            </>
          }
          subtitle="Manage execution runtimes and platform policies."
        />

        {feedback && (
          <div
            role={feedback.tone === 'crimson' ? 'alert' : 'status'}
            aria-live="polite"
            className={`admin-system-feedback is-${feedback.tone}`}
          >
            <span className="admin-system-feedback-text">
              {feedback.tone === 'sage' ? (
                <CheckCircle2 size={15} aria-hidden="true" />
              ) : (
                <AlertCircle size={15} aria-hidden="true" />
              )}
              {feedback.message}
            </span>
            {feedback.tone === 'sage' && (
              <Link to="/admin/security-audit?category=CONFIG" className="admin-system-feedback-link">
                Inspect Audit Entry →
              </Link>
            )}
          </div>
        )}

        <section className="admin-card admin-system-switchboard" aria-labelledby="supported-languages-heading">
          <div className="admin-card-header">
            <div>
              <h2 id="supported-languages-heading" className="admin-card-title">
                Supported Code Languages
              </h2>
              <p className="admin-page-subtitle">
                {isDemoMode
                  ? 'Toggle execution runtimes available for classroom assignments and public coding practice.'
                  : 'Execution runtimes reported by the active JudgeGateway sandbox service.'}
              </p>
            </div>
            <AdminStatusPill tone="neutral" mono>
              <Code2 size={12} aria-hidden="true" />
              {!isDemoMode && liveCodeLanguagesQuery.isPending
                ? 'Loading…'
                : `${activeLanguageCount} / ${totalLanguageCount} Active`}
            </AdminStatusPill>
          </div>

          {!isDemoMode && liveCodeLanguagesQuery.isPending ? (
            <div className="admin-empty-state" role="status">
              <h3>Loading Judge runtimes…</h3>
              <p>Querying configured execution languages from the backend service.</p>
            </div>
          ) : !isDemoMode && liveCodeLanguagesQuery.isError ? (
            <div className="admin-empty-state" role="alert">
              <h3>Unable to load supported code languages</h3>
              <p>
                {extractApiError(
                  liveCodeLanguagesQuery.error,
                  'Could not fetch code language capabilities from the backend.',
                )}
              </p>
              <button
                type="button"
                className="admin-btn admin-btn-secondary"
                onClick={() => void liveCodeLanguagesQuery.refetch()}
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              <div className="admin-system-runtime-list">
                {displayedLanguages.map((language) => (
                  <RuntimeModule
                    key={language.id}
                    language={language}
                    warningId={`${isDemoMode ? 'judge-rule' : 'live-judge-rule'}-${language.id}`}
                    onToggle={
                      isDemoMode
                        ? () => {
                            if (!language.enabled && !language.judgeSupported) return;
                            setToggleModalError(null);
                            setFeedback(null);
                            setPendingToggle({
                              language: language as SupportedCodeLanguageConfig,
                              nextEnabled: !language.enabled,
                            });
                          }
                        : undefined
                    }
                  />
                ))}
              </div>
              {unsupportedLanguages.length > 0 && (
                <div className="admin-system-runtime-warnings">
                  {unsupportedLanguages.map((language) => (
                    <p
                      key={language.id}
                      id={`${isDemoMode ? 'judge-rule' : 'live-judge-rule'}-${language.id}`}
                      className="admin-system-runtime-warning"
                    >
                      <AlertCircle size={13} aria-hidden="true" />
                      {language.name} cannot be enabled because Code Judge Service cannot currently execute it.
                    </p>
                  ))}
                </div>
              )}
            </>
          )}
        </section>

        <section aria-labelledby="file-upload-policy-heading" className="admin-system-policy-grid">
          <div className="admin-card admin-system-policy-editor">
            <div className="admin-card-header">
              <div>
                <h2 id="file-upload-policy-heading" className="admin-card-title">
                  File Upload Policy
                </h2>
                <p className="admin-page-subtitle">
                  Applies to lesson materials, assignment submissions, and editorial assets.
                  {!isDemoMode ? ' Backend ceiling: 20 MB (20,971,520 bytes).' : ''}
                </p>
              </div>
              <div className="admin-system-policy-header-right">
                {hasUnsavedPolicyChanges && (
                  <span className="admin-system-pending-badge" role="status">
                    Unsaved changes
                  </span>
                )}
                <HardDriveUpload
                  size={18}
                  aria-hidden="true"
                  className="admin-system-policy-header-icon"
                />
              </div>
            </div>

            {!isDemoMode && liveFilePolicyQuery.isPending ? (
              <div className="admin-empty-state" role="status">
                <h3>Loading active file upload policy…</h3>
                <p>Fetching current maximum size and allowed file kinds from the backend.</p>
              </div>
            ) : !isDemoMode && liveFilePolicyQuery.isError ? (
              <div className="admin-empty-state" role="alert">
                <h3>Unable to load file upload policy</h3>
                <p>
                  {extractApiError(
                    liveFilePolicyQuery.error,
                    'Could not retrieve the active upload policy.',
                  )}
                </p>
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  onClick={() => void liveFilePolicyQuery.refetch()}
                >
                  Retry
                </button>
              </div>
            ) : (
              <form onSubmit={handleSavePolicy} noValidate className="admin-system-policy-form">
                <div className="admin-system-policy-field">
                  <label htmlFor="upload-max-size-mb" className="admin-field-label">
                    Maximum File Size (MB)
                  </label>
                  <div className="admin-system-policy-size-row">
                    <input
                      id="upload-max-size-mb"
                      type="number"
                      min={MIN_UPLOAD_MB}
                      max={maxUploadMb}
                      step={isDemoMode ? 1 : 'any'}
                      disabled={isLivePolicyFormDisabled}
                      className="admin-input admin-system-size-input"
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
                    <span id="upload-max-size-bytes" className="admin-system-policy-bytes">
                      {computedMaxBytes !== null
                        ? `API value: ${computedMaxBytes.toLocaleString('en-US')} bytes`
                        : `Allowed range: ${MIN_UPLOAD_MB}–${maxUploadMb} MB`}
                    </span>
                  </div>
                  {sizeError && (
                    <p id="upload-max-size-error" className="admin-field-error" role="alert">
                      {sizeError}
                    </p>
                  )}
                </div>

                <fieldset className="admin-system-policy-fieldset">
                  <legend className="admin-field-label">
                    Allowed File Kinds ({selectedKinds.length} selected)
                  </legend>
                  <div
                    role="group"
                    aria-label="Allowed file kinds"
                    className="admin-system-policy-kinds"
                  >
                    {availableFileKinds.map((kind) => {
                      const selected = selectedKinds.includes(kind);
                      return (
                        <button
                          key={kind}
                          type="button"
                          disabled={isLivePolicyFormDisabled}
                          aria-pressed={selected}
                          onClick={() => handleToggleFileKind(kind)}
                          className="admin-system-file-kind"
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

                <div className="admin-system-policy-field">
                  <label htmlFor="upload-policy-reason" className="admin-field-label">
                    Change Reason (Required for Audit Log){' '}
                    <span className="admin-system-required-mark" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <textarea
                    id="upload-policy-reason"
                    className="admin-input admin-reason-input"
                    rows={4}
                    maxLength={isDemoMode ? undefined : MAX_POLICY_REASON_LENGTH}
                    disabled={isLivePolicyFormDisabled}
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

                <div className="admin-system-policy-actions">
                  <p className="admin-system-audit-note">
                    All changes are recorded in Security Audit Log.
                  </p>
                  <div className="admin-system-policy-buttons">
                    <button
                      type="button"
                      className="admin-btn admin-btn-secondary"
                      disabled={isLivePolicyFormDisabled}
                      onClick={handleResetPolicyForm}
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                      Reset
                    </button>
                    <button
                      type="submit"
                      className="admin-btn admin-btn-primary"
                      disabled={isLivePolicyFormDisabled}
                    >
                      <ShieldCheck size={14} aria-hidden="true" />
                      {!isDemoMode && updateLivePolicyMutation.isPending
                        ? 'Saving Policy…'
                        : 'Save Policy Changes'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>

          <aside
            className="admin-card admin-system-policy-snapshot"
            aria-labelledby="active-policy-snapshot-heading"
          >
            <div className="admin-card-header">
              <h3 id="active-policy-snapshot-heading" className="admin-card-title">
                Active Policy Snapshot
              </h3>
              <AdminStatusPill tone="neutral" mono>
                {isDemoMode ? 'DEMO' : 'LIVE'}
              </AdminStatusPill>
            </div>

            {activePolicySnapshot ? (
              <dl
                key={`${activePolicySnapshot.maxBytes}-${activePolicySnapshot.allowedKinds.join(',')}-${activePolicySnapshot.updatedAt ?? ''}`}
                className="admin-system-snapshot-list"
              >
                <div className="admin-detail-item">
                  <dt className="sr-only">Maximum File Size</dt>
                  <dd>
                    <strong>{formatBytesToMb(activePolicySnapshot.maxBytes)}</strong>
                    <span className="admin-system-snapshot-metric-label">Maximum file size</span>
                    <span className="admin-system-snapshot-bytes">
                      {activePolicySnapshot.maxBytes.toLocaleString('en-US')} bytes
                    </span>
                  </dd>
                </div>

                <div className="admin-detail-item">
                  <dt>Allowed Kinds</dt>
                  <dd className="admin-system-snapshot-kinds-cell">
                    <span>{activePolicySnapshot.allowedKinds.length} active file kinds</span>
                    <div className="admin-system-snapshot-kinds">
                      {activePolicySnapshot.allowedKinds.map((kind) => (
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
                    {activePolicySnapshot.updatedAt ? (
                      <time
                        dateTime={activePolicySnapshot.updatedAt}
                        title={`UTC: ${activePolicySnapshot.updatedAt}`}
                      >
                        {formatUtcToVn(activePolicySnapshot.updatedAt)}
                      </time>
                    ) : (
                      <span>Server default</span>
                    )}
                  </dd>
                </div>

                <div className="admin-detail-item admin-system-snapshot-last-item">
                  <dt>{isDemoMode ? 'Updated By' : 'Policy Source'}</dt>
                  <dd className="admin-system-snapshot-source">
                    {activePolicySnapshot.updatedBy}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="admin-system-snapshot-fallback">
                {liveFilePolicyQuery.isPending
                  ? 'Loading active policy snapshot…'
                  : 'Policy snapshot unavailable while backend request failed.'}
              </p>
            )}

            <div className="admin-system-snapshot-footer">
              <Link
                to="/admin/security-audit?category=CONFIG"
                className="admin-system-snapshot-link"
              >
                View policy history in Audit Log →
              </Link>
            </div>
          </aside>
        </section>

        {isDemoMode && (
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
                  ? `Allow students and teachers to submit ${pendingToggle.language.name} code to the Judge Service.`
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
          >
            <p className="admin-system-modal-audit-note">
              All changes are recorded in Security Audit Log.
            </p>
          </ReasonConfirmModal>
        )}
      </div>
    </WorkspaceLayout>
  );
}
