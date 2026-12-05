import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Cpu,
  Info,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import {
  AdminSlideDrawer,
  AdminStatusPill,
} from './AdminEditorialPrimitives';
import {
  adminModerationApi,
  adminModerationKeys,
  getModerationApiErrorMessage,
  type BackendProblemContentPayload,
  type BackendProblemPublicationTarget,
  type BackendProblemReviewStatus,
} from '../api/adminModerationApi';
import { useAdminMockStore } from '../store/adminMockStore';
import type {
  AdminProblemDifficulty,
  AdminProblemItem,
  PublicationAction,
  PublicationStatus,
  ReviewDecision,
} from '../types/admin';
import { formatUtcToVn } from '../utils/adminFormatters';

export interface ProblemReviewDrawerProps {
  problem: AdminProblemItem | null;
  open: boolean;
  onClose: () => void;
  onDeleted?: (problemTitle: string) => void;
  isDemoMode?: boolean;
  liveReviewStatus?: BackendProblemReviewStatus;
}

type PillTone = 'sage' | 'amber' | 'crimson' | 'neutral' | 'ink';

function getReviewTone(status: BackendProblemReviewStatus): PillTone {
  switch (status) {
    case 'APPROVED':
      return 'sage';
    case 'PENDING_REVIEW':
    case 'CHANGES_REQUESTED':
      return 'amber';
    case 'REJECTED':
      return 'crimson';
    case 'DRAFT':
      return 'neutral';
  }
}

