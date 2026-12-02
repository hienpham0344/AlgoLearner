import React, { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ClipboardCheck, Clock, FileText, Search, X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { Button } from '@/components/ui/Button';
import { ElasticProgressBar } from '@/components/ui/ElasticProgressBar';
import { Select } from '@/components/ui/Select';
import { readStoredClassrooms } from '../../mock/useClassroomStore';
import { assignmentError, type ReviewQueueItemView } from '../api/assignmentApi';
import { AssignmentPendingValue } from '../components/shared/AssignmentPendingValue';
import { useTeacherReviewQueue, useTeacherReviewQueueClassrooms } from '../hooks/useTeacherReviewQueue';
import { formatVietnamDateTime } from '../utils/timeUtils';
import '../../styles/classroom.css';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 250;

export function buildSubmissionDeepLink(item: Pick<ReviewQueueItemView, 'classroomId' | 'assignmentId' | 'attemptId'>): string {
  return `/teacher/classrooms/${encodeURIComponent(item.classroomId)}/assignments/${encodeURIComponent(item.assignmentId)}/submissions?attemptId=${encodeURIComponent(item.attemptId)}`;
}

export const TeacherReviewQueuePage: React.FC = () => {
  const { user } = useAuth();
  const isDemo = useIsDemoMode();
  const [params, setParams] = useSearchParams();
  const latestParams = useRef(params);
  useEffect(() => {
    latestParams.current = params;
  }, [params]);

  const classroomId = params.get('classroomId') ?? '';
  const querySearch = params.get('q') ?? '';
  const page = Math.max(0, Math.floor(Number(params.get('page')) || 0));

  const [searchInput, setSearchInput] = useState(querySearch);
  useEffect(() => {
    setSearchInput(querySearch);
  }, [querySearch]);

  useEffect(() => {
    const trimmedInput = searchInput.trim();
    const trimmedParam = querySearch.trim();
    if (trimmedInput === trimmedParam) return;
    const timer = window.setTimeout(() => {
      const next = new URLSearchParams(latestParams.current);
      if (trimmedInput) next.set('q', trimmedInput);
      else next.delete('q');
      next.delete('page');
      latestParams.current = next;
      setParams(next, { replace: true });
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [querySearch, searchInput, setParams]);

  const isTeacherLive = user?.role === 'TEACHER' && !isDemo;
  const classroomsQuery = useTeacherReviewQueueClassrooms(user?.id ?? '', isTeacherLive);
  const queueQuery = useTeacherReviewQueue(
    {
      classroomId: classroomId || undefined,
      q: querySearch || undefined,
      page,
      size: PAGE_SIZE,
    },
    isTeacherLive,
  );

  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'TEACHER') return <Navigate to="/dashboard" replace />;

  const activeClassrooms = classroomsQuery.data ?? [];
  const items = queueQuery.data?.items ?? [];
  const pagination = queueQuery.data?.pagination;
  const isInitialLoading = !isDemo && queueQuery.isPending;
  const isRefreshing = !isDemo && (queueQuery.isFetching || classroomsQuery.isFetching);
  const hasFilters = Boolean(classroomId || searchInput.trim() || querySearch.trim());
  const totalPending = pagination?.totalElements ?? 0;

  function updateFilter(key: 'classroomId' | 'q' | 'page', value: string) {
    const next = new URLSearchParams(latestParams.current);
    const normalized = value.trim();
    if (normalized && !(key === 'page' && normalized === '0')) next.set(key, normalized);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    latestParams.current = next;
    setParams(next, { replace: key === 'q' });
  }

  function clearFilters() {
    setSearchInput('');
    const next = new URLSearchParams();
    latestParams.current = next;
    setParams(next, { replace: true });
  }

  return (
    <WorkspaceLayout role="TEACHER" mainClassName="classroom-workspace classroom-content">
      <div className="min-w-0 space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <span className="classroom-eyebrow">INSTRUCTOR WORKSPACE</span>
            <h1 className="classroom-title">Review Queue</h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-600">
              Grade pending student submissions and essay responses across your active classrooms.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isDemo && !isInitialLoading && !queueQuery.isError && (
              <span className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 shadow-xs tabular-nums">
                <ClipboardCheck size={15} aria-hidden="true" className="text-slate-600" />
                <span>
                  {totalPending} {totalPending === 1 ? 'pending submission' : 'pending submissions'}
                </span>
              </span>
            )}
            <Link
              to="/teacher/assessments"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
            >
              <span>All assessments</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center gap-3 p-3">
            <div className="w-full shrink-0 sm:w-56">
              <label htmlFor="review-queue-classroom" className="sr-only">
                Filter by classroom
              </label>
              <Select
                id="review-queue-classroom"
                size="sm"
                value={classroomId}
                onValueChange={value => updateFilter('classroomId', value)}
                disabled={classroomsQuery.isPending || isDemo}
              >
                <option value="">All active classrooms</option>
                {activeClassrooms.map(classroom => (
                  <option key={classroom.id} value={classroom.id}>
                    {classroom.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="relative w-full sm:min-w-56 sm:flex-1">
              <Search
                size={14}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
              />
              <input
                type="search"
                aria-label="Search by student or assignment"
                placeholder="Search student or assignment..."
                value={searchInput}
                disabled={isDemo}
                onChange={event => setSearchInput(event.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-500 focus:border-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
              />
              {searchInput && !isDemo && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchInput('');
                    updateFilter('q', '');
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </div>

            {hasFilters && !isDemo && (
              <Button type="button" variant="outline" size="sm" onClick={clearFilters} className="h-9 rounded-lg text-xs">
                Reset filters
              </Button>
            )}
          </div>
          <ElasticProgressBar loading={isRefreshing} />
        </div>

        {queueQuery.isError && !isDemo && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800"
          >
            <p>{assignmentError(queueQuery.error)}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => void queueQuery.refetch()}>
              Retry
            </Button>
          </div>
        )}

        {isDemo ? (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-6">
            <p className="text-sm font-semibold text-slate-900">Live grading requires a backend connection</p>
            <p className="text-xs text-slate-600">
              Reviewing and grading pending student submissions is unavailable in offline demo mode. You can still inspect your demo classrooms below.
            </p>
            {readStoredClassrooms().map(classroom => (
              <Link
                key={classroom.id}
                to={`/teacher/classrooms/${encodeURIComponent(classroom.id)}`}
                className="block text-xs font-semibold text-slate-700 hover:underline"
              >
                {classroom.name}
              </Link>
            ))}
          </div>
        ) : (
          <>
            {(items.length > 0 || isInitialLoading) && (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white" aria-busy={isInitialLoading}>
                {isInitialLoading && (
                  <span role="status" className="sr-only">
                    Loading review queue…
                  </span>
                )}
                <table className="w-full text-left">
                  <caption className="sr-only">
                    Pending student submissions awaiting teacher review. Submission times are shown in Vietnam time (UTC+7).
                  </caption>
                  <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th scope="col" className="px-4 py-3">Student</th>
                      <th scope="col" className="px-4 py-3">Assignment</th>
                      <th scope="col" className="px-4 py-3">Classroom</th>
                      <th scope="col" className="px-4 py-3">Submitted (UTC+7)</th>
                      <th scope="col" className="px-4 py-3">Review Status</th>
                      <th scope="col" className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isInitialLoading
                      ? [0, 1, 2, 3].map(row => (
                          <tr key={row} aria-hidden="true" className="border-t border-slate-100">
                            <td className="px-4 py-4">
                              <AssignmentPendingValue className="w-32" />
                            </td>
                            <td className="px-4 py-4">
                              <AssignmentPendingValue className="w-44" />
                            </td>
                            <td className="px-4 py-4">
                              <AssignmentPendingValue className="w-28" />
                            </td>
                            <td className="px-4 py-4">
                              <AssignmentPendingValue className="w-28" />
                            </td>
                            <td className="px-4 py-4">
                              <AssignmentPendingValue className="w-24" />
                            </td>
                            <td className="px-4 py-4 text-right">
                              <AssignmentPendingValue className="ml-auto w-28" />
                            </td>
                          </tr>
                        ))
                      : items.map(item => {
                          const classUrl = `/teacher/classrooms/${encodeURIComponent(item.classroomId)}`;
                          const assignmentUrl = `${classUrl}/assignments/${encodeURIComponent(item.assignmentId)}`;
                          const deepLink = buildSubmissionDeepLink(item);
                          return (
                            <tr
                              key={item.attemptId}
                              data-attempt-id={item.attemptId}
                              className="border-t border-slate-100 align-middle transition-colors hover:bg-slate-50/80"
                            >
                              <td className="min-w-44 px-4 py-4">
                                <div className="text-sm font-bold text-slate-900">{item.studentName}</div>
                                <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600">
                                  <span className="font-mono text-[11px] text-slate-500">@{item.studentUsername}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">Attempt #{item.attemptNumber}</span>
                                </div>
                              </td>
                              <td className="min-w-48 px-4 py-4">
                                <Link
                                  to={assignmentUrl}
                                  className="text-sm font-semibold text-slate-900 hover:text-slate-700 hover:underline"
                                >
                                  {item.assignmentTitle}
                                </Link>
                              </td>
                              <td className="px-4 py-4">
                                <Link
                                  to={classUrl}
                                  className="inline-block rounded-md bg-slate-100/80 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200/70 hover:text-slate-900"
                                >
                                  {item.classroomName}
                                </Link>
                              </td>
                              <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600 tabular-nums">
                                <time dateTime={item.submittedAt}>{formatVietnamDateTime(item.submittedAt)}</time>
                              </td>
                              <td className="px-4 py-4">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {item.pendingEssayCount > 0 ? (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-900 tabular-nums">
                                      <FileText size={12} aria-hidden="true" />
                                      <span>
                                        {item.pendingEssayCount} pending {item.pendingEssayCount === 1 ? 'essay' : 'essays'}
                                      </span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                                      Needs review
                                    </span>
                                  )}
                                  {item.isLate && (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                                      <Clock size={12} aria-hidden="true" />
                                      <span>Late</span>
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-4 py-4 text-right">
                                <Link
                                  to={deepLink}
                                  aria-label={`Grade submission by ${item.studentName} for ${item.assignmentTitle}`}
                                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl border border-slate-900 bg-slate-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
                                >
                                  <span>Grade submission</span>
                                  <ArrowRight size={13} aria-hidden="true" />
                                </Link>
                              </td>
                            </tr>
                          );
                        })}
                  </tbody>
                </table>
              </div>
            )}

            {!isInitialLoading && !queueQuery.isError && items.length === 0 && (
              <div className="space-y-3 rounded-3xl border border-dashed border-slate-300 bg-white/60 p-12 text-center">
                <CheckCircle2 size={32} aria-hidden="true" className="mx-auto text-emerald-700" />
                <h2 className="text-sm font-bold text-slate-900">
                  {hasFilters ? 'No matching submissions' : 'Review queue is all caught up'}
                </h2>
                <p className="mx-auto max-w-md text-xs text-slate-600">
                  {hasFilters
                    ? 'No ungraded submissions match your current classroom or search filter.'
                    : 'Every submitted assignment across your active classrooms has been graded.'}
                </p>
                {hasFilters ? (
                  <Button type="button" size="sm" variant="outline" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : (
                  <Link
                    to="/teacher/assessments"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 hover:underline"
                  >
                    <span>Browse all assessments</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                )}
              </div>
            )}

            {pagination && pagination.totalPages > 1 && (
              <nav
                aria-label="Review queue pages"
                className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600"
              >
                <span className="tabular-nums">
                  Page {pagination.page + 1} of {pagination.totalPages} · {pagination.totalElements}{' '}
                  {pagination.totalElements === 1 ? 'submission' : 'submissions'}
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pagination.isFirst || queueQuery.isFetching}
                    onClick={() => updateFilter('page', String(Math.max(0, pagination.page - 1)))}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pagination.isLast || queueQuery.isFetching}
                    onClick={() => updateFilter('page', String(pagination.page + 1))}
                  >
                    Next
                  </Button>
                </div>
              </nav>
            )}
          </>
        )}
      </div>
    </WorkspaceLayout>
  );
};
