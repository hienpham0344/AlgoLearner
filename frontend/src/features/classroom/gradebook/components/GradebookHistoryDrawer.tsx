import React, { useId, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, History, X } from 'lucide-react';
import { gradebookApi, gradebookError } from '../api/gradebookApi';
import { gradebookKeys } from '../api/gradebookKeys';
import { describeHistoryDiff, formatVietnamTime } from '../gradebookUtils';
import type { GradebookHistoryEntry } from '../types';
import { useGradebookDialog } from './useGradebookDialog';

interface GradebookHistoryDrawerProps {
  classId: string;
  open: boolean;
  studentFilter?: { studentId: string; studentName: string } | null;
  onClearStudentFilter?: () => void;
  onClose: () => void;
}

function formatActionLabel(action: string): string {
  if (action === 'SCHEME_APPLIED') return 'Scheme applied';
  if (action === 'SCHEME_RECALCULATED') return 'Scheme recalculated';
  if (action === 'SOURCE_RECALCULATED') return 'Source updated';
  return action;
}

export const GradebookHistoryDrawer: React.FC<GradebookHistoryDrawerProps> = ({
  classId,
  open,
  studentFilter = null,
  onClearStudentFilter,
  onClose,
}) => {
  const titleId = useId();
  const { panelRef, closeRef } = useGradebookDialog(onClose, open);

  const historyQuery = useQuery({
    queryKey: gradebookKeys.history(classId, 0, 50),
    queryFn: ({ signal }) => gradebookApi.history(classId, 0, 50, signal),
    enabled: open && Boolean(classId),
    staleTime: 10_000,
  });

  const entries: GradebookHistoryEntry[] = useMemo(() => {
    const all = historyQuery.data?.items ?? [];
    if (!studentFilter) return all;
    return all.filter(item => item.studentId === studentFilter.studentId);
  }, [historyQuery.data?.items, studentFilter]);

  if (!open) return null;

  return (
    <div
      className="gb-overlay"
      role="presentation"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        ref={panelRef}
        className="gb-override-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="gb-panel-header">
          <div>
            <span className="gb-eyebrow">Gradebook 4.10 · Immutable Event Log</span>
            <h2 id={titleId}>
              {studentFilter ? `${studentFilter.studentName} · History` : 'Gradebook audit log'}
            </h2>
            <p>
              Timestamps shown in ICT (UTC+7). Every grade scheme and score recalculation is traced here.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="gb-icon-button"
            aria-label="Close gradebook history drawer"
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="gb-panel-body">
          {studentFilter && onClearStudentFilter && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '10px 12px',
                marginBottom: 16,
                borderRadius: 8,
                border: '1px solid var(--gb-line)',
                background: '#ffffff',
                fontSize: 12,
              }}
            >
              <span>
                Filtered by student <strong>{studentFilter.studentName}</strong>
              </span>
              <button
                type="button"
                className="gb-chip-btn"
                onClick={onClearStudentFilter}
              >
                Show all class events
              </button>
            </div>
          )}

          {historyQuery.isLoading ? (
            <div style={{ display: 'grid', gap: 10 }}>
              <span className="gb-skeleton-ledger" style={{ marginTop: 0 }}>
                <i />
                <i />
                <i />
              </span>
            </div>
          ) : historyQuery.isError ? (
            <div className="gb-error" role="alert">
              {gradebookError(historyQuery.error)}{' '}
              <button type="button" onClick={() => void historyQuery.refetch()}>
                Retry
              </button>
            </div>
          ) : entries.length === 0 ? (
            <div className="gb-student-empty" style={{ background: '#ffffff', borderRadius: 10, border: '1px solid var(--gb-line)' }}>
              <span className="gb-student-empty-icon" aria-hidden="true">
                <History size={20} />
              </span>
              <strong>No gradebook history recorded yet</strong>
              <p>
                {studentFilter
                  ? 'No gradebook recalculations match this student yet.'
                  : 'Applying a grading scheme or overriding an assessment score appends an immutable log entry here.'}
              </p>
            </div>
          ) : (
            <div className="gb-audit-timeline" style={{ marginLeft: 4 }}>
              {entries.map(entry => {
                const diffs = describeHistoryDiff(entry);
                return (
                  <article key={entry.id} className="gb-audit-item">
                    <div className="gb-audit-item-head">
                      <span className="gb-audit-kind">{formatActionLabel(entry.action)}</span>
                      <span className="gb-tabular" style={{ color: 'var(--gb-muted)' }}>
                        {formatVietnamTime(entry.occurredAt)}
                      </span>
                    </div>

                    {entry.reason && <p className="gb-audit-reason">{entry.reason}</p>}

                    <div className="gb-diff-grid">
                      {diffs.map(line => (
                        <div key={line.label} className="gb-diff-row">
                          <span>{line.label}</span>
                          <span className="gb-tabular" style={{ color: '#6b6e73' }}>
                            {line.before}
                          </span>
                          <ArrowRight size={12} aria-hidden="true" style={{ color: '#796744' }} />
                          <strong className="gb-tabular">{line.after}</strong>
                        </div>
                      ))}
                    </div>

                    {(entry.studentId || entry.actorId) && (
                      <div
                        className="gb-tabular"
                        style={{
                          marginTop: 8,
                          color: '#6d7075',
                          font: "500 10.5px / 1.3 'JetBrains Mono', monospace",
                        }}
                      >
                        {entry.studentId ? `Student: ${entry.studentId.slice(0, 8)}` : 'Scope: Class'}
                        {entry.actorId ? ` · Actor: ${entry.actorId.slice(0, 8)}` : ''}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};

