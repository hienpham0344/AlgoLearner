import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, RefreshCw } from 'lucide-react';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { Badge } from '../components/CourseBadge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { extractCourseError } from '../courseApi';
import { useCreateCourseMutation } from '../hooks/useCourseMutations';
import { useMyContributionsQuery } from '../hooks/useCourseQueries';
import type { CourseLevel, ReviewStatus } from '../types';
import {
  formatPublicationLabel,
  formatReviewLabel,
  formatUtcToVn,
  getCourseErrorMessage,
} from '../utils/courseFormatters';

const REVIEW_FILTERS: { value: ReviewStatus | ''; label: string }[] = [
  { value: '', label: 'All statuses' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PENDING_REVIEW', label: 'Pending review' },
  { value: 'CHANGES_REQUESTED', label: 'Changes requested' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
];

export function TeacherContributionsPage() {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState<ReviewStatus | ''>('');
  const [page, setPage] = useState(0);
  const [showCreate, setShowCreate] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [level, setLevel] = useState<CourseLevel>('BEGINNER');
  const [topic, setTopic] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState('60');
  const [createError, setCreateError] = useState<string | null>(null);

  const contributionsQuery = useMyContributionsQuery(statusFilter, page, 20);
  const createMutation = useCreateCourseMutation();

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    try {
      const created = await createMutation.mutateAsync({
        title: title.trim(),
        description: description.trim() || undefined,
        level,
        topic: topic.trim() || undefined,
        estimatedMinutes: estimatedMinutes ? Number(estimatedMinutes) : undefined,
      });
      setShowCreate(false);
      setTitle('');
      setDescription('');
      navigate(`/teacher/courses/${created.id}/edit`);
    } catch (err) {
      const parsed = extractCourseError(err, 'Failed to create course draft.');
      setCreateError(getCourseErrorMessage(parsed.errorCode, parsed.message));
    }
  };

  return (
    <WorkspaceLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as ReviewStatus | '');
              setPage(0);
            }}
            aria-label="Filter by review status"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
          >
            {REVIEW_FILTERS.map((opt) => (
              <option key={opt.value || 'ALL'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <Button variant="primary" onClick={() => setShowCreate((s) => !s)}>
            <Plus className="mr-1.5 h-4 w-4" /> New course draft
          </Button>
        </div>

        {showCreate && (
          <Card className="p-5">
            <form onSubmit={handleCreate} className="space-y-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Create Public Course Draft
              </h2>
              {createError && (
                <div role="alert" className="text-sm text-red-700 dark:text-red-400">
                  {createError}
                </div>
              )}
              <div>
                <label
                  htmlFor="create-course-title"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Title *
                </label>
                <input
                  id="create-course-title"
                  type="text"
                  required
                  maxLength={255}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="create-course-description"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Description
                </label>
                <textarea
                  id="create-course-description"
                  rows={3}
                  maxLength={5000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="create-course-level"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Level
                  </label>
                  <select
                    id="create-course-level"
                    value={level}
                    onChange={(e) => setLevel(e.target.value as CourseLevel)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="BEGINNER">Beginner</option>
                    <option value="INTERMEDIATE">Intermediate</option>
                    <option value="ADVANCED">Advanced</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="create-course-topic"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Topic
                  </label>
                  <input
                    id="create-course-topic"
                    type="text"
                    maxLength={80}
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="create-course-estimated-minutes"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Estimated Minutes
                  </label>
                  <input
                    id="create-course-estimated-minutes"
                    type="number"
                    min={1}
                    max={100000}
                    value={estimatedMinutes}
                    onChange={(e) => setEstimatedMinutes(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setShowCreate(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={createMutation.isPending}>
                  {createMutation.isPending ? 'Creating...' : 'Create draft'}
                </Button>
              </div>
            </form>
          </Card>
        )}

        {contributionsQuery.isLoading ? (
          <Card className="h-48 animate-pulse bg-slate-100 p-6 dark:bg-slate-800/50" aria-busy="true" />
        ) : contributionsQuery.isError ? (
          <Card className="p-6 text-center space-y-3">
            <p className="text-sm text-red-700 dark:text-red-400">
              {extractCourseError(contributionsQuery.error, 'Failed to load contributions.').message}
            </p>
            <Button variant="secondary" size="sm" onClick={() => contributionsQuery.refetch()}>
              <RefreshCw className="mr-1.5 h-4 w-4" /> Retry
            </Button>
          </Card>
        ) : !contributionsQuery.data || contributionsQuery.data.items.length === 0 ? (
          <Card className="p-8 text-center text-sm text-slate-600 dark:text-slate-300">
            No course contributions found. Click &ldquo;New course draft&rdquo; to get started.
          </Card>
        ) : (
          <div className="space-y-3">
            {contributionsQuery.data.items.map((item) => (
              <Card key={item.revisionId} className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {item.title}
                    </span>
                    <Badge variant="default">Rev #{item.revisionNo}</Badge>
                    <Badge variant="primary">{formatPublicationLabel(item.publicationStatus)}</Badge>
                    <Badge
                      variant={
                        item.status === 'APPROVED'
                          ? 'success'
                          : item.status === 'REJECTED' || item.status === 'CHANGES_REQUESTED'
                            ? 'warning'
                            : 'default'
                      }
                    >
                      {formatReviewLabel(item.status)}
                    </Badge>
                  </div>
                  {item.reason && (
                    <p className="text-xs text-amber-800 dark:text-amber-300">
                      Review feedback: {item.reason}
                    </p>
                  )}
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Updated: {formatUtcToVn(item.updatedAt)}
                  </p>
                </div>
                <Link
                  to={`/teacher/courses/${item.courseId}/edit`}
                  className="inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {item.status === 'PENDING_REVIEW' ? 'View' : 'Edit'}
                </Link>
              </Card>
            ))}
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
