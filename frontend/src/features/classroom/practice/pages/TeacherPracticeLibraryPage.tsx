import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ShieldAlert } from 'lucide-react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ClassroomLayout } from '@/features/classroom/components/ClassroomLayout';
import { ConfirmationModal } from '@/features/classroom/components/ConfirmationModal';
import { classroomApi, classroomKeys } from '@/features/classroom/api/classroomApi';
import { lessonApi, lessonKeys } from '@/features/classroom/lessons/api/lessonApi';
import { useAuth } from '@/hooks/useAuth';
import { classifyTeacherPracticeError, teacherPracticeApi } from '../api/teacherPracticeApi';
import { teacherPracticeKeys } from '../api/teacherPracticeKeys';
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
import { runViewTransition } from '../utils/practiceFormatters';
import 'katex/dist/katex.min.css';
import '../styles/teacher-practice.css';

type LibraryConfirmAction =
  | { type: 'archive'; practice: PracticeSummary }
  | { type: 'delete'; practice: PracticeSummary }
  | null;

const LIBRARY_STATE_KEY = (classroomId: string) => `ps-library-search:${classroomId}`;

/**
 * Practice Studio — Full-width Linear + Editorial exercise management workspace.
 * Combines confident typography, asymmetric summary bar, cohesive filter toolbar,
 * proportional exercise table, and optional right-side contextual Quick Preview panel.
 */
export const TeacherPracticeLibraryPage: React.FC = () => {
  const { id: classroomId = '' } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [page, setPage] = useState(0);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<LibraryConfirmAction>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const previewTriggerRef = useRef<HTMLElement | null>(null);

  const legacySelected = searchParams.get('selected');
  const legacyTab = searchParams.get('tab');

  const statusParam = searchParams.get('status');
  const statusFilter: LibraryStatusFilter =
    statusParam === 'DRAFT' || statusParam === 'PUBLISHED' || statusParam === 'ARCHIVED'
      ? statusParam
      : 'ALL';
  const searchQuery = searchParams.get('q') ?? '';
  const sortParam = searchParams.get('sort');
  const sortOrder: LibrarySortOrder =
    sortParam === 'created_desc' || sortParam === 'title_asc' ? sortParam : 'updated_desc';

  const isTeacherRole = !user || user.role === 'TEACHER';

  const persona = {
    id: user?.id || '',
    username: user?.username || '',
    email: user?.email || '',
    fullName: user?.fullName || user?.username || 'Teacher',
    role: 'TEACHER' as const,
  };

  const classroomQuery = useQuery({
    queryKey: classroomKeys.detail(classroomId),
    queryFn: () => classroomApi.get(classroomId),
    enabled: Boolean(classroomId && isTeacherRole),
    retry: false,
  });

  const listQuery = useQuery({
    queryKey: teacherPracticeKeys.classList(classroomId, page),
    queryFn: ({ signal }) => teacherPracticeApi.list(classroomId, page, 50, signal),
    enabled: Boolean(classroomId && isTeacherRole),
    retry: false,
  });

  const lessonsQuery = useQuery({
    queryKey: lessonKeys.list(user?.id || '', classroomId, 0),
    queryFn: ({ signal }) => lessonApi.list(classroomId, 0, signal),
    enabled: Boolean(classroomId && user?.id && isTeacherRole),
    retry: false,
  });

  const previewDetailQuery = useQuery({
    queryKey: teacherPracticeKeys.detail(classroomId, previewId ?? ''),
    queryFn: ({ signal }) => teacherPracticeApi.get(classroomId, previewId!, signal),
    enabled: Boolean(classroomId && previewId && isTeacherRole),
    retry: false,
  });

  const lessonTitles = useMemo(() => {
    const map = new Map<string, string>();
    for (const lesson of lessonsQuery.data?.items ?? []) {
      map.set(lesson.id, lesson.title);
    }
    return map;
  }, [lessonsQuery.data]);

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
    try {
      sessionStorage.setItem(LIBRARY_STATE_KEY(classroomId), next.toString());
    } catch {
      // SessionStorage unavailable in restricted tabs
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

  const classroom = classroomQuery.data;
  const classroomArchived = classroom?.status === 'ARCHIVED';
  const isOwnerConflict =
    (classroomQuery.error && classifyTeacherPracticeError(classroomQuery.error).status === 403) ||
    (listQuery.error && classifyTeacherPracticeError(listQuery.error).status === 403) ||
    Boolean(classroom && user?.id && classroom.ownerId !== user.id);

  if (isOwnerConflict) {
    return (
      <ClassroomLayout role="TEACHER" persona={persona} breadcrumbChild="Practice Studio">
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
      </ClassroomLayout>
    );
  }

  const totalExercises = listQuery.data?.pagination.totalElements ?? items.length;
  const hasMultiplePages = (listQuery.data?.pagination.totalPages ?? 1) > 1;
  const previewSummary = items.find(i => i.id === previewId) ?? null;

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
    <ClassroomLayout role="TEACHER" persona={persona} breadcrumbChild="Practice Studio">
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
    </ClassroomLayout>
  );
};
