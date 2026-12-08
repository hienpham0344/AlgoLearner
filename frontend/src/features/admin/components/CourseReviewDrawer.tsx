import { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  ListChecks,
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
  countLinkedProblemsInCourseContent,
  getModerationApiErrorMessage,
  mapUnpublishPolicyFromBackend,
  type BackendCoursePublicationAction,
  type BackendCourseReviewStatus,
} from '../api/adminModerationApi';
import { useAdminMockStore } from '../store/adminMockStore';
import type {
  AdminCourseItem,
  PublicationAction,
  PublicationStatus,
  ReviewDecision,
  UnpublishPolicy,
} from '../types/admin';
import { formatUtcToVn } from '../utils/adminFormatters';

export interface CourseReviewDrawerProps {
  course: AdminCourseItem | null;
  open: boolean;
  onClose: () => void;
  onDeleted?: (courseTitle: string) => void;
  isDemoMode?: boolean;
}

type PillTone = 'sage' | 'amber' | 'crimson' | 'neutral' | 'ink';
type CourseReviewChoice = 'approve-publish' | 'approve-draft' | 'request-changes' | 'reject';
const reviewChoices: ReadonlyArray<{ id: CourseReviewChoice; label: string; confirmLabel: string; decision: ReviewDecision; publish: boolean }> = [
  { id: 'approve-publish', label: 'Approve & Publish', confirmLabel: 'Approve & publish', decision: 'APPROVED', publish: true },
  { id: 'approve-draft', label: 'Approve (Keep Draft)', confirmLabel: 'Approve revision', decision: 'APPROVED', publish: false },
  { id: 'request-changes', label: 'Request Changes', confirmLabel: 'Request changes', decision: 'CHANGES_REQUESTED', publish: false },
  { id: 'reject', label: 'Reject', confirmLabel: 'Reject revision', decision: 'REJECTED', publish: false },
];

