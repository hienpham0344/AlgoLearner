import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Flag, Image as ImageIcon, Maximize2, X } from 'lucide-react';
import {
  AdminSlideDrawer,
  AdminStatusPill,
} from './AdminEditorialPrimitives';
import { useAdminMockStore } from '../store/adminMockStore';
import type { ProblemReportItem, ProblemReportStatus } from '../types/admin';
import { formatUtcToVn } from '../utils/adminFormatters';

export interface ProblemReportDrawerProps {
  report: ProblemReportItem | null;
  open: boolean;
  onClose: () => void;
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
}: ProblemReportDrawerProps) {
  const { updateProblemReportStatus } = useAdminMockStore();
  const baseId = useId();

  const [status, setStatus] = useState<ProblemReportStatus>(report?.status ?? 'OPEN');
  const [resolutionNote, setResolutionNote] = useState(report?.resolutionNote ?? '');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const expandButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setErrorMessage(null);
    setStatusFeedback(null);
    setLightboxOpen(false);
  }, [report?.id, open]);

  useEffect(() => {
    setStatus(report?.status ?? 'OPEN');
    setResolutionNote(report?.resolutionNote ?? '');
  }, [report?.id, report?.status, report?.resolutionNote]);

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

  return (
    <>
      <AdminSlideDrawer
        open={open && report !== null}
        onClose={() => {
          if (!lightboxOpen) onClose();
        }}
        width="lg"
        eyebrow="PROBLEM REPORT · FR-ADM-005"
        title={report ? `${report.code} · ${report.problemTitle}` : 'Problem Report'}
        subtitle={
          report
            ? `Problem ID: ${report.problemId} · Reported by @${report.reporterUsername}`
            : undefined
        }
        headerBadge={
          report ? (
            <AdminStatusPill tone={getReportTone(report.status)} dot>
              {getReportLabel(report.status)}
            </AdminStatusPill>
          ) : undefined
        }
        footer={
          <button type="button" className="admin-btn admin-btn-secondary" onClick={onClose}>
            Close Drawer
          </button>
        }
      >
        {report && (
          <div style={{ display: 'grid', gap: 22 }}>
            <dl className="admin-detail-grid">
              <div className="admin-detail-item">
                <dt>Report Code</dt>
                <dd style={{ fontFamily: 'var(--admin-mono)' }}>{report.code}</dd>
              </div>
              <div className="admin-detail-item">
                <dt>Reported Problem</dt>
                <dd>
                  {report.problemTitle}{' '}
                  <span style={{ fontFamily: 'var(--admin-mono)', fontSize: 11.5, color: 'var(--admin-secondary-ink)' }}>
                    ({report.problemId})
                  </span>
                </dd>
              </div>
              <div className="admin-detail-item">
                <dt>Reporter</dt>
                <dd style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span>@{report.reporterUsername}</span>
                  <AdminStatusPill tone="neutral" mono>
                    {report.reporterRole}
                  </AdminStatusPill>
                </dd>
              </div>
              <div className="admin-detail-item">
                <dt>Reason Category</dt>
                <dd>{report.reason}</dd>
              </div>
              <div className="admin-detail-item">
                <dt>Reported At (UTC+7)</dt>
                <dd title={report.createdAt} style={{ fontFamily: 'var(--admin-mono)', fontSize: 12 }}>
                  {formatUtcToVn(report.createdAt)}
                </dd>
              </div>
              <div className="admin-detail-item">
                <dt>Last Updated (UTC+7)</dt>
                <dd title={report.updatedAt} style={{ fontFamily: 'var(--admin-mono)', fontSize: 12 }}>
                  {formatUtcToVn(report.updatedAt)}
                </dd>
              </div>
            </dl>

            <section aria-labelledby={`${baseId}-desc-heading`} style={{ display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Flag size={15} aria-hidden="true" style={{ color: 'var(--admin-amber)' }} />
                <h3 id={`${baseId}-desc-heading`} className="admin-card-title" style={{ fontSize: 15 }}>
                  Reporter Description
                </h3>
              </div>
              <div
                style={{
                  padding: '14px 16px',
                  borderRadius: 9,
                  border: '1px solid var(--dash-line)',
                  background: 'var(--admin-paper)',
                  fontSize: 13,
                  lineHeight: 1.6,
                  color: 'var(--dash-ink)',
                }}
              >
                {report.description}
              </div>
            </section>

            <section aria-labelledby={`${baseId}-evidence-heading`} style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ImageIcon size={15} aria-hidden="true" style={{ color: 'var(--dash-ink)' }} />
                <h3 id={`${baseId}-evidence-heading`} className="admin-card-title" style={{ fontSize: 15 }}>
                  Attached Screenshot Evidence
                </h3>
              </div>

              {report.imageUrl ? (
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
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: '1 1 240px' }}>
                    <button
                      type="button"
                      className="admin-image-thumbnail"
                      onClick={() => setLightboxOpen(true)}
                      aria-label={`Open full-size screenshot for ${report.code}`}
                    >
                      <img
                        src={report.imageUrl}
                        alt={`Screenshot evidence attached to report ${report.code} for ${report.problemTitle}`}
                      />
                    </button>
                    <div style={{ minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: 13, fontWeight: 650, color: 'var(--dash-ink)' }}>
                        {report.code} · Evidence Capture
                      </p>
                      <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--admin-secondary-ink)', lineHeight: 1.45 }}>
                        Submitted by @{report.reporterUsername} on {formatUtcToVn(report.createdAt)}.
                      </p>
                    </div>
                  </div>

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
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 9,
                    border: '1px dashed var(--dash-line)',
                    color: 'var(--admin-secondary-ink)',
                    fontSize: 12.5,
                  }}
                >
                  No screenshot evidence attached to this report.
                </div>
              )}
            </section>

            <section
              aria-labelledby={`${baseId}-workflow-heading`}
              className="admin-card"
              style={{ display: 'grid', gap: 14, padding: 16 }}
            >
              <h3 id={`${baseId}-workflow-heading`} className="admin-card-title" style={{ fontSize: 15 }}>
                Triage Status &amp; Resolution Workflow
              </h3>

              <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }}>
                <div style={{ display: 'grid', gap: 6 }}>
                  <label htmlFor={`${baseId}-status`} className="admin-field-label">
                    Report Status
                  </label>
                  <select
                    id={`${baseId}-status`}
                    className="admin-select"
                    value={status}
                    onChange={(event) => setStatus(event.target.value as ProblemReportStatus)}
                  >
                    {REPORT_STATUS_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label} ({option.value})
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: 'grid', gap: 6 }}>
                  <label htmlFor={`${baseId}-resolution-note`} className="admin-field-label">
                    Resolution Note (Recorded in Security Audit Log)
                  </label>
                  <textarea
                    id={`${baseId}-resolution-note`}
                    className="admin-input admin-reason-input"
                    rows={4}
                    placeholder="Record triage findings, statement fixes, testcase adjustments, or rejection rationale..."
                    value={resolutionNote}
                    onChange={(event) => setResolutionNote(event.target.value)}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="submit" className="admin-btn admin-btn-sage">
                    Save Status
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

      {report?.imageUrl && (
        <EvidenceLightbox
          open={open && lightboxOpen}
          imageUrl={report.imageUrl}
          caption={`${report.code} · ${report.problemTitle} — Attached Screenshot Evidence`}
          onClose={handleCloseLightbox}
        />
      )}
    </>
  );
}
