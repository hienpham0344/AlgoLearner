import { useEffect, useState, type FormEvent } from 'react';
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
  MAX_BACKEND_FILE_POLICY_BYTES,
  type BackendFileKind,
  type CodeLanguageView,
  type FilePolicyView,
  type UpdateUploadPolicyRequest,
} from '../api/adminSettingsApi';
import { MAX_POLICY_REASON_LENGTH, isUploadSizeValid, uploadPolicyMimeTypes, uploadPolicyReasonError } from '../utils/uploadPolicy';
import type { SupportedCodeLanguageConfig } from '../types/admin';
import { useAdminMockStore } from '../store/adminMockStore';
import { formatBytesToMb, formatUtcToVn } from '../utils/adminFormatters';
import {
  BYTES_PER_MB,
  formatOutputBytes,
  formatRuntimeVersionLabel,
  normalizeAllowedKindsKey,
} from '../utils/systemConfigModel';
import {
  AdminPageHeader,
  AdminPrototypeBanner,
  AdminStatusPill,
  ReasonConfirmModal,
} from '../components/AdminEditorialPrimitives';
import '../styles/admin-runtime-switchboard.css';

const MAX_UPLOAD_MB = MAX_BACKEND_FILE_POLICY_BYTES / BYTES_PER_MB;

interface FeedbackNotice {
  tone: 'sage' | 'crimson';
  message: string;
}

interface PendingLanguageToggle {
  language: SupportedCodeLanguageConfig;
  nextEnabled: boolean;
}

interface PendingLiveLanguageToggle {
  language: CodeLanguageView;
  nextEnabled: boolean;
}

function formatPolicySizeInput(bytes: number): string {
  return String(bytes / BYTES_PER_MB);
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
  isUpdating: boolean;
  onToggle?: () => void;
}

