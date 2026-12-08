import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Flag,
  Image as ImageIcon,
  Info,
  Maximize2,
  RefreshCw,
  X,
} from 'lucide-react';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import { Select } from '@/components/ui/Select';
import {
  AdminSlideDrawer,
  AdminStatusPill,
} from './AdminEditorialPrimitives';
import {
  adminModerationApi,
  adminModerationKeys,
  formatBackendReportReason,
  getModerationApiErrorMessage,
} from '../api/adminModerationApi';
import { useAdminMockStore } from '../store/adminMockStore';
import type { ProblemReportItem, ProblemReportStatus } from '../types/admin';
import { formatUtcToVn } from '../utils/adminFormatters';

export interface ProblemReportDrawerProps {
  report: ProblemReportItem | null;
  open: boolean;
  onClose: () => void;
  isDemoMode?: boolean;
  hasImage?: boolean;
  onStatusUpdated?: (reportId: string, nextStatus: ProblemReportStatus) => void;
}

type PillTone = 'sage' | 'amber' | 'crimson' | 'neutral' | 'ink';

const REPORT_STATUS_OPTIONS: ReadonlyArray<{ value: ProblemReportStatus; label: string }> = [
  { value: 'OPEN', label: 'Open' },
  { value: 'IN_REVIEW', label: 'In Review' },
  { value: 'RESOLVED', label: 'Resolved' },
  { value: 'REJECTED', label: 'Rejected' },
];

const LIGHTBOX_FOCUSABLE_SELECTOR = [
  'a[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  '[tabindex]',
].join(', ');

function getReportTone(status: ProblemReportStatus): PillTone {
  switch (status) {
    case 'OPEN':
      return 'amber';
    case 'IN_REVIEW':
      return 'ink';
    case 'RESOLVED':
      return 'sage';
    case 'REJECTED':
      return 'crimson';
  }
}

function getReportLabel(status: ProblemReportStatus): string {
  switch (status) {
    case 'OPEN':
      return 'Open';
    case 'IN_REVIEW':
      return 'In Review';
    case 'RESOLVED':
      return 'Resolved';
    case 'REJECTED':
      return 'Rejected';
  }
}

interface EvidenceLightboxProps {
  open: boolean;
  imageUrl: string;
  caption: string;
  onClose: () => void;
}

function EvidenceLightbox({ open, imageUrl, caption, onClose }: EvidenceLightboxProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open || !dialogRef.current) return;
    const dialog = dialogRef.current;

    closeButtonRef.current?.focus();

    function getFocusables(): HTMLElement[] {
      return [...dialog.querySelectorAll<HTMLElement>(LIGHTBOX_FOCUSABLE_SELECTOR)].filter(
        (el) => !el.matches(':disabled') && el.tabIndex >= 0,
      );
    }

    function handleCaptureKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key === 'Tab') {
        const focusables = getFocusables();
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        event.stopImmediatePropagation();
        if (!first) {
          event.preventDefault();
          dialog.focus();
        } else if (
          !focusables.includes(active as HTMLElement) ||
          active === (event.shiftKey ? first : last)
        ) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }
    }

    function handleCaptureFocusIn(event: FocusEvent) {
      if (event.target instanceof Node && dialog.contains(event.target)) {
        event.stopImmediatePropagation();
        return;
      }
      event.stopImmediatePropagation();
      (getFocusables()[0] ?? dialog).focus();
    }

    document.addEventListener('keydown', handleCaptureKeyDown, true);
    document.addEventListener('focusin', handleCaptureFocusIn, true);
    return () => {
      document.removeEventListener('keydown', handleCaptureKeyDown, true);
      document.removeEventListener('focusin', handleCaptureFocusIn, true);
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="admin-lightbox-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="admin-lightbox"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 10,
            paddingRight: 40,
          }}
        >
          <p id={titleId} style={{ margin: 0, fontSize: 13, fontWeight: 650, color: 'var(--dash-ink)' }}>
            {caption}
          </p>
        </div>
        <button
          ref={closeButtonRef}
          type="button"
          className="admin-icon-btn admin-lightbox-close"
          onClick={onClose}
          aria-label="Close expanded screenshot"
        >
          <X size={16} aria-hidden="true" />
        </button>
        <img src={imageUrl} alt={caption} />
        <p
          style={{
            margin: '10px 0 0',
            fontSize: 11.5,
            color: 'var(--admin-secondary-ink)',
            fontFamily: 'var(--admin-mono)',
          }}
        >
          Press Esc or click outside to close preview
        </p>
      </div>
    </div>,
    document.body,
  );
}

