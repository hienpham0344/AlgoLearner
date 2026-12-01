import React, { useEffect, useId, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import type { SubmissionView } from '../../types';
import {
  formatCompactDateTimeUtc7,
  formatLanguageLabel,
  formatVerdictLabel,
} from '../../utils/practiceFormatters';
import { SourceCodeViewer } from '../SourceCodeViewer';

interface SubmissionInspectorProps {
  submission: SubmissionView | null;
  onClose: () => void;
}

/**
 * Section 11 — Contextual Submission Inspector
 * Slides smoothly from the right alongside the submission table on desktop (480-560px),
 * supports Expand mode for inspecting long files, adapts to full-screen on <1024px,
 * handles Escape cleanly, and returns focus to the triggering submission row.
 */
export const SubmissionInspector: React.FC<SubmissionInspectorProps> = ({
  submission,
  onClose,
}) => {
  const [expanded, setExpanded] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    setExpanded(false);
    if (!submission) return;

    const timer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 30);

    return () => window.clearTimeout(timer);
  }, [submission?.id]);

  useEffect(() => {
    if (!submission) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (expanded) {
          setExpanded(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [submission, expanded, onClose]);

  if (!submission) return null;

  return (
    <>
      {expanded && (
        <div
          className="ps-inspector-backdrop"
          aria-hidden="true"
          onClick={() => setExpanded(false)}
        />
      )}

      <aside
        className="ps-submission-inspector"
        data-expanded={expanded ? 'true' : 'false'}
        role="dialog"
        aria-modal={expanded ? 'true' : undefined}
        aria-labelledby={titleId}
      >
        <div className="ps-inspector-top">
          <div className="ps-inspector-heading-row">
            <span className="ps-inspector-kicker">Submission details</span>
            <button
              ref={closeBtnRef}
              type="button"
              className="ps-icon-btn"
              aria-label="Close submission inspector"
              onClick={onClose}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="ps-inspector-identity">
            <h3 id={titleId} className="ps-inspector-student">
              {submission.studentUsername}
            </h3>

            <div className="ps-inspector-verdict-row">
              <span className="ps-verdict-indicator" data-verdict={submission.verdict}>
                <span className="ps-verdict-dot" aria-hidden="true" />
                <span>{formatVerdictLabel(submission.verdict)}</span>
              </span>

              {submission.rejudgeStatus === 'PENDING_REJUDGE' && (
                <span className="ps-rejudge-note">
                  <RefreshCw size={11} aria-hidden="true" />
                  <span>Pending rejudge</span>
                </span>
              )}
            </div>

            <p className="ps-inspector-meta">
              {formatLanguageLabel(submission.language)} · Testcases v{submission.testcaseVersion} ·{' '}
              <time dateTime={submission.submittedAt}>
                {formatCompactDateTimeUtc7(submission.submittedAt)}
              </time>
            </p>
          </div>

          {/* Compact horizontal execution metrics strip (not card grid) */}
          <dl className="ps-inspector-metrics">
            <div>
              <dt>Cases</dt>
              <dd className="ps-mono-val">
                {submission.testsPassed}/{submission.totalTests}
              </dd>
            </div>
            <div>
              <dt>Runtime</dt>
              <dd className="ps-mono-val">
                {submission.runtimeMs !== null ? `${submission.runtimeMs} ms` : '—'}
              </dd>
            </div>
            <div>
              <dt>Memory</dt>
              <dd className="ps-mono-val">
                {submission.memoryKb !== null
                  ? `${submission.memoryKb.toLocaleString()} KB`
                  : '—'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="ps-inspector-code-wrap" role="region" aria-label="Submitted source code">
          <SourceCodeViewer
            code={submission.code}
            language={submission.language}
            height={expanded ? 'calc(100vh - 280px)' : 420}
            expanded={expanded}
            onToggleExpand={() => setExpanded(prev => !prev)}
          />
        </div>
      </aside>
    </>
  );
};

