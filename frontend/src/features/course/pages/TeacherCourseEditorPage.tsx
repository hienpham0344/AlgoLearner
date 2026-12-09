import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, Send } from 'lucide-react';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CourseContentEditor } from '../components/CourseContentEditor';
import { extractCourseError } from '../courseApi';
import { useSubmitForReviewMutation, useUpdateContributionMutation } from '../hooks/useCourseMutations';
import { useContributionDetailQuery } from '../hooks/useCourseQueries';
import type { CourseContent } from '../types';
import { formatPublicationLabel, formatReviewLabel, getCourseErrorMessage } from '../utils/courseFormatters';

export function TeacherCourseEditorPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const detailQuery = useContributionDetailQuery(courseId);
  const updateMutation = useUpdateContributionMutation(courseId ?? '');
  const submitMutation = useSubmitForReviewMutation(courseId ?? '');

  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (detailQuery.isLoading) {
    return (
      <WorkspaceLayout>
        <Card className="h-64 animate-pulse bg-slate-100 p-6 dark:bg-slate-800/50" aria-busy="true" />
      </WorkspaceLayout>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    const err = extractCourseError(detailQuery.error, 'Failed to load course contribution.');
    return (
      <WorkspaceLayout>
        <Card className="p-6 text-center space-y-3">
          <p className="text-sm text-red-600 dark:text-red-400">
            {getCourseErrorMessage(err.errorCode, err.message)}
          </p>
          <Link to="/teacher/courses" className="text-sm text-blue-600 hover:underline">
            Back to contributions
          </Link>
        </Card>
      </WorkspaceLayout>
    );
  }

  const { summary, content } = detailQuery.data;
  const isPendingReview = summary.status === 'PENDING_REVIEW';

  const handleSave = async (updatedContent: CourseContent) => {
    setFeedbackMsg(null);
    setErrorMsg(null);
    try {
      await updateMutation.mutateAsync(updatedContent);
      setFeedbackMsg('Revision saved successfully.');
    } catch (err) {
      const parsed = extractCourseError(err, 'Failed to save revision.');
      setErrorMsg(getCourseErrorMessage(parsed.errorCode, parsed.message));
    }
  };

  const handleSubmitReview = async () => {
    setFeedbackMsg(null);
    setErrorMsg(null);
    try {
      await submitMutation.mutateAsync();
      setFeedbackMsg('Submitted for admin review.');
    } catch (err) {
      const parsed = extractCourseError(err, 'Failed to submit for review.');
      setErrorMsg(getCourseErrorMessage(parsed.errorCode, parsed.message));
    }
  };

  return (
    <WorkspaceLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/teacher/courses"
            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to contributions
          </Link>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <span>{formatPublicationLabel(summary.publicationStatus)}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    summary.status === 'APPROVED'
                      ? 'bg-emerald-500'
                      : summary.status === 'REJECTED' || summary.status === 'CHANGES_REQUESTED'
                        ? 'bg-amber-500'
                        : summary.status === 'PENDING_REVIEW'
                          ? 'bg-sky-500'
                          : 'bg-slate-400'
                  }`}
                  aria-hidden="true"
                />
                {formatReviewLabel(summary.status)}
              </span>
            </div>
            {!isPendingReview && (
              <Button
                variant="primary"
                size="sm"
                onClick={handleSubmitReview}
                disabled={submitMutation.isPending}
              >
                <Send className="mr-1.5 h-3.5 w-3.5" />
                {submitMutation.isPending ? 'Submitting...' : 'Submit for review'}
              </Button>
            )}
          </div>
        </div>

        {summary.reason && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <strong>Reviewer feedback:</strong> {summary.reason}
          </div>
        )}

        {isPendingReview && (
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3.5 text-sm text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
            This revision is currently pending admin review and cannot be edited until reviewed.
          </div>
        )}

        {feedbackMsg && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{feedbackMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        <CourseContentEditor
          initialContent={content}
          readOnly={isPendingReview}
          saving={updateMutation.isPending}
          onSave={handleSave}
          saveLabel="Save revision"
        />
      </div>
    </WorkspaceLayout>
  );
}
