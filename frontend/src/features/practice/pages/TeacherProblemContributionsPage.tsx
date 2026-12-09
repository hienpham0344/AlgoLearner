import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, FileText, Plus, Search } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { classifyPracticeError, practiceKeys, teacherProblemApi } from '../api/practiceApi';
import { ProblemReviewBadge, problemReviewLabels } from '../components/proposals/ProblemReviewBadge';
import type { ProblemReviewStatus } from '../types';
import { formatVietnamDateTime } from '../utils/practiceFormatters';
import '../styles/practice.css';

const PAGE_SIZE = 20;
const filters: ('ALL' | ProblemReviewStatus)[] = [
  'ALL', 'DRAFT', 'PENDING_REVIEW', 'CHANGES_REQUESTED', 'REJECTED', 'APPROVED',
];
const editLabels: Record<ProblemReviewStatus, string> = {
  DRAFT: 'Edit',
  PENDING_REVIEW: 'View submission',
  CHANGES_REQUESTED: 'Revise & resubmit',
  REJECTED: 'Revise & resubmit',
  APPROVED: 'View details',
};

export function TeacherProblemContributionsPage() {
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<(typeof filters)[number]>('ALL');
  const location = useLocation();
  const [notice, setNotice] = useState<string | null>(() => location.state?.submitted ? 'Problem submitted for review.' : null);
  const queryClient = useQueryClient();

  const proposals = useQuery({
    queryKey: practiceKeys.teacherContributionPage(page, PAGE_SIZE),
    queryFn: ({ signal }) => teacherProblemApi.list(page, PAGE_SIZE, signal),
  });
  const submit = useMutation({
    mutationFn: teacherProblemApi.submitReview,
    onMutate: () => setNotice(null),
    onSuccess: async () => {
      setNotice('Problem submitted for review.');
      await queryClient.invalidateQueries({ queryKey: practiceKeys.teacherContributions() });
    },
  });

  const titleQuery = search.trim().toLocaleLowerCase();
  const filtering = status !== 'ALL' || Boolean(titleQuery);
  const rows = proposals.data?.items.filter(row =>
    (status === 'ALL' || row.status === status) && row.title.toLocaleLowerCase().includes(titleQuery),
  ) ?? [];
  const pagination = proposals.data?.pagination;

  return (
    <WorkspaceLayout role="TEACHER" mainClassName="practice-page">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-8">
        <header className="atelier-page-head flex-wrap border-b border-slate-300">
          <div>
            <h1>Public Problem Proposals</h1>
            <p>Draft programming challenges, send them for review, and follow moderation decisions.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/practice" className="practice-btn-secondary">
              <ArrowLeft size={16} aria-hidden="true" /> Browse public practice
            </Link>
            <Link to="/teacher/problems/new" className="practice-btn-primary">
              <Plus size={16} aria-hidden="true" /> Propose problem
            </Link>
          </div>
        </header>

        <div className="space-y-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Review status">
            {filters.map(filter => (
              <button
                key={filter}
                type="button"
                aria-label={filter === 'ALL' ? 'All statuses' : problemReviewLabels[filter]}
                aria-pressed={status === filter}
                onClick={() => setStatus(filter)}
                className={`rounded-full border px-3 py-1.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-700 ${status === filter ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'}`}
              >
                {filter === 'ALL' ? 'All statuses' : problemReviewLabels[filter]}
              </button>
            ))}
          </div>
          <div className="relative max-w-md">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-3 text-slate-600" />
            <input
              type="search"
              aria-label="Search proposals by title"
              placeholder="Search proposals by title"
              value={search}
              onChange={event => setSearch(event.target.value)}
              className="w-full rounded-lg border border-slate-400 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-600"
            />
          </div>
          {filtering && pagination && pagination.totalPages > 1 && (
            <p className="text-sm text-slate-600">Filters apply to the current page.</p>
          )}
        </div>

        {notice && <p role="status" className="rounded-lg bg-emerald-100 p-3 text-sm text-emerald-900">{notice}</p>}
        {submit.isError && (
          <p role="alert" className="rounded-lg bg-rose-100 p-3 text-sm text-rose-900">{classifyPracticeError(submit.error).message}</p>
        )}

        {proposals.isPending ? (
          <div role="status" aria-label="Loading proposals" className="space-y-2 motion-safe:animate-pulse">
            {[1, 2, 3].map(row => <div key={row} aria-hidden="true" className="h-20 rounded-xl bg-slate-200" />)}
          </div>
        ) : proposals.isError ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-rose-100 p-4 text-sm text-rose-900">
            <p>{classifyPracticeError(proposals.error).message}</p>
            <button type="button" aria-label="Retry" className="practice-btn-secondary" onClick={() => void proposals.refetch()}>Retry</button>
          </div>
        ) : rows.length === 0 ? (
          <div className="space-y-3 rounded-xl border border-slate-300 bg-white p-6 text-slate-900">
            <FileText size={24} aria-hidden="true" />
            <h2 className="font-semibold">{filtering ? 'No proposals match these filters on this page.' : 'No problem proposals yet.'}</h2>
            {!filtering && <p className="text-sm text-slate-700">Start with a statement and sample test case. You can save your proposal as a draft before submitting it.</p>}
            <Link to="/teacher/problems/new" className="practice-btn-primary">Propose problem</Link>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-300 bg-white">
            {rows.map(row => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 space-y-1.5">
                  <h2 className="break-words font-semibold text-slate-900">{row.title}</h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <ProblemReviewBadge status={row.status} />
                    <time dateTime={row.createdAt} className="text-xs text-slate-600">{formatVietnamDateTime(row.createdAt)}</time>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link to={`/teacher/problems/${encodeURIComponent(row.id)}/edit`} className="practice-btn-secondary">
                    {editLabels[row.status]}
                  </Link>
                  {row.status === 'DRAFT' && (
                    <button
                      type="button"
                      aria-label="Submit for review"
                      className="practice-btn-primary"
                      disabled={submit.isPending}
                      onClick={() => submit.mutate(row.id)}
                    >
                      {submit.isPending && submit.variables === row.id ? 'Submitting…' : 'Submit for review'}
                    </button>
                  )}
                  {row.status === 'APPROVED' && (
                    <Link to={`/practice/problems/${encodeURIComponent(row.id)}`} className="practice-btn-primary">Open in practice</Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {pagination && pagination.totalPages > 1 && (
          <nav aria-label="Proposal pages" className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" aria-label="Previous" className="practice-btn-secondary disabled:opacity-70" disabled={pagination.page <= 0} onClick={() => setPage(pagination.page - 1)}>Previous</button>
            <span className="text-sm text-slate-700">Page {pagination.page + 1} of {pagination.totalPages}</span>
            <button type="button" aria-label="Next" className="practice-btn-secondary disabled:opacity-70" disabled={pagination.page + 1 >= pagination.totalPages} onClick={() => setPage(pagination.page + 1)}>Next</button>
          </nav>
        )}
      </div>
    </WorkspaceLayout>
  );
}
