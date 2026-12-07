import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, RefreshCw, Search, X } from 'lucide-react';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FilterSelect } from '@/components/ui/FilterSelect';
import { CourseCard } from '../components/CourseCard';
import { extractCourseError } from '../courseApi';
import { useCourseCatalogQuery, useMyEnrollmentsQuery } from '../hooks/useCourseQueries';
import type { CourseLevel } from '../types';
import { formatUtcToVn } from '../utils/courseFormatters';

const LEVELS: { value: CourseLevel | ''; label: string }[] = [
  { value: '', label: 'All levels' },
  { value: 'BEGINNER', label: 'Beginner' },
  { value: 'INTERMEDIATE', label: 'Intermediate' },
  { value: 'ADVANCED', label: 'Advanced' },
];

export function PublicCoursesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'my-learning' ? 'my-learning' : 'catalog';

  const [searchInput, setSearchInput] = useState(searchParams.get('q') ?? '');
  const [debouncedQ, setDebouncedQ] = useState(searchParams.get('q') ?? '');
  const [level, setLevel] = useState<CourseLevel | ''>((searchParams.get('level') as CourseLevel) || '');
  const [topic, setTopic] = useState(searchParams.get('topic') ?? '');
  const [page, setPage] = useState(0);
  const [enrollmentsPage, setEnrollmentsPage] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQ(searchInput);
      setPage(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const next = new URLSearchParams();
    if (activeTab === 'my-learning') next.set('tab', 'my-learning');
    if (debouncedQ.trim()) next.set('q', debouncedQ.trim());
    if (level) next.set('level', level);
    if (topic.trim()) next.set('topic', topic.trim());
    setSearchParams(next, { replace: true });
  }, [activeTab, debouncedQ, level, topic, setSearchParams]);

  const catalogQuery = useCourseCatalogQuery({
    q: debouncedQ,
    level,
    topic,
    page,
    size: 12,
  });

  const enrollmentsQuery = useMyEnrollmentsQuery(enrollmentsPage, 12, activeTab === 'my-learning');

  const hasFilters = Boolean(searchInput.trim() || level || topic.trim());

  const handleClearFilters = () => {
    setSearchInput('');
    setDebouncedQ('');
    setLevel('');
    setTopic('');
    setPage(0);
  };

  const setTab = (tab: 'catalog' | 'my-learning') => {
    const next = new URLSearchParams(searchParams);
    if (tab === 'my-learning') next.set('tab', 'my-learning');
    else next.delete('tab');
    setSearchParams(next, { replace: true });
  };

  return (
    <WorkspaceLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 pb-2">
          <div className="flex items-center gap-3" role="tablist" aria-label="Course views">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'catalog'}
              onClick={() => setTab('catalog')}
              className={`rounded-xl border-b-2 px-4 py-2 text-sm font-medium backdrop-blur-md transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                activeTab === 'catalog'
                  ? 'border-slate-900 bg-white/70 text-slate-900 shadow-sm ring-1 ring-white/80 -translate-y-0.5'
                  : 'border-transparent bg-white/30 text-slate-600 hover:bg-white/50 hover:text-slate-900 hover:-translate-y-0.5'
              }`}
            >
              Course Catalog
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'my-learning'}
              onClick={() => setTab('my-learning')}
              className={`rounded-xl border-b-2 px-4 py-2 text-sm font-medium backdrop-blur-md transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                activeTab === 'my-learning'
                  ? 'border-slate-900 bg-white/70 text-slate-900 shadow-sm ring-1 ring-white/80 -translate-y-0.5'
                  : 'border-transparent bg-white/30 text-slate-600 hover:bg-white/50 hover:text-slate-900 hover:-translate-y-0.5'
              }`}
            >
              My Learning
            </button>
          </div>
        </div>

        {activeTab === 'catalog' ? (
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                <div className="relative md:col-span-2">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search courses by title..."
                    aria-label="Search courses by title"
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <FilterSelect
                    label="Filter by level"
                    value={level}
                    options={LEVELS}
                    onValueChange={(nextValue) => {
                      setLevel(nextValue as CourseLevel | '');
                      setPage(0);
                    }}
                    className="w-full"
                    tone="light"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={topic}
                    onChange={(e) => {
                      setTopic(e.target.value);
                      setPage(0);
                    }}
                    placeholder="Topic (e.g. Graphs)"
                    aria-label="Filter by topic"
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  {hasFilters && (
                    <Button variant="ghost" size="sm" onClick={handleClearFilters} aria-label="Clear filters">
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {catalogQuery.isLoading ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3" aria-busy="true">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <Card key={idx} className="h-56 animate-pulse bg-slate-100 p-5 dark:bg-slate-800/50" />
                ))}
              </div>
            ) : catalogQuery.isError ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm space-y-3">
                <p className="text-sm text-red-600">
                  {extractCourseError(catalogQuery.error, 'Failed to load course catalog.').message}
                </p>
                <Button variant="secondary" size="sm" onClick={() => catalogQuery.refetch()}>
                  <RefreshCw className="mr-2 h-4 w-4" /> Retry
                </Button>
              </div>
            ) : !catalogQuery.data || catalogQuery.data.items.length === 0 ? (
              <Card className="p-10 text-center space-y-3">
                <BookOpen className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
                <h3 className="text-base font-medium text-slate-900 dark:text-slate-100">
                  {hasFilters ? 'No courses match your filters' : 'No published courses available yet'}
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {hasFilters
                    ? 'Try adjusting your search term, level, or topic filter.'
                    : 'Check back later for new public courses.'}
                </p>
                {hasFilters && (
                  <Button variant="secondary" size="sm" onClick={handleClearFilters}>
                    Clear filters
                  </Button>
                )}
              </Card>
            ) : (
              <>
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    Showing {catalogQuery.data.items.length} of {catalogQuery.data.pagination.totalElements} courses
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {catalogQuery.data.items.map((item) => (
                    <CourseCard
                      key={item.course.id}
                      course={item.course}
                      enrollmentStatus={item.enrollmentStatus}
                    />
                  ))}
                </div>
                {catalogQuery.data.pagination.totalPages > 1 && (
                  <div className="flex items-center justify-center gap-3 pt-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={catalogQuery.data.pagination.isFirst}
                      onClick={() => setPage((p) => Math.max(0, p - 1))}
                    >
                      Previous
                    </Button>
                    <span className="text-sm text-slate-600 dark:text-slate-400">
                      Page {catalogQuery.data.pagination.page + 1} of {catalogQuery.data.pagination.totalPages}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={catalogQuery.data.pagination.isLast}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {enrollmentsQuery.isLoading ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3" aria-busy="true">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <Card key={idx} className="h-56 animate-pulse bg-slate-100 p-5 dark:bg-slate-800/50" />
                ))}
              </div>
            ) : enrollmentsQuery.isError ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm space-y-3">
                <p className="text-sm text-red-600">
                  {extractCourseError(enrollmentsQuery.error, 'Failed to load your enrollments.').message}
                </p>
                <Button variant="secondary" size="sm" onClick={() => enrollmentsQuery.refetch()}>
                  <RefreshCw className="mr-2 h-4 w-4" /> Retry
                </Button>
              </div>
            ) : !enrollmentsQuery.data || enrollmentsQuery.data.items.length === 0 ? (
              <Card className="p-10 text-center space-y-3">
                <BookOpen className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
                <h3 className="text-base font-medium text-slate-900 dark:text-slate-100">
                  You have not enrolled in any public courses yet
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Browse the catalog to preview lessons and start learning.
                </p>
                <Button variant="primary" size="sm" onClick={() => setTab('catalog')}>
                  Browse catalog
                </Button>
              </Card>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {enrollmentsQuery.data.items.map((entry) => (
                    <div key={entry.course.id} className="space-y-2">
                      <CourseCard
                        course={entry.course}
                        enrollmentStatus={entry.progress.status}
                        progressPercent={entry.progress.progressPercent}
                        hasUpdate={entry.progress.hasUpdate}
                      />
                      <div className="px-1 text-xs text-slate-500 dark:text-slate-400 space-y-0.5">
                        <div>Enrolled: {formatUtcToVn(entry.progress.enrolledAt)}</div>
                        {entry.progress.completedAt && (
                          <div>Completed: {formatUtcToVn(entry.progress.completedAt)}</div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                {enrollmentsQuery.data.pagination.totalPages > 1 && (
                  <div className="flex items-center justify-center gap-3 pt-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={enrollmentsQuery.data.pagination.isFirst}
                      onClick={() => setEnrollmentsPage((p) => Math.max(0, p - 1))}
                    >
                      Previous
                    </Button>
                    <span className="text-sm text-slate-600 dark:text-slate-400">
                      Page {enrollmentsQuery.data.pagination.page + 1} of {enrollmentsQuery.data.pagination.totalPages}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={enrollmentsQuery.data.pagination.isLast}
                      onClick={() => setEnrollmentsPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
