import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, RefreshCw } from 'lucide-react';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { Badge } from '../components/CourseBadge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { extractCourseError } from '../courseApi';
import { useReviewCourseMutation } from '../hooks/useCourseMutations';
import { useAdminReviewDetailQuery } from '../hooks/useCourseQueries';
import type { ReviewDecision } from '../types';
import { formatPublicationLabel, formatReviewLabel, getCourseErrorMessage } from '../utils/courseFormatters';

export function AdminReviewDetailPage() {
  const { revisionId } = useParams<{ revisionId: string }>();
  const navigate = useNavigate();
  const detailQuery = useAdminReviewDetailQuery(revisionId);
  const courseId = detailQuery.data?.summary.courseId ?? '';
  const reviewMutation = useReviewCourseMutation(courseId);

  const [reason, setReason] = useState('');
  const [publishOnApprove, setPublishOnApprove] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (detailQuery.isLoading) {
    return (
      <WorkspaceLayout>
        <Card className="h-64 animate-pulse bg-slate-100 p-6 dark:bg-slate-800/50" aria-busy="true" />
      </WorkspaceLayout>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    const err = extractCourseError(detailQuery.error, 'Failed to load revision detail.');
    return (
      <WorkspaceLayout>
        <Card className="p-6 text-center space-y-3">
          <p className="text-sm text-red-600 dark:text-red-400">
            {getCourseErrorMessage(err.errorCode, err.message)}
          </p>
          <Button variant="secondary" size="sm" onClick={() => detailQuery.refetch()}>
            <RefreshCw className="mr-1.5 h-4 w-4" /> Retry
          </Button>
        </Card>
      </WorkspaceLayout>
    );
  }

  const { summary, content } = detailQuery.data;

  const handleDecision = async (decision: ReviewDecision) => {
    setErrorMsg(null);
    if (decision !== 'APPROVE' && !reason.trim()) {
      setErrorMsg('A reason is required when requesting changes or rejecting.');
      return;
    }
    try {
      await reviewMutation.mutateAsync({
        decision,
        reason: reason.trim() || undefined,
        publish: decision === 'APPROVE' ? publishOnApprove : undefined,
      });
      navigate('/admin/courses');
    } catch (err) {
      const parsed = extractCourseError(err, 'Failed to submit review decision.');
      setErrorMsg(getCourseErrorMessage(parsed.errorCode, parsed.message));
    }
  };

  return (
    <WorkspaceLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/admin/courses"
            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Admin Courses
          </Link>
          <div className="flex gap-2">
            <Badge variant="primary">{formatPublicationLabel(summary.publicationStatus)}</Badge>
            <Badge variant="default">{formatReviewLabel(summary.status)}</Badge>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        <Card className="p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Proposed Content Preview
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">{content.description}</p>
          <div className="text-xs text-slate-600 dark:text-slate-300">
            {content.lessons.length} lessons · {content.quizzes.length} quizzes
          </div>
          <div className="space-y-3">
            {content.lessons.map((l, idx) => (
              <div key={l.id ?? idx} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="font-medium text-sm text-slate-900 dark:text-slate-100">
                  {idx + 1}. {l.title} {l.preview ? '(Preview)' : ''}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {l.blocks.length} content blocks
                </div>
              </div>
            ))}
          </div>
        </Card>

        {summary.status === 'PENDING_REVIEW' && (
          <Card className="p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Review Decision
            </h2>
            <div>
              <label
                htmlFor="review-decision-reason"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Reason / Feedback (required for Request Changes or Reject)
              </label>
              <textarea
                id="review-decision-reason"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={publishOnApprove}
                onChange={(e) => setPublishOnApprove(e.target.checked)}
              />
              Publish course upon approval
            </label>
            <div className="flex flex-wrap gap-3">
              <Button
                variant="primary"
                onClick={() => handleDecision('APPROVE')}
                disabled={reviewMutation.isPending}
              >
                <CheckCircle2 className="mr-1.5 h-4 w-4" /> Approve
              </Button>
              <Button
                variant="secondary"
                onClick={() => handleDecision('CHANGES_REQUESTED')}
                disabled={reviewMutation.isPending}
              >
                Request changes
              </Button>
              <Button
                variant="danger"
                onClick={() => handleDecision('REJECT')}
                disabled={reviewMutation.isPending}
              >
                Reject
              </Button>
            </div>
          </Card>
        )}
      </div>
    </WorkspaceLayout>
  );
}
