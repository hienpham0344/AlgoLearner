import type { ProblemReviewStatus } from '../../types';

export const problemReviewLabels: Record<ProblemReviewStatus, string> = {
  DRAFT: 'Draft',
  PENDING_REVIEW: 'Pending review',
  CHANGES_REQUESTED: 'Changes requested',
  REJECTED: 'Rejected',
  APPROVED: 'Approved',
};

const reviewTones: Record<ProblemReviewStatus, string> = {
  DRAFT: 'bg-slate-100 text-slate-800',
  PENDING_REVIEW: 'bg-amber-100 text-amber-900',
  CHANGES_REQUESTED: 'bg-orange-100 text-orange-900',
  REJECTED: 'bg-rose-100 text-rose-900',
  APPROVED: 'bg-emerald-100 text-emerald-900',
};

export function ProblemReviewBadge({ status }: { status: ProblemReviewStatus }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${reviewTones[status]}`}>
      {problemReviewLabels[status]}
    </span>
  );
}
