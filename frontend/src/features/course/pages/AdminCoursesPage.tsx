import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Archive, Globe, Lock, RefreshCw, Search, Trash2 } from 'lucide-react';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { AdminPageHeader } from '@/features/admin/components/AdminEditorialPrimitives';
import { Badge } from '../components/CourseBadge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FilterSelect } from '@/components/ui/FilterSelect';
import { extractCourseError } from '../courseApi';
import {
  useChangePublicationMutation,
  useDeleteCourseMutation,
} from '../hooks/useCourseMutations';
import { useAdminCoursesQuery, useAdminReviewQueueQuery } from '../hooks/useCourseQueries';
import type {
  CourseSummary,
  PublicationAction,
  PublicationStatus,
  ReviewStatus,
  UnpublishPolicy,
} from '../types';
import {
  formatPublicationLabel,
  formatReviewLabel,
  formatUtcToVn,
  getCourseErrorMessage,
} from '../utils/courseFormatters';

export function AdminCoursesPage() {
  const [tab, setTab] = useState<'reviews' | 'courses'>('reviews');
  const [reviewStatus, setReviewStatus] = useState<ReviewStatus | ''>('PENDING_REVIEW');
  const [courseStatus, setCourseStatus] = useState<PublicationStatus | ''>('');
  const [courseSearch, setCourseSearch] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const [unpublishTarget, setUnpublishTarget] = useState<CourseSummary | null>(null);
  const [unpublishPolicy, setUnpublishPolicy] = useState<UnpublishPolicy>('ENROLLED_CONTINUE');
  const [unpublishReason, setUnpublishReason] = useState('');

  const reviewsQuery = useAdminReviewQueueQuery(reviewStatus, 0, 20);
  const coursesQuery = useAdminCoursesQuery({ status: courseStatus, q: courseSearch, page: 0, size: 20 });
  const deleteMutation = useDeleteCourseMutation();

  const handleDelete = async (courseId: string) => {
    setActionError(null);
    try {
      await deleteMutation.mutateAsync(courseId);
    } catch (err) {
      const parsed = extractCourseError(err, 'Failed to delete course.');
      setActionError(getCourseErrorMessage(parsed.errorCode, parsed.message));
    }
  };

  return (
    <WorkspaceLayout>
      <div className="space-y-6">
        <AdminPageHeader
          title="Public Courses"
          subtitle="Review submitted course revisions and manage public course publication status."
        />
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 pb-2">
          <div className="flex items-center gap-3" role="tablist" aria-label="Admin course views">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'reviews'}
              onClick={() => setTab('reviews')}
              className={`rounded-xl border-b-2 px-4 py-2 text-sm font-medium backdrop-blur-md transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                tab === 'reviews'
                  ? 'border-slate-900 bg-white/70 text-slate-900 shadow-sm ring-1 ring-white/80 -translate-y-0.5'
                  : 'border-transparent bg-white/30 text-slate-600 hover:bg-white/50 hover:text-slate-900 hover:-translate-y-0.5'
              }`}
            >
              Review Queue
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'courses'}
              onClick={() => setTab('courses')}
              className={`rounded-xl border-b-2 px-4 py-2 text-sm font-medium backdrop-blur-md transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                tab === 'courses'
                  ? 'border-slate-900 bg-white/70 text-slate-900 shadow-sm ring-1 ring-white/80 -translate-y-0.5'
                  : 'border-transparent bg-white/30 text-slate-600 hover:bg-white/50 hover:text-slate-900 hover:-translate-y-0.5'
              }`}
            >
              All Courses
            </button>
          </div>
        </div>

        {actionError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{actionError}</span>
          </div>
        )}

        {tab === 'reviews' ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="max-w-xs">
                <FilterSelect
                  label="Filter review queue by status"
                  value={reviewStatus}
                  options={[
                    { value: 'PENDING_REVIEW', label: 'Pending review' },
                    { value: 'CHANGES_REQUESTED', label: 'Changes requested' },
                    { value: 'APPROVED', label: 'Approved' },
                    { value: 'REJECTED', label: 'Rejected' },
                    { value: '', label: 'All statuses' },
                  ]}
                  onValueChange={(val) => setReviewStatus(val as ReviewStatus | '')}
                  className="w-full"
                  tone="light"
                />
              </div>
            </div>

            {reviewsQuery.isLoading ? (
              <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" aria-busy="true" />
            ) : reviewsQuery.isError ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm space-y-3">
                <p className="text-sm text-red-600">
                  {extractCourseError(reviewsQuery.error, 'Failed to load review queue.').message}
                </p>
                <Button variant="secondary" size="sm" onClick={() => reviewsQuery.refetch()}>
                  <RefreshCw className="mr-1.5 h-4 w-4" /> Retry
                </Button>
              </div>
            ) : !reviewsQuery.data || reviewsQuery.data.items.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
                No revisions in this review queue.
              </div>
            ) : (
              <div className="space-y-3">
                {reviewsQuery.data.items.map((rev) => (
                  <Card key={rev.revisionId} className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {rev.title}
                        </span>
                        <Badge variant="default">Rev #{rev.revisionNo}</Badge>
                        <Badge variant="primary">{formatReviewLabel(rev.status)}</Badge>
                        <Badge variant="default">{formatPublicationLabel(rev.publicationStatus)}</Badge>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Author: {rev.authorName || rev.authorId} · Submitted: {formatUtcToVn(rev.submittedAt)}
                      </p>
                    </div>
                    <Link
                      to={`/admin/courses/reviews/${rev.revisionId}`}
                      className="inline-flex shrink-0 items-center justify-center rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                    >
                      Inspect & review
                    </Link>
                  </Card>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="relative md:col-span-2">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    type="search"
                    value={courseSearch}
                    onChange={(e) => setCourseSearch(e.target.value)}
                    placeholder="Search courses..."
                    aria-label="Search courses"
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <FilterSelect
                    label="Filter by publication status"
                    value={courseStatus}
                    options={[
                      { value: '', label: 'All statuses' },
                      { value: 'DRAFT', label: 'Draft' },
                      { value: 'PUBLISHED', label: 'Published' },
                      { value: 'UNPUBLISHED', label: 'Unpublished' },
                      { value: 'ARCHIVED', label: 'Archived' },
                    ]}
                    onValueChange={(val) => setCourseStatus(val as PublicationStatus | '')}
                    className="w-full"
                    tone="light"
                  />
                </div>
              </div>
            </div>

            {unpublishTarget && (
              <Card className="p-5 border-amber-300 dark:border-amber-800 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Unpublish &ldquo;{unpublishTarget.title}&rdquo;
                </h3>
                <div className="space-y-2 text-xs">
                  <label className="flex items-start gap-2">
                    <input
                      type="radio"
                      name="unpublishPolicy"
                      checked={unpublishPolicy === 'ENROLLED_CONTINUE'}
                      onChange={() => setUnpublishPolicy('ENROLLED_CONTINUE')}
                    />
                    <span>
                      <strong>ENROLLED_CONTINUE:</strong> Hide from catalog and block new enrollments, but allow already-enrolled learners to continue.
                    </span>
                  </label>
                  <label className="flex items-start gap-2">
                    <input
                      type="radio"
                      name="unpublishPolicy"
                      checked={unpublishPolicy === 'LOCK_ALL'}
                      onChange={() => setUnpublishPolicy('LOCK_ALL')}
                    />
                    <span>
                      <strong>LOCK_ALL:</strong> Hide from catalog and lock content for all learners while preserving progress and history.
                    </span>
                  </label>
                </div>
                <input
                  type="text"
                  aria-label="Unpublish reason"
                  placeholder="Reason (optional)"
                  value={unpublishReason}
                  onChange={(e) => setUnpublishReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <UnpublishConfirmActions
                  courseId={unpublishTarget.id}
                  policy={unpublishPolicy}
                  reason={unpublishReason}
                  onDone={() => {
                    setUnpublishTarget(null);
                    setUnpublishReason('');
                  }}
                  onError={setActionError}
                />
              </Card>
            )}

            {coursesQuery.isLoading ? (
              <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" aria-busy="true" />
            ) : coursesQuery.isError ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm space-y-3">
                <p className="text-sm text-red-600">
                  {extractCourseError(coursesQuery.error, 'Failed to load courses.').message}
                </p>
                <Button variant="secondary" size="sm" onClick={() => coursesQuery.refetch()}>
                  <RefreshCw className="mr-1.5 h-4 w-4" /> Retry
                </Button>
              </div>
            ) : !coursesQuery.data || coursesQuery.data.items.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
                No courses found.
              </div>
            ) : (
              <div className="space-y-3">
                {coursesQuery.data.items.map((course) => (
                  <AdminCourseRow
                    key={course.id}
                    course={course}
                    onRequestUnpublish={() => setUnpublishTarget(course)}
                    onDelete={() => handleDelete(course.id)}
                    onError={setActionError}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}

function UnpublishConfirmActions({
  courseId,
  policy,
  reason,
  onDone,
  onError,
}: {
  courseId: string;
  policy: UnpublishPolicy;
  reason: string;
  onDone: () => void;
  onError: (msg: string) => void;
}) {
  const pubMutation = useChangePublicationMutation(courseId);
  const handleConfirm = async () => {
    try {
      await pubMutation.mutateAsync({
        action: 'UNPUBLISH',
        unpublishPolicy: policy,
        reason: reason.trim() || undefined,
      });
      onDone();
    } catch (err) {
      const parsed = extractCourseError(err, 'Failed to unpublish course.');
      onError(getCourseErrorMessage(parsed.errorCode, parsed.message));
    }
  };
  return (
    <div className="flex justify-end gap-2">
      <Button variant="ghost" size="sm" onClick={onDone}>
        Cancel
      </Button>
      <Button variant="primary" size="sm" onClick={handleConfirm} disabled={pubMutation.isPending}>
        {pubMutation.isPending ? 'Unpublishing...' : 'Confirm unpublish'}
      </Button>
    </div>
  );
}

function AdminCourseRow({
  course,
  onRequestUnpublish,
  onDelete,
  onError,
}: {
  course: CourseSummary;
  onRequestUnpublish: () => void;
  onDelete: () => void;
  onError: (msg: string) => void;
}) {
  const pubMutation = useChangePublicationMutation(course.id);

  const handleAction = async (action: PublicationAction) => {
    try {
      await pubMutation.mutateAsync({ action });
    } catch (err) {
      const parsed = extractCourseError(err, `Failed to ${action.toLowerCase()} course.`);
      onError(getCourseErrorMessage(parsed.errorCode, parsed.message));
    }
  };

  return (
    <Card className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-900 dark:text-slate-100">{course.title}</span>
          <Badge variant={course.status === 'PUBLISHED' ? 'success' : 'default'}>
            {formatPublicationLabel(course.status)}
          </Badge>
          {course.unpublishPolicy && course.status === 'UNPUBLISHED' && (
            <Badge variant="warning">{course.unpublishPolicy}</Badge>
          )}
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {course.lessonCount} lessons · {course.quizCount} quizzes · Updated: {formatUtcToVn(course.updatedAt)}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {course.status !== 'PUBLISHED' && course.status !== 'ARCHIVED' && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => handleAction('PUBLISH')}
            disabled={pubMutation.isPending}
          >
            <Globe className="mr-1 h-3.5 w-3.5" /> Publish
          </Button>
        )}
        {course.status === 'PUBLISHED' && (
          <Button variant="secondary" size="sm" onClick={onRequestUnpublish}>
            <Lock className="mr-1 h-3.5 w-3.5" /> Unpublish
          </Button>
        )}
        {course.status !== 'ARCHIVED' && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => handleAction('ARCHIVE')}
            disabled={pubMutation.isPending}
          >
            <Archive className="mr-1 h-3.5 w-3.5" /> Archive
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={onDelete} aria-label={`Delete ${course.title}`}>
          <Trash2 className="h-4 w-4 text-red-500" />
        </Button>
      </div>
    </Card>
  );
}
