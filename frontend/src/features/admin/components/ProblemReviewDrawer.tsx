import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, Code2, Cpu, Info, ShieldAlert } from 'lucide-react';
import {
  AdminSlideDrawer,
  AdminStatusPill,
} from './AdminEditorialPrimitives';
import { useAdminMockStore } from '../store/adminMockStore';
import type {
  AdminProblemDifficulty,
  AdminProblemItem,
  PublicationAction,
  PublicationStatus,
  ReviewDecision,
  ReviewStatus,
} from '../types/admin';
import { formatUtcToVn } from '../utils/adminFormatters';

export interface ProblemJudgeConstraintOverride {
  timeLimitMs: number;
  memoryLimitMb: number;
  previousTimeLimitMs: number;
  previousMemoryLimitMb: number;
  reason: string;
  updatedAt: string;
}

const JUDGE_OVERRIDES_STORAGE_KEY = 'algolearner_admin_problem_judge_overrides_v1';

export function readProblemJudgeOverrides(): Record<string, ProblemJudgeConstraintOverride> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(JUDGE_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const entries = Object.entries(parsed as Record<string, unknown>).filter(
      (entry): entry is [string, ProblemJudgeConstraintOverride] => {
        const value = entry[1];
        if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
        const candidate = value as Record<string, unknown>;
        return (
          typeof candidate.timeLimitMs === 'number' &&
          Number.isFinite(candidate.timeLimitMs) &&
          typeof candidate.memoryLimitMb === 'number' &&
          Number.isFinite(candidate.memoryLimitMb) &&
          typeof candidate.reason === 'string' &&
          typeof candidate.updatedAt === 'string'
        );
      },
    );
    return Object.fromEntries(entries);
  } catch {
    return {};
  }
}

function saveProblemJudgeOverride(
  problemId: string,
  override: ProblemJudgeConstraintOverride,
): Record<string, ProblemJudgeConstraintOverride> {
  const next = { ...readProblemJudgeOverrides(), [problemId]: override };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(JUDGE_OVERRIDES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota / privacy-mode errors; caller keeps local state.
    }
  }
  return next;
}

export function clearProblemJudgeOverrides(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(JUDGE_OVERRIDES_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors.
  }
}

export interface ProblemReviewDrawerProps {
  problem: AdminProblemItem | null;
  open: boolean;
  onClose: () => void;
  judgeOverride?: ProblemJudgeConstraintOverride | null;
  onConstraintsSaved?: (
    problemId: string,
    override: ProblemJudgeConstraintOverride,
  ) => void;
  onDeleted?: (problemTitle: string) => void;
}

type PillTone = 'sage' | 'amber' | 'crimson' | 'neutral' | 'ink';

function getDifficultyTone(difficulty: AdminProblemDifficulty): PillTone {
  switch (difficulty) {
    case 'EASY':
      return 'sage';
    case 'MEDIUM':
      return 'amber';
    case 'HARD':
      return 'crimson';
  }
}

function getReviewTone(status: ReviewStatus): PillTone {
  switch (status) {
    case 'APPROVED':
      return 'sage';
    case 'PENDING_REVIEW':
    case 'CHANGES_REQUESTED':
      return 'amber';
    case 'REJECTED':
      return 'crimson';
  }
}

function getReviewLabel(status: ReviewStatus): string {
  switch (status) {
    case 'PENDING_REVIEW':
      return 'Pending Review';
    case 'APPROVED':
      return 'Approved';
    case 'CHANGES_REQUESTED':
      return 'Changes Requested';
    case 'REJECTED':
      return 'Rejected';
  }
}

function getPublicationTone(status: PublicationStatus): PillTone {
  switch (status) {
    case 'PUBLISHED':
      return 'sage';
    case 'DRAFT':
      return 'neutral';
    case 'UNPUBLISHED':
      return 'amber';
    case 'ARCHIVED':
      return 'ink';
  }
}

