import { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, BookOpenCheck, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import {
  AdminSlideDrawer,
  AdminStatusPill,
} from './AdminEditorialPrimitives';
import { useAdminMockStore } from '../store/adminMockStore';
import type {
  AdminCourseItem,
  PublicationAction,
  PublicationStatus,
  ReviewDecision,
  ReviewStatus,
  UnpublishPolicy,
} from '../types/admin';
import { formatUtcToVn } from '../utils/adminFormatters';

export interface CourseReviewDrawerProps {
  course: AdminCourseItem | null;
  open: boolean;
  onClose: () => void;
  onDeleted?: (courseTitle: string) => void;
}

type PillTone = 'sage' | 'amber' | 'crimson' | 'neutral' | 'ink';

function getReviewTone(status: ReviewStatus): PillTone {
  switch (status) {
    case 'APPROVED':
      return 'sage';
    case 'PENDING_REVIEW':
      return 'amber';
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
}: CourseReviewDrawerProps) {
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

  useEffect(() => {
    setReviewReason('');
    setReviewError(null);
    setReviewFeedback(null);
    setPubReason('');
    setPubError(null);
    setPubFeedback(null);
  }, [course?.id, open]);

  useEffect(() => {
    setUnpublishPolicy(course?.unpublishPolicy ?? '');
  }, [course?.id, course?.unpublishPolicy]);

  function handleReviewDecision(decision: ReviewDecision, publish: boolean) {
    if (!course) return;
    setReviewFeedback(null);
    const trimmed = reviewReason.trim();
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

  return (
    <AdminSlideDrawer
      open={open && course !== null}
      onClose={onClose}
      width="lg"
      eyebrow="COURSE MODERATION · FR-ADM-004"
      title={course?.title ?? 'Course Review'}
      subtitle={
        course
          ? `/${course.slug} · Authored by @${course.authorUsername}`
          : undefined
      }
      headerBadge={
        course ? (
          <AdminStatusPill tone="ink" mono>
            Rev #{course.revisionNumber}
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
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <AdminStatusPill tone={getReviewTone(course.reviewStatus)} dot>
              Review: {getReviewLabel(course.reviewStatus)}
            </AdminStatusPill>
            <AdminStatusPill tone={getPublicationTone(course.publicationStatus)} dot>
              Publication: {getPublicationLabel(course.publicationStatus)}
            </AdminStatusPill>
            {course.unpublishPolicy && (
              <AdminStatusPill tone="amber">
                Policy: {formatUnpublishPolicy(course.unpublishPolicy)}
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
              <dt>Revision Number</dt>
              <dd style={{ fontFamily: 'var(--admin-mono)' }}>Rev #{course.revisionNumber}</dd>
            </div>
            <div className="admin-detail-item">
              <dt>Author</dt>
              <dd>@{course.authorUsername}</dd>
            </div>
            <div className="admin-detail-item">
              <dt>Lessons / Linked Problems</dt>
              <dd>
                {course.lessonCount} lessons · {course.linkedProblemCount} linked problems
              </dd>
            </div>
            <div className="admin-detail-item">
              <dt>Enrolled Learners</dt>
              <dd style={{ fontVariantNumeric: 'tabular-nums' }}>
                {course.enrolledCount.toLocaleString('en-US')}
              </dd>
            </div>
            <div className="admin-detail-item">
              <dt>Last Updated (UTC+7)</dt>
              <dd title={course.updatedAt} style={{ fontFamily: 'var(--admin-mono)', fontSize: 12 }}>
                {formatUtcToVn(course.updatedAt)}
              </dd>
            </div>
            <div className="admin-detail-item">
              <dt>Course Identifier</dt>
              <dd style={{ fontFamily: 'var(--admin-mono)', fontSize: 12 }}>{course.id}</dd>
            </div>
          </dl>

          <section aria-labelledby={`${baseId}-summary-heading`} style={{ display: 'grid', gap: 10 }}>
            <h3 id={`${baseId}-summary-heading`} className="admin-card-title" style={{ fontSize: 15 }}>
              Editorial Summary & Revision Notes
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
                  {course.summary}
                </p>
              </div>
              <div style={{ borderTop: '1px solid var(--dash-line)', paddingTop: 10 }}>
                <p className="admin-eyebrow" style={{ marginBottom: 4 }}>
                  Revision #{course.revisionNumber} Change Summary
                </p>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--dash-ink)' }}>
                  {course.changeSummary}
                </p>
              </div>
              {course.reviewReason && (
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
              <AdminStatusPill tone={getPublicationTone(course.publicationStatus)}>
                Current: {getPublicationLabel(course.publicationStatus)}
              </AdminStatusPill>
            </div>

            {course.enrolledCount > 0 && (
              <>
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
                    Unpublish Access Policy (Required · {course.enrolledCount} Enrolled Learners)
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
                      onChange={() => {
                        setUnpublishPolicy('KEEP_ENROLLED_ACCESS');
                        setPubError(null);
                      }}
                      style={{ marginTop: 3 }}
                    />
                    <span>
                      <strong>Keep Enrolled Access</strong> (<code>KEEP_ENROLLED_ACCESS</code>) — Hide from
                      public discovery while allowing existing learners to finish.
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
                      onChange={() => {
                        setUnpublishPolicy('HIDE_FOR_ALL');
                        setPubError(null);
                      }}
                      style={{ marginTop: 3 }}
                    />
                    <span>
                      <strong>Hide For All</strong> (<code>HIDE_FOR_ALL</code>) — Immediately revoke catalog
                      and learner visibility (e.g., policy or copyright issue).
                    </span>
                  </label>
                </fieldset>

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
                    <strong>{course.enrolledCount}</strong> enrolled learners. Use{' '}
                    <strong>Unpublish</strong> or <strong>Archive</strong> to preserve learner history.
                  </span>
                </div>
              </>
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
