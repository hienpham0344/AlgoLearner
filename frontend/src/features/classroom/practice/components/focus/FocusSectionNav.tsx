import React, { useRef } from 'react';
import {
  FOCUS_SECTIONS,
  type ComputedSectionStatuses,
  type FocusSectionId,
  type SectionValidationStatus,
} from './focusWorkspaceTypes';

interface FocusSectionNavProps {
  activeSection: FocusSectionId;
  validationSummary: ComputedSectionStatuses;
  testcaseCount: number;
  isEditing: boolean;
  onSelectSection: (section: FocusSectionId) => void;
}

const STATUS_LABELS: Record<SectionValidationStatus, string> = {
  'not-started': 'Not started',
  incomplete: 'Incomplete',
  valid: 'Valid',
  error: 'Contains validation errors',
};

/**
 * Secondary Exercise Section Navigator rail (#F1F1EF desktop rail -> horizontal pill strip below 1024px).
 * Shows real validation states and an honest publish-readiness hairline grounded in PracticeService rules.
 */
export const FocusSectionNav: React.FC<FocusSectionNavProps> = ({
  activeSection,
  validationSummary,
  testcaseCount,
  isEditing,
  onSelectSection,
}) => {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pct = Math.round(
    (validationSummary.readinessCompleted / Math.max(1, validationSummary.readinessTotal)) * 100,
  );

  const handleKeyDown = (idx: number, event: React.KeyboardEvent) => {
    const len = FOCUS_SECTIONS.length;
    let nextIdx: number | null = null;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') nextIdx = (idx + 1) % len;
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') nextIdx = (idx - 1 + len) % len;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = len - 1;

    if (nextIdx !== null) {
      event.preventDefault();
      const target = FOCUS_SECTIONS[nextIdx];
      onSelectSection(target.id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <aside className="ps-focus-nav-rail" aria-label="Exercise sections">
      <div
        className="ps-focus-nav-list"
        role="tablist"
        aria-label="Exercise workspace sections"
      >
        {FOCUS_SECTIONS.map((sec, idx) => {
          const selected = activeSection === sec.id;
          const status = validationSummary.statuses[sec.id];
          const statusText = STATUS_LABELS[status];

          return (
            <button
              key={sec.id}
              ref={el => {
                tabRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              id={`ps-focus-tab-${sec.id}`}
              aria-selected={selected}
              aria-controls={`ps-focus-panel-${sec.id}`}
              tabIndex={selected ? 0 : -1}
              className="ps-focus-nav-item"
              data-active={selected ? 'true' : 'false'}
              data-validation={status}
              onClick={() => onSelectSection(sec.id)}
              onKeyDown={event => handleKeyDown(idx, event)}
            >
              <span
                className="ps-focus-nav-dot"
                data-status={status}
                title={statusText}
                aria-hidden="true"
              />
              <span className="ps-focus-nav-text">{sec.label}</span>
              <span className="sr-only">, {statusText}</span>
              {sec.id === 'testcases' && testcaseCount > 0 && (
                <span className="ps-focus-nav-count" aria-label={`${testcaseCount} test cases`}>
                  {testcaseCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {!isEditing && (
        <div className="ps-focus-readiness-box">
          <div className="ps-focus-readiness-head">
            <span>Publish check</span>
            <span className="ps-mono-val">
              {validationSummary.readinessCompleted}/{validationSummary.readinessTotal}
            </span>
          </div>
          <div
            className="ps-focus-readiness-track"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Publish readiness checklist"
          >
            <div
              className="ps-focus-readiness-fill"
              style={{ width: `${pct}%` }}
              data-ready={validationSummary.readyToPublish ? 'true' : 'false'}
            />
          </div>
          <p className="ps-focus-readiness-note">{validationSummary.readinessSummary}</p>
        </div>
      )}
    </aside>
  );
};

