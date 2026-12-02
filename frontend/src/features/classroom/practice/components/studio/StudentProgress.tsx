import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { PaginatedData } from '@/types/api';
import type { PracticeCompletionStatus, ProgressView, SubmissionView } from '../../types';
import { PracticeEmptyState } from './PracticeEmptyState';
import { StudentProgressTable } from './StudentProgressTable';

type ProgressStatusFilter = 'ALL' | PracticeCompletionStatus;

interface StudentProgressProps {
  progressData?: PaginatedData<ProgressView>;
  isPending: boolean;
  error: unknown;
  onRetry: () => void;
  progressPage: number;
  onProgressPageChange: (page: number) => void;
  loadedSubmissions?: PaginatedData<SubmissionView>;
  onSelectStudentForSubmissions: (studentId: string) => void;
}

/**
 * Screen E — Dedicated Classroom Student Progress monitoring workspace.
 * Anchored by a restrained completion percentage + horizontal monochrome bar.
 */
export const StudentProgress: React.FC<StudentProgressProps> = ({
  progressData,
  isPending,
  error,
  onRetry,
  progressPage,
  onProgressPageChange,
  loadedSubmissions,
  onSelectStudentForSubmissions,
}) => {
  const [statusFilter, setStatusFilter] = useState<ProgressStatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const students = progressData?.items ?? [];
  const totalStudents = progressData?.pagination.totalElements ?? students.length;
  const totalPages = progressData?.pagination.totalPages ?? 1;

  const { completedCount, inProgressCount, completionPercent } = useMemo(() => {
    const done = students.filter(s => s.status === 'COMPLETED').length;
    const pending = students.length - done;
    const ratio = students.length > 0 ? Math.round((done / students.length) * 100) : 0;
    return {
      completedCount: done,
      inProgressCount: pending,
      completionPercent: ratio,
    };
  }, [students]);

  const { latestByStudent, attemptsByStudent } = useMemo(() => {
    const latest = new Map<string, SubmissionView>();
    const counts = new Map<string, number>();
    const submissions = loadedSubmissions?.items ?? [];

    for (const sub of submissions) {
      counts.set(sub.studentId, (counts.get(sub.studentId) ?? 0) + 1);
      const existing = latest.get(sub.studentId);
      if (!existing || Date.parse(sub.submittedAt) > Date.parse(existing.submittedAt)) {
        latest.set(sub.studentId, sub);
      }
    }
    return { latestByStudent: latest, attemptsByStudent: counts };
  }, [loadedSubmissions]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter(s => {
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (q && !s.username.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [students, statusFilter, searchQuery]);

  if (isPending) {
    return (
      <div className="ps-skeleton-list" role="status">
        <div className="ps-skeleton-strip" />
        <div className="ps-skeleton-row" />
        <div className="ps-skeleton-row" />
        <span className="sr-only">Loading student progress…</span>
      </div>
    );
  }

  if (error) {
    return (
      <PracticeEmptyState
        role="alert"
        title="Unable to load student progress"
        description="The classroom roster could not be loaded right now."
        action={
          <button type="button" className="ps-btn-secondary" onClick={onRetry}>
            Retry
          </button>
        }
      />
    );
  }

  if (students.length === 0) {
    return (
      <PracticeEmptyState
        title="No active students yet"
        description="Enrolled students will appear here once they join this classroom."
      />
    );
  }

  return (
    <section className="ps-progress-workspace" aria-label="Classroom completion progress">
      <div className="ps-progress-hero">
        <div className="ps-progress-hero-featured">
          <span className="ps-progress-percent">{completionPercent}%</span>
          <span className="ps-progress-kicker">Class completion</span>
        </div>

        <div className="ps-progress-hero-body">
          <div className="ps-progress-copy">
            <strong>
              {completedCount} of {students.length}{' '}
              {totalPages > 1 ? 'shown ' : ''}
              {students.length === 1 ? 'student' : 'students'} completed
            </strong>
            <span>Ungraded exercise · Any Accepted official submission marks completion</span>
          </div>

          <div
            className="ps-progress-track"
            role="progressbar"
            aria-valuenow={completionPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Student completion rate"
          >
            <div className="ps-progress-fill" style={{ width: `${completionPercent}%` }} />
          </div>
        </div>
      </div>

      <div className="ps-filter-bar">
        <div className="ps-tab-strip" role="tablist" aria-label="Filter students by completion">
          {(
            [
              { key: 'ALL', label: 'All students', count: students.length },
              { key: 'COMPLETED', label: 'Completed', count: completedCount },
              { key: 'NOT_COMPLETED', label: 'In progress', count: inProgressCount },
            ] as const
          ).map(tab => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.key}
              className="ps-tab-item"
              data-active={statusFilter === tab.key ? 'true' : 'false'}
              onClick={() => setStatusFilter(tab.key)}
            >
              <span>{tab.label}</span>
              <span className="ps-tab-count">{tab.count}</span>
            </button>
          ))}
        </div>

        <div className="ps-filter-controls">
          <label className="ps-search-input">
            <Search size={15} aria-hidden="true" className="ps-search-icon" />
            <span className="sr-only">Search students</span>
            <input
              type="search"
              value={searchQuery}
              onChange={event => setSearchQuery(event.target.value)}
              placeholder="Search students…"
            />
            {searchQuery && (
              <button
                type="button"
                className="ps-search-clear"
                aria-label="Clear student search"
                onClick={() => setSearchQuery('')}
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </label>
        </div>
      </div>

      {filteredStudents.length === 0 ? (
        <PracticeEmptyState
          compact
          title="No matching students"
          description="Try clearing the student search or switching status filters."
          action={
            <button
              type="button"
              className="ps-btn-secondary"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
              }}
            >
              Reset filters
            </button>
          }
        />
      ) : (
        <StudentProgressTable
          students={filteredStudents}
          latestSubmissionByStudent={latestByStudent}
          attemptCountByStudent={attemptsByStudent}
          submissionsHasMorePages={(loadedSubmissions?.pagination.totalPages ?? 1) > 1}
          onInspectStudentSubmissions={onSelectStudentForSubmissions}
        />
      )}

      {totalPages > 1 && (
        <div className="ps-pager-bar">
          <span>
            Page {progressPage + 1} of {totalPages} ({totalStudents} active students)
          </span>
          <div className="ps-pager-actions">
            <button
              type="button"
              className="ps-btn-secondary ps-btn-sm"
              disabled={progressPage === 0}
              onClick={() => onProgressPageChange(progressPage - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              className="ps-btn-secondary ps-btn-sm"
              disabled={progressPage + 1 >= totalPages}
              onClick={() => onProgressPageChange(progressPage + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

