import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Code2, Eye, Plus, Search, ShieldAlert, X } from 'lucide-react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ClassroomShell, useClassroomPrimaryOutlet } from '@/features/classroom/components/ClassroomShell';
import { ConfirmationModal } from '@/features/classroom/components/ConfirmationModal';
import { useClassroomSource } from '@/features/classroom/context/ClassroomSourceContext';
import type { ClassroomShellModel } from '@/features/classroom/hooks/useClassroomShellData';
import { useAuth } from '@/hooks/useAuth';
import { classifyTeacherPracticeError, teacherPracticeApi } from '../api/teacherPracticeApi';
import { teacherPracticeKeys } from '../api/teacherPracticeKeys';
import { StatementMarkdown } from '../components/StatementMarkdown';
import { ExercisePreviewPanel } from '../components/studio/ExercisePreviewPanel';
import { PracticeEmptyState } from '../components/studio/PracticeEmptyState';
import {
  PracticeFilters,
  type LibrarySortOrder,
  type LibraryStatusFilter,
} from '../components/studio/PracticeFilters';
import { PracticeHeader } from '../components/studio/PracticeHeader';
import { PracticeSummaryStrip } from '../components/studio/PracticeSummaryStrip';
import { PracticeTable } from '../components/studio/PracticeTable';
import type { PracticeSummary } from '../types';
import {
  formatLanguageLabel,
  formatProblemTypeLabel,
  runViewTransition,
} from '../utils/practiceFormatters';
import 'katex/dist/katex.min.css';
import '../styles/teacher-practice.css';

type LibraryConfirmAction =
  | { type: 'archive'; practice: PracticeSummary }
  | { type: 'delete'; practice: PracticeSummary }
  | null;

const LIBRARY_STATE_KEY = (classroomId: string) => `ps-library-search:${classroomId}`;

/**
 * Practice Studio — Full-width Linear + Editorial exercise management workspace.
 * Renders directly inside Level 1 ClassroomPrimaryLayout when mounted via outlet,
 * and switches to read-only Student Preview when `?preview=student` is active.
 */
export const TeacherPracticeLibraryPage: React.FC = () => {
  const outletModel = useClassroomPrimaryOutlet();
  const { id: classroomId = '' } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();

  const isTeacherRole = !user || user.role === 'TEACHER';
  const legacySelected = searchParams.get('selected');
  const legacyTab = searchParams.get('tab');

  if (!isTeacherRole) {
    return (
      <Navigate
        to={
          user?.role === 'STUDENT' && classroomId
            ? `/student/classrooms/${encodeURIComponent(classroomId)}/practice`
            : '/dashboard'
        }
        replace
      />
    );
  }

  // Backward-compatible redirect for bookmarked ?selected=<practiceId> URLs
  if (legacySelected) {
    const mappedTab =
      legacyTab === 'monitoring' ? '?tab=progress' : legacyTab === 'testcases' ? '?tab=testcases' : '';
    return (
      <Navigate
        to={`/teacher/classrooms/${encodeURIComponent(classroomId)}/practice/${encodeURIComponent(legacySelected)}${mappedTab}`}
        replace
      />
    );
  }

  if (outletModel) {
    return <TeacherPracticeLibraryContent key={classroomId} classroomId={classroomId} model={outletModel} />;
  }

  return (
    <ClassroomShell classId={classroomId} role="TEACHER" level="primary" section="practice">
      {model => <TeacherPracticeLibraryContent key={classroomId} classroomId={classroomId} model={model} />}
    </ClassroomShell>
  );
};

interface TeacherPracticeLibraryContentProps {
  classroomId: string;
  model: ClassroomShellModel;
}

