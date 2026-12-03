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
  Cpu,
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
} from '../api/adminSettingsApi';
import type { SupportedCodeLanguageConfig } from '../types/admin';
import { useAdminMockStore } from '../store/adminMockStore';
import { formatBytesToMb, formatUtcToVn } from '../utils/adminFormatters';
import {
  AdminPageHeader,
  AdminPrototypeBanner,
  AdminStatusPill,
  ReasonConfirmModal,
} from '../components/AdminEditorialPrimitives';

const DEMO_PRESET_FILE_KINDS = ['PDF', 'ZIP', 'JAVA', 'PY', 'PNG', 'JPG', 'DOCX', 'CSV'] as const;
const BYTES_PER_MB = 1024 * 1024;
const MIN_UPLOAD_MB = 1;
const DEMO_MAX_UPLOAD_MB = 100;
const LIVE_MAX_UPLOAD_MB = 20;
const MAX_POLICY_REASON_LENGTH = 500;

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

function formatOutputBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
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

  // Live queries (!isDemoMode)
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

  // Section 1: Language toggle confirmation modal state (demo mode)
  const [pendingToggle, setPendingToggle] = useState<PendingLanguageToggle | null>(null);
  const [toggleModalError, setToggleModalError] = useState<string | null>(null);

  // Section 2: File Upload Policy draft form state
  const [maxSizeMbInput, setMaxSizeMbInput] = useState<string>(() =>
    bytesToInitialMbString(demoFileUploadPolicy.maxBytes),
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

  // Sync draft state when active source or policy values change (immune to unchanged refetches)
  const livePolicyMaxBytes = liveFilePolicyQuery.data?.maxBytes;
  const livePolicyAllowedKindsKey = liveFilePolicyQuery.data?.allowedKinds
    ? BACKEND_FILE_KINDS.filter((kind) => liveFilePolicyQuery.data.allowedKinds.includes(kind)).join(',')
    : '';
  const livePolicyUpdatedAt = liveFilePolicyQuery.data?.updatedAt ?? null;

  useEffect(() => {
    if (isDemoMode) {
      setMaxSizeMbInput(bytesToInitialMbString(demoFileUploadPolicy.maxBytes));
      setSelectedKinds([...demoFileUploadPolicy.allowedKinds]);
      setSizeError(null);
      setKindsError(null);
      setReasonError(null);
      return;
    }

    if (typeof livePolicyMaxBytes === 'number') {
      setMaxSizeMbInput(bytesToInitialMbString(livePolicyMaxBytes));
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

  const maxUploadMb = isDemoMode ? DEMO_MAX_UPLOAD_MB : LIVE_MAX_UPLOAD_MB;

  const availableFileKinds: readonly string[] = useMemo(() => {
    if (!isDemoMode) {
      return BACKEND_FILE_KINDS;
    }
    const merged = new Set<string>(DEMO_PRESET_FILE_KINDS);
    for (const kind of demoFileUploadPolicy.allowedKinds) {
      merged.add(kind.toUpperCase());
    }
    return Array.from(merged);
  }, [demoFileUploadPolicy.allowedKinds, isDemoMode]);

  const parsedMaxMb = Number(maxSizeMbInput);
  const rawComputedBytes =
    maxSizeMbInput.trim() !== '' && Number.isFinite(parsedMaxMb)
      ? Math.round(parsedMaxMb * BYTES_PER_MB)
      : null;

  const isMaxMbValid =
    rawComputedBytes !== null &&
    parsedMaxMb >= MIN_UPLOAD_MB &&
    parsedMaxMb <= maxUploadMb &&
    rawComputedBytes >= 1 &&
    (isDemoMode || rawComputedBytes <= MAX_BACKEND_FILE_POLICY_BYTES);

  const computedMaxBytes = isMaxMbValid ? rawComputedBytes : null;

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
      setMaxSizeMbInput(bytesToInitialMbString(demoFileUploadPolicy.maxBytes));
      setSelectedKinds([...demoFileUploadPolicy.allowedKinds]);
    } else if (liveFilePolicyQuery.data) {
      setMaxSizeMbInput(bytesToInitialMbString(liveFilePolicyQuery.data.maxBytes));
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

    let hasError = false;
    if (!isMaxMbValid || computedMaxBytes === null || computedMaxBytes <= 0) {
      setSizeError(
        isDemoMode
          ? `Enter a valid file size between ${MIN_UPLOAD_MB} and ${maxUploadMb} MB.`
          : `Enter a valid file size between ${MIN_UPLOAD_MB} and ${LIVE_MAX_UPLOAD_MB} MB (max ${MAX_BACKEND_FILE_POLICY_BYTES.toLocaleString('en-US')} bytes).`,
      );
      hasError = true;
    } else {
      setSizeError(null);
    }

    const validLiveKinds: BackendFileKind[] = selectedKinds.filter(isBackendFileKind);
    const activeKindCount = isDemoMode ? selectedKinds.length : validLiveKinds.length;
    if (activeKindCount === 0) {
      setKindsError('Select at least one allowed file kind.');
      hasError = true;
    } else {
      setKindsError(null);
    }

    const trimmedReason = policyReason.trim();
    if (!trimmedReason) {
      setReasonError('Change reason is required to record this update in the Security Audit Log.');
      hasError = true;
    } else if (!isDemoMode && trimmedReason.length > MAX_POLICY_REASON_LENGTH) {
      setReasonError(`Change reason must be ${MAX_POLICY_REASON_LENGTH} characters or fewer.`);
      hasError = true;
    } else {
      setReasonError(null);
    }

    if (hasError || computedMaxBytes === null) return;

    if (!isDemoMode) {
      updateLivePolicyMutation.mutate({
        policy: {
          maxBytes: computedMaxBytes,
          allowedKinds: validLiveKinds,
        },
        reason: trimmedReason,
      });
      return;
    }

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

  const isLivePolicyFormDisabled =
    !isDemoMode &&
    (liveFilePolicyQuery.isPending || liveFilePolicyQuery.isError || updateLivePolicyMutation.isPending);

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
        {isDemoMode && <AdminPrototypeBanner />}

        <AdminPageHeader
          eyebrow="FR-ADM-007 · PLATFORM GOVERNANCE"
          title="System Config"
          subtitle="MVP system configuration · All changes are recorded in Security Audit Log"
          meta="Displayed in UTC+7 (Asia/Ho_Chi_Minh) · Stored as ISO-8601 UTC"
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

          {!isDemoMode ? (
            liveCodeLanguagesQuery.isPending ? (
              <div className="admin-empty-state" role="status">
                <h3>Loading Judge runtimes…</h3>
                <p>Querying configured execution languages from the backend service.</p>
              </div>
            ) : liveCodeLanguagesQuery.isError ? (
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
              <div style={{ display: 'grid', gap: '12px' }}>
                {liveLanguages.map((language) => {
                  const ruleNoteId = `live-judge-rule-${language.id}`;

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
                              {language.id} · {language.version}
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
                            <span>Compile timeout: {language.defaultCompileTimeoutSeconds}s</span>
                            <span>Max output: {formatOutputBytes(language.maxOutputBytes)}</span>
                            <span>
                              Image: {language.runtimeImage ?? 'Not provisioned'}
                            </span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                          {language.readOnly && (
                            <AdminStatusPill tone="ink" mono>
                              <Lock size={11} aria-hidden="true" />
                              Server-managed capability
                            </AdminStatusPill>
                          )}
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
            )
          ) : (
            <div style={{ display: 'grid', gap: '12px' }}>
              {demoCodeLanguages.map((language) => {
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
          )}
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
                  {!isDemoMode ? ' Backend ceiling: 20 MB (20,971,520 bytes).' : ''}
                </p>
              </div>
              <HardDriveUpload
                size={18}
                aria-hidden="true"
                style={{ color: 'var(--admin-sage)', flex: 'none' }}
              />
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
                      max={maxUploadMb}
                      step={isDemoMode ? 1 : 'any'}
                      disabled={isLivePolicyFormDisabled}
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
                        : `Allowed range: ${MIN_UPLOAD_MB}–${maxUploadMb} MB`}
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
                          disabled={isLivePolicyFormDisabled}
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
                            cursor: isLivePolicyFormDisabled ? 'not-allowed' : 'pointer',
                            opacity: isLivePolicyFormDisabled ? 0.6 : 1,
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
                    disabled={isLivePolicyFormDisabled}
                    onClick={handleResetPolicyForm}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    Reset
                  </button>
                  <button
                    type="submit"
                    className="admin-btn admin-btn-sage"
                    disabled={isLivePolicyFormDisabled}
                  >
                    <ShieldCheck size={14} aria-hidden="true" />
                    {!isDemoMode && updateLivePolicyMutation.isPending
                      ? 'Saving Policy…'
                      : 'Save Policy Changes'}
                  </button>
                </div>
              </form>
            )}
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
                {isDemoMode ? 'DEMO' : 'LIVE'}
              </AdminStatusPill>
            </div>

            {activePolicySnapshot ? (
              <dl style={{ margin: 0, display: 'grid', gap: '2px' }}>
                <div className="admin-detail-item">
                  <dt>Maximum File Size</dt>
                  <dd>
                    <span>{formatBytesToMb(activePolicySnapshot.maxBytes)}</span>
                    <div
                      style={{
                        marginTop: '2px',
                        fontFamily: 'var(--admin-mono)',
                        fontSize: '11px',
                        fontWeight: 500,
                        color: 'var(--admin-secondary-ink)',
                      }}
                    >
                      {activePolicySnapshot.maxBytes.toLocaleString('en-US')} bytes
                    </div>
                  </dd>
                </div>

                <div className="admin-detail-item">
                  <dt>Allowed Kinds</dt>
                  <dd style={{ display: 'grid', gap: '8px' }}>
                    <span>{activePolicySnapshot.allowedKinds.length} active file kinds</span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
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

                <div className="admin-detail-item" style={{ borderBottom: 'none' }}>
                  <dt>{isDemoMode ? 'Updated By' : 'Policy Source'}</dt>
                  <dd style={{ fontFamily: 'var(--admin-mono)', fontSize: '12px' }}>
                    {activePolicySnapshot.updatedBy}
                  </dd>
                </div>
              </dl>
            ) : (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--admin-secondary-ink)' }}>
                {liveFilePolicyQuery.isPending
                  ? 'Loading active policy snapshot…'
                  : 'Policy snapshot unavailable while backend request failed.'}
              </p>
            )}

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

        {/* Reason Confirmation Modal for Supported Code Language Toggle (Demo Mode) */}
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
        )}
      </div>
    </WorkspaceLayout>
  );
}