function getPublicationLabel(status: PublicationStatus): string {
  switch (status) {
    case 'DRAFT':
      return 'Draft';
    case 'PUBLISHED':
      return 'Published';
    case 'UNPUBLISHED':
      return 'Unpublished';
    case 'ARCHIVED':
      return 'Archived';
  }
}

export function ProblemReviewDrawer({
  problem,
  open,
  onClose,
  judgeOverride,
  onConstraintsSaved,
  onDeleted,
}: ProblemReviewDrawerProps) {
  const { reviewProblem, updateProblemPublication } = useAdminMockStore();
  const baseId = useId();

  const effectiveTimeLimitMs = judgeOverride?.timeLimitMs ?? problem?.timeLimitMs ?? 1500;
  const effectiveMemoryLimitMb = judgeOverride?.memoryLimitMb ?? problem?.memoryLimitMb ?? 256;

  const [timeLimitInput, setTimeLimitInput] = useState(String(effectiveTimeLimitMs));
  const [memoryLimitInput, setMemoryLimitInput] = useState(String(effectiveMemoryLimitMb));
  const [constraintReason, setConstraintReason] = useState('');
  const [constraintError, setConstraintError] = useState<string | null>(null);
  const [constraintFeedback, setConstraintFeedback] = useState<string | null>(null);

  const [reviewReason, setReviewReason] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewFeedback, setReviewFeedback] = useState<string | null>(null);

  const [pubReason, setPubReason] = useState('');
  const [pubError, setPubError] = useState<string | null>(null);
  const [pubFeedback, setPubFeedback] = useState<string | null>(null);

  const constraintReasonRef = useRef<HTMLInputElement>(null);
  const reviewReasonRef = useRef<HTMLTextAreaElement>(null);
  const pubReasonRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setConstraintReason('');
    setConstraintError(null);
    setConstraintFeedback(null);
    setReviewReason('');
    setReviewError(null);
    setReviewFeedback(null);
    setPubReason('');
    setPubError(null);
    setPubFeedback(null);
  }, [problem?.id, open]);

  useEffect(() => {
    setTimeLimitInput(String(effectiveTimeLimitMs));
    setMemoryLimitInput(String(effectiveMemoryLimitMb));
  }, [problem?.id, effectiveTimeLimitMs, effectiveMemoryLimitMb]);

  function handleSaveJudgeConstraints(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!problem) return;
    setConstraintFeedback(null);

    const parsedTime = Number(timeLimitInput);
    const parsedMemory = Number(memoryLimitInput);
    const trimmedReason = constraintReason.trim();

    if (!Number.isInteger(parsedTime) || parsedTime < 100 || parsedTime > 30000) {
      setConstraintError('Time limit must be a whole number between 100 ms and 30,000 ms.');
      return;
    }
    if (!Number.isInteger(parsedMemory) || parsedMemory < 16 || parsedMemory > 2048) {
      setConstraintError('Memory limit must be a whole number between 16 MB and 2,048 MB.');
      return;
    }
    if (!trimmedReason) {
      setConstraintError('Enter an audit reason before saving Judge Constraints.');
      constraintReasonRef.current?.focus();
      return;
    }

    const override: ProblemJudgeConstraintOverride = {
      timeLimitMs: parsedTime,
      memoryLimitMb: parsedMemory,
      previousTimeLimitMs: effectiveTimeLimitMs,
      previousMemoryLimitMb: effectiveMemoryLimitMb,
      reason: trimmedReason,
      updatedAt: new Date().toISOString(),
    };
    saveProblemJudgeOverride(problem.id, override);
    onConstraintsSaved?.(problem.id, override);
    setConstraintError(null);
    setConstraintReason('');
    setConstraintFeedback(
      `Saved Judge Constraints (${parsedTime} ms / ${parsedMemory} MB) with audit reason recorded.`,
    );
  }

  function handleReviewDecision(decision: ReviewDecision, publish: boolean) {
    if (!problem) return;
    setReviewFeedback(null);
    const trimmed = reviewReason.trim();
    if (!trimmed) {
      setReviewError('Review reason is required to record this decision in the Security Audit Log.');
      reviewReasonRef.current?.focus();
      return;
    }

    const result = reviewProblem(problem.id, {
      decision,
      publish,
      reason: trimmed,
    });

    if (!result.ok) {
      setReviewError(result.error);
      return;
    }

    setReviewError(null);
    setReviewReason('');
    const actionLabel =
      decision === 'APPROVED'
        ? publish
          ? 'Approved and published'
          : 'Approved (kept as Draft)'
        : decision === 'CHANGES_REQUESTED'
          ? 'Changes requested'
          : 'Rejected';
    setReviewFeedback(
      `${actionLabel}. Status is now ${getReviewLabel(result.data.reviewStatus)} / ${getPublicationLabel(result.data.publicationStatus)} and recorded in Security Audit Log.`,
    );
  }

  function handlePublicationAction(action: PublicationAction) {
    if (!problem) return;
    setPubFeedback(null);
    const trimmed = pubReason.trim();

    if (action === 'DELETE' && problem.submissionCount > 0) {
      if (trimmed) {
        const blocked = updateProblemPublication(problem.id, {
          action: 'DELETE',
          reason: trimmed,
        });
        setPubError(
          blocked.ok
            ? 'Unexpected delete result.'
            : `Delete conflict (409): ${blocked.error} (${problem.submissionCount.toLocaleString('en-US')} submissions recorded — audit failure logged).`,
        );
      } else {
        setPubError(
          `Delete conflict (409): Cannot hard-delete "${problem.title}" because ${problem.submissionCount.toLocaleString('en-US')} submissions reference this problem. Use Unpublish or Archive instead.`,
        );
      }
      return;
    }

    if (!trimmed) {
      setPubError('Publication lifecycle reason is required for the Security Audit Log.');
      pubReasonRef.current?.focus();
      return;
    }

    const result = updateProblemPublication(problem.id, {
      action,
      reason: trimmed,
    });

    if (!result.ok) {
      setPubError(result.error);
      return;
    }

    setPubError(null);
    setPubReason('');

    if (action === 'DELETE' && result.data === null) {
      onDeleted?.(problem.title);
      onClose();
      return;
    }

    if (result.data) {
      setPubFeedback(
        `Publication updated to ${getPublicationLabel(result.data.publicationStatus)} and recorded in Security Audit Log.`,
      );
    }
  }

  return (
    <AdminSlideDrawer
      open={open && problem !== null}
      onClose={onClose}
      width="lg"
      eyebrow="PROBLEM MODERATION · FR-ADM-004"
      title={problem?.title ?? 'Problem Review'}
      subtitle={
        problem
          ? `/${problem.slug} · Authored by @${problem.authorUsername}`
          : undefined
      }
      headerBadge={
        problem ? (
          <AdminStatusPill tone={getDifficultyTone(problem.difficulty)} mono>
            {problem.difficulty}
          </AdminStatusPill>
        ) : undefined
      }
      footer={
        <button type="button" className="admin-btn admin-btn-secondary" onClick={onClose}>
          Close Drawer
        </button>
      }
    >
      {problem && (
        <div style={{ display: 'grid', gap: 22 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <AdminStatusPill tone={getReviewTone(problem.reviewStatus)} dot>
              Review: {getReviewLabel(problem.reviewStatus)}
            </AdminStatusPill>
            <AdminStatusPill tone={getPublicationTone(problem.publicationStatus)} dot>
              Publication: {getPublicationLabel(problem.publicationStatus)}
            </AdminStatusPill>
            {problem.languages.map((language) => (
              <AdminStatusPill key={language} tone="ink" mono>
                {language}
              </AdminStatusPill>
            ))}
          </div>

          <aside
            role="note"
            aria-label="SRS FR-ADM-004 review and publication rule"
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              padding: '12px 14px',
              borderRadius: 9,
              border: '1px solid #d6e2d1',
              background: 'var(--admin-sage-surface)',
              color: 'var(--admin-sage)',
              fontSize: 12.5,
              lineHeight: 1.5,
            }}
          >
            <Info size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>SRS FR-ADM-004 · Approval and Publication are separated.</strong>{' '}
              Verify testcase coverage and sandbox resource limits before approving. Hard deletion is blocked
              once submissions exist.
            </div>
          </aside>

          <dl className="admin-detail-grid">
            <div className="admin-detail-item">
              <dt>Difficulty &amp; Tags</dt>
              <dd style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                <AdminStatusPill tone={getDifficultyTone(problem.difficulty)} mono>
                  {problem.difficulty}
                </AdminStatusPill>
                {problem.tags.map((tag) => (
                  <AdminStatusPill key={tag} tone="neutral">
                    {tag}
                  </AdminStatusPill>
                ))}
              </dd>
            </div>
            <div className="admin-detail-item">
              <dt>Testcase Suite</dt>
              <dd style={{ fontVariantNumeric: 'tabular-nums' }}>
                {problem.sampleCaseCount} sample · {problem.hiddenCaseCount} hidden
              </dd>
            </div>
            <div className="admin-detail-item">
              <dt>Total Submissions</dt>
              <dd style={{ fontVariantNumeric: 'tabular-nums' }}>
                {problem.submissionCount.toLocaleString('en-US')}
              </dd>
            </div>
            <div className="admin-detail-item">
              <dt>Last Updated (UTC+7)</dt>
              <dd title={problem.updatedAt} style={{ fontFamily: 'var(--admin-mono)', fontSize: 12 }}>
                {formatUtcToVn(problem.updatedAt)}
              </dd>
            </div>
          </dl>

          <section
            aria-labelledby={`${baseId}-judge-heading`}
            className="admin-card"
            style={{ display: 'grid', gap: 12, padding: 16 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Cpu size={16} aria-hidden="true" style={{ color: 'var(--admin-sage)' }} />
                <h3 id={`${baseId}-judge-heading`} className="admin-card-title" style={{ fontSize: 15 }}>
                  Judge Constraints
                </h3>
              </div>
              <AdminStatusPill tone="neutral" mono>
                Active: {effectiveTimeLimitMs} ms · {effectiveMemoryLimitMb} MB
              </AdminStatusPill>
            </div>

            <form onSubmit={handleSaveJudgeConstraints} style={{ display: 'grid', gap: 12 }}>
              <div className="admin-detail-grid">
                <div style={{ display: 'grid', gap: 6 }}>
                  <label htmlFor={`${baseId}-time-limit`} className="admin-field-label">
                    Time Limit (ms)
                  </label>
                  <input
                    id={`${baseId}-time-limit`}
                    type="number"
                    min={100}
                    max={30000}
                    step={100}
                    className="admin-input"
                    value={timeLimitInput}
                    onChange={(event) => setTimeLimitInput(event.target.value)}
                  />
                </div>
                <div style={{ display: 'grid', gap: 6 }}>
                  <label htmlFor={`${baseId}-memory-limit`} className="admin-field-label">
                    Memory Limit (MB)
                  </label>
                  <input
                    id={`${baseId}-memory-limit`}
                    type="number"
                    min={16}
                    max={2048}
                    step={16}
                    className="admin-input"
                    value={memoryLimitInput}
                    onChange={(event) => setMemoryLimitInput(event.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gap: 6 }}>
                <label htmlFor={`${baseId}-constraint-reason`} className="admin-field-label">
                  Constraint Audit Reason <span aria-hidden="true">*</span>
                </label>
                <input
                  ref={constraintReasonRef}
                  id={`${baseId}-constraint-reason`}
                  type="text"
                  className="admin-input"
                  aria-required="true"
                  aria-invalid={constraintError ? true : undefined}
                  placeholder="e.g., Raise Java runtime ceiling to 2500 ms for O(N log N) worst-case"
                  value={constraintReason}
                  onChange={(event) => {
                    setConstraintReason(event.target.value);
                    if (constraintError && event.target.value.trim()) setConstraintError(null);
                  }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 11.5, color: 'var(--admin-secondary-ink)' }}>
                  Sandbox bounds: 100–30,000 ms · 16–2,048 MB
                </span>
                <button type="submit" className="admin-btn admin-btn-primary">
                  Save Judge Constraints
                </button>
              </div>
            </form>

            {constraintError && (
              <p className="admin-field-error" role="alert">
                {constraintError}
              </p>
            )}

            {constraintFeedback && (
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
                  lineHeight: 1.45,
                }}
              >
                <CheckCircle2 size={15} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{constraintFeedback}</span>
              </div>
            )}

            {judgeOverride && (
              <p
                style={{
                  margin: 0,
                  paddingTop: 8,
                  borderTop: '1px solid var(--dash-line)',
                  fontSize: 12,
                  color: 'var(--admin-secondary-ink)',
                  lineHeight: 1.5,
                }}
              >
                Last override ({formatUtcToVn(judgeOverride.updatedAt)}):{' '}
                <code>
                  {judgeOverride.previousTimeLimitMs}ms/{judgeOverride.previousMemoryLimitMb}MB →{' '}
                  {judgeOverride.timeLimitMs}ms/{judgeOverride.memoryLimitMb}MB
                </code>{' '}
                — {judgeOverride.reason}
              </p>
            )}
          </section>

          <section aria-labelledby={`${baseId}-preview-heading`} style={{ display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Code2 size={16} aria-hidden="true" style={{ color: 'var(--dash-ink)' }} />
              <h3 id={`${baseId}-preview-heading`} className="admin-card-title" style={{ fontSize: 15 }}>
                Problem Statement &amp; Sample I/O Preview
              </h3>
            </div>

            <div className="admin-json-panel">
              <p className="admin-json-panel-title">Statement Preview</p>
              <pre style={{ whiteSpace: 'pre-wrap' }}>{problem.statementPreview}</pre>
            </div>

            <div className="admin-json-diff">
              <div className="admin-json-panel">
                <p className="admin-json-panel-title">Sample Input</p>
                <pre>{problem.sampleInput}</pre>
              </div>
              <div className="admin-json-panel">
                <p className="admin-json-panel-title">Sample Output</p>
                <pre>{problem.sampleOutput}</pre>
              </div>
            </div>

            {problem.reviewReason && (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--admin-secondary-ink)' }}>
                <strong>Latest recorded review note:</strong> {problem.reviewReason}
              </p>
            )}
          </section>

          <section
            aria-labelledby={`${baseId}-review-heading`}
            className="admin-card"
            style={{ display: 'grid', gap: 12, padding: 16 }}
          >
            <h3 id={`${baseId}-review-heading`} className="admin-card-title" style={{ fontSize: 15 }}>
              Editorial Review Decision
            </h3>

            <div style={{ display: 'grid', gap: 6 }}>
              <label htmlFor={`${baseId}-review-reason`} className="admin-field-label">
                Review Reason (Audit Log) <span aria-hidden="true">*</span>
              </label>
              <textarea
                ref={reviewReasonRef}
                id={`${baseId}-review-reason`}
                className="admin-input admin-reason-input"
                rows={3}
                aria-required="true"
                aria-invalid={reviewError ? true : undefined}
                aria-describedby={reviewError ? `${baseId}-review-error` : undefined}
                placeholder="Document statement clarity, edge-case coverage, or judge verification notes..."
                value={reviewReason}
                onChange={(event) => {
                  setReviewReason(event.target.value);
                  if (reviewError && event.target.value.trim()) setReviewError(null);
                }}
              />
              {reviewError && (
                <p id={`${baseId}-review-error`} className="admin-field-error" role="alert">
                  {reviewError}
                </p>
              )}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                className="admin-btn admin-btn-danger"
                onClick={() => handleReviewDecision('REJECTED', false)}
              >
                Reject
              </button>
              <button
                type="button"
                className="admin-btn admin-btn-amber"
                onClick={() => handleReviewDecision('CHANGES_REQUESTED', false)}
              >
                Request Changes
              </button>
              <button
                type="button"
                className="admin-btn admin-btn-secondary"
                onClick={() => handleReviewDecision('APPROVED', false)}
              >
                Approve (Keep Draft)
              </button>
              <button
                type="button"
                className="admin-btn admin-btn-sage"
                onClick={() => handleReviewDecision('APPROVED', true)}
              >
                Approve &amp; Publish
              </button>
            </div>

            {reviewFeedback && (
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
                  lineHeight: 1.45,
                }}
              >
                <CheckCircle2 size={15} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{reviewFeedback}</span>
              </div>
            )}
          </section>

          <section
            aria-labelledby={`${baseId}-pub-heading`}
            className="admin-card"
            style={{ display: 'grid', gap: 12, padding: 16 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShieldAlert size={16} aria-hidden="true" style={{ color: 'var(--dash-ink)' }} />
                <h3 id={`${baseId}-pub-heading`} className="admin-card-title" style={{ fontSize: 15 }}>
                  Publication Lifecycle
                </h3>
              </div>
              <AdminStatusPill tone={getPublicationTone(problem.publicationStatus)}>
                Current: {getPublicationLabel(problem.publicationStatus)}
              </AdminStatusPill>
            </div>

            {problem.submissionCount > 0 && (
              <div
                role="note"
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
                  lineHeight: 1.45,
                }}
              >
                <AlertTriangle size={15} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  <strong>Hard delete blocked:</strong>{' '}
                  <strong>{problem.submissionCount.toLocaleString('en-US')}</strong> submissions reference
                  this problem. Use <strong>Unpublish</strong> or <strong>Archive</strong> to preserve
                  submission and judge history.
                </span>
              </div>
            )}

            <div style={{ display: 'grid', gap: 6 }}>
              <label htmlFor={`${baseId}-pub-reason`} className="admin-field-label">
                Publication Action Reason (Audit Log) <span aria-hidden="true">*</span>
              </label>
              <textarea
                ref={pubReasonRef}
                id={`${baseId}-pub-reason`}
                className="admin-input admin-reason-input"
                rows={2}
                aria-required="true"
                aria-invalid={pubError ? true : undefined}
                aria-describedby={pubError ? `${baseId}-pub-error` : undefined}
                placeholder="Explain why publication state is changing (required for audit trail)..."
                value={pubReason}
                onChange={(event) => {
                  setPubReason(event.target.value);
                  if (pubError && event.target.value.trim()) setPubError(null);
                }}
              />
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                className="admin-btn admin-btn-sage"
                onClick={() => handlePublicationAction('PUBLISH')}
              >
                Publish
              </button>
              <button
                type="button"
                className="admin-btn admin-btn-amber"
                onClick={() => handlePublicationAction('UNPUBLISH')}
              >
                Unpublish
              </button>
              <button
                type="button"
                className="admin-btn admin-btn-secondary"
                onClick={() => handlePublicationAction('ARCHIVE')}
              >
                Archive
              </button>
              <button
                type="button"
                className="admin-btn admin-btn-danger"
                onClick={() => handlePublicationAction('DELETE')}
              >
                Delete
              </button>
            </div>

            {pubError && (
              <div
                id={`${baseId}-pub-error`}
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
                  lineHeight: 1.45,
                }}
              >
                <AlertTriangle size={15} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{pubError}</span>
              </div>
            )}

            {pubFeedback && (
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
                  lineHeight: 1.45,
                }}
              >
                <CheckCircle2 size={15} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{pubFeedback}</span>
              </div>
            )}
          </section>
        </div>
      )}
    </AdminSlideDrawer>
  );
}