function getReviewTone(status: BackendCourseReviewStatus): PillTone {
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

function getReviewLabel(status: BackendCourseReviewStatus): string {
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

function formatUnpublishPolicy(policy: UnpublishPolicy): string {
  return policy === 'KEEP_ENROLLED_ACCESS'
    ? 'Keep Enrolled Access'
    : 'Hide For All';
}

export function CourseReviewDrawer({
  course,
  open,
  onClose,
  onDeleted,
  isDemoMode: isDemoModeProp,
}: CourseReviewDrawerProps) {
  const detectedDemoMode = useIsDemoMode();
  const isDemoMode = isDemoModeProp ?? detectedDemoMode;
  const queryClient = useQueryClient();
  const { reviewCourse, updateCoursePublication } = useAdminMockStore();
  const baseId = useId();

  const [reviewReason, setReviewReason] = useState('');
  const [selectedReviewChoice, setSelectedReviewChoice] = useState<CourseReviewChoice | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewFeedback, setReviewFeedback] = useState<string | null>(null);

  const [pubReason, setPubReason] = useState('');
  const [unpublishPolicy, setUnpublishPolicy] = useState<UnpublishPolicy | ''>('');
  const [pubError, setPubError] = useState<string | null>(null);
  const [pubFeedback, setPubFeedback] = useState<string | null>(null);
  const [lifecycleExpandedOverride, setLifecycleExpandedOverride] = useState<boolean | null>(null);

  const reviewReasonRef = useRef<HTMLTextAreaElement>(null);
  const pubReasonRef = useRef<HTMLTextAreaElement>(null);

  const detailQuery = useQuery({
    queryKey: adminModerationKeys.courseDetail(course?.id ?? ''),
    queryFn: () => adminModerationApi.getCourseDetail(course!.id),
    enabled: !isDemoMode && open && course !== null,
  });

  const pendingRevisionId =
    !isDemoMode && detailQuery.data?.openContribution?.status === 'PENDING_REVIEW'
      ? detailQuery.data.openContribution.revisionId
      : null;

  const revisionQuery = useQuery({
    queryKey: adminModerationKeys.courseRevision(pendingRevisionId ?? ''),
    queryFn: () => adminModerationApi.getCourseRevision(pendingRevisionId!),
    enabled: !isDemoMode && open && pendingRevisionId !== null,
  });

  const liveDetail = !isDemoMode ? detailQuery.data ?? null : null;
  const openContribution = liveDetail?.openContribution ?? null;
  const proposedContent = !isDemoMode ? revisionQuery.data?.content ?? null : null;
  const liveContent = proposedContent ?? liveDetail?.content ?? null;

  const displayTitle = liveDetail?.course.title ?? course?.title ?? 'Course Review';
  const displayAuthor = liveDetail?.course.authorName ?? course?.authorUsername ?? '';
  const displayPubStatus: PublicationStatus =
    liveDetail?.course.status ?? course?.publicationStatus ?? 'DRAFT';
  const displayEnrollmentCount = liveDetail
    ? liveDetail.enrollmentCount
    : (course?.enrolledCount ?? 0);
  const displayLessonCount = liveContent
    ? liveContent.lessons.length
    : (liveDetail?.course.lessonCount ?? course?.lessonCount ?? 0);
  const displayQuizCount = liveContent
    ? liveContent.quizzes.length
    : (liveDetail?.course.quizCount ?? 0);
  const displayLinkedProblemCount = liveContent
    ? countLinkedProblemsInCourseContent(liveContent)
    : (course?.linkedProblemCount ?? 0);
  const displayUnpublishPolicy: UnpublishPolicy | null = liveDetail
    ? mapUnpublishPolicyFromBackend(liveDetail.course.unpublishPolicy)
    : (course?.unpublishPolicy ?? null);
  const displayUpdatedAt = liveDetail?.course.updatedAt ?? course?.updatedAt ?? '';
  const displayReviewStatus: BackendCourseReviewStatus = isDemoMode
    ? (course?.reviewStatus ?? 'PENDING_REVIEW')
    : openContribution
      ? openContribution.status
      : course?.reviewStatus === 'PENDING_REVIEW' && detailQuery.isLoading
        ? 'PENDING_REVIEW'
        : displayPubStatus === 'PUBLISHED'
          ? 'APPROVED'
          : 'DRAFT';
  const displayRevisionNumber = openContribution?.revisionNo ?? course?.revisionNumber ?? 1;
  const hasPendingLiveContribution = !isDemoMode && openContribution?.status === 'PENDING_REVIEW';
  const isReviewLoading = !isDemoMode && detailQuery.isLoading;
  const isPendingReview = isDemoMode
    ? displayReviewStatus === 'PENDING_REVIEW'
    : hasPendingLiveContribution;

  useEffect(() => {
    setReviewReason('');
    setSelectedReviewChoice(null);
    setReviewError(null);
    setReviewFeedback(null);
    setPubReason('');
    setPubError(null);
    setPubFeedback(null);
    setLifecycleExpandedOverride(null);
  }, [course?.id, open]);

  useEffect(() => {
    setUnpublishPolicy(displayUnpublishPolicy ?? '');
  }, [course?.id, open, displayUnpublishPolicy]);

  const reviewMutation = useMutation({
    mutationFn: async (input: { decision: ReviewDecision; reason: string | null; publish: boolean }) => {
      if (!course) throw new Error('No course selected.');
      return adminModerationApi.reviewCourse(course.id, input);
    },
    onSuccess: (summary, variables) => {
      void queryClient.invalidateQueries({ queryKey: adminModerationKeys.all });
      setReviewError(null);
      setReviewReason('');
      setSelectedReviewChoice(null);
      const actionLabel =
        variables.decision === 'APPROVED'
          ? variables.publish
            ? 'Approved and published'
            : 'Approved (kept as Draft)'
          : variables.decision === 'CHANGES_REQUESTED'
            ? 'Changes requested'
            : 'Rejected';
      setReviewFeedback(
        `${actionLabel}. Revision #${summary.revisionNo} is now ${getReviewLabel(summary.status)} / ${getPublicationLabel(summary.publicationStatus)}.`,
      );
    },
    onError: (error: unknown) => {
      setReviewError(
        getModerationApiErrorMessage(error, 'Failed to submit course review decision.'),
      );
    },
  });

  const publicationMutation = useMutation({
    mutationFn: async (input: {
      action: BackendCoursePublicationAction;
      unpublishPolicy: UnpublishPolicy | null;
      reason: string | null;
    }) => {
      if (!course) throw new Error('No course selected.');
      return adminModerationApi.changeCoursePublication(course.id, input);
    },
    onSuccess: (updated, variables) => {
      void queryClient.invalidateQueries({ queryKey: adminModerationKeys.all });
      setPubError(null);
      setPubReason('');
      const mappedPolicy = mapUnpublishPolicyFromBackend(updated.unpublishPolicy);
      const policySuffix =
        variables.action === 'UNPUBLISH' && mappedPolicy
          ? ` (${formatUnpublishPolicy(mappedPolicy)})`
          : '';
      setPubFeedback(
        `Publication updated to ${getPublicationLabel(updated.status)}${policySuffix} and audited.`,
      );
    },
    onError: (error: unknown) => {
      setPubError(
        getModerationApiErrorMessage(error, 'Failed to update course publication status.'),
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!course) throw new Error('No course selected.');
      await adminModerationApi.deleteCourse(course.id);
      return displayTitle;
    },
    onSuccess: (deletedTitle) => {
      void queryClient.invalidateQueries({ queryKey: adminModerationKeys.all });
      setPubError(null);
      setPubReason('');
      onDeleted?.(deletedTitle);
      onClose();
    },
    onError: (error: unknown) => {
      setPubError(
        getModerationApiErrorMessage(error, 'Failed to delete course.'),
      );
    },
  });

  const isLiveMutating =
    reviewMutation.isPending || publicationMutation.isPending || deleteMutation.isPending;
  const selectedReviewOption = reviewChoices.find(option => option.id === selectedReviewChoice) ?? null;
  const trimmedReviewReason = reviewReason.trim();
  const reviewReasonRequired = isDemoMode || selectedReviewOption?.decision !== 'APPROVED';
  const canConfirmReview = Boolean(selectedReviewOption) && !isLiveMutating &&
    (!reviewReasonRequired || trimmedReviewReason.length > 0) &&
    (isDemoMode || trimmedReviewReason.length <= 1000);

  function handleReviewDecision(decision: ReviewDecision, publish: boolean) {
    if (!course || isLiveMutating) return;
    setReviewFeedback(null);
    const trimmed = reviewReason.trim();

    if (!isDemoMode) {
      if (!hasPendingLiveContribution) {
        setReviewError('No pending teacher contribution is open for review on this course.');
        return;
      }
      if (decision !== 'APPROVED' && !trimmed) {
        setReviewError('A reason is required for Request Changes or Reject.');
        reviewReasonRef.current?.focus();
        return;
      }
      if (trimmed.length > 1000) {
        setReviewError('Review reason must be 1,000 characters or fewer.');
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
      setReviewError('Review reason is required to record this editorial decision in the Security Audit Log.');
      reviewReasonRef.current?.focus();
      return;
    }

    const result = reviewCourse(course.id, {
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
    setSelectedReviewChoice(null);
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
    if (!course) return;
    setPubFeedback(null);
    const trimmed = pubReason.trim();

    if (!isDemoMode) {
      if (action === 'DELETE') {
        deleteMutation.mutate();
        return;
      }
      if (trimmed.length > 1000) {
        setPubError('Publication reason must be 1,000 characters or fewer.');
        pubReasonRef.current?.focus();
        return;
      }
      if (action === 'UNPUBLISH' && !unpublishPolicy) {
        setPubError(
          'Select an Unpublish Access Policy (ENROLLED_CONTINUE or LOCK_ALL) before unpublishing this course.',
        );
        return;
      }
      publicationMutation.mutate({
        action,
        unpublishPolicy: action === 'UNPUBLISH' && unpublishPolicy ? unpublishPolicy : null,
        reason: trimmed || null,
      });
      return;
    }

    if (action === 'DELETE' && course.enrolledCount > 0) {
      if (trimmed) {
        const blocked = updateCoursePublication(course.id, {
          action: 'DELETE',
          reason: trimmed,
        });
        setPubError(
          blocked.ok
            ? 'Unexpected delete result.'
            : `Delete conflict (409): ${blocked.error} (${course.enrolledCount} active enrollments — audit failure logged).`,
        );
      } else {
        setPubError(
          `Delete conflict (409): Cannot hard-delete "${course.title}" while ${course.enrolledCount} learners are enrolled. Use Unpublish or Archive instead.`,
        );
      }
      return;
    }

    if (!trimmed) {
      setPubError('Publication lifecycle reason is required for the Security Audit Log.');
      pubReasonRef.current?.focus();
      return;
    }

    if (action === 'UNPUBLISH' && course.enrolledCount > 0 && !unpublishPolicy) {
      setPubError('Select an Unpublish Policy for currently enrolled learners before unpublishing.');
      return;
    }

    const result = updateCoursePublication(course.id, {
      action,
      reason: trimmed,
      unpublishPolicy: action === 'UNPUBLISH' && unpublishPolicy ? unpublishPolicy : undefined,
    });

    if (!result.ok) {
      setPubError(result.error);
      return;
    }

    setPubError(null);
    setPubReason('');

    if (action === 'DELETE' && result.data === null) {
      onDeleted?.(course.title);
      onClose();
      return;
    }

    if (result.data) {
      const policySuffix =
        action === 'UNPUBLISH' && result.data.unpublishPolicy
          ? ` (${formatUnpublishPolicy(result.data.unpublishPolicy)})`
          : '';
      setPubFeedback(
        `Publication updated to ${getPublicationLabel(result.data.publicationStatus)}${policySuffix} and logged to Security Audit Log.`,
      );
    }
  }

  const canShowPublish = displayPubStatus === 'DRAFT' || displayPubStatus === 'UNPUBLISHED';
  const canShowUnpublish = displayPubStatus === 'PUBLISHED' || displayPubStatus === 'UNPUBLISHED';
  const canShowArchive = displayPubStatus !== 'ARCHIVED';
  const isLifecycleExpanded =
    !isPendingReview ||
    Boolean(pubError || pubFeedback) ||
    (lifecycleExpandedOverride ?? false);

  const showUnpublishPolicyFieldset =
    canShowUnpublish && (isDemoMode ? (course?.enrolledCount ?? 0) > 0 : true);

  return (
    <AdminSlideDrawer
      panelClassName="admin-content-reviews-drawer admin-course-review-drawer"
      backdropClassName="admin-course-review-backdrop"
      open={open && course !== null}
      onClose={onClose}
      width="xl"
      title={displayTitle}
      headerContent={course && (
        <div className="admin-course-review-identity">
          <div className="admin-course-review-topline">
            <span className="admin-course-review-label">Course review</span>
            <span className="admin-course-review-statuses">
              <span>Review <AdminStatusPill tone={getReviewTone(displayReviewStatus)} dot>{getReviewLabel(displayReviewStatus)}</AdminStatusPill></span>
              <span>Publication <AdminStatusPill tone={getPublicationTone(displayPubStatus)} dot>{getPublicationLabel(displayPubStatus)}</AdminStatusPill></span>
            </span>
          </div>
          <p className="admin-course-review-title">{displayTitle}</p>
          <div className="admin-course-review-byline">
            <span>{displayAuthor && (isDemoMode ? `@${displayAuthor}` : displayAuthor)}</span>
            <time dateTime={displayUpdatedAt || undefined} title="UTC+7 (Asia/Ho_Chi_Minh)">Updated {formatUtcToVn(displayUpdatedAt)}</time>
          </div>
          <dl className="admin-course-review-metrics">
            <div><dt>Revision</dt><dd>#{displayRevisionNumber}</dd></div>
            <div><dt>Lessons</dt><dd>{displayLessonCount}</dd></div>
            <div><dt>Linked problems</dt><dd>{displayLinkedProblemCount}</dd></div>
            <div><dt>Enrolled</dt><dd>{isReviewLoading ? '…' : displayEnrollmentCount.toLocaleString('en-US')}</dd></div>
            {!isDemoMode && <div><dt>Quizzes</dt><dd>{displayQuizCount}</dd></div>}
          </dl>
        </div>
      )}
      footer={isPendingReview && !isReviewLoading ? (
        <>
          <span className="admin-course-review-footer-summary" aria-live="polite">
            {selectedReviewOption
              ? selectedReviewOption.id === 'approve-draft' && displayPubStatus === 'PUBLISHED'
                ? 'Approve (Keep Published)'
                : selectedReviewOption.label
              : 'Select a review outcome'}
          </span>
          <button type="button" className="admin-btn admin-btn-secondary" onClick={onClose} disabled={isLiveMutating}>Cancel</button>
          <button
            type="button"
            className={`admin-btn admin-course-review-confirm${selectedReviewOption?.decision === 'REJECTED' ? ' admin-course-review-confirm--danger' : ''}`}
            disabled={!canConfirmReview}
            onClick={() => { if (selectedReviewOption) handleReviewDecision(selectedReviewOption.decision, selectedReviewOption.publish); }}
          >
            {reviewMutation.isPending ? 'Submitting…' : selectedReviewOption?.confirmLabel ?? 'Confirm decision'}
          </button>
        </>
      ) : undefined}
    >
      {course && (
        <div className="admin-mod-drawer-body">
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
                  'Failed to load live course details.',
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

          <section aria-labelledby={`${baseId}-summary-heading`} className="admin-mod-drawer-inspection">
            <h3 id={`${baseId}-summary-heading`} className="admin-mod-drawer-title">
              Course Summary
            </h3>
            <p className="admin-mod-drawer-copy">
              {isDemoMode
                ? course.summary
                : (liveContent?.description || liveDetail?.course.description || course.summary || 'No description provided.')}
            </p>

            {isDemoMode ? (
              <div className="admin-mod-drawer-subsection admin-course-review-revision">
                <h4 className="admin-mod-drawer-title">Revision Changes</h4>
                <p className="admin-mod-drawer-copy">{course.changeSummary}</p>
              </div>
            ) : (
              <>
                {openContribution && (
                  <div className="admin-mod-drawer-subsection admin-course-review-revision">
                    <h4 className="admin-mod-drawer-title">Revision Changes</h4>
                    {(openContribution.authorName !== displayAuthor || openContribution.submittedAt) && (
                      <p className="admin-mod-drawer-meta">
                        Submitted
                        {openContribution.authorName !== displayAuthor && ` by ${openContribution.authorName}`}
                        {openContribution.submittedAt && (
                          <>
                            {' on '}
                            <time dateTime={openContribution.submittedAt} title="UTC+7 (Asia/Ho_Chi_Minh)">
                              {formatUtcToVn(openContribution.submittedAt)}
                            </time>
                          </>
                        )}
                      </p>
                    )}
                    {openContribution.reason && (
                      <p className="admin-mod-drawer-copy">Review note: {openContribution.reason}</p>
                    )}
                  </div>
                )}

                <div className="admin-mod-drawer-subsection">
                  <h4 className="admin-mod-drawer-title">
                    <ListChecks size={14} aria-hidden="true" />
                    {proposedContent ? 'Proposed Lessons' : 'Current Lessons'}
                  </h4>
                  {revisionQuery.isLoading && (
                    <p className="admin-mod-drawer-meta">Loading proposed revision…</p>
                  )}
                  {detailQuery.isLoading ? (
                    <p className="admin-mod-drawer-meta">Loading lessons…</p>
                  ) : liveContent && liveContent.lessons.length > 0 ? (
                    <ol className="admin-mod-drawer-lessons">
                      {liveContent.lessons.map((lesson, idx) => (
                        <li key={lesson.id ?? `${lesson.title}-${idx}`}>
                          <strong>{lesson.title}</strong>
                          <span className="admin-mod-drawer-meta">
                            {' · '}
                            {lesson.blocks.length} block{lesson.blocks.length === 1 ? '' : 's'}
                            {lesson.estimatedMinutes ? ` · ${lesson.estimatedMinutes} min` : ''}
                            {lesson.preview ? ' · Free Preview' : ''}
                          </span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="admin-mod-drawer-meta">No lessons in this snapshot.</p>
                  )}
                </div>
              </>
            )}

            {isDemoMode && course.reviewReason && (
              <p className="admin-mod-drawer-meta">
                <strong>Latest review note:</strong> {course.reviewReason}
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
                <span>Checking pending revision status…</span>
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
                  Review actions are available after a teacher submits a revision for review.
                </span>
              </div>
            ) : (
              <>
                <fieldset className="admin-course-review-options" disabled={!isDemoMode && isLiveMutating}>
                  <legend>Choose an outcome</legend>
                  <div className="admin-course-review-options-grid">
                    {reviewChoices.map((option) => (
                      <label key={option.id} className={`admin-course-review-option${selectedReviewChoice === option.id ? ' is-selected' : ''}`}>
                        <input
                          type="radio"
                          name={`${baseId}-decision`}
                          value={option.id}
                          checked={selectedReviewChoice === option.id}
                          onChange={() => { setSelectedReviewChoice(option.id); setReviewError(null); }}
                        />
                        <span>{option.id === 'approve-draft' && displayPubStatus === 'PUBLISHED' ? 'Approve (Keep Published)' : option.label}</span>
                        <span className="admin-course-review-radio" aria-hidden="true" />
                      </label>
                    ))}
                  </div>
                </fieldset>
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
                    aria-required={reviewReasonRequired ? 'true' : undefined}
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
                {displayUnpublishPolicy && (
                  <p className="admin-mod-drawer-meta">
                    Current access policy: {formatUnpublishPolicy(displayUnpublishPolicy)}
                  </p>
                )}
                {showUnpublishPolicyFieldset && (
                  <fieldset
                    style={{
                      margin: 0,
                      padding: '12px 14px',
                      borderRadius: 8,
                      border: '1px solid #edddb5',
                      background: 'var(--admin-amber-surface)',
                      display: 'grid',
                      gap: 8,
                    }}
                  >
                    <legend
                      style={{
                        padding: '0 4px',
                        fontSize: 12,
                        fontWeight: 700,
                        color: 'var(--admin-amber)',
                      }}
                    >
                      {isDemoMode
                        ? `Unpublish Access Policy (Required · ${displayEnrollmentCount} Enrolled Learners)`
                        : `Unpublish Access Policy (Required for Unpublish · ${displayEnrollmentCount} Enrolled Learners)`}
                    </legend>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 8,
                        fontSize: 12.5,
                        color: 'var(--dash-ink)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="radio"
                        name={`${baseId}-unpublish-policy`}
                        value="KEEP_ENROLLED_ACCESS"
                        checked={unpublishPolicy === 'KEEP_ENROLLED_ACCESS'}
                        disabled={!isDemoMode && isLiveMutating}
                        onChange={() => {
                          setUnpublishPolicy('KEEP_ENROLLED_ACCESS');
                          setPubError(null);
                        }}
                        style={{ marginTop: 3 }}
                      />
                      <span>
                        <strong>Keep Enrolled Access</strong>{' '}
                        (<code>{isDemoMode ? 'KEEP_ENROLLED_ACCESS' : 'ENROLLED_CONTINUE'}</code>) — Hide
                        from public discovery while allowing existing learners to finish.
                      </span>
                    </label>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 8,
                        fontSize: 12.5,
                        color: 'var(--dash-ink)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="radio"
                        name={`${baseId}-unpublish-policy`}
                        value="HIDE_FOR_ALL"
                        checked={unpublishPolicy === 'HIDE_FOR_ALL'}
                        disabled={!isDemoMode && isLiveMutating}
                        onChange={() => {
                          setUnpublishPolicy('HIDE_FOR_ALL');
                          setPubError(null);
                        }}
                        style={{ marginTop: 3 }}
                      />
                      <span>
                        <strong>Hide For All</strong>{' '}
                        (<code>{isDemoMode ? 'HIDE_FOR_ALL' : 'LOCK_ALL'}</code>) — Immediately revoke
                        catalog and learner visibility (e.g., policy or copyright issue).
                      </span>
                    </label>
                  </fieldset>
                )}

                {displayEnrollmentCount > 0 && (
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
                      <strong>Hard delete blocked:</strong> This course has{' '}
                      <strong>{displayEnrollmentCount.toLocaleString('en-US')}</strong> enrolled learners.
                      Use <strong>Unpublish</strong> or <strong>Archive</strong> to preserve learner history.
                    </span>
                  </div>
                )}

                <div style={{ display: 'grid', gap: 6 }}>
                  <label htmlFor={`${baseId}-pub-reason`} className="admin-field-label">
                    {isDemoMode ? (
                      <>
                        Publication Action Reason (Audit Log) <span aria-hidden="true">*</span>
                      </>
                    ) : (
                      'Publication Action Reason (Audit Log · optional)'
                    )}
                  </label>
                  <textarea
                    ref={pubReasonRef}
                    id={`${baseId}-pub-reason`}
                    className="admin-input admin-reason-input"
                    rows={2}
                    disabled={!isDemoMode && isLiveMutating}
                    aria-required={isDemoMode ? 'true' : undefined}
                    aria-invalid={pubError ? true : undefined}
                    aria-describedby={pubError ? `${baseId}-pub-error` : undefined}
                    placeholder="Explain why publication state is changing (recorded in audit trail)..."
                    value={pubReason}
                    onChange={(event) => {
                      setPubReason(event.target.value);
                      if (pubError && event.target.value.trim()) setPubError(null);
                    }}
                  />
                </div>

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
                        disabled={!isDemoMode && isLiveMutating}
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
                        Archived courses are read-only and cannot be republished.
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
