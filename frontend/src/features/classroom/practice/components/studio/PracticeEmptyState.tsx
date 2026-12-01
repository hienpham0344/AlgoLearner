import React from 'react';

interface PracticeEmptyStateProps {
  title: string;
  description: string;
  action?: React.ReactNode;
  role?: 'status' | 'alert';
  compact?: boolean;
}

/** Minimal editorial empty/error block with crisp hierarchy and zero decorative fluff. */
export const PracticeEmptyState: React.FC<PracticeEmptyStateProps> = ({
  title,
  description,
  action,
  role,
  compact = false,
}) => (
  <div className="ps-empty-state" data-compact={compact ? 'true' : 'false'} role={role}>
    <h2>{title}</h2>
    <p>{description}</p>
    {action && <div className="ps-empty-action">{action}</div>}
  </div>
);

