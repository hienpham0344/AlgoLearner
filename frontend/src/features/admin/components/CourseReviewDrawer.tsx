import { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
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
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewFeedback, setReviewFeedback] = useState<string | null>(null);

  const [pubReason, setPubReason] = useState('');
  const [unpublishPolicy, setUnpublishPolicy] = useState<UnpublishPolicy | ''>('');
  const [pubError, setPubError] = useState<string | null>(null);
  const [pubFeedback, setPubFeedback] = useState<string | null>(null);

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

  useEffect(() => {
    setReviewReason('');
    setReviewError(null);
    setReviewFeedback(null);
    setPubReason('');
    setPubError(null);
    setPubFeedback(null);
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

  function handleReviewDecision(decision: ReviewDecision, publish: boolean) {
    if (!course) return;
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

  const showUnpublishPolicyFieldset = isDemoMode
    ? (course?.enrolledCount ?? 0) > 0
    : displayPubStatus !== 'ARCHIVED';

  return (
    <AdminSlideDrawer
      open={open && course !== null}
      onClose={onClose}
      width="lg"
      eyebrow="COURSE MODERATION · FR-ADM-004"
      title={displayTitle}
      subtitle={
        course
          ? isDemoMode
            ? `/${course.slug} · Authored by @${displayAuthor}`
            : `Authored by ${displayAuthor}${liveDetail?.course.level ? ` · ${liveDetail.course.level}` : ''}${liveDetail?.course.topic ? ` · ${liveDetail.course.topic}` : ''}`
          : undefined
      }
      headerBadge={
        course ? (
          <AdminStatusPill tone="ink" mono>
            {isDemoMode || openContribution ? `Rev #${displayRevisionNumber}` : 'Live Course'}
          </AdminStatusPill>
        ) : undefined
      }
      footer={
        <button type="button" className="admin-btn admin-btn-secondary" onClick={onClose}>
          Close Drawer
        </button>
      }
    >
      {course && (
        <div style={{ display: 'grid', gap: 22 }}>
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

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <AdminStatusPill tone={getReviewTone(displayReviewStatus)} dot>
              Review: {getReviewLabel(displayReviewStatus)}
            </AdminStatusPill>
            <AdminStatusPill tone={getPublicationTone(displayPubStatus)} dot>
              Publication: {getPublicationLabel(displayPubStatus)}
            </AdminStatusPill>
            {displayUnpublishPolicy && (
              <AdminStatusPill tone="amber">
                Policy: {formatUnpublishPolicy(displayUnpublishPolicy)}
              </AdminStatusPill>
            )}
            {!isDemoMode && detailQuery.isLoading && (
              <AdminStatusPill tone="neutral" mono>
                Loading live details...
              </AdminStatusPill>
            )}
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
              Approving a course revision can keep it in <code>DRAFT</code> or publish immediately.
              Live visibility transitions (Publish, Unpublish, Archive, Delete) are audited separately below.
            </div>
          </aside>

          <dl className="admin-detail-grid">
            <div className="admin-detail-item">
              <dt>{isDemoMode ? 'Revision Number' : 'Open Contribution'}</dt>
              <dd style={{ fontFamily: 'var(--admin-mono)' }}>
                {isDemoMode
                  ? `Rev #${displayRevisionNumber}`
                  : openContribution
                    ? `Rev #${openContribution.revisionNo} (${getReviewLabel(openContribution.status)})`
                    : 'None'}
              </dd>
            </div>
            <div className="admin-detail-item">
              <dt>Author</dt>
              <dd>{isDemoMode ? `@${displayAuthor}` : displayAuthor || '—'}</dd>
            </div>
            <div className="admin-detail-item">
              <dt>Lessons / Content Links</dt>
              <dd>
                {displayLessonCount} lessons
                {!isDemoMode ? ` · ${displayQuizCount} quizzes` : ''}
                {' · '}
                {displayLinkedProblemCount} linked problems
              </dd>
            </div>
            <div className="admin-detail-item">
              <dt>Enrolled Learners</dt>
              <dd style={{ fontVariantNumeric: 'tabular-nums' }}>
                {!isDemoMode && detailQuery.isLoading
                  ? 'Loading...'
                  : displayEnrollmentCount.toLocaleString('en-US')}
              </dd>
            </div>
            <div className="admin-detail-item">
              <dt>Last Updated (UTC+7)</dt>
              <dd title={displayUpdatedAt} style={{ fontFamily: 'var(--admin-mono)', fontSize: 12 }}>
                {displayUpdatedAt ? formatUtcToVn(displayUpdatedAt) : '—'}
              </dd>
            </div>
            <div className="admin-detail-item">
              <dt>Course Identifier</dt>
              <dd style={{ fontFamily: 'var(--admin-mono)', fontSize: 12 }}>{course.id}</dd>
            </div>
          </dl>

          <section aria-labelledby={`${baseId}-summary-heading`} style={{ display: 'grid', gap: 10 }}>
            <h3 id={`${baseId}-summary-heading`} className="admin-card-title" style={{ fontSize: 15 }}>
              Editorial Summary &amp; {isDemoMode ? 'Revision Notes' : 'Course Content Outline'}
            </h3>
            <div
              style={{
                display: 'grid',
                gap: 10,
                padding: '14px 16px',
                borderRadius: 9,
                border: '1px solid var(--dash-line)',
                background: 'var(--admin-paper)',
              }}
            >
              <div>
                <p className="admin-eyebrow" style={{ marginBottom: 4 }}>Course Summary</p>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--dash-ink)' }}>
                  {isDemoMode
                    ? course.summary
                    : (liveContent?.description || liveDetail?.course.description || course.summary || 'No description provided.')}
                </p>
              </div>

              {isDemoMode ? (
                <div style={{ borderTop: '1px solid var(--dash-line)', paddingTop: 10 }}>
                  <p className="admin-eyebrow" style={{ marginBottom: 4 }}>
                    Revision #{course.revisionNumber} Change Summary
                  </p>
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--dash-ink)' }}>
                    {course.changeSummary}
                  </p>
                </div>
              ) : (
                <>
                  {openContribution && (
                    <div style={{ borderTop: '1px solid var(--dash-line)', paddingTop: 10 }}>
                      <p className="admin-eyebrow" style={{ marginBottom: 4 }}>
                        Open Contribution · Revision #{openContribution.revisionNo}
                      </p>
                      <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: 'var(--dash-ink)' }}>
                        Submitted by <strong>{openContribution.authorName}</strong>
                        {openContribution.submittedAt
                          ? ` on ${formatUtcToVn(openContribution.submittedAt)}`
                          : ''}
                        {' · '}Status: <strong>{getReviewLabel(openContribution.status)}</strong>
                      </p>
                      {openContribution.reason && (
                        <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--admin-secondary-ink)' }}>
                          Review note: {openContribution.reason}
                        </p>
                      )}
                    </div>
                  )}

                  <div style={{ borderTop: '1px solid var(--dash-line)', paddingTop: 10, display: 'grid', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <p className="admin-eyebrow" style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <ListChecks size={13} aria-hidden="true" />
                        {proposedContent
                          ? `Proposed Revision Lessons (${proposedContent.lessons.length})`
                          : `Current Course Lessons (${liveContent?.lessons.length ?? 0})`}
                      </p>
                      {revisionQuery.isLoading && (
                        <span style={{ fontSize: 11.5, color: 'var(--admin-secondary-ink)' }}>
                          Loading proposed revision...
                        </span>
                      )}
                    </div>
                    {detailQuery.isLoading ? (
                      <p style={{ margin: 0, fontSize: 12.5, color: 'var(--admin-secondary-ink)' }}>
                        Loading lessons from backend...
                      </p>
                    ) : liveContent && liveContent.lessons.length > 0 ? (
                      <ol
                        style={{
                          margin: 0,
                          paddingLeft: 18,
                          display: 'grid',
                          gap: 6,
                          fontSize: 12.5,
                          color: 'var(--dash-ink)',
                        }}
                      >
                        {liveContent.lessons.map((lesson, idx) => (
                          <li key={lesson.id ?? `${lesson.title}-${idx}`} style={{ lineHeight: 1.45 }}>
                            <span style={{ fontWeight: 600 }}>{lesson.title}</span>
                            <span style={{ color: 'var(--admin-secondary-ink)', marginLeft: 8, fontSize: 11.5 }}>
                              {lesson.blocks.length} block{lesson.blocks.length === 1 ? '' : 's'}
                              {lesson.estimatedMinutes ? ` · ${lesson.estimatedMinutes} min` : ''}
                              {lesson.preview ? ' · Free Preview' : ''}
                            </span>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p style={{ margin: 0, fontSize: 12.5, color: 'var(--admin-secondary-ink)' }}>
                        No lessons found in this course snapshot yet.
                      </p>
                    )}
                  </div>
                </>
              )}

              {isDemoMode && course.reviewReason && (
                <div style={{ borderTop: '1px solid var(--dash-line)', paddingTop: 10 }}>
                  <p className="admin-eyebrow" style={{ marginBottom: 4 }}>Latest Recorded Review Note</p>
                  <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: 'var(--admin-secondary-ink)' }}>
                    {course.reviewReason}
                  </p>
                </div>
              )}
            </div>
          </section>

          <section
            aria-labelledby={`${baseId}-review-heading`}
            className="admin-card"
            style={{ display: 'grid', gap: 12, padding: 16 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <BookOpenCheck size={16} aria-hidden="true" style={{ color: 'var(--admin-sage)' }} />
              <h3 id={`${baseId}-review-heading`} className="admin-card-title" style={{ fontSize: 15 }}>
                Editorial Review Decision
              </h3>
            </div>

            {!isDemoMode && !detailQuery.isLoading && !hasPendingLiveContribution && (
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
                  No pending contribution revision is awaiting editorial review. Review decisions become
                  available when a teacher submits a revision in <code>PENDING_REVIEW</code> status.
                </span>
              </div>
            )}

            <div style={{ display: 'grid', gap: 6 }}>
              <label htmlFor={`${baseId}-review-reason`} className="admin-field-label">
                {isDemoMode ? (
                  <>
                    Review Reason (Audit Log) <span aria-hidden="true">*</span>
                  </>
                ) : (
                  'Review Reason (Required for Request Changes / Reject; optional for Approve)'
                )}
              </label>
              <textarea
                ref={reviewReasonRef}
                id={`${baseId}-review-reason`}
                className="admin-input admin-reason-input"
                rows={3}
                disabled={!isDemoMode && (!hasPendingLiveContribution || isLiveMutating)}
                aria-required={isDemoMode ? 'true' : undefined}
                aria-invalid={reviewError ? true : undefined}
                aria-describedby={reviewError ? `${baseId}-review-error` : undefined}
                placeholder="Document rubric checks, requested edits, or approval rationale..."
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
                disabled={!isDemoMode && (!hasPendingLiveContribution || isLiveMutating)}
                onClick={() => handleReviewDecision('REJECTED', false)}
              >
                Reject
              </button>
              <button
                type="button"
                className="admin-btn admin-btn-amber"
                disabled={!isDemoMode && (!hasPendingLiveContribution || isLiveMutating)}
                onClick={() => handleReviewDecision('CHANGES_REQUESTED', false)}
              >
                Request Changes
              </button>
              <button
                type="button"
                className="admin-btn admin-btn-secondary"
                disabled={!isDemoMode && (!hasPendingLiveContribution || isLiveMutating)}
                onClick={() => handleReviewDecision('APPROVED', false)}
              >
                Approve (Keep Draft)
              </button>
              <button
                type="button"
                className="admin-btn admin-btn-sage"
                disabled={!isDemoMode && (!hasPendingLiveContribution || isLiveMutating)}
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
              <AdminStatusPill tone={getPublicationTone(displayPubStatus)}>
                Current: {getPublicationLabel(displayPubStatus)}
              </AdminStatusPill>
            </div>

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

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                className="admin-btn admin-btn-sage"
                disabled={
                  !isDemoMode &&
                  (isLiveMutating || displayPubStatus === 'PUBLISHED' || displayPubStatus === 'ARCHIVED')
                }
                onClick={() => handlePublicationAction('PUBLISH')}
              >
                Publish
              </button>
              <button
                type="button"
                className="admin-btn admin-btn-amber"
                disabled={
                  !isDemoMode &&
                  (isLiveMutating ||
                    (displayPubStatus !== 'PUBLISHED' && displayPubStatus !== 'UNPUBLISHED'))
                }
                onClick={() => handlePublicationAction('UNPUBLISH')}
              >
                Unpublish
              </button>
              <button
                type="button"
                className="admin-btn admin-btn-secondary"
                disabled={!isDemoMode && (isLiveMutating || displayPubStatus === 'ARCHIVED')}
                onClick={() => handlePublicationAction('ARCHIVE')}
              >
                Archive
              </button>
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
          </section>
        </div>
      )}
    </AdminSlideDrawer>
  );
}