export function ProblemReportDrawer({
  report,
  open,
  onClose,
  isDemoMode: isDemoModeProp,
  hasImage = false,
  onStatusUpdated,
}: ProblemReportDrawerProps) {
  const detectedDemoMode = useIsDemoMode();
  const isDemoMode = isDemoModeProp ?? detectedDemoMode;
  const queryClient = useQueryClient();
  const { updateProblemReportStatus } = useAdminMockStore();
  const baseId = useId();

  const [status, setStatus] = useState<ProblemReportStatus>(report?.status ?? 'OPEN');
  const [resolutionNote, setResolutionNote] = useState(report?.resolutionNote ?? '');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const [liveImageUrl, setLiveImageUrl] = useState<string | null>(null);
  const [liveImageLoading, setLiveImageLoading] = useState(false);
  const [liveImageError, setLiveImageError] = useState<string | null>(null);
  const [imageReloadTick, setImageReloadTick] = useState(0);

  const expandButtonRef = useRef<HTMLButtonElement>(null);

  const shouldFetchLiveImage = !isDemoMode && open && report !== null && hasImage;
  const resolvedImageUrl = isDemoMode ? (report?.imageUrl ?? null) : liveImageUrl;
  const isTerminalLive =
    !isDemoMode &&
    report !== null &&
    (report.status === 'RESOLVED' || report.status === 'REJECTED');

  useEffect(() => {
    setErrorMessage(null);
    setStatusFeedback(null);
    setLightboxOpen(false);
  }, [report?.id, open]);

  useEffect(() => {
    setStatus(report?.status ?? 'OPEN');
    setResolutionNote(report?.resolutionNote ?? '');
  }, [report?.id, report?.status, report?.resolutionNote]);

  // Authenticated blob fetch with guaranteed URL.revokeObjectURL cleanup on unmount / report change.
  useEffect(() => {
    if (!shouldFetchLiveImage || !report) {
      setLiveImageUrl(null);
      setLiveImageLoading(false);
      setLiveImageError(null);
      return;
    }

    const controller = new AbortController();
    let activeObjectUrl: string | null = null;
    let cancelled = false;

    setLiveImageLoading(true);
    setLiveImageError(null);
    setLiveImageUrl(null);

    adminModerationApi
      .fetchReportImageBlob(report.id, controller.signal)
      .then((blob) => {
        if (cancelled) return;
        const objectUrl = URL.createObjectURL(blob);
        activeObjectUrl = objectUrl;
        setLiveImageUrl(objectUrl);
        setLiveImageLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled || controller.signal.aborted) return;
        setLiveImageError(
          getModerationApiErrorMessage(error, 'Unable to load authenticated screenshot evidence.'),
        );
        setLiveImageLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
      if (activeObjectUrl) {
        URL.revokeObjectURL(activeObjectUrl);
      }
    };
  }, [shouldFetchLiveImage, report?.id, imageReloadTick]);

  const statusMutation = useMutation({
    mutationFn: async (nextStatus: ProblemReportStatus) => {
      if (!report) throw new Error('No report selected.');
      await adminModerationApi.updateReportStatus(report.id, nextStatus);
      return { reportId: report.id, code: report.code, nextStatus };
    },
    onSuccess: ({ reportId, code, nextStatus }) => {
      void queryClient.invalidateQueries({ queryKey: adminModerationKeys.all });
      onStatusUpdated?.(reportId, nextStatus);
      setErrorMessage(null);
      setStatusFeedback(
        `Report ${code} updated to ${getReportLabel(nextStatus)} and recorded in backend Security Audit Log.`,
      );
    },
    onError: (error: unknown) => {
      setErrorMessage(
        getModerationApiErrorMessage(error, 'Failed to update problem report status.'),
      );
    },
  });

  function handleCloseLightbox() {
    setLightboxOpen(false);
    window.requestAnimationFrame(() => {
      expandButtonRef.current?.focus();
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!report) return;
    setErrorMessage(null);
    setStatusFeedback(null);

    if (!isDemoMode) {
      if (isTerminalLive) {
        setErrorMessage(
          `Report ${report.code} is already ${getReportLabel(report.status)} (terminal state) and cannot be transitioned further.`,
        );
        return;
      }
      if (status === 'OPEN') {
        setErrorMessage(
          'Select In Review, Resolved, or Rejected. Reports cannot be transitioned back to OPEN.',
        );
        return;
      }
      if (status === report.status) {
        setErrorMessage('Select a different status to transition this report.');
        return;
      }
      statusMutation.mutate(status);
      return;
    }

    const result = updateProblemReportStatus(report.id, {
      status,
      resolutionNote,
    });

    if (!result.ok) {
      setErrorMessage(result.error);
      return;
    }

    setStatusFeedback(
      `Report ${result.data.code} updated to ${getReportLabel(result.data.status)} and appended to Security Audit Log.`,
    );
  }

  const displayReason = report
    ? isDemoMode
      ? report.reason
      : formatBackendReportReason(report.reason)
    : '';

  return (
    <>
      <AdminSlideDrawer
        panelClassName="admin-content-reviews-drawer"
        open={open && report !== null}
        onClose={() => {
          if (!lightboxOpen) onClose();
        }}
        width="lg"
        eyebrow="Problem Report"
        title={report ? `${report.code} · ${report.problemTitle}` : 'Problem Report'}
        subtitle={
          report && (
            <span className="admin-mod-drawer-meta">
              @{report.reporterUsername}
              {isDemoMode && ` (${report.reporterRole})`}
              {' · '}
              {displayReason}
              {' · '}
              <time dateTime={report.createdAt} title="UTC+7 (Asia/Ho_Chi_Minh)">
                Reported {formatUtcToVn(report.createdAt)}
              </time>
            </span>
          )
        }
        headerBadge={
          report ? (
            <AdminStatusPill tone={getReportTone(report.status)} dot>
              {getReportLabel(report.status)}
            </AdminStatusPill>
          ) : undefined
        }
      >
        {report && (
          <div className="admin-mod-drawer-body">
            <section aria-labelledby={`${baseId}-desc-heading`} className="admin-mod-drawer-inspection">
              <h3 id={`${baseId}-desc-heading`} className="admin-mod-drawer-title">
                <Flag size={15} aria-hidden="true" />
                Report Description
              </h3>
              <p className="admin-mod-drawer-copy">{report.description}</p>
            </section>

            <section aria-labelledby={`${baseId}-evidence-heading`} className="admin-mod-drawer-inspection">
              <h3 id={`${baseId}-evidence-heading`} className="admin-mod-drawer-title">
                <ImageIcon size={15} aria-hidden="true" />
                Screenshot Evidence
              </h3>

              {!isDemoMode && liveImageLoading ? (
                <div
                  role="status"
                  style={{
                    padding: '16px 14px',
                    borderRadius: 10,
                    border: '1px solid var(--dash-line)',
                    background: 'var(--admin-paper)',
                    color: 'var(--admin-secondary-ink)',
                    fontSize: 12.5,
                  }}
                >
                  Fetching authenticated screenshot evidence...
                </div>
              ) : !isDemoMode && liveImageError ? (
                <div
                  role="alert"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 10,
                    padding: '12px 14px',
                    borderRadius: 9,
                    border: '1px solid #eed2d8',
                    background: 'var(--admin-crimson-surface)',
                    color: 'var(--admin-crimson)',
                    fontSize: 12.5,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <AlertTriangle size={15} aria-hidden="true" />
                    {liveImageError}
                  </span>
                  <button
                    type="button"
                    className="admin-btn admin-btn-secondary"
                    onClick={() => setImageReloadTick((tick) => tick + 1)}
                  >
                    <RefreshCw size={13} aria-hidden="true" />
                    Retry Image
                  </button>
                </div>
              ) : resolvedImageUrl ? (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 14,
                    padding: 12,
                    borderRadius: 10,
                    border: '1px solid var(--dash-line)',
                    background: 'var(--admin-paper)',
                  }}
                >
                  <button
                    type="button"
                    className="admin-image-thumbnail"
                    onClick={() => setLightboxOpen(true)}
                    aria-label={`Open full-size screenshot for ${report.code}`}
                  >
                    <img
                      src={resolvedImageUrl}
                      alt={`Screenshot evidence attached to report ${report.code} for ${report.problemTitle}`}
                    />
                  </button>

                  <button
                    ref={expandButtonRef}
                    type="button"
                    className="admin-btn admin-btn-secondary"
                    onClick={() => setLightboxOpen(true)}
                  >
                    <Maximize2 size={14} aria-hidden="true" />
                    Expand Image
                  </button>
                </div>
              ) : (
                <p className="admin-mod-drawer-meta">No screenshot attached.</p>
              )}
            </section>

            <section
              aria-labelledby={`${baseId}-workflow-heading`}
              className="admin-card admin-review-section admin-review-section--decision"
              style={{ display: 'grid', gap: 14 }}
            >
              <h3 id={`${baseId}-workflow-heading`} className="admin-mod-drawer-title">
                Triage Status
              </h3>

              {isTerminalLive && (
                <div
                  role="note"
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--dash-line)',
                    background: 'var(--admin-paper)',
                    color: 'var(--admin-secondary-ink)',
                    fontSize: 12.5,
                    lineHeight: 1.5,
                  }}
                >
                  <Info size={15} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>
                    Resolved and rejected reports are closed to further updates.
                  </span>
                </div>
              )}

              <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }}>
                <div style={{ display: 'grid', gap: 6 }}>
                  <label htmlFor={`${baseId}-status`} className="admin-field-label">
                    Report Status
                  </label>
                  <Select
                    id={`${baseId}-status`}
                    size="sm"
                    disabled={isTerminalLive || statusMutation.isPending}
                    value={status}
                    onValueChange={(value) => {
                      setStatus(value as ProblemReportStatus);
                      setErrorMessage(null);
                    }}
                  >
                    {REPORT_STATUS_OPTIONS.map((option) => (
                      <option
                        key={option.value}
                        value={option.value}
                        disabled={!isDemoMode && option.value === 'OPEN'}
                      >
                        {option.label}
                        {!isDemoMode && option.value === 'OPEN' ? ' — cannot reopen' : ''}
                      </option>
                    ))}
                  </Select>
                </div>

                {isDemoMode && (
                  <div style={{ display: 'grid', gap: 6 }}>
                    <label htmlFor={`${baseId}-resolution-note`} className="admin-field-label">
                      Resolution Note
                    </label>
                    <textarea
                      id={`${baseId}-resolution-note`}
                      className="admin-input admin-reason-input"
                      rows={4}
                      placeholder="Add triage findings or a resolution note…"
                      value={resolutionNote}
                      onChange={(event) => setResolutionNote(event.target.value)}
                    />
                  </div>
                )}
                {!isTerminalLive && (
                  <p className="admin-mod-drawer-meta">Status changes are recorded in the Security Audit Log.</p>
                )}

                <div className="admin-mod-drawer-actions admin-mod-drawer-actions--end">
                  <button
                    type="submit"
                    className="admin-btn admin-btn-sage"
                    disabled={
                      isTerminalLive ||
                      statusMutation.isPending ||
                      (!isDemoMode && (status === 'OPEN' || status === report.status))
                    }
                  >
                    {statusMutation.isPending ? 'Saving...' : 'Save Status'}
                  </button>
                </div>
              </form>

              {errorMessage && (
                <div
                  role="alert"
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid #eed2d8',
                    background: 'var(--admin-crimson-surface)',
                    color: 'var(--admin-crimson)',
                    fontSize: 12.5,
                  }}
                >
                  <AlertTriangle size={15} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{errorMessage}</span>
                </div>
              )}

              {statusFeedback && (
                <div
                  role="status"
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--admin-sage-surface)',
                    color: 'var(--admin-sage)',
                    fontSize: 12.5,
                  }}
                >
                  <CheckCircle2 size={15} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{statusFeedback}</span>
                </div>
              )}
            </section>
          </div>
        )}
      </AdminSlideDrawer>

      {report && resolvedImageUrl && (
        <EvidenceLightbox
          open={open && lightboxOpen}
          imageUrl={resolvedImageUrl}
          caption={`${report.code} · ${report.problemTitle} — Attached Screenshot Evidence`}
          onClose={handleCloseLightbox}
        />
      )}
    </>
  );
}
