import React, { useEffect, useId, useRef } from 'react';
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
}

/**
 * Section 11 — Optional Contextual Exercise Preview Side Panel (420-520px).
 * Renders metadata, KaTeX problem statement, and public sample testcases ONLY —
 * hidden judge testcases are never fetched or exposed in preview mode.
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
}) => {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (!summary) return;
    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 25);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [summary?.id, onClose]);

  if (!summary) return null;

  const active = detail ?? summary;
  const detailUrl = `/teacher/classrooms/${encodeURIComponent(classroomId)}/practice/${encodeURIComponent(active.id)}`;
  const editUrl = `${detailUrl}/edit`;
  const samples = detail?.sampleTestcases ?? [];

  return (
    <>
      <div className="ps-drawer-backdrop" aria-hidden="true" onClick={onClose} />

      <aside
        className="ps-exercise-preview-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="ps-preview-drawer-top">
          <div className="ps-preview-drawer-nav">
            <span className="ps-status-indicator" data-status={active.status}>
              <span className="ps-status-dot" aria-hidden="true" />
              <span>{formatPracticeStatusLabel(active.status)}</span>
            </span>

            <button
              ref={closeBtnRef}
              type="button"
              className="ps-icon-btn"
              aria-label="Close exercise preview"
              onClick={onClose}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          <h2 id={titleId} className="ps-preview-drawer-title">
            {active.title}
          </h2>
          <p className="ps-preview-drawer-updated">
            Updated {formatCompactDateTimeUtc7(active.updatedAt)}
          </p>

          <dl className="ps-preview-drawer-specs">
            <div>
              <dt>Execution</dt>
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
              <dt>Lesson</dt>
              <dd>{lessonTitle || (active.lessonId ? active.lessonId : 'Independent')}</dd>
            </div>
          </dl>
        </div>

        <div className="ps-preview-drawer-body">
          {isLoading && !detail ? (
            <div className="ps-skeleton-list" role="status">
              <div className="ps-skeleton-row" />
              <div className="ps-skeleton-block" />
              <span className="sr-only">Loading problem statement…</span>
            </div>
          ) : error && !detail ? (
            <div role="alert" className="ps-inline-alert">
              <p>Could not load problem statement preview.</p>
              <button type="button" className="ps-btn-secondary ps-btn-sm mt-2" onClick={onRetry}>
                Retry
              </button>
            </div>
          ) : (
            <>
              <section className="ps-preview-section">
                <h3 className="ps-preview-section-title">Problem statement</h3>
                <StatementMarkdown content={detail?.description} />
              </section>

              {samples.length > 0 && (
                <section className="ps-preview-section">
                  <h3 className="ps-preview-section-title">Public sample cases ({samples.length})</h3>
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

        <div className="ps-preview-drawer-foot">
          {active.status !== 'ARCHIVED' && !classroomArchived && (
            <Link to={editUrl} className="ps-btn-secondary">
              Edit exercise
            </Link>
          )}
          <Link to={detailUrl} className="ps-btn-primary">
            <span>Open full studio</span>
            <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </aside>
    </>
  );
};