function getReviewLabel(status: BackendProblemReviewStatus): string {
  switch (status) {
    case 'PENDING_REVIEW':
      return 'Pending Review';
    case 'APPROVED':
      return 'Approved';
    case 'CHANGES_REQUESTED':
      return 'Changes Requested';
    case 'REJECTED':
      return 'Rejected';
    case 'DRAFT':
      return 'Draft';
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
  onDeleted,
  isDemoMode: isDemoModeProp,
  liveReviewStatus: liveReviewStatusProp,
}: ProblemReviewDrawerProps) {
  const detectedDemoMode = useIsDemoMode();
  const isDemoMode = isDemoModeProp ?? detectedDemoMode;
  const queryClient = useQueryClient();
  const {
    auditLogs,
    reviewProblem,
    updateProblemPublication,
    updateProblemJudgeConstraints,
  } = useAdminMockStore();
  const baseId = useId();

  const detailQuery = useQuery({
    queryKey: adminModerationKeys.problemDetail(problem?.id ?? ''),
    queryFn: () => adminModerationApi.getProblemDetail(problem!.id),
    enabled: !isDemoMode && open && problem !== null,
  });

  const liveDetail = !isDemoMode ? detailQuery.data ?? null : null;
  const liveContent = liveDetail?.content ?? null;

  const liveTestCases = liveContent?.testCases ?? [];
  const liveSampleCases = liveTestCases.filter((tc) => tc.sample);
  const liveHiddenCount = liveTestCases.length - liveSampleCases.length;
  const firstLiveSample = liveSampleCases[0] ?? null;

  const displayTitle = liveContent?.title ?? problem?.title ?? 'Problem Review';
  const displayDifficulty: AdminProblemDifficulty =
    liveContent?.difficulty ?? problem?.difficulty ?? 'EASY';
  const displayTags = liveContent?.tags ?? problem?.tags ?? [];
  const displayLanguages = liveContent?.languages ?? problem?.languages ?? [];
  const displayReviewStatus: BackendProblemReviewStatus = isDemoMode
    ? (problem?.reviewStatus ?? 'PENDING_REVIEW')
    : (liveDetail?.status ?? liveReviewStatusProp ?? problem?.reviewStatus ?? 'DRAFT');
  const displayPubStatus: PublicationStatus = isDemoMode
    ? (problem?.publicationStatus ?? 'DRAFT')
    : (liveDetail?.publicationStatus ?? problem?.publicationStatus ?? 'DRAFT');
  const displayReviewReason = liveDetail ? liveDetail.reviewReason : (problem?.reviewReason ?? null);
  const displaySampleCount = liveContent ? liveSampleCases.length : (problem?.sampleCaseCount ?? 0);
  const displayHiddenCount = liveContent ? liveHiddenCount : (problem?.hiddenCaseCount ?? 0);
  const displayStatement = liveContent?.statement ?? problem?.statementPreview ?? '';
  const displaySampleInput = liveContent
    ? (firstLiveSample?.input ?? '(No sample input defined)')
    : (problem?.sampleInput ?? '');
  const displaySampleOutput = liveContent
    ? (firstLiveSample?.expectedOutput ?? '(No sample output defined)')
    : (problem?.sampleOutput ?? '');

  const effectiveTimeLimitMs = isDemoMode
    ? (problem?.timeLimitMs ?? 1500)
    : (liveContent?.limits.runtimeMillis ?? 2000);
  const effectiveMemoryLimitMb = problem?.memoryLimitMb ?? 256;
  const effectiveCompileSeconds = liveContent?.limits.compileSeconds ?? 5;
  const effectiveOutputBytes = liveContent?.limits.outputBytes ?? 65536;

  const isLiveEditable =
    !isDemoMode &&
    liveDetail !== null &&
    displayReviewStatus !== 'PENDING_REVIEW' &&
    displayPubStatus !== 'ARCHIVED';
  const isLivePendingReview = !isDemoMode && displayReviewStatus === 'PENDING_REVIEW';
  const isReviewLoading = !isDemoMode && detailQuery.isLoading;
  const isPendingReview = isDemoMode
    ? displayReviewStatus === 'PENDING_REVIEW'
    : isLivePendingReview;

  const latestConstraintAudit =
    isDemoMode && problem
      ? auditLogs.find(
          (entry) =>
            entry.action === 'PROBLEM_JUDGE_CONSTRAINTS_UPDATED' &&
            entry.targetId === problem.id &&
            entry.outcome === 'SUCCESS',
        ) ?? null
      : null;
  const latestConstraintSummary =
    latestConstraintAudit &&
    typeof latestConstraintAudit.beforeState?.timeLimitMs === 'number' &&
    typeof latestConstraintAudit.beforeState?.memoryLimitMb === 'number' &&
    typeof latestConstraintAudit.afterState?.timeLimitMs === 'number' &&
    typeof latestConstraintAudit.afterState?.memoryLimitMb === 'number'
      ? {
          previousTimeLimitMs: latestConstraintAudit.beforeState.timeLimitMs,
          previousMemoryLimitMb: latestConstraintAudit.beforeState.memoryLimitMb,
          timeLimitMs: latestConstraintAudit.afterState.timeLimitMs,
          memoryLimitMb: latestConstraintAudit.afterState.memoryLimitMb,
          reason: latestConstraintAudit.reason,
          updatedAt: latestConstraintAudit.createdAt,
        }
      : null;

  const [timeLimitInput, setTimeLimitInput] = useState(String(effectiveTimeLimitMs));
  const [memoryLimitInput, setMemoryLimitInput] = useState(String(effectiveMemoryLimitMb));
  const [compileSecondsInput, setCompileSecondsInput] = useState(String(effectiveCompileSeconds));
  const [outputBytesInput, setOutputBytesInput] = useState(String(effectiveOutputBytes));
  const [constraintReason, setConstraintReason] = useState('');
  const [constraintError, setConstraintError] = useState<string | null>(null);
  const [constraintFeedback, setConstraintFeedback] = useState<string | null>(null);

  const [reviewReason, setReviewReason] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewFeedback, setReviewFeedback] = useState<string | null>(null);

  const [pubReason, setPubReason] = useState('');
  const [pubError, setPubError] = useState<string | null>(null);
  const [pubFeedback, setPubFeedback] = useState<string | null>(null);
  const [lifecycleExpandedOverride, setLifecycleExpandedOverride] = useState<boolean | null>(null);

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
    setLifecycleExpandedOverride(null);
  }, [problem?.id, open]);

  const canShowPublish = displayPubStatus === 'DRAFT' || displayPubStatus === 'UNPUBLISHED';
  const canShowUnpublish = displayPubStatus === 'PUBLISHED';
  const canShowArchive = displayPubStatus !== 'ARCHIVED';
  const isLifecycleExpanded =
    !isPendingReview ||
    Boolean(pubError || pubFeedback) ||
    (lifecycleExpandedOverride ?? false);

  useEffect(() => {
    setTimeLimitInput(String(effectiveTimeLimitMs));
    setMemoryLimitInput(String(effectiveMemoryLimitMb));
    setCompileSecondsInput(String(effectiveCompileSeconds));
    setOutputBytesInput(String(effectiveOutputBytes));
  }, [
    problem?.id,
    open,
    effectiveTimeLimitMs,
    effectiveMemoryLimitMb,
    effectiveCompileSeconds,
    effectiveOutputBytes,
  ]);

  const updateLimitsMutation = useMutation({
    mutationFn: async (payload: BackendProblemContentPayload) => {
      if (!problem) throw new Error('No problem selected.');
      await adminModerationApi.updateProblemContent(problem.id, payload);
      return payload.limits;
    },
    onSuccess: (savedLimits) => {
      void queryClient.invalidateQueries({ queryKey: adminModerationKeys.all });
      setConstraintError(null);
      setConstraintFeedback(
        `Saved Judge Limits (${savedLimits.runtimeMillis} ms runtime · ${savedLimits.compileSeconds} s compile · ${savedLimits.outputBytes.toLocaleString('en-US')} B output) and audited.`,
      );
    },
    onError: (error: unknown) => {
      setConstraintError(
        getModerationApiErrorMessage(error, 'Failed to update problem runtime limits.'),
      );
    },
  });

  const reviewMutation = useMutation({
    mutationFn: async (input: { decision: ReviewDecision; reason: string | null; publish: boolean }) => {
      if (!problem) throw new Error('No problem selected.');
      await adminModerationApi.reviewProblem(problem.id, input);
      return input;
    },
    onSuccess: (variables) => {
      void queryClient.invalidateQueries({ queryKey: adminModerationKeys.all });
      setReviewError(null);
      setReviewReason('');
      const actionLabel =
        variables.decision === 'APPROVED'
          ? variables.publish
            ? 'Approved and published'
            : displayPubStatus === 'PUBLISHED'
              ? 'Approved (kept Published)'
              : 'Approved (kept as Draft)'
          : variables.decision === 'CHANGES_REQUESTED'
            ? 'Changes requested'
            : 'Rejected';
      setReviewFeedback(`${actionLabel}. Decision saved and recorded in backend audit log.`);
    },
    onError: (error: unknown) => {
      setReviewError(
        getModerationApiErrorMessage(error, 'Failed to submit problem review decision.'),
      );
    },
  });

  const publicationMutation = useMutation({
    mutationFn: async (targetStatus: BackendProblemPublicationTarget) => {
      if (!problem) throw new Error('No problem selected.');
      await adminModerationApi.changeProblemPublication(problem.id, targetStatus);
      return targetStatus;
    },
    onSuccess: (targetStatus) => {
      void queryClient.invalidateQueries({ queryKey: adminModerationKeys.all });
      setPubError(null);
      setPubFeedback(
        `Publication updated to ${getPublicationLabel(targetStatus)} and recorded in backend audit log.`,
      );
    },
    onError: (error: unknown) => {
      setPubError(
        getModerationApiErrorMessage(error, 'Failed to update problem publication status.'),
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!problem) throw new Error('No problem selected.');
      await adminModerationApi.deleteProblem(problem.id);
      return displayTitle;
    },
    onSuccess: (deletedTitle) => {
      void queryClient.invalidateQueries({ queryKey: adminModerationKeys.all });
      setPubError(null);
      onDeleted?.(deletedTitle);
      onClose();
    },
    onError: (error: unknown) => {
      setPubError(getModerationApiErrorMessage(error, 'Failed to delete problem.'));
    },
  });

  const isLiveMutating =
    updateLimitsMutation.isPending ||
    reviewMutation.isPending ||
    publicationMutation.isPending ||
    deleteMutation.isPending;

  function handleSaveJudgeConstraints(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!problem) return;
    setConstraintFeedback(null);

    if (!isDemoMode) {
      if (!liveDetail || !liveContent) {
        setConstraintError('Wait for problem details to finish loading before editing limits.');
        return;
      }
      if (!isLiveEditable) {
        setConstraintError(
          'Problem limits cannot be edited while Pending Review or Archived (ProblemService rule).',
        );
        return;
      }

      const parsedRuntime = Number(timeLimitInput);
      const parsedCompile = Number(compileSecondsInput);
      const parsedOutput = Number(outputBytesInput);

      if (!Number.isInteger(parsedRuntime) || parsedRuntime < 1 || parsedRuntime > 5000) {
        setConstraintError('Runtime limit must be a whole number between 1 ms and 5,000 ms.');
        return;
      }
      if (!Number.isInteger(parsedCompile) || parsedCompile < 1 || parsedCompile > 10) {
        setConstraintError('Compile timeout must be a whole number between 1 and 10 seconds.');
        return;
      }
      if (!Number.isInteger(parsedOutput) || parsedOutput < 1 || parsedOutput > 65536) {
        setConstraintError('Max output bytes must be a whole number between 1 and 65,536 bytes.');
        return;
      }

      updateLimitsMutation.mutate({
        title: liveContent.title,
        statement: liveContent.statement,
        languages: liveContent.languages,
        testCases: liveContent.testCases,
        limits: {
          compileSeconds: parsedCompile,
          runtimeMillis: parsedRuntime,
          outputBytes: parsedOutput,
        },
        feedback: liveContent.feedback,
        difficulty: liveContent.difficulty,
        tags: liveContent.tags,
        editorial: liveContent.editorial,
      });
      return;
    }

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

    const result = updateProblemJudgeConstraints(problem.id, {
      timeLimitMs: parsedTime,
      memoryLimitMb: parsedMemory,
      reason: trimmedReason,
    });
    if (!result.ok) {
      setConstraintError(result.error);
      return;
    }

    setConstraintError(null);
    setConstraintReason('');
    setConstraintFeedback(
      `Saved Judge Constraints (${result.data.timeLimitMs} ms / ${result.data.memoryLimitMb} MB) and recorded in Security Audit Log.`,
    );
  }

  function handleReviewDecision(decision: ReviewDecision, publish: boolean) {
    if (!problem) return;
    setReviewFeedback(null);
    const trimmed = reviewReason.trim();

    if (!isDemoMode) {
      if (!isLivePendingReview) {
        setReviewError('Editorial review decisions only apply when the problem is Pending Review.');
        return;
      }
      if (decision !== 'APPROVED' && !trimmed) {
        setReviewError('A reason is required for Request Changes or Reject.');
        reviewReasonRef.current?.focus();
        return;
      }
      if (trimmed.length > 2000) {
        setReviewError('Review reason must be 2,000 characters or fewer.');
        reviewReasonRef.current?.focus();
        return;
      }
      reviewMutation.mutate({
        decision,
        publish,
        reason: trimmed || null,
      });
      return;
    }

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
          : result.data.publicationStatus === 'PUBLISHED'
            ? 'Approved (kept Published)'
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

    if (!isDemoMode) {
      if (action === 'DELETE') {
        deleteMutation.mutate();
        return;
      }
      const targetStatus: BackendProblemPublicationTarget =
        action === 'PUBLISH'
          ? 'PUBLISHED'
          : action === 'UNPUBLISH'
            ? 'UNPUBLISHED'
            : 'ARCHIVED';
      publicationMutation.mutate(targetStatus);
      return;
    }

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
      panelClassName="admin-content-reviews-drawer"
      open={open && problem !== null}
      onClose={onClose}
      width="lg"
      eyebrow="Problem Review"
      title={displayTitle}
      subtitle={
        problem && (
          <span className="admin-mod-drawer-meta">
            {[
              `@${problem.authorUsername}`,
              displayDifficulty.charAt(0) + displayDifficulty.slice(1).toLowerCase(),
              displayTags.join(', '),
              problem.submissionCount > 0 && `${problem.submissionCount.toLocaleString('en-US')} submissions`,
            ].filter(Boolean).join(' · ')}
            {' · '}
            <time dateTime={problem.updatedAt || undefined} title="UTC+7 (Asia/Ho_Chi_Minh)">
              Updated {formatUtcToVn(problem.updatedAt)}
            </time>
          </span>
        )
      }
      headerBadge={
        problem && (
          <span className="admin-mod-drawer-statuses">
            <AdminStatusPill tone={getReviewTone(displayReviewStatus)} dot>
              {getReviewLabel(displayReviewStatus)}
            </AdminStatusPill>
            {(displayReviewStatus !== 'DRAFT' || displayPubStatus !== 'DRAFT') && (
              <AdminStatusPill tone={getPublicationTone(displayPubStatus)} dot>
                {getPublicationLabel(displayPubStatus)}
              </AdminStatusPill>
            )}
          </span>
        )
      }
    >
      {problem && (
        <div className="admin-mod-drawer-body">
          {!isDemoMode && <p><Link to={`/admin/problems/${encodeURIComponent(problem.id)}/edit`} onClick={onClose}>Edit problem content and test cases</Link></p>}
          {!isDemoMode && detailQuery.isError && (
            <div
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                padding: '12px 14px',
                borderRadius: 9,
                border: '1px solid #eed2d8',
                background: 'var(--admin-crimson-surface)',
                color: 'var(--admin-crimson)',
                fontSize: 12.5,
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={15} aria-hidden="true" />
                {getModerationApiErrorMessage(
                  detailQuery.error,
                  'Failed to load live problem details.',
                )}
              </span>
              <button
                type="button"
                className="admin-btn admin-btn-secondary"
                onClick={() => void detailQuery.refetch()}
              >
                <RefreshCw size={13} aria-hidden="true" />
                Retry
              </button>
            </div>
          )}

          <section aria-labelledby={`${baseId}-preview-heading`} className="admin-mod-drawer-inspection">
            <h3 id={`${baseId}-preview-heading`} className="admin-mod-drawer-title">
              <Code2 size={16} aria-hidden="true" />
              Problem Statement
            </h3>

            <pre className="admin-mod-drawer-copy admin-mod-drawer-statement">
              {!isDemoMode && detailQuery.isLoading
                ? 'Loading statement…'
                : displayStatement || '(No problem statement)'}
            </pre>

            <div className="admin-json-diff">
              <div className="admin-json-panel">
                <p className="admin-json-panel-title">Sample Input</p>
                <pre>{!isDemoMode && detailQuery.isLoading ? 'Loading...' : displaySampleInput}</pre>
              </div>
              <div className="admin-json-panel">
                <p className="admin-json-panel-title">Sample Output</p>
                <pre>{!isDemoMode && detailQuery.isLoading ? 'Loading...' : displaySampleOutput}</pre>
              </div>
            </div>

            {!isDemoMode && liveContent?.editorial && (
              <div className="admin-json-panel">
                <p className="admin-json-panel-title">Editorial Notes</p>
                <pre style={{ whiteSpace: 'pre-wrap' }}>{liveContent.editorial}</pre>
              </div>
            )}

            {displayReviewReason && (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--admin-secondary-ink)' }}>
                <strong>Latest recorded review note:</strong> {displayReviewReason}
              </p>
            )}
          </section>

          <section
            aria-labelledby={`${baseId}-judge-heading`}
            className="admin-card admin-review-section"
            style={{ display: 'grid', gap: 12 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Cpu size={16} aria-hidden="true" style={{ color: 'var(--admin-sage)' }} />
                <h3 id={`${baseId}-judge-heading`} className="admin-card-title" style={{ fontSize: 15 }}>
                  Judge Constraints
                </h3>
              </div>
              <AdminStatusPill tone="neutral" mono>
                {isDemoMode
                  ? `Active: ${effectiveTimeLimitMs} ms · ${effectiveMemoryLimitMb} MB`
                  : `Active: ${effectiveTimeLimitMs} ms · ${effectiveCompileSeconds}s compile · ${effectiveOutputBytes.toLocaleString('en-US')} B · 256 MB fixed`}
              </AdminStatusPill>
            </div>

            <p className="admin-mod-drawer-meta">
              {!isDemoMode && detailQuery.isLoading
                ? 'Loading testcases…'
                : `${displaySampleCount} sample · ${displayHiddenCount} hidden testcases`}
              {displayLanguages.length > 0 && ` · ${displayLanguages.join(', ')}`}
            </p>

            {!isDemoMode && !detailQuery.isLoading && !isLiveEditable && (
              <div
                role="note"
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: '1px solid #edddb5',
                  background: 'var(--admin-amber-surface)',
                  color: 'var(--admin-amber)',
                  fontSize: 12.5,
                  lineHeight: 1.45,
                }}
              >
                <AlertTriangle size={15} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  {displayPubStatus === 'ARCHIVED'
                    ? 'Archived problems are read-only.'
                    : 'Complete the review before editing judge limits.'}
                </span>
              </div>
            )}

            <form onSubmit={handleSaveJudgeConstraints} style={{ display: 'grid', gap: 12 }}>
              {isDemoMode ? (
                <>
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
                </>
              ) : (
                <>
                  <div className="admin-detail-grid">
                    <div style={{ display: 'grid', gap: 6 }}>
                      <label htmlFor={`${baseId}-time-limit`} className="admin-field-label">
                        Runtime Limit (ms · 1–5,000)
                      </label>
                      <input
                        id={`${baseId}-time-limit`}
                        type="number"
                        min={1}
                        max={5000}
                        step={100}
                        disabled={!isLiveEditable || isLiveMutating}
                        className="admin-input"
                        value={timeLimitInput}
                        onChange={(event) => setTimeLimitInput(event.target.value)}
                      />
                    </div>
                    <div style={{ display: 'grid', gap: 6 }}>
                      <label htmlFor={`${baseId}-compile-seconds`} className="admin-field-label">
                        Compile Timeout (s · 1–10)
                      </label>
                      <input
                        id={`${baseId}-compile-seconds`}
                        type="number"
                        min={1}
                        max={10}
                        step={1}
                        disabled={!isLiveEditable || isLiveMutating}
                        className="admin-input"
                        value={compileSecondsInput}
                        onChange={(event) => setCompileSecondsInput(event.target.value)}
                      />
                    </div>
                    <div style={{ display: 'grid', gap: 6 }}>
                      <label htmlFor={`${baseId}-output-bytes`} className="admin-field-label">
                        Max Output (bytes · 1–65,536)
                      </label>
                      <input
                        id={`${baseId}-output-bytes`}
                        type="number"
                        min={1}
                        max={65536}
                        step={1024}
                        disabled={!isLiveEditable || isLiveMutating}
                        className="admin-input"
                        value={outputBytesInput}
                        onChange={(event) => setOutputBytesInput(event.target.value)}
                      />
                    </div>
                    <div style={{ display: 'grid', gap: 6 }}>
                      <span className="admin-field-label">Container Memory Cap</span>
                      <div
                        style={{
                          padding: '8px 10px',
                          borderRadius: 7,
                          border: '1px solid var(--dash-line)',
                          background: 'var(--admin-paper)',
                          fontSize: 12.5,
                          fontFamily: 'var(--admin-mono)',
                          color: 'var(--admin-secondary-ink)',
                        }}
                      >
                        256 MB (fixed Docker sandbox)
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <span style={{ fontSize: 11.5, color: 'var(--admin-secondary-ink)' }}>
                      Persists via <code>PUT /admin/problems/&#123;id&#125;/content</code> · Feedback:{' '}
                      <code>{liveContent?.feedback ?? '—'}</code>
                    </span>
                    <button
                      type="submit"
                      className="admin-btn admin-btn-primary"
                      disabled={!isLiveEditable || isLiveMutating}
                    >
                      {updateLimitsMutation.isPending ? 'Saving Limits...' : 'Save Runtime Limits'}
                    </button>
                  </div>
                </>
              )}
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

            {latestConstraintSummary && (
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
                Last constraint update ({formatUtcToVn(latestConstraintSummary.updatedAt)}):{' '}
                <code>
                  {latestConstraintSummary.previousTimeLimitMs}ms/{latestConstraintSummary.previousMemoryLimitMb}MB →{' '}
                  {latestConstraintSummary.timeLimitMs}ms/{latestConstraintSummary.memoryLimitMb}MB
                </code>{' '}
                — {latestConstraintSummary.reason}
              </p>
            )}
          </section>

          <section
            aria-labelledby={`${baseId}-review-heading`}
            className="admin-card admin-review-section admin-review-section--decision"
            style={{ display: 'grid', gap: 12 }}
          >
            <h3 id={`${baseId}-review-heading`} className="admin-mod-drawer-title">
              Review Decision
            </h3>

            {isReviewLoading ? (
              <div
                role="status"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: '1px solid var(--dash-line)',
                  background: 'var(--admin-paper)',
                  color: 'var(--admin-secondary-ink)',
                  fontSize: 12.5,
                }}
              >
                <Info size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span>Checking pending review status…</span>
              </div>
            ) : !isPendingReview ? (
              <div
                role="note"
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: '1px solid var(--dash-line)',
                  background: 'var(--admin-paper)',
                  color: 'var(--admin-secondary-ink)',
                  fontSize: 12.5,
                  lineHeight: 1.45,
                }}
              >
                <Info size={15} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  Review actions are available after a contribution is submitted for review.
                </span>
              </div>
            ) : (
              <>
                <div style={{ display: 'grid', gap: 6 }}>
                  <label htmlFor={`${baseId}-review-reason`} className="admin-field-label">
                    Review Reason {isDemoMode && <span aria-hidden="true">*</span>}
                  </label>
                  {!isDemoMode && (
                    <p id={`${baseId}-review-help`} className="admin-mod-drawer-meta">
                      Required when requesting changes or rejecting.
                    </p>
                  )}
                  <textarea
                    ref={reviewReasonRef}
                    id={`${baseId}-review-reason`}
                    className="admin-input admin-reason-input"
                    rows={3}
                    disabled={!isDemoMode && isLiveMutating}
                    aria-required={isDemoMode ? 'true' : undefined}
                    aria-invalid={reviewError ? true : undefined}
                    aria-describedby={
                      [
                        !isDemoMode && `${baseId}-review-help`,
                        reviewError && `${baseId}-review-error`,
                      ].filter(Boolean).join(' ') || undefined
                    }
                    placeholder="Add review notes, requested edits, or a reason…"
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

                <div className="admin-mod-drawer-actions">
                  <button
                    type="button"
                    className="admin-btn admin-mod-drawer-danger"
                    disabled={!isDemoMode && isLiveMutating}
                    onClick={() => handleReviewDecision('REJECTED', false)}
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    className="admin-btn admin-btn-secondary"
                    disabled={!isDemoMode && isLiveMutating}
                    onClick={() => handleReviewDecision('CHANGES_REQUESTED', false)}
                  >
                    Request Changes
                  </button>
                  <button
                    type="button"
                    className="admin-btn admin-btn-secondary"
                    disabled={!isDemoMode && isLiveMutating}
                    onClick={() => handleReviewDecision('APPROVED', false)}
                  >
                    {displayPubStatus === 'PUBLISHED'
                      ? 'Approve (Keep Published)'
                      : 'Approve (Keep Draft)'}
                  </button>
                  <button
                    type="button"
                    className="admin-btn admin-btn-sage"
                    disabled={!isDemoMode && isLiveMutating}
                    onClick={() => handleReviewDecision('APPROVED', true)}
                  >
                    Approve &amp; Publish
                  </button>
                </div>
              </>
            )}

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
            className="admin-card admin-review-section"
            style={{ display: 'grid', gap: 12 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShieldAlert size={16} aria-hidden="true" style={{ color: 'var(--dash-ink)' }} />
                <h3 id={`${baseId}-pub-heading`} className="admin-card-title" style={{ fontSize: 15 }}>
                  Publication Lifecycle
                </h3>
              </div>
              {isPendingReview && (
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  style={{ padding: '4px 10px', fontSize: 12, gap: 4 }}
                  aria-expanded={isLifecycleExpanded}
                  aria-controls={`${baseId}-pub-body`}
                  onClick={() => setLifecycleExpandedOverride(!isLifecycleExpanded)}
                >
                  {isLifecycleExpanded ? (
                    <>
                      Hide <ChevronUp size={14} aria-hidden="true" />
                    </>
                  ) : (
                    <>
                      More actions <ChevronDown size={14} aria-hidden="true" />
                    </>
                  )}
                </button>
              )}
            </div>

            {isLifecycleExpanded && (
              <div id={`${baseId}-pub-body`} style={{ display: 'grid', gap: 12 }}>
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

                {isDemoMode ? (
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
                ) : (
                  <p style={{ margin: 0, fontSize: 12.5, color: 'var(--admin-secondary-ink)', lineHeight: 1.5 }}>
                    Publication transitions (<code>PUBLISHED</code>, <code>UNPUBLISHED</code>,{' '}
                    <code>ARCHIVED</code>) and deletion are persisted directly on the backend and recorded
                    in the Security Audit Log. Publishing requires an <code>APPROVED</code> review status;
                    archiving is terminal.
                  </p>
                )}

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                    {canShowPublish && (
                      <button
                        type="button"
                        className="admin-btn admin-btn-sage"
                        disabled={
                          !isDemoMode && (isLiveMutating || displayReviewStatus !== 'APPROVED')
                        }
                        title={
                          !isDemoMode && displayReviewStatus !== 'APPROVED'
                            ? 'Approve the problem before publishing'
                            : undefined
                        }
                        onClick={() => handlePublicationAction('PUBLISH')}
                      >
                        Publish
                      </button>
                    )}
                    {canShowUnpublish && (
                      <button
                        type="button"
                        className="admin-btn admin-btn-amber"
                        disabled={!isDemoMode && isLiveMutating}
                        onClick={() => handlePublicationAction('UNPUBLISH')}
                      >
                        Unpublish
                      </button>
                    )}
                    {canShowArchive && (
                      <button
                        type="button"
                        className="admin-btn admin-btn-secondary"
                        disabled={!isDemoMode && isLiveMutating}
                        onClick={() => handlePublicationAction('ARCHIVE')}
                      >
                        Archive
                      </button>
                    )}
                    {displayPubStatus === 'ARCHIVED' && (
                      <span style={{ fontSize: 12.5, color: 'var(--admin-secondary-ink)' }}>
                        Archived problems are read-only and cannot be republished.
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="admin-btn admin-btn-danger"
                    disabled={!isDemoMode && isLiveMutating}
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
              </div>
            )}
          </section>
        </div>
      )}
    </AdminSlideDrawer>
  );
}
