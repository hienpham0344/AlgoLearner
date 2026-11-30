import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { PracticeDetail, PracticeSummary } from '../../types';
import {
  formatCompactDateTimeUtc7,
  formatLanguageLabel,
  formatPracticeStatusLabel,
  formatProblemTypeLabel,
} from '../../utils/practiceFormatters';
import { StatementMarkdown } from '../StatementMarkdown';

interface ExercisePreviewPanelProps {
  classroomId: string;
  summary: PracticeSummary | null;
  detail?: PracticeDetail;
  isLoading: boolean;
  error: unknown;
  lessonTitle?: string | null;
  classroomArchived: boolean;
  onRetry: () => void;
  onClose: () => void;
  onRestoreFocus?: () => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Sections 5-7 — Portal Wide Inspector Drawer (600-800px desktop, 100% mobile).
 * Renders sibling backdrop + opaque white drawer directly into document.body,
 * locks background scrolling without layout jump, traps keyboard focus, and never exposes hidden testcases.
 */
export const ExercisePreviewPanel: React.FC<ExercisePreviewPanelProps> = ({
  classroomId,
  summary,
  detail,
  isLoading,
  error,
  lessonTitle,
  classroomArchived,
  onRetry,
  onClose,
  onRestoreFocus,
}) => {
  const drawerRef = useRef<HTMLElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  const onRestoreFocusRef = useRef(onRestoreFocus);
  const wasOpenRef = useRef(false);
  onCloseRef.current = onClose;
  onRestoreFocusRef.current = onRestoreFocus;

  const titleId = useId();
  const isOpen = summary !== null;

  useEffect(() => {
    if (typeof document === 'undefined') return;

    if (!isOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        onRestoreFocusRef.current?.();
      }
      return;
    }

    wasOpenRef.current = true;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyPadding = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    const focusRaf = window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus({ preventScroll: true });
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key === 'Tab' && drawerRef.current) {
        const focusables = Array.from(
          drawerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter(el => el.offsetParent !== null || el === document.activeElement);

        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (!drawerRef.current.contains(active)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        } else if (event.shiftKey && active === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.cancelAnimationFrame(focusRaf);
      window.removeEventListener('keydown', handleKeyDown, true);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.paddingRight = prevBodyPadding;
    };
  }, [isOpen]);

  if (!summary || typeof document === 'undefined') return null;

  const active = detail ?? summary;
  const detailUrl = `/teacher/classrooms/${encodeURIComponent(classroomId)}/practice/${encodeURIComponent(active.id)}`;
  const editUrl = `${detailUrl}/edit`;
  const samples = detail?.sampleTestcases ?? [];

  return createPortal(
    <>
      <div
        className="ps-preview-backdrop"
        aria-hidden="true"
        onClick={onClose}
      />

      <aside
        ref={drawerRef}
        className="ps-preview-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="ps-preview-header">
          <div className="ps-preview-header-meta">
            <div className="ps-preview-kicker-row">
              <span className="ps-preview-kicker">Quick preview</span>
              <span className="ps-dot-sep" aria-hidden="true">
                ·
              </span>
              <span className="ps-status-indicator" data-status={active.status}>
                <span className="ps-status-dot" aria-hidden="true" />
                <span>{formatPracticeStatusLabel(active.status)}</span>
              </span>
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              className="ps-preview-close"
              aria-label="Close exercise preview"
              onClick={onClose}
            >
              <X size={17} aria-hidden="true" />
            </button>
          </div>

          <h2 id={titleId} className="ps-preview-drawer-title">
            {active.title}
          </h2>
          <p className="ps-preview-drawer-updated">
            Updated {formatCompactDateTimeUtc7(active.updatedAt)}
          </p>
        </header>

        <div className="ps-preview-body">
          <section className="ps-preview-block" aria-label="Exercise configuration">
            <h3 className="ps-preview-section-title">Exercise configuration</h3>
            <dl className="ps-preview-config-grid">
              <div>
                <dt>Execution mode</dt>
                <dd>{formatProblemTypeLabel(active.problemType)}</dd>
              </div>
              <div>
                <dt>Languages</dt>
                <dd>{active.allowedLanguages.map(formatLanguageLabel).join(', ')}</dd>
              </div>
              <div>
                <dt>Limits</dt>
                <dd className="ps-mono-val">
                  {active.timeLimitMs} ms · {active.memoryLimitMb} MB
                </dd>
              </div>
              <div>
                <dt>Associated lesson</dt>
                <dd>{lessonTitle || (active.lessonId ? active.lessonId : 'Independent')}</dd>
              </div>
            </dl>
          </section>

          {isLoading && !detail ? (
            <div className="ps-skeleton-list" role="status">
              <div className="ps-skeleton-row" />
              <div className="ps-skeleton-block" />
              <span className="sr-only">Loading problem statement…</span>
            </div>
          ) : error && !detail ? (
            <div role="alert" className="ps-inline-alert">
              <p>Could not load problem statement preview.</p>
              <button type="button" className="ps-btn-secondary ps-btn-sm" onClick={onRetry}>
                Retry
              </button>
            </div>
          ) : (
            <>
              <section className="ps-preview-block" aria-label="Problem statement">
                <h3 className="ps-preview-section-title">Problem statement</h3>
                <div className="ps-preview-statement">
                  <StatementMarkdown content={detail?.description} />
                </div>
              </section>

              {samples.length > 0 && (
                <section className="ps-preview-block" aria-label="Public sample cases">
                  <h3 className="ps-preview-section-title">
                    Public sample cases ({samples.length})
                  </h3>
                  <div className="ps-examples-stack">
                    {samples.map((sample, idx) => (
                      <div key={sample.id} className="ps-example-block">
                        <div className="ps-example-label">Sample {idx + 1}</div>
                        <div className="ps-example-pair">
                          <div className="ps-io-column">
                            <div className="ps-io-head">
                              <span>Input</span>
                            </div>
                            <pre className="ps-io-pre">{sample.input || '(empty)'}</pre>
                          </div>
                          <div className="ps-io-column">
                            <div className="ps-io-head">
                              <span>Output</span>
                            </div>
                            <pre className="ps-io-pre">{sample.expectedOutput || '(empty)'}</pre>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        <footer className="ps-preview-footer">
          {active.status !== 'ARCHIVED' && !classroomArchived && (
            <Link to={editUrl} className="ps-btn-secondary">
              Edit exercise
            </Link>
          )}
          <Link to={detailUrl} className="ps-btn-primary">
            <span>Open full studio</span>
            <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        </footer>
      </aside>
    </>,
    document.body,
  );
};