function RuntimeModule({ language, warningId, isUpdating, onToggle }: RuntimeModuleProps) {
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
            disabled={unavailable || isUpdating}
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
    queryFn: adminSettingsApi.getUploadPolicy,
    enabled: !isDemoMode,
    retry: false,
  });

  const [feedback, setFeedback] = useState<FeedbackNotice | null>(null);
  const [pendingToggle, setPendingToggle] = useState<PendingLanguageToggle | null>(null);
  const [pendingLiveToggle, setPendingLiveToggle] = useState<PendingLiveLanguageToggle | null>(null);
  const [toggleModalError, setToggleModalError] = useState<string | null>(null);

  const updateLiveLanguageMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      adminSettingsApi.updateCodeLanguage(id, { enabled }),
    onSuccess: async (updated: CodeLanguageView) => {
      queryClient.setQueryData<CodeLanguageView[]>(
        adminSettingsKeys.codeLanguages(),
        (prev) => (prev ? prev.map((item) => (item.id === updated.id ? updated : item)) : [updated]),
      );
      await queryClient.invalidateQueries({ queryKey: adminSettingsKeys.codeLanguages() });
      setPendingLiveToggle(null);
      setToggleModalError(null);
      setFeedback({
        tone: 'sage',
        message: `${updated.name} (${updated.version}) ${
          updated.enabled ? 'enabled' : 'disabled'
        } and persisted to the Judge configuration.`,
      });
    },
    onError: (error) => {
      setToggleModalError(
        extractApiError(error, 'Unable to update code language capability on the backend.'),
      );
    },
  });

  const [maxSizeMbInput, setMaxSizeMbInput] = useState<string>(() =>
    formatPolicySizeInput(demoFileUploadPolicy.maxBytes),
  );
  const [selectedKinds, setSelectedKinds] = useState<BackendFileKind[]>(() => [
    ...demoFileUploadPolicy.allowedKinds.filter(isBackendFileKind),
  ]);
  const [policyReason, setPolicyReason] = useState<string>('');
  const [sizeError, setSizeError] = useState<string | null>(null);
  const [kindsError, setKindsError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [pendingPolicy, setPendingPolicy] = useState<UpdateUploadPolicyRequest | null>(null);
  const [policySaveError, setPolicySaveError] = useState<string | null>(null);

  const updateLivePolicyMutation = useMutation({
    mutationFn: adminSettingsApi.updateUploadPolicy,
    onSuccess: async (updated: FilePolicyView) => {
      setPendingPolicy(null);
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
    onError: (error) => setPolicySaveError(extractApiError(error, 'Unable to update file upload policy.')),
  });

  useEffect(() => {
    setPendingPolicy(null);
    setPolicySaveError(null);
    setPolicyReason('');
    setPendingToggle(null);
    setPendingLiveToggle(null);
    setToggleModalError(null);
    setFeedback(null);
  }, [isDemoMode]);

  // Sync draft state when active source or policy values change (immune to unchanged refetches)
  const livePolicyMaxBytes = liveFilePolicyQuery.data?.maxBytes;
  const livePolicyAllowedKindsKey = liveFilePolicyQuery.data?.allowedKinds
    ? BACKEND_FILE_KINDS.filter((kind) => liveFilePolicyQuery.data.allowedKinds.includes(kind)).join(',')
    : '';
  const livePolicyUpdatedAt = liveFilePolicyQuery.data?.updatedAt ?? null;

  useEffect(() => {
    if (isDemoMode) {
      setMaxSizeMbInput(formatPolicySizeInput(demoFileUploadPolicy.maxBytes));
      setSelectedKinds(demoFileUploadPolicy.allowedKinds.filter(isBackendFileKind));
      setSizeError(null);
      setKindsError(null);
      setReasonError(null);
      return;
    }

    if (typeof livePolicyMaxBytes === 'number') {
      setMaxSizeMbInput(formatPolicySizeInput(livePolicyMaxBytes));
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

  const draftMaxBytes = Math.round(Number(maxSizeMbInput) * BYTES_PER_MB);
  const computedMaxBytes = isUploadSizeValid(draftMaxBytes) ? draftMaxBytes : null;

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

  const handleToggleFileKind = (kind: BackendFileKind) => {
    setSelectedKinds((prev) => {
      const exists = prev.includes(kind);
      const next = exists ? prev.filter((item) => item !== kind) : [...prev, kind];
      if (next.length > 0 && kindsError) setKindsError(null);
      return next;
    });
  };

  const handleResetPolicyForm = () => {
    if (isDemoMode) {
      setMaxSizeMbInput(formatPolicySizeInput(demoFileUploadPolicy.maxBytes));
      setSelectedKinds(demoFileUploadPolicy.allowedKinds.filter(isBackendFileKind));
    } else if (liveFilePolicyQuery.data) {
      setMaxSizeMbInput(formatPolicySizeInput(liveFilePolicyQuery.data.maxBytes));
      setSelectedKinds([...liveFilePolicyQuery.data.allowedKinds]);
    }
    setPolicyReason('');
    setSizeError(null);
    setKindsError(null);
    setReasonError(null);
    setFeedback(null);
  };

  const handleSavePolicy = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (updateLivePolicyMutation.isPending) return;
    setFeedback(null);
    const reason = policyReason.trim();
    const validation = uploadPolicyReasonError(reason);
    setReasonError(validation);
    setSizeError(computedMaxBytes === null ? 'Enter a valid file size from 1 byte to 20 MB.' : null);
    setKindsError(selectedKinds.length ? null : 'Select at least one allowed file kind.');
    if (computedMaxBytes === null || !selectedKinds.length || validation) return;
    setPolicySaveError(null);
    setPendingPolicy({ maxBytes: computedMaxBytes, allowedKinds: selectedKinds, reason });
  };

  const confirmPolicy = () => {
    if (!pendingPolicy) return;
    setPolicySaveError(null);
    if (!isDemoMode) {
      updateLivePolicyMutation.mutate(pendingPolicy);
      return;
    }

    const result = updateFileUploadPolicy(pendingPolicy);
    if (!result.ok) {
      setPolicySaveError(result.error);
      return;
    }
    setPendingPolicy(null);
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

  const activePolicySnapshot = isDemoMode ? demoFileUploadPolicy : liveFilePolicyQuery.data;

  const hasUnsavedPolicyChanges = activePolicySnapshot !== undefined &&
    (computedMaxBytes !== activePolicySnapshot.maxBytes ||
      normalizeAllowedKindsKey(selectedKinds) !== normalizeAllowedKindsKey(activePolicySnapshot.allowedKinds));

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
                    isUpdating={updateLiveLanguageMutation.isPending}
                    onToggle={
                      'readOnly' in language && (language.readOnly || !language.judgeSupported)
                        ? undefined
                        : () => {
                            setToggleModalError(null);
                            setFeedback(null);
                            if ('readOnly' in language) {
                              setPendingLiveToggle({ language, nextEnabled: !language.enabled });
                            } else {
                              setPendingToggle({ language, nextEnabled: !language.enabled });
                            }
                          }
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
                  Maximum 20 MB (20,971,520 bytes).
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
                  aria-label="Retry loading upload policy"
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
                      min={1 / BYTES_PER_MB}
                      max={MAX_UPLOAD_MB}
                      step="any"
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
                        : 'Allowed range: 1 byte to 20 MB'}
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
                    {BACKEND_FILE_KINDS.map((kind) => {
                      const selected = selectedKinds.includes(kind);
                      return (
                        <button
                          key={kind}
                          type="button"
                          disabled={isLivePolicyFormDisabled}
                          aria-label={kind}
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

                <div className="admin-detail-item" aria-live="polite">
                  <strong>Allowed MIME types</strong>
                  <p className="break-all text-sm text-slate-700">{uploadPolicyMimeTypes(selectedKinds).join(', ') || 'Select a file kind to preview its MIME types.'}</p>
                </div>
                <div className="admin-system-policy-field">
                  <label htmlFor="upload-policy-reason" className="admin-field-label">
                    Audit Reason (at least 6 characters){' '}
                    <span className="admin-system-required-mark" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <textarea
                    id="upload-policy-reason"
                    className="admin-input admin-reason-input"
                    rows={4}
                    maxLength={MAX_POLICY_REASON_LENGTH}
                    disabled={isLivePolicyFormDisabled}
                    placeholder="Describe why this upload limit or file type allowlist is being updated..."
                    value={policyReason}
                    onChange={(event) => {
                      setPolicyReason(event.target.value);
                      if (reasonError && !uploadPolicyReasonError(event.target.value)) setReasonError(null);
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
                  <dt>Updated By</dt>
                  <dd className="admin-system-snapshot-source">
                    {activePolicySnapshot.updatedBy ?? 'System default'}
                  </dd>
                </div>
                {activePolicySnapshot.reason && <div className="admin-detail-item">
                  <dt>Reason</dt><dd className="break-words">{activePolicySnapshot.reason}</dd>
                </div>}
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

        <ReasonConfirmModal
          open={Boolean(pendingPolicy)}
          requireReason={false}
          title="Confirm upload policy changes"
          description="Review the new upload limit, allowed kinds, and audit reason before saving."
          confirmLabel="Confirm Save"
          isSubmitting={updateLivePolicyMutation.isPending}
          errorMessage={policySaveError}
          onClose={() => { if (!updateLivePolicyMutation.isPending) setPendingPolicy(null); }}
          onConfirm={confirmPolicy}
        >
          {pendingPolicy && <dl className="space-y-2 text-sm text-slate-800">
            <div><dt className="font-semibold">Maximum upload size</dt><dd>{formatBytesToMb(pendingPolicy.maxBytes)} ({pendingPolicy.maxBytes.toLocaleString('en-US')} bytes)</dd></div>
            <div><dt className="font-semibold">Allowed file kinds</dt><dd>{pendingPolicy.allowedKinds.join(', ')}</dd></div>
            <div><dt className="font-semibold">Audit Reason</dt><dd className="break-words">{pendingPolicy.reason}</dd></div>
          </dl>}
        </ReasonConfirmModal>

        {/* Reason Confirmation Modal for Supported Code Language Toggle (Demo Mode) */}
        {isDemoMode ? (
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
            <p className="admin-system-modal-audit-note">All changes are recorded in Security Audit Log.</p>
          </ReasonConfirmModal>
        ) : (
          <ReasonConfirmModal
            open={Boolean(pendingLiveToggle)}
            requireReason={false}
            isSubmitting={updateLiveLanguageMutation.isPending}
            onClose={() => {
              if (updateLiveLanguageMutation.isPending) return;
              setPendingLiveToggle(null);
              setToggleModalError(null);
            }}
            onConfirm={() => {
              if (!pendingLiveToggle) return;
              updateLiveLanguageMutation.mutate({
                id: pendingLiveToggle.language.id,
                enabled: pendingLiveToggle.nextEnabled,
              });
            }}
            title={
              pendingLiveToggle
                ? `${pendingLiveToggle.nextEnabled ? 'Enable' : 'Disable'} ${pendingLiveToggle.language.name} (${pendingLiveToggle.language.version})`
                : 'Confirm Language Update'
            }
            description={
              pendingLiveToggle
                ? pendingLiveToggle.nextEnabled
                  ? `Allow students and teachers to submit ${pendingLiveToggle.language.name} code to the Judge Service.`
                  : `Prevent new ${pendingLiveToggle.language.name} submissions across classrooms and practice. Existing historical submissions remain readable.`
                : undefined
            }
            tone={pendingLiveToggle?.nextEnabled ? 'sage' : 'crimson'}
            confirmLabel={
              pendingLiveToggle
                ? `${pendingLiveToggle.nextEnabled ? 'Enable' : 'Disable'} ${pendingLiveToggle.language.name}`
                : 'Confirm'
            }
            errorMessage={toggleModalError}
          />
        )}
      </div>
    </WorkspaceLayout>
  );
}
