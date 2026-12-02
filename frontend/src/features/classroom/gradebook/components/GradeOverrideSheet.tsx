import React, { useEffect, useId, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  Clock,
  ShieldCheck,
  X,
} from 'lucide-react';
import { gradebookKeys } from '../api/gradebookKeys';
import {
  fetchOverrideAuditTrail,
  formatOverrideError,
  useUnifiedGradeOverride,
} from '../api/gradeOverrideApi';
import {
  computeOverrideDelta,
  formatNumber,
  formatPercentage,
  formatVietnamTime,
  validateOverrideInput,
} from '../gradebookUtils';
import type { OverrideAuditEntry, UnifiedOverrideTarget } from '../types';
import { useGradebookDialog } from './useGradebookDialog';

interface GradeOverrideSheetProps {
  target: UnifiedOverrideTarget | null;
  defaultAuditOpen?: boolean;
  onClose: () => void;
  onSuccess?: (message: string) => void;
}

const REASON_PRESETS = [
  'Partial credit for logic',
  'Bonus credit awarded',
  'Clarified rubric tolerance',
  'Manual verification confirmed',
] as const;

function formatSignedDelta(delta: number, unit: 'pts' | '%'): string {
  const prefix = delta > 0 ? '+' : '';
  return unit === '%'
    ? `${prefix}${formatNumber(delta, 2)}%`
    : `${prefix}${formatNumber(delta, 2)} pts`;
}

function formatAuditValue(value: number | null, unit: 'pts' | '%'): string {
  if (value === null) return '—';
  return unit === '%' ? formatPercentage(value) : `${formatNumber(value, 2)} pts`;
}

function formatAuditKind(kind: string): string {
  if (kind === 'AUTO') return 'Auto score';
  if (kind === 'MANUAL') return 'Manual grade';
  if (kind === 'OVERRIDE') return 'Teacher override';
  if (kind === 'REJUDGE') return 'Rejudge';
  return kind;
}