const TeacherPracticeLibraryContent: React.FC<TeacherPracticeLibraryContentProps> = ({
  classroomId,
  model,
}) => {
  const source = useClassroomSource();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [page, setPage] = useState(0);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<LibraryConfirmAction>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const previewTriggerRef = useRef<HTMLElement | null>(null);

  const statusParam = searchParams.get('status');
  const statusFilter: LibraryStatusFilter =
    statusParam === 'DRAFT' || statusParam === 'PUBLISHED' || statusParam === 'ARCHIVED'
      ? statusParam
      : 'ALL';
  const searchQuery = searchParams.get('q') ?? '';
  const sortParam = searchParams.get('sort');
  const sortOrder: LibrarySortOrder =
    sortParam === 'created_desc' || sortParam === 'title_asc' ? sortParam : 'updated_desc';

  const listQuery = useQuery({
    queryKey: teacherPracticeKeys.classList(classroomId, page),
    queryFn: ({ signal }) => teacherPracticeApi.list(classroomId, page, 50, signal),
    enabled: Boolean(classroomId && model.canAccess),
    retry: false,
  });

  const previewDetailQuery = useQuery({
    queryKey: teacherPracticeKeys.detail(classroomId, previewId ?? ''),
    queryFn: ({ signal }) => teacherPracticeApi.get(classroomId, previewId!, signal),
    enabled: Boolean(classroomId && previewId && model.canAccess),
    retry: false,
  });

  const lessonTitles = useMemo(() => {
    const map = new Map<string, string>();
    for (const lesson of model.lessons) {
      map.set(lesson.id, lesson.title);
    }
    return map;
  }, [model.lessons]);

  const items = listQuery.data?.items ?? [];

  const counts = useMemo(() => {
    let published = 0;
    let draft = 0;
    let archived = 0;
    for (const item of items) {
      if (item.status === 'PUBLISHED') published += 1;
      else if (item.status === 'DRAFT') draft += 1;
      else archived += 1;
    }
    return {
      all: items.length,
      published,
      draft,
      archived,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = items.filter(item => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (q && !item.title.toLowerCase().includes(q)) return false;
      return true;
    });

    const sorted = [...list];
    if (sortOrder === 'title_asc') {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortOrder === 'created_desc') {
      sorted.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    } else {
      sorted.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    }
    return sorted;
  }, [items, statusFilter, searchQuery, sortOrder]);

  const publishedPreviewItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter(item => {
      if (item.status !== 'PUBLISHED') return false;
      if (q && !item.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, searchQuery]);

  const statusMutation = useMutation({
    mutationFn: ({ practiceId }: { practiceId: string }) =>
      teacherPracticeApi.changeStatus(classroomId, practiceId, 'ARCHIVED'),
    onSuccess: async () => {
      setConfirmAction(null);
      setModalError(null);
      await queryClient.invalidateQueries({ queryKey: teacherPracticeKeys.all });
    },
    onError: error => setModalError(classifyTeacherPracticeError(error).message),
  });

  const deleteMutation = useMutation({
    mutationFn: ({ practiceId }: { practiceId: string }) =>
      teacherPracticeApi.deleteDraft(classroomId, practiceId),
    onSuccess: async (_, variables) => {
      setConfirmAction(null);
      setModalError(null);
      if (previewId === variables.practiceId) {
        setPreviewId(null);
      }
      await queryClient.invalidateQueries({ queryKey: teacherPracticeKeys.all });
    },
    onError: error => setModalError(classifyTeacherPracticeError(error).message),
  });

  const updateFilterParam = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, val] of Object.entries(updates)) {
      if (!val || (key === 'status' && val === 'ALL') || (key === 'sort' && val === 'updated_desc')) {
        next.delete(key);
      } else {
        next.set(key, val);
      }
    }
    setSearchParams(next, { replace: true });
    if (!source.isPreview) {
      try {
        sessionStorage.setItem(LIBRARY_STATE_KEY(classroomId), next.toString());
      } catch {
        // SessionStorage unavailable in restricted tabs
      }
    }
  };

  const openDetail = (practiceId: string, tab?: 'overview' | 'testcases') => {
    const librarySearch = searchParams.toString();
    try {
      sessionStorage.setItem(LIBRARY_STATE_KEY(classroomId), librarySearch);
    } catch {
      // Ignore storage errors
    }
    const qs = tab ? `?tab=${tab}` : '';
    runViewTransition(() =>
      navigate(
        `/teacher/classrooms/${encodeURIComponent(classroomId)}/practice/${encodeURIComponent(practiceId)}${qs}`,
        { state: { librarySearch } },
      ),
    );
  };

  const openPreview = (practiceId: string, trigger?: HTMLElement | null) => {
    previewTriggerRef.current = trigger ?? (document.activeElement as HTMLElement | null);
    setPreviewId(prev => (prev === practiceId ? null : practiceId));
  };

  const closePreview = () => {
    setPreviewId(null);
  };

  const restorePreviewTriggerFocus = () => {
    const trigger = previewTriggerRef.current;
    if (trigger && trigger.isConnected) {
      trigger.focus({ preventScroll: true });
    }
  };

  const classroom = model.classroom;
  const classroomArchived = classroom?.status === 'ARCHIVED';
  const isOwnerConflict =
    Boolean(listQuery.error && classifyTeacherPracticeError(listQuery.error).status === 403);

  if (isOwnerConflict) {
    return (
      <div className="ps-studio">
        <div role="alert" className="ps-restricted-box">
          <ShieldAlert size={20} aria-hidden="true" />
          <h2>Classroom ownership required</h2>
          <p>
            Only the owning Teacher of this classroom can create, edit, publish, or review practice problems.
          </p>
          <Link to="/teacher/classrooms" className="ps-btn-primary">
            Back to My Classrooms
          </Link>
        </div>
      </div>
    );
  }

  const totalExercises = listQuery.data?.pagination.totalElements ?? items.length;
  const hasMultiplePages = (listQuery.data?.pagination.totalPages ?? 1) > 1;
  const previewSummary = items.find(i => i.id === previewId) ?? null;

  if (source.isPreview) {
    const publishedTotal = items.filter(item => item.status === 'PUBLISHED').length;
    const selectedStudentPreview =
      publishedPreviewItems.find(item => item.id === previewId) ?? null;
    const previewDetail =
      selectedStudentPreview && previewDetailQuery.data?.id === selectedStudentPreview.id
        ? previewDetailQuery.data
        : undefined;

    return (
      <section className="max-w-6xl mx-auto space-y-5" aria-label="Student practice preview">
        <div className="pb-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">Class Practice</h2>
            <p className="text-xs text-slate-600 mt-1">
              Practice at your own pace. No deadline, no grade, unlimited attempts.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-3 py-1 rounded-full self-start sm:self-auto">
            <Code2 size={13} aria-hidden="true" />
            <span>{publishedTotal} published</span>
          </span>
        </div>

        <p role="status" className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
          Student preview is read-only. Only published exercises are visible, and code execution or submissions are disabled.
        </p>

        {listQuery.isPending ? (
          <div className="space-y-3" role="status">
            {[0, 1, 2].map(idx => (
              <div key={idx} className="h-20 rounded-2xl bg-slate-200/70 animate-pulse" />
            ))}
            <span className="sr-only">Loading published practice exercises…</span>
          </div>
        ) : listQuery.isError ? (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
            {classifyTeacherPracticeError(listQuery.error).message}{' '}
            {classifyTeacherPracticeError(listQuery.error).canRetry && (
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => void listQuery.refetch()}
              >
                Retry
              </button>
            )}
          </div>
        ) : publishedTotal === 0 ? (
          <div className="p-10 rounded-2xl border border-dashed border-slate-300 bg-white text-center space-y-1.5">
            <h3 className="text-sm font-bold text-slate-900">No published practice problems yet.</h3>
            <p className="text-xs text-slate-600">
              Published coding problems for this classroom will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="relative flex-1 min-w-[220px] max-w-md">
                <span className="sr-only">Search published exercises</span>
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={event => updateFilterParam({ q: event.target.value })}
                  placeholder="Search published exercises…"
                  className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-slate-900 focus:outline-none"
                />
              </label>
              {searchQuery.trim() && (
                <button
                  type="button"
                  className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
                  onClick={() => updateFilterParam({ q: null })}
                >
                  Clear search
                </button>
              )}
            </div>

            {publishedPreviewItems.length === 0 ? (
              <div className="p-8 rounded-2xl border border-dashed border-slate-300 bg-white text-center space-y-2">
                <p className="text-sm font-semibold text-slate-900">No published exercises match your search.</p>
                <button
                  type="button"
                  className="ps-btn-secondary ps-btn-sm"
                  onClick={() => updateFilterParam({ q: null })}
                >
                  Clear search
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {publishedPreviewItems.map(item => {
                  const isExpanded = selectedStudentPreview?.id === item.id;
                  const linkedLesson = item.lessonId ? lessonTitles.get(item.lessonId) ?? null : null;
                  return (
                    <article
                      key={item.id}
                      className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1.5 min-w-0">
                          <h3 className="text-base font-bold text-slate-900 break-words">
                            {item.title}
                          </h3>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                            <span className="rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 font-medium text-slate-800">
                              {formatProblemTypeLabel(item.problemType)}
                            </span>
                            <span>{item.allowedLanguages.map(formatLanguageLabel).join(' · ')}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">
                              {item.timeLimitMs} ms · {item.memoryLimitMb} MB
                            </span>
                            {linkedLesson && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Lesson: {linkedLesson}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          className="ps-btn-secondary ps-btn-sm shrink-0 self-start sm:self-auto"
                          aria-expanded={isExpanded}
                          onClick={() => setPreviewId(prev => (prev === item.id ? null : item.id))}
                        >
                          {isExpanded ? (
                            <>
                              <X size={14} aria-hidden="true" />
                              <span>Hide statement</span>
                            </>
                          ) : (
                            <>
                              <Eye size={14} aria-hidden="true" />
                              <span>Preview problem</span>
                            </>
                          )}
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="border-t border-slate-200 pt-4 space-y-4">
                          {previewDetailQuery.isPending && !previewDetail ? (
                            <p role="status" className="text-xs text-slate-600">
                              Loading problem statement…
                            </p>
                          ) : previewDetailQuery.isError && !previewDetail ? (
                            <div role="alert" className="text-xs text-rose-700">
                              Could not load problem statement preview.{' '}
                              <button
                                type="button"
                                className="underline font-semibold"
                                onClick={() => void previewDetailQuery.refetch()}
                              >
                                Retry
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="ps-preview-statement">
                                <StatementMarkdown content={previewDetail?.description} />
                              </div>

                              {(previewDetail?.sampleTestcases?.length ?? 0) > 0 && (
                                <div className="space-y-2">
                                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                                    Sample cases ({previewDetail?.sampleTestcases.length})
                                  </h4>
                                  <div className="ps-examples-stack">
                                    {previewDetail?.sampleTestcases.map((sample, idx) => (
                                      <div key={sample.id} className="ps-example-block">
                                        <div className="ps-example-label">Sample {idx + 1}</div>
                                        <div className="ps-example-pair">
                                          <div className="ps-io-column">
                                            <div className="ps-io-head">
                                              <span>Input</span>
                                            </div>
                                            <pre className="ps-io-pre">{sample.input || '(empty)'}</pre>
                                          </div>
                                          <div className="ps-io-column">
                                            <div className="ps-io-head">
                                              <span>Output</span>
                                            </div>
                                            <pre className="ps-io-pre">{sample.expectedOutput || '(empty)'}</pre>
                                          </div>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>
    );
  }

  const emptyFilterTitle =
    searchQuery.trim()
      ? 'No exercises match your search.'
      : statusFilter === 'ARCHIVED'
        ? 'No archived exercises.'
        : statusFilter === 'DRAFT'
          ? 'No draft exercises.'
          : statusFilter === 'PUBLISHED'
            ? 'No published exercises.'
            : 'No matching exercises.';

  const emptyFilterDesc = searchQuery.trim()
    ? 'Clear the search query or inspect another status category.'
    : 'Switch filters or create a new coding exercise for your class.';

  return (
    <>
      <div className="ps-studio">
        <PracticeHeader
          decorativeWave
          title="Practice Studio"
          description="Create, organize, and monitor coding exercises for your classes."
          actions={
            !classroomArchived ? (
              <button
                type="button"
                className="ps-btn-primary ps-btn-hero"
                onClick={() =>
                  runViewTransition(() =>
                    navigate(`/teacher/classrooms/${encodeURIComponent(classroomId)}/practice/new`),
                  )
                }
              >
                <Plus size={16} aria-hidden="true" />
                <span>New practice</span>
              </button>
            ) : null
          }
        />

        {classroomArchived && (
          <div className="ps-notice-strip" role="status">
            This classroom is archived (read-only). Existing exercises, completion records, and submissions are preserved.
          </div>
        )}

        {listQuery.isPending ? (
          <div className="ps-skeleton-list" role="status">
            <div className="ps-skeleton-stats" />
            <div className="ps-skeleton-toolbar" />
            <div className="ps-skeleton-row-tall" />
            <div className="ps-skeleton-row-tall" />
            <div className="ps-skeleton-row-tall" />
            <span className="sr-only">Loading practice exercises…</span>
          </div>
        ) : listQuery.isError ? (
          <PracticeEmptyState
            role="alert"
            title={classifyTeacherPracticeError(listQuery.error).heading}
            description={classifyTeacherPracticeError(listQuery.error).message}
            action={
              classifyTeacherPracticeError(listQuery.error).canRetry ? (
                <button
                  type="button"
                  className="ps-btn-secondary"
                  onClick={() => void listQuery.refetch()}
                >
                  Retry
                </button>
              ) : undefined
            }
          />
        ) : items.length === 0 ? (
          <PracticeEmptyState
            title="No coding exercises yet."
            description="Create your first coding exercise with starter templates and sample/hidden judge testcases."
            action={
              !classroomArchived ? (
                <Link
                  to={`/teacher/classrooms/${encodeURIComponent(classroomId)}/practice/new`}
                  className="ps-btn-primary ps-btn-hero"
                >
                  <Plus size={16} aria-hidden="true" />
                  <span>New practice</span>
                </Link>
              ) : undefined
            }
          />
        ) : (
          <>
            <PracticeSummaryStrip
              total={totalExercises}
              published={counts.published}
              drafts={counts.draft}
              hasMultiplePages={hasMultiplePages}
            />

            <PracticeFilters
              statusFilter={statusFilter}
              onStatusChange={next => updateFilterParam({ status: next })}
              searchQuery={searchQuery}
              onSearchChange={next => updateFilterParam({ q: next })}
              sortOrder={sortOrder}
              onSortChange={next => updateFilterParam({ sort: next })}
              counts={counts}
            />

            {filteredItems.length === 0 ? (
              <PracticeEmptyState
                compact
                title={emptyFilterTitle}
                description={emptyFilterDesc}
                action={
                  searchQuery.trim() ? (
                    <button
                      type="button"
                      className="ps-btn-secondary"
                      onClick={() => updateFilterParam({ q: null })}
                    >
                      Clear search
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="ps-btn-secondary"
                      onClick={() => updateFilterParam({ status: null, q: null, sort: null })}
                    >
                      View all exercises
                    </button>
                  )
                }
              />
            ) : (
              <PracticeTable
                classroomId={classroomId}
                items={filteredItems}
                lessonTitles={lessonTitles}
                classroomArchived={classroomArchived}
                previewPracticeId={previewId}
                onOpenDetail={practiceId => openDetail(practiceId)}
                onPreview={(practiceId, trigger) => openPreview(practiceId, trigger)}
                onManageTestcases={practiceId => openDetail(practiceId, 'testcases')}
                onEdit={practiceId =>
                  runViewTransition(() =>
                    navigate(
                      `/teacher/classrooms/${encodeURIComponent(classroomId)}/practice/${encodeURIComponent(practiceId)}/edit`,
                    ),
                  )
                }
                onRequestArchive={practice => {
                  setModalError(null);
                  setConfirmAction({ type: 'archive', practice });
                }}
                onRequestDelete={practice => {
                  setModalError(null);
                  setConfirmAction({ type: 'delete', practice });
                }}
              />
            )}

            {hasMultiplePages && (
              <div className="ps-pager-bar">
                <span>
                  Page {page + 1} of {listQuery.data?.pagination.totalPages} ({totalExercises} total)
                </span>
                <div className="ps-pager-actions">
                  <button
                    type="button"
                    className="ps-btn-secondary ps-btn-sm"
                    disabled={page === 0}
                    onClick={() => setPage(p => p - 1)}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="ps-btn-secondary ps-btn-sm"
                    disabled={page + 1 >= (listQuery.data?.pagination.totalPages ?? 1)}
                    onClick={() => setPage(p => p + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <ExercisePreviewPanel
        classroomId={classroomId}
        summary={previewSummary}
        detail={previewDetailQuery.data}
        isLoading={previewDetailQuery.isPending}
        error={previewDetailQuery.error}
        lessonTitle={
          previewSummary?.lessonId ? lessonTitles.get(previewSummary.lessonId) ?? null : null
        }
        classroomArchived={classroomArchived}
        onRetry={() => void previewDetailQuery.refetch()}
        onClose={closePreview}
        onRestoreFocus={restorePreviewTriggerFocus}
      />

      <ConfirmationModal
        isOpen={confirmAction !== null}
        title={
          confirmAction?.type === 'archive'
            ? `Archive “${confirmAction.practice.title}”?`
            : confirmAction?.type === 'delete'
              ? `Delete draft “${confirmAction.practice.title}”?`
              : ''
        }
        description={
          confirmAction?.type === 'archive'
            ? 'Archived exercises become read-only and hidden from new student runs while preserving completion records and submission history.'
            : 'Permanently delete this draft exercise and its testcases. This action cannot be undone.'
        }
        confirmLabel={confirmAction?.type === 'archive' ? 'Archive exercise' : 'Delete draft'}
        variant={confirmAction?.type === 'delete' ? 'danger' : 'warning'}
        isConfirming={statusMutation.isPending || deleteMutation.isPending}
        errorMessage={modalError}
        onCancel={() => {
          setConfirmAction(null);
          setModalError(null);
        }}
        onConfirm={async () => {
          if (!confirmAction) return;
          if (confirmAction.type === 'archive') {
            await statusMutation.mutateAsync({ practiceId: confirmAction.practice.id });
          } else {
            await deleteMutation.mutateAsync({ practiceId: confirmAction.practice.id });
          }
        }}
      />
    </>
  );
};
