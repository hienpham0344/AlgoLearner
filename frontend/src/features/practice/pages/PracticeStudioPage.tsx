import React, { useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, RotateCcw, Search } from 'lucide-react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { FilterSelect } from '@/components/ui/FilterSelect';
import { classroomApi, classroomKeys } from '@/features/classroom/api/classroomApi';
import { useClassroomPrimaryOutlet } from '@/features/classroom/components/ClassroomShell';
import { readStoredClassrooms, readStoredPersona } from '@/features/classroom/mock/useClassroomStore';
import {
  classifyPracticeError,
  practiceApi,
  practiceKeys,
} from '../api/practiceApi';
import { ClassroomAtelier } from '../components/classroom/ClassroomAtelier';
import { OpenTextbookWorkbench } from '../components/classroom/OpenTextbookWorkbench';
import { PublicProblemGallery } from './PublicProblemGallery';
import type {
  PracticeLanguage,
  PracticeLibraryItem,
  PracticeProblemType,
} from '../types';
import {
  buildProblemWorkspacePath,
  formatLanguageLabel,
} from '../utils/practiceFormatters';
import { hasAnySavedDraft, readRecentDrafts } from '../utils/practiceStorage';
import { runViewTransition } from '../utils/viewTransition';
import '../styles/practice.css';

type StatusFilter = 'all' | 'unsolved' | 'in_progress' | 'completed';
type FormatFilter = 'all' | PracticeProblemType;
type LanguageFilter = 'all' | PracticeLanguage;
type SortOrder = 'newest' | 'title_asc';