export const GradeOverrideSheet: React.FC<GradeOverrideSheetProps> = ({
  target,
  defaultAuditOpen = false,
  onClose,
  onSuccess,
}) => {
  const headingId = useId();
  const scoreInputId = useId();
  const reasonInputId = useId();
  const attemptSelectId = useId();

  const isOpen = Boolean(target);
  const { panelRef, closeRef } = useGradebookDialog(onClose, isOpen);
  const queryClient = useQueryClient();

  const [selectedAttemptId, setSelectedAttemptId] = useState<string>('');
  const [scoreInput, setScoreInput] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [auditOpen, setAuditOpen] = useState<boolean>(false);

  const assignmentAttempts = target?.sourceType === 'ASSIGNMENT' ? (target.attempts ?? []) : [];
  const defaultAttemptId =
    target?.sourceType === 'ASSIGNMENT'
      ? (target.attemptId ?? assignmentAttempts[0]?.attemptId ?? '')
      : '';

  useEffect(() => {
    if (!target) return;
    setSelectedAttemptId(defaultAttemptId);
    const seedScore =
      target.currentEarned !== null && target.currentEarned !== undefined
        ? String(target.currentEarned)
        : '';
    setScoreInput(seedScore);
    setReason('');
    setSubmitError(null);
    setSavedNotice(null);
    setAuditOpen(defaultAuditOpen);
  }, [
    target?.classId,
    target?.sourceType,
    target?.sourceId,
    target?.studentId,
    target?.attemptId,
    defaultAttemptId,
    defaultAuditOpen,
    target,
  ]);

  const resolvedAttemptId =
    target?.sourceType === 'ASSIGNMENT' ? (selectedAttemptId || defaultAttemptId) : '';

  const selectedAttempt = useMemo(() => {
    if (target?.sourceType !== 'ASSIGNMENT') return null;
    return assignmentAttempts.find(item => item.attemptId === resolvedAttemptId) ?? null;
  }, [assignmentAttempts, resolvedAttemptId, target?.sourceType]);

  const effectiveCurrentEarned = useMemo(() => {
    if (!target) return null;
    if (target.sourceType === 'ASSIGNMENT' && selectedAttempt) {
      if (selectedAttempt.overriddenScore !== undefined && selectedAttempt.overriddenScore !== null) {
        return selectedAttempt.overriddenScore;
      }
      if (selectedAttempt.finalScore !== undefined && selectedAttempt.finalScore !== null) {
        return selectedAttempt.finalScore;
      }
    }
    return target.currentEarned;
  }, [selectedAttempt, target]);

  const handleAttemptSwitch = (nextAttemptId: string) => {
    setSelectedAttemptId(nextAttemptId);
    setSubmitError(null);
    setSavedNotice(null);
    const chosen = assignmentAttempts.find(item => item.attemptId === nextAttemptId);
    if (chosen) {
      const nextScore = chosen.overriddenScore ?? chosen.finalScore;
      if (nextScore !== undefined && nextScore !== null) {
        setScoreInput(String(nextScore));
      }
    }
  };

  const canSubmitTarget = Boolean(
    target &&
      (target.sourceType === 'QUIZ' ? target.hasSubmittedAttempt : Boolean(resolvedAttemptId)),
  );

  const auditSubjectId =
    target?.sourceType === 'ASSIGNMENT' ? resolvedAttemptId : (target?.studentId ?? '');

  const auditQuery = useQuery<OverrideAuditEntry[]>({
    queryKey: target
      ? gradebookKeys.overrideAudit(
          target.classId,
          target.sourceType,
          target.sourceId,
          auditSubjectId || 'none',
        )
      : ['gradebook', 'override-audit', 'idle'],
    queryFn: ({ signal }) => {
      if (!target) return Promise.resolve([]);
      return fetchOverrideAuditTrail(target, resolvedAttemptId || undefined, signal);
    },
    enabled: Boolean(target && canSubmitTarget && auditSubjectId),
    staleTime: 10_000,
  });

  const overrideMutation = useUnifiedGradeOverride(target?.classId ?? '');

  if (!target) return null;

  const scaleUnit: 'pts' | '%' = target.sourceType === 'QUIZ' ? '%' : 'pts';
  const validation = validateOverrideInput(scoreInput, reason, {
    sourceType: target.sourceType,
    possiblePoints: target.possiblePoints,
  });

  const delta = computeOverrideDelta(
    effectiveCurrentEarned,
    validation.numericValue,
    target.possiblePoints,
    target.sourceType,
  );

  const deltaDirection: 'up' | 'down' | 'flat' =
    delta.deltaPoints === null || Math.abs(delta.deltaPoints) < 0.0001
      ? 'flat'
      : delta.deltaPoints > 0
        ? 'up'
        : 'down';

  const canSave = canSubmitTarget && validation.valid && !overrideMutation.isPending;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSave || validation.numericValue === null) return;

    setSubmitError(null);
    setSavedNotice(null);

    try {
      await overrideMutation.mutateAsync({
        target,
        attemptId: target.sourceType === 'ASSIGNMENT' ? resolvedAttemptId : undefined,
        score: validation.numericValue,
        reason,
      });

      const confirmation =
        target.sourceType === 'QUIZ'
          ? `Quiz score updated to ${formatPercentage(validation.numericValue)} for ${target.studentName}.`
          : `Assignment score updated to ${formatNumber(validation.numericValue, 2)} pts for ${target.studentName}.`;

      setSavedNotice(confirmation);
      setAuditOpen(true);

      await queryClient.invalidateQueries({
        queryKey: gradebookKeys.overrideAudit(
          target.classId,
          target.sourceType,
          target.sourceId,
          auditSubjectId || 'none',
        ),
      });

      onSuccess?.(confirmation);
    } catch (error) {
      setSubmitError(formatOverrideError(error, target.sourceType));
    }
  };

  const beforeLabel =
    effectiveCurrentEarned === null
      ? 'Ungraded'
      : target.sourceType === 'QUIZ'
        ? formatPercentage(effectiveCurrentEarned)
        : target.possiblePoints !== null
          ? `${formatNumber(effectiveCurrentEarned, 2)} / ${formatNumber(target.possiblePoints, 2)} pts`
          : `${formatNumber(effectiveCurrentEarned, 2)} pts`;

  const afterLabel =
    validation.numericValue === null
      ? 'Enter score'
      : target.sourceType === 'QUIZ'
        ? formatPercentage(validation.numericValue)
        : `${formatNumber(validation.numericValue, 2)} pts`;

  return (
    <div
      className="gb-override-overlay"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        ref={panelRef}
        className="gb-override-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
      >
        <div className="gb-panel-header">
          <div>
            <span className="gb-eyebrow">
              {target.sourceType === 'QUIZ' ? 'Quiz Override Studio (0–100%)' : 'Assignment Override Studio (Raw Pts)'}
            </span>
            <h2 id={headingId}>{target.studentName}</h2>
            <p>
              {target.title}
              {target.published ? ' · Currently published' : ' · Draft cell'}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="gb-icon-button"
            aria-label="Close grade override drawer"
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <form className="gb-override-form" onSubmit={handleSubmit} noValidate>
          <div className="gb-panel-body">
          {savedNotice && (
            <div className="gb-status-toast" role="status" aria-live="polite">
              <svg
                className="gb-check-svg"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M5 13l4 4L19 7"
                  stroke="#1f5b3f"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <div>
                <strong>{savedNotice}</strong>
                <div style={{ marginTop: 2, opacity: 0.85 }}>
                  Gradebook rollup updates automatically in the background.
                </div>
              </div>
            </div>
          )}

          {target.sourceType === 'ASSIGNMENT' && target.rejudgePending && (
            <p className="gb-field-warning" style={{ marginBottom: 14 }}>
              A rejudge job is queued for this attempt. Saving an override now supersedes automated code grading.
            </p>
          )}

          {!canSubmitTarget && (
            <div className="gb-error" role="alert" style={{ marginBottom: 16 }}>
              {target.sourceType === 'QUIZ'
                ? 'This student has no submitted quiz attempt to override yet.'
                : 'Select or wait for a submitted assignment attempt before overriding the score.'}
            </div>
          )}

          {/* Before -> After Delta Strip */}
          <div className="gb-delta-strip" aria-live="polite">
            <div className="gb-delta-col">
              <span>Current score</span>
              <strong className="gb-tabular">{beforeLabel}</strong>
            </div>
            <ArrowRight size={18} className="gb-delta-arrow" aria-hidden="true" />
            <div className="gb-delta-col">
              <span>New score</span>
              <strong className="gb-tabular">{afterLabel}</strong>
            </div>
            <span className="gb-delta-badge gb-tabular" data-dir={deltaDirection}>
              {delta.deltaPoints === null
                ? '—'
                : deltaDirection === 'flat'
                  ? 'No change'
                  : formatSignedDelta(delta.deltaPoints, scaleUnit)}
            </span>
          </div>

          {target.sourceType === 'ASSIGNMENT' && assignmentAttempts.length > 1 && (
            <div className="gb-field-block">
              <label className="gb-field-label" htmlFor={attemptSelectId}>
                <span>Official attempt</span>
                <small>{assignmentAttempts.length} submitted attempts</small>
              </label>
              <select
                id={attemptSelectId}
                className="gb-select-field"
                value={resolvedAttemptId}
                onChange={event => handleAttemptSwitch(event.target.value)}
              >
                {assignmentAttempts.map((attempt, idx) => (
                  <option key={attempt.attemptId} value={attempt.attemptId}>
                    Attempt {attempt.attemptNumber ?? idx + 1} · {attempt.status} ·{' '}
                    {formatVietnamTime(attempt.submittedAt)}
                    {attempt.finalScore != null ? ` (${formatNumber(attempt.finalScore, 2)} pts)` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="gb-field-block">
            <label className="gb-field-label" htmlFor={scoreInputId}>
              <span>
                {target.sourceType === 'QUIZ' ? 'Override percentage' : 'Override raw score'}
              </span>
              <small>
                {target.sourceType === 'QUIZ'
                  ? 'Scale: 0 to 100%'
                  : target.possiblePoints !== null
                    ? `Max ${formatNumber(target.possiblePoints, 2)} pts (bonus allowed)`
                    : 'Non-negative raw points'}
              </small>
            </label>
            <div className="gb-input-wrap">
              <input
                id={scoreInputId}
                type="text"
                inputMode="decimal"
                placeholder={target.sourceType === 'QUIZ' ? 'e.g. 87.5' : 'e.g. 9.5'}
                value={scoreInput}
                disabled={!canSubmitTarget}
                onChange={event => {
                  setScoreInput(event.target.value);
                  setSubmitError(null);
                }}
              />
              <span className="gb-input-unit">{scaleUnit}</span>
            </div>
            {validation.warning && <p className="gb-field-warning">{validation.warning}</p>}
            {scoreInput.trim().length > 0 && validation.error && !validation.error.includes('reason') && (
              <p className="gb-field-error">{validation.error}</p>
            )}
          </div>

          <div className="gb-field-block">
            <label className="gb-field-label" htmlFor={reasonInputId}>
              <span>Audit reason</span>
              <small>
                Required · {reason.trim().length}/{target.sourceType === 'QUIZ' ? 1000 : 500}
              </small>
            </label>
            <div className="gb-reason-chips" aria-label="Quick audit reason templates">
              {REASON_PRESETS.map(preset => (
                <button
                  key={preset}
                  type="button"
                  className="gb-chip-btn"
                  disabled={!canSubmitTarget}
                  onClick={() => {
                    setReason(preset);
                    setSubmitError(null);
                  }}
                >
                  {preset}
                </button>
              ))}
            </div>
            <textarea
              id={reasonInputId}
              className="gb-textarea-field"
              rows={3}
              placeholder="Explain why this score is overridden (recorded in the immutable audit log)..."
              value={reason}
              disabled={!canSubmitTarget}
              onChange={event => {
                setReason(event.target.value);
                setSubmitError(null);
              }}
            />
            {reason.length > 0 && validation.error && validation.error.includes('reason') && (
              <p className="gb-field-error">{validation.error}</p>
            )}
          </div>

          {submitError && (
            <div className="gb-error" role="alert" style={{ marginBottom: 16 }}>
              <AlertTriangle size={14} style={{ display: 'inline', marginRight: 6 }} aria-hidden="true" />
              {submitError}
            </div>
          )}

          {/* Smooth CSS Grid Accordion for Audit Timeline */}
          <div style={{ marginTop: 20 }}>
            <button
              type="button"
              className="gb-accordion-trigger"
              aria-expanded={auditOpen}
              onClick={() => setAuditOpen(prev => !prev)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Clock size={14} aria-hidden="true" />
                <span>
                  Evaluation &amp; override history{' '}
                  {auditQuery.data ? `(${auditQuery.data.length})` : ''}
                </span>
              </span>
              <ChevronDown size={15} aria-hidden="true" />
            </button>

            <div className="gb-accordion-panel" data-open={auditOpen}>
              <div className="gb-accordion-inner">
                <div className="gb-audit-timeline">
                  {auditQuery.isLoading ? (
                    <p style={{ margin: '8px 0', color: 'var(--gb-muted)', fontSize: 12 }}>
                      Loading evaluation timeline...
                    </p>
                  ) : auditQuery.isError ? (
                    <p className="gb-field-error">
                      Could not load evaluation history for this item.
                    </p>
                  ) : (auditQuery.data?.length ?? 0) === 0 ? (
                    <p style={{ margin: '8px 0', color: 'var(--gb-muted)', fontSize: 12 }}>
                      No override or evaluation records found yet.
                    </p>
                  ) : (
                    auditQuery.data?.map(entry => (
                      <div key={entry.id} className="gb-audit-item">
                        <div className="gb-audit-item-head">
                          <span className="gb-audit-kind">{formatAuditKind(entry.kind)}</span>
                          <span className="gb-tabular" style={{ color: 'var(--gb-muted)' }}>
                            {formatVietnamTime(entry.createdAt)}
                          </span>
                        </div>
                        <div className="gb-audit-score-diff gb-tabular">
                          {entry.previousScore !== null && (
                            <>
                              <span className="gb-audit-score-prev">
                                {formatAuditValue(entry.previousScore, entry.scaleUnit)}
                              </span>
                              <ArrowRight size={13} aria-hidden="true" />
                            </>
                          )}
                          <span>{formatAuditValue(entry.newScore, entry.scaleUnit)}</span>
                        </div>
                        {entry.reason && <p className="gb-audit-reason">{entry.reason}</p>}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
          </div>

          <div className="gb-panel-footer">
            <button type="button" className="gb-action-secondary" onClick={onClose}>
              Close
            </button>
            <button type="submit" className="gb-action-primary" disabled={!canSave}>
              <ShieldCheck size={15} aria-hidden="true" />
              {overrideMutation.isPending ? 'Saving override...' : 'Save override'}
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
};
