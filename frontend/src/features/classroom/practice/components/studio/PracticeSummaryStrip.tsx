import React from 'react';

interface PracticeSummaryStripProps {
  total: number;
  published: number;
  drafts: number;
  hasMultiplePages?: boolean;
}

/**
 * Asymmetric Editorial Statistics Bar (height ~92-104px):
 * Left dark charcoal focal panel for Total exercises paired with an integrated
 * high-contrast light rail with subtle dividers for Published & Drafts.
 */
export const PracticeSummaryStrip: React.FC<PracticeSummaryStripProps> = ({
  total,
  published,
  drafts,
  hasMultiplePages = false,
}) => (
  <dl className="ps-asymmetric-stats" aria-label="Exercise summary">
    <div className="ps-stat-focal">
      <svg
        className="ps-stat-pattern"
        aria-hidden="true"
        viewBox="0 0 240 100"
        fill="none"
        preserveAspectRatio="none"
      >
        <path
          d="M150 -10 L250 90 M178 -10 L260 72 M122 -10 L232 100 M206 -10 L260 44"
          stroke="currentColor"
          strokeWidth="1"
        />
      </svg>
      <dt>Total exercises</dt>
      <dd>{total}</dd>
    </div>

    <div className="ps-stat-secondary-rail">
      <div className="ps-stat-cell">
        <dt>
          <span className="ps-status-dot" data-status="PUBLISHED" aria-hidden="true" />
          <span>{hasMultiplePages ? 'Published (page)' : 'Published'}</span>
        </dt>
        <dd>{published}</dd>
      </div>

      <div className="ps-stat-cell">
        <dt>
          <span className="ps-status-dot" data-status="DRAFT" aria-hidden="true" />
          <span>{hasMultiplePages ? 'Drafts (page)' : 'Drafts'}</span>
        </dt>
        <dd>{drafts}</dd>
      </div>
    </div>
  </dl>
);

