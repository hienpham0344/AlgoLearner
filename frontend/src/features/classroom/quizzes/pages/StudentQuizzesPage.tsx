import { QuizListLoading } from '../components/shared/QuizLoading';
import React, { useState } from 'react';
import { useParams, Link, Navigate } from 'react-router-dom';
import { FileQuestion, ArrowRight } from 'lucide-react';
import { ClassroomShell, useClassroomPrimaryOutlet } from '@/features/classroom/components/ClassroomShell';
import type { ClassroomShellModel } from '@/features/classroom/hooks/useClassroomShellData';
import { useClassroomSource } from '@/features/classroom/context/ClassroomSourceContext';
import type { QuizView } from '../types';
import { useAuth } from '@/hooks/useAuth';
import { useQuizList } from '../hooks/useQuizzes';
import { formatVietnamDateTime, formatDurationHuman, isPastDeadline } from '../utils/timeUtils';
import { quizError } from '../api/quizApi';

export const StudentQuizzesPage: React.FC = () => {
  const outletModel = useClassroomPrimaryOutlet();
  const { id: classId = '' } = useParams<{ id: string }>();
  const { user } = useAuth();
  if (user && user.role !== 'STUDENT') {
    return (
      <Navigate
        to={
          user.role === 'TEACHER' && classId
            ? `/teacher/classrooms/${encodeURIComponent(classId)}/quizzes`
            : '/dashboard'
        }
        replace
      />
    );
  }

  if (outletModel) {
    return <StudentQuizzesList key={classId} classId={classId} model={outletModel} />;
  }

  return (
    <ClassroomShell classId={classId} role="STUDENT" level="primary" section="quizzes">
      {model => <StudentQuizzesList key={classId} classId={classId} model={model} />}
    </ClassroomShell>
  );
};

function StudentQuizzesList({ classId, model }: { classId: string; model: ClassroomShellModel }) {
  const source = useClassroomSource();
  const [page, setPage] = useState(0);
  const { data, isLoading: queryLoading, isError, error, refetch } = useQuizList(classId, page, 20, {
    enabled: model.canAccess && source.assessmentSupported,
  });

  const isLoading = model.isLoading || queryLoading;

  if (!source.assessmentSupported && !model.isLoading) {
    return <p role="status" className="text-sm text-slate-600">Quizzes are unavailable in demo mode.</p>;
  }

  return <StudentQuizzesContent items={data?.items ?? []} loading={isLoading}
    error={isError ? quizError(error) : null} onRetry={() => { void refetch(); }}
    itemHref={quiz => `/student/classrooms/${encodeURIComponent(classId)}/quizzes/${encodeURIComponent(quiz.id)}`}
    pagination={data ? { page, totalPages: data.pagination.totalPages, onPageChange: setPage } : undefined}
    isPreview={false} />;
}

export type StudentQuizListItem = Pick<QuizView,
  'id' | 'title' | 'status' | 'kind' | 'timeLimitSeconds' | 'maxAttempts' | 'startTime' | 'deadline'>;

export interface StudentQuizzesContentProps {
  items: readonly StudentQuizListItem[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  itemHref: (quiz: StudentQuizListItem) => string;
  pagination?: { page: number; totalPages: number; onPageChange: (page: number) => void };
  isPreview: boolean;
}

export function StudentQuizzesContent({
  items: quizzes, loading: isLoading, error, onRetry, itemHref, pagination, isPreview,
}: StudentQuizzesContentProps) {
  return (
      <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8">
        {/* Header */}
        <div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Class Quizzes</h1>
          <p className="mt-0.5 text-xs text-slate-500">
            View available tests, practice assessments, and your submission results.
          </p>
        </div>

        {/* Content */}
        {isLoading && <QuizListLoading />}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center text-xs text-rose-800"
          >
            <p>Failed to load quizzes: {error}</p>
            <button type="button" onClick={onRetry} className="mt-2 font-semibold underline">Retry</button>
          </div>
        )}

        {!isLoading && !error && quizzes.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 p-12 text-center classroom-content-reveal">
            <FileQuestion size={40} className="mx-auto text-slate-400 mb-3" />
            <h3 className="text-sm font-bold text-slate-900">No quizzes available</h3>
            <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
              {isPreview ? 'There are currently no quizzes to preview in this classroom.' : 'There are currently no quizzes published for this classroom. Check back later!'}
            </p>
          </div>
        )}

        {/* Quizzes List */}
        {!isLoading && !error && quizzes.length > 0 && (
          <div className="grid gap-3.5 classroom-content-reveal">
            {quizzes.map((quiz) => {
              const pastDeadline = isPastDeadline(quiz.deadline);

              return (
                <div
                  key={quiz.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1.5 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            quiz.status === 'PUBLISHED'
                              ? 'bg-emerald-500'
                              : quiz.status === 'CLOSED'
                                ? 'bg-slate-400'
                                : 'bg-amber-500'
                          }`}
                          aria-hidden="true"
                        />
                        {quiz.status === 'PUBLISHED' ? 'Published' : quiz.status === 'CLOSED' ? 'Closed' : 'Draft'}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span>{quiz.kind === 'GRADED' ? 'Graded' : 'Ungraded'}</span>
                      {quiz.timeLimitSeconds && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span>{formatDurationHuman(quiz.timeLimitSeconds)}</span>
                        </>
                      )}
                    </div>

                    <Link
                      to={itemHref(quiz)}
                      className="block text-base font-bold text-slate-900 hover:underline truncate"
                    >
                      {quiz.title}
                    </Link>

                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span>Max attempts: {quiz.maxAttempts}</span>
                      {quiz.startTime && (
                        <span>Opens: {formatVietnamDateTime(quiz.startTime)}</span>
                      )}
                      {quiz.deadline && (
                        <span className={pastDeadline ? 'text-amber-700 font-semibold' : ''}>
                          Due: {formatVietnamDateTime(quiz.deadline)}
                          {pastDeadline ? ' (Passed)' : ''}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="shrink-0">
                    <Link
                      to={itemHref(quiz)}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#d64527] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#b8381d] active:bg-[#9f2f18] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d64527] focus-visible:ring-offset-2"
                    >
                      <span>{isPreview ? 'Preview Quiz' : 'View Quiz'}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {!isLoading && !error && pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-xs font-medium text-slate-600">
            <button
              type="button"
              disabled={pagination.page === 0}
              onClick={() => pagination.onPageChange(Math.max(0, pagination.page - 1))}
              className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40"
            >
              Previous
            </button>
            <span>
              Page {pagination.page + 1} of {pagination.totalPages}
            </span>
            <button
              type="button"
              disabled={pagination.page + 1 >= pagination.totalPages}
              onClick={() => pagination.onPageChange(pagination.page + 1)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </div>
  );
}