export const PracticeStudioPage: React.FC = () => {
  const outletModel = useClassroomPrimaryOutlet();
  const isEmbeddedInClassroomShell = outletModel !== null;
  const { id: routeClassroomId } = useParams<{ id: string }>();
  const { user } = useAuth();
  const isDemoMode = useIsDemoMode();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const scopeParam = searchParams.get('scope') === 'public' || user?.role === 'TEACHER' ? 'public' : 'classroom';
  const activeScope = routeClassroomId ? 'classroom' : scopeParam;

  const page = Math.max(0, Number(searchParams.get('page') || '0') || 0);
  const searchQuery = searchParams.get('q') || '';
  const statusFilter = (searchParams.get('status') as StatusFilter) || 'all';
  const formatFilter = (searchParams.get('format') as FormatFilter) || 'all';
  const langFilter = (searchParams.get('lang') as LanguageFilter) || 'all';
  const sortOrder = (searchParams.get('sort') as SortOrder) || 'newest';
  const selectedItemId = searchParams.get('selected');

  const updateParams = (updates: Record<string, string | null>, animate = false) => {
    const apply = () => {
      const next = new URLSearchParams(searchParams);
      Object.entries(updates).forEach(([key, value]) => {
        if (!value || value === 'all' || (key === 'page' && value === '0') || (key === 'sort' && value === 'newest')) {
          next.delete(key);
        } else {
          next.set(key, value);
        }
      });
      setSearchParams(next, { replace: true });
    };
    if (animate) runViewTransition(apply);
    else apply();
  };

  const isStudent = user?.role === 'STUDENT';
  const canBrowsePublic = user?.role === 'STUDENT' || user?.role === 'TEACHER';
  const canAccessStudio = activeScope === 'public' ? canBrowsePublic : isStudent;
  const userId = user?.id || '';

  const classesQuery = useQuery({
    queryKey: [...classroomKeys.list(page), isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        const persona = readStoredPersona('STUDENT');
        const enrolled = readStoredClassrooms().filter(
          cls =>
            cls.status === 'ACTIVE' &&
            cls.members.some(m => m.studentId === persona.id && m.status === 'ACTIVE'),
        );
        return {
          items: enrolled.slice(page * 20, (page + 1) * 20).map(c => ({
            id: c.id,
            name: c.name,
            description: c.description,
            status: c.status,
            classCode: c.classCode,
            codeExpiresAt: c.codeExpiresAt,
            codeLocked: c.codeLocked,
            joiningOpen: c.joiningOpen,
            joinMode: c.joinMode,
            ownerId: c.ownerId,
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
          })),
          pagination: {
            page,
            size: 20,
            totalElements: enrolled.length,
            totalPages: Math.ceil(enrolled.length / 20),
            isFirst: page === 0,
            isLast: page >= Math.ceil(enrolled.length / 20) - 1,
          },
        };
      }
      return classroomApi.list(page);
    },
    enabled: isStudent && !isEmbeddedInClassroomShell,
    retry: false,
    staleTime: 30_000,
  });

  const enrolledClassrooms = classesQuery.data?.items ?? [];
  const selectedClassroomId = routeClassroomId || searchParams.get('classId') || '';

  const classroomDetailQuery = useQuery({
    queryKey: [...classroomKeys.detail(selectedClassroomId), isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        const found = readStoredClassrooms().find(c => c.id === selectedClassroomId);
        if (found) {
          return {
            id: found.id,
            name: found.name,
            description: found.description,
            status: found.status,
            classCode: found.classCode,
            codeExpiresAt: found.codeExpiresAt,
            codeLocked: found.codeLocked,
            joiningOpen: found.joiningOpen,
            joinMode: found.joinMode,
            ownerId: found.ownerId,
            createdAt: found.createdAt,
            updatedAt: found.updatedAt,
          };
        }
      }
      return classroomApi.get(selectedClassroomId);
    },
    enabled: isStudent && Boolean(selectedClassroomId) && !isEmbeddedInClassroomShell,
    retry: false,
  });

  const classPracticesQuery = useQuery({
    queryKey: practiceKeys.classList(selectedClassroomId, page),
    queryFn: () => practiceApi.list(selectedClassroomId, page),
    enabled:
      isStudent &&
      activeScope === 'classroom' &&
      Boolean(selectedClassroomId) &&
      (!isEmbeddedInClassroomShell || outletModel.canAccess),
    retry: false,
  });

  const activeClassroomName =
    outletModel?.classroom?.name ||
    classroomDetailQuery.data?.name ||
    enrolledClassrooms.find(c => c.id === selectedClassroomId)?.name ||
    null;

  const normalizedItems: PracticeLibraryItem[] = useMemo(() => {
    return (classPracticesQuery.data?.items ?? []).map(item => {
      const completed = item.completionStatus === 'COMPLETED';
      const inProgress =
        !completed && hasAnySavedDraft(userId, 'classroom', item.classroomId, item.id);
      return {
        id: item.id,
        scope: 'classroom',
        classroomId: item.classroomId,
        classroomName: activeClassroomName,
        lessonId: item.lessonId,
        title: item.title,
        problemType: item.problemType,
        allowedLanguages: item.allowedLanguages,
        timeLimitMs: item.timeLimitMs,
        memoryLimitMb: item.memoryLimitMb,
        available: item.available,
        completionStatus: completed ? 'COMPLETED' : inProgress ? 'IN_PROGRESS' : 'UNSOLVED',
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      };
    });
  }, [classPracticesQuery.data, userId, activeClassroomName]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = normalizedItems.filter(item => {
      if (q && !item.title.toLowerCase().includes(q)) return false;
      if (statusFilter === 'completed' && item.completionStatus !== 'COMPLETED') return false;
      if (statusFilter === 'in_progress' && item.completionStatus !== 'IN_PROGRESS') return false;
      if (statusFilter === 'unsolved' && item.completionStatus !== 'UNSOLVED') return false;
      if (formatFilter !== 'all' && item.problemType !== formatFilter) return false;
      if (langFilter !== 'all' && !item.allowedLanguages.includes(langFilter)) return false;
      return true;
    });

    if (sortOrder === 'title_asc') {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    return list;
  }, [normalizedItems, searchQuery, statusFilter, formatFilter, langFilter, sortOrder]);

  const availableFormats = Array.from(
    new Set([
      ...normalizedItems.map(item => item.problemType).filter((v): v is PracticeProblemType => v !== null),
      ...(formatFilter !== 'all' ? [formatFilter] : []),
    ]),
  );
  const availableLanguages = Array.from(
    new Set([
      ...normalizedItems.flatMap(item => item.allowedLanguages),
      ...(langFilter !== 'all' ? [langFilter] : []),
    ]),
  );

  const selectedItem = filteredItems.find(item => item.id === selectedItemId) ?? filteredItems[0] ?? null;

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const classroomDraft = useMemo(() => {
    const allDrafts = readRecentDrafts(userId);
    if (!selectedClassroomId) return null;
    return (
      allDrafts.find(d => d.scope === 'classroom' && d.classroomId === selectedClassroomId) ?? null
    );
  }, [userId, selectedClassroomId]);

  const recentDraft = useMemo(() => {
    const allDrafts = readRecentDrafts(userId);
    if (activeScope === 'public') {
      return allDrafts.find(d => d.scope === 'public') ?? null;
    }
    return allDrafts.find(d => d.scope === 'classroom') ?? allDrafts[0] ?? null;
  }, [userId, activeScope]);

  const returnParams = new URLSearchParams(searchParams);
  if (selectedItem) returnParams.set('selected', selectedItem.id);
  const returnContext = `${location.pathname}?${returnParams.toString()}`;

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    statusFilter !== 'all' ||
    formatFilter !== 'all' ||
    langFilter !== 'all' ||
    sortOrder !== 'newest';

  const pagination = classPracticesQuery.data?.pagination;

  const publicBreadcrumb = (
    <>
      <span>Workspace</span>
      <ChevronRight size={13} aria-hidden="true" />
      <Link to="/practice" className="hover:underline">
        Coding practice
      </Link>
      <ChevronRight size={13} aria-hidden="true" />
      <span>Public catalog</span>
    </>
  );

  const atelierBreadcrumb = (
    <>
      <span>Workspace</span>
      <ChevronRight size={13} aria-hidden="true" />
      <span>Coding practice</span>
    </>
  );

  const classLibraryBreadcrumb = (
    <>
      <span>Workspace</span>
      <ChevronRight size={13} aria-hidden="true" />
      <Link to="/practice" className="hover:underline">
        Coding practice
      </Link>
      <ChevronRight size={13} aria-hidden="true" />
      <span>{activeClassroomName || 'Class library'}</span>
    </>
  );

  if (activeScope === 'public' && canBrowsePublic) {
    return (
      <WorkspaceLayout
        role={user?.role === 'TEACHER' ? 'TEACHER' : 'STUDENT'}
        mainClassName="practice-page"
        breadcrumb={publicBreadcrumb}
      >
        <PublicProblemGallery
          userId={userId}
          canContribute={user?.role === 'TEACHER'}
          recentDraft={recentDraft}
          onSwitchToClassroom={() => updateParams({ scope: null, page: '0', selected: null }, true)}
        />
      </WorkspaceLayout>
    );
  }

  if (activeScope === 'classroom' && !selectedClassroomId && isStudent) {
    return (
      <WorkspaceLayout
        role="STUDENT"
        mainClassName="practice-page"
        breadcrumb={atelierBreadcrumb}
      >
        <ClassroomAtelier
          classrooms={enrolledClassrooms}
          total={classesQuery.data?.pagination.totalElements ?? 0}
          page={page}
          totalPages={classesQuery.data?.pagination.totalPages ?? 0}
          pending={classesQuery.isPending}
          error={classesQuery.error}
          recentDraft={recentDraft}
          onRetry={() => void classesQuery.refetch()}
          onPageChange={next => updateParams({ page: String(next) })}
          onSwitchToPublic={() => updateParams({ scope: 'public', page: '0', selected: null }, true)}
        />
      </WorkspaceLayout>
    );
  }

  const classLibraryContent = (
    <div
      className={
        isEmbeddedInClassroomShell
          ? 'practice-studio practice-studio--embedded practice-view-enter'
          : 'practice-studio practice-view-enter'
      }
    >
      <header className="practice-editorial-top open-textbook-class-header">
        <div>
          {routeClassroomId && (
            <Link to="/practice" className="practice-back-crumb open-textbook-parent">
              <ArrowLeft size={14} aria-hidden="true" />
              <span>All classrooms</span>
            </Link>
          )}
          {isEmbeddedInClassroomShell ? (
            <h2 className="text-xl font-bold tracking-tight text-slate-900">Class practice</h2>
          ) : (
            <h1>{activeClassroomName || 'Class practice'}</h1>
          )}
          <p>Practice at your own pace. No deadline, no grade, unlimited attempts.</p>
        </div>
        {classroomDraft && (
          <Link
            className="practice-inline-resume"
            to={buildProblemWorkspacePath(
              classroomDraft.scope,
              classroomDraft.classroomId,
              classroomDraft.problemId,
              returnContext,
            )}
          >
            <span className="practice-inline-resume-tag">CONTINUE DRAFT</span>
            <strong>{classroomDraft.title}</strong>
          </Link>
        )}
      </header>

        {!canAccessStudio ? (
          <div role="alert" className="py-12 border-b border-slate-300 text-sm text-slate-700">
            Student Practice is restricted to active student accounts.
          </div>
        ) : (
          <section className="practice-library-section" aria-label="Class problem library">
            {/* Single-row Unified Control Toolbar */}
            <div className="practice-unified-controls">
              <div className="practice-toolbar">
                <div className="practice-toolbar-left">
                  <label className="practice-search-box">
                    <Search size={15} className="text-slate-500 shrink-0" aria-hidden="true" />
                    <span className="sr-only">Search problems by title</span>
                    <input
                      ref={searchInputRef}
                      type="search"
                      value={searchQuery}
                      onChange={event => updateParams({ q: event.target.value, page: '0' })}
                      placeholder="Search problems…"
                    />
                    <kbd>Ctrl K</kbd>
                  </label>
                </div>

                <div className="practice-toolbar-right">
                  <FilterSelect
                    label="Status filter"
                    value={statusFilter}
                    options={[
                      { value: 'all', label: 'All statuses' },
                      { value: 'unsolved', label: 'Unsolved' },
                      { value: 'in_progress', label: 'In progress' },
                      { value: 'completed', label: 'Completed' },
                    ]}
                    onValueChange={value => updateParams({ status: value, page: '0' })}
                  />

                  <FilterSelect
                    label="Problem format"
                    value={formatFilter}
                    options={[
                      { value: 'all', label: 'All formats' },
                      ...availableFormats.map(value => ({
                        value,
                        label: value === 'FUNCTION_METHOD' ? 'Function / Method' : 'Standard I/O',
                      })),
                    ]}
                    onValueChange={value => updateParams({ format: value, page: '0' })}
                  />

                  <FilterSelect
                    label="Language filter"
                    value={langFilter}
                    options={[
                      { value: 'all', label: 'All languages' },
                      ...availableLanguages.map(value => ({
                        value,
                        label: formatLanguageLabel(value),
                      })),
                    ]}
                    onValueChange={value => updateParams({ lang: value, page: '0' })}
                  />

                  <FilterSelect
                    label="Sort problems"
                    value={sortOrder}
                    options={[
                      { value: 'newest', label: 'Newest first' },
                      { value: 'title_asc', label: 'Title A–Z' },
                    ]}
                    onValueChange={value => updateParams({ sort: value })}
                  />

                  {hasActiveFilters && (
                    <button
                      type="button"
                      className="practice-clear-btn inline-flex items-center gap-1"
                      onClick={() =>
                        updateParams({
                          q: null,
                          status: null,
                          format: null,
                          lang: null,
                          sort: null,
                        })
                      }
                    >
                      <RotateCcw size={12} aria-hidden="true" />
                      <span>Reset filters</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {classPracticesQuery.isPending ? (
              <div role="status" className="py-10 space-y-3 border-t border-slate-300">
                {[0, 1, 2, 3].map(idx => (
                  <div key={idx} className="h-12 w-full rounded bg-slate-200/70 animate-pulse" />
                ))}
                <span className="sr-only">Loading problems…</span>
              </div>
            ) : classPracticesQuery.isError ? (
              <div role="alert" className="py-10 border-t border-slate-300 space-y-3">
                <p className="text-sm font-semibold text-rose-900">
                  {classifyPracticeError(classPracticesQuery.error).heading}
                </p>
                <p className="text-xs text-slate-600">
                  {classifyPracticeError(classPracticesQuery.error).message}
                </p>
                <button
                  type="button"
                  className="practice-btn-secondary"
                  onClick={() => void classPracticesQuery.refetch()}
                >
                  Try again
                </button>
              </div>
            ) : normalizedItems.length === 0 ? (
              <div className="py-12 border-t border-slate-300 space-y-2">
                <p className="text-sm font-semibold text-slate-900">
                  No published practice problems yet.
                </p>
                <p className="text-xs text-slate-600">
                  Published coding problems for this classroom will appear here automatically.
                </p>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="py-12 border-t border-slate-300 space-y-3">
                <p className="text-sm font-semibold text-slate-900">
                  No problems match your current search or filters.
                </p>
                <button
                  type="button"
                  className="practice-btn-secondary"
                  onClick={() =>
                    updateParams({
                      q: null,
                      status: null,
                      format: null,
                      lang: null,
                      sort: null,
                    })
                  }
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <OpenTextbookWorkbench
                items={filteredItems}
                selected={selectedItem!}
                returnContext={returnContext}
                onSelect={id => updateParams({ selected: id })}
                page={page}
                totalPages={pagination?.totalPages ?? 1}
                totalElements={pagination?.totalElements ?? filteredItems.length}
                onPageChange={next => updateParams({ page: String(next), selected: null })}
              />
            )}
          </section>
        )}
      </div>
  );

  if (isEmbeddedInClassroomShell) {
    return classLibraryContent;
  }

  return (
    <WorkspaceLayout
      role="STUDENT"
      mainClassName="practice-page practice-class-library-page"
      breadcrumb={classLibraryBreadcrumb}
    >
      {classLibraryContent}
    </WorkspaceLayout>
  );
};
