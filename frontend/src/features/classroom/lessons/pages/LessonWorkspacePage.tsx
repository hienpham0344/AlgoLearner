import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, CheckCircle2, Clock, FileText, Plus, Search } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { ClassroomShell, useClassroomPrimaryOutlet } from '../../components/ClassroomShell';
import { useClassroomSource } from '../../context/ClassroomSourceContext';
import type { ClassroomShellModel } from '../../hooks/useClassroomShellData';
import { classroomHref } from '../../navigation/classroomNavigation';
import { lessonApi, lessonError, lessonKeys, lessonListQueryKey } from '../api/lessonApi';
import { lessonMockStore } from '../mock/lessonMockStore';
import {
  estimateReadingMinutes,
  extractLessonOutline,
  readSavedLessonProgress,
  saveLessonReadProgress,
} from '../lessonReading';
import { canCompleteLesson, lessonDate, resolveLessonActivityPath, visibleLessons } from '../lessonRules';
import type { PaginatedData } from '@/types/api';
import type { Lesson, LessonInput, LessonRole } from '../types';
import { LessonEditor } from '../components/LessonEditor';
import { LessonContent } from '../components/LessonContent';
import { LessonAttachments } from '../components/LessonAttachments';
import { LessonProgress } from '../components/LessonProgress';
import { StudentLessonNotebook } from '../components/StudentLessonNotebook';
import { LessonStatusAction } from '../components/LessonStatusAction';
import { LessonConfirm, LessonErrorState, LessonPagination } from '../components/LessonState';
import { InteractiveCourseBackground } from '@/features/dashboard/components/InteractiveCourseBackground';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { LessonDetailSkeleton, LessonListRow, LessonListRowSkeleton, LessonReadingPanel, LessonValue } from '../components/LessonLoading';
import 'katex/dist/katex.min.css';
import '../styles/lessons.css';
import '../styles/study-notebook.css';

export function LessonWorkspacePage({ role }: { role: LessonRole }) {
  const outletModel = useClassroomPrimaryOutlet();
  const { user, isLoading } = useAuth();
  if (isLoading) return <LoadingScreen variant="page" message="Loading account…" />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <div className="p-8" role="alert">This lesson workspace is for {role.toLowerCase()} accounts. <Link to="/classrooms">Open my classrooms</Link></div>;
  return <LessonScope role={role} outletModel={outletModel} />;
}

function LessonScope({ role, outletModel }: { role: LessonRole; outletModel: ClassroomShellModel | null }) {
  const { id = '', lessonId } = useParams<{ id: string; lessonId: string }>();

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [id, lessonId]);

  if (!lessonId && outletModel) {
    return <LessonWorkspaceContent model={outletModel} authRole={role} lessonId={lessonId} />;
  }

  const isNotebookDetail = Boolean(lessonId) && lessonId !== 'new';
  return <ClassroomShell classId={id} role={role} level={lessonId ? 'detail' : 'primary'} section="lessons"
    hideBackBar={isNotebookDetail}
    className={isNotebookDetail ? 'lesson-shell lesson-shell--notebook' : 'lesson-shell'}
    breadcrumbChild={lessonId === 'new' ? 'New lesson' : 'Lesson detail'}>
    {model => <LessonWorkspaceContent model={model} authRole={role} lessonId={lessonId} />}
  </ClassroomShell>;
}

function LessonWorkspaceContent({ model, authRole, lessonId }: {
  model: ClassroomShellModel;
  authRole: LessonRole;
  lessonId?: string;
}) {
  const source = useClassroomSource();
  const classroom = model.classroom;
  if (!classroom && !model.isLoading) return null;
  const viewRole = source.effectiveRole === 'TEACHER' ? 'TEACHER' : 'STUDENT';
  const writable = Boolean(classroom && classroom.status === 'ACTIVE' && !source.isPreview);
  const classroomName = classroom?.name || 'Classroom';

  // The shell checks ownership using authRole and ACTIVE membership for prototype students.
  return <div className="lesson-workspace" id="lesson-main">
    {classroom?.status === 'ARCHIVED' && <p className="lesson-alert" role="status">This classroom is archived. Lessons are read-only.</p>}
    {!lessonId ? <LessonList key={`${model.classId}-${source.isPreview}`} classId={model.classId}
      classroomName={classroomName} userId={model.persona.id} role={viewRole} writable={writable}
      metadataPending={model.isLoading || !model.canAccess} />
      : !classroom ? <LessonDetailSkeleton
          backTo={classroomHref({ role: authRole, classId: model.classId, section: 'lessons', preview: source.isPreview })}
          classroomBase={classroomHref({ role: authRole, classId: model.classId, section: 'overview', preview: source.isPreview })}
          classroomName={classroomName}
        />
      : lessonId === 'new' ? authRole === 'TEACHER' && writable
        ? <LessonDetail key="new" classId={model.classId} classroomName={classroomName} userId={model.persona.id} role={authRole} writable create />
        : <LessonErrorState error={new Error('You cannot create lessons in this classroom.')} />
      : <LessonDetail key={`${model.classId}-${lessonId}-${source.isPreview}`} classId={model.classId}
        classroomName={classroomName} classroomCode={classroom.classCode} userId={model.persona.id} role={authRole} lessonId={lessonId} writable={writable} />}
  </div>;
}

function lessonHref(base: string, lessonId: string): string {
  const [pathname, search] = base.split('?');
  return `${pathname}/${encodeURIComponent(lessonId)}${search ? `?${search}` : ''}`;
}

type LessonFilter = 'ALL' | 'TODO' | 'COMPLETED' | 'PUBLISHED' | 'DRAFT' | 'ARCHIVED';

function LessonList({
  classId,
  classroomName,
  userId,
  role,
  writable,
  metadataPending = false,
}: {
  classId: string;
  classroomName: string;
  userId: string;
  role: LessonRole;
  writable: boolean;
  metadataPending?: boolean;
}) {
  const source = useClassroomSource();
  const isPrototypeDemo = source.lesson === 'mock';
  const classroomBase = classroomHref({ role: source.authRole, classId, section: 'overview', preview: source.isPreview });
  const lessonsBase = classroomHref({ role: source.authRole, classId, section: 'lessons', preview: source.isPreview });
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState<LessonFilter>('ALL');
  const [search, setSearch] = useState('');

  const query = useQuery({
    queryKey: lessonListQueryKey({ userId, classId, page, source: source.lesson, viewRole: role, preview: source.isPreview }),
    queryFn: ({ signal }) => isPrototypeDemo
      ? Promise.resolve(lessonMockStore.list(classId, role, userId, page))
      : lessonApi.list(classId, page, signal),
    enabled: !metadataPending,
    retry: false,
    staleTime: 0,
    refetchInterval: !metadataPending && !isPrototypeDemo && role === 'STUDENT' ? 15_000 : false,
  });

  const pending = metadataPending || query.isPending;
  const items = visibleLessons(metadataPending ? [] : query.data?.items || [], role).map(lesson =>
    source.isPreview ? { ...lesson, progress: null } : lesson);
  const publishedItems = items.filter(item => item.status === 'PUBLISHED');
  const completedCount = publishedItems.filter(item => Boolean(item.progress?.completed)).length;
  const remainingItems = publishedItems.filter(item => !item.progress?.completed);
  const nextLesson = remainingItems[0] || null;
  const coursePercent = publishedItems.length > 0 ? Math.round((completedCount / publishedItems.length) * 100) : 0;
  const remainingMinutes = remainingItems.reduce((sum, item) => sum + estimateReadingMinutes(item), 0);
  const draftCount = items.filter(item => item.status === 'DRAFT').length;
  const archivedCount = items.filter(item => item.status === 'ARCHIVED').length;

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(lesson => {
      if (filter === 'TODO' && lesson.progress?.completed) return false;
      if (filter === 'COMPLETED' && !lesson.progress?.completed) return false;
      if (filter === 'PUBLISHED' && lesson.status !== 'PUBLISHED') return false;
      if (filter === 'DRAFT' && lesson.status !== 'DRAFT') return false;
      if (filter === 'ARCHIVED' && lesson.status !== 'ARCHIVED') return false;
      if (!q) return true;
      return lesson.title.toLowerCase().includes(q);
    });
  }, [items, filter, search]);

  const filterOptions: Array<{ id: LessonFilter; label: string; count: number }> =
    source.isPreview ? [{ id: 'ALL', label: 'All lessons', count: items.length }] : role === 'STUDENT'
      ? [
          { id: 'ALL', label: 'All lessons', count: items.length },
          { id: 'TODO', label: 'Remaining', count: remainingItems.length },
          { id: 'COMPLETED', label: 'Completed', count: completedCount },
        ]
      : [
          { id: 'ALL', label: 'All', count: items.length },
          { id: 'PUBLISHED', label: 'Published', count: publishedItems.length },
          { id: 'DRAFT', label: 'Drafts', count: draftCount },
          { id: 'ARCHIVED', label: 'Archived', count: archivedCount },
        ];

  return <>
    {!metadataPending && query.isError ? <LessonErrorState error={query.error} retry={() => void query.refetch()} /> : (
      <div className="lesson-list-layout">
        {/* Left Primary Column: Curriculum Filter + Lesson Cards */}
        <div className="lesson-list-main">
          <div className="lesson-library-bar">
            <div>
              <h2>Your curriculum</h2>
              <p className="lesson-muted">{role === 'TEACHER' ? 'Drafts, published lessons and your archive.' : 'Published lessons from your teacher.'}</p>
            </div>
            {role === 'TEACHER' && (metadataPending
              ? <button type="button" className="lesson-button shrink-0" disabled><Plus size={16} aria-hidden="true" /><span>Create lesson</span></button>
              : writable && <Link className="lesson-button shrink-0" to={lessonHref(lessonsBase, 'new')}><Plus size={16} aria-hidden="true" /><span>Create lesson</span></Link>)}
          </div>

          {!pending && items.length === 0 ? (
            <section className="lesson-panel lesson-empty classroom-content-reveal">
              <BookOpen size={32} strokeWidth={1.4} aria-hidden="true" />
              <h2>{role === 'TEACHER' ? 'A good lesson starts with an idea.' : 'Your next lesson is on its way.'}</h2>
              <p className="lesson-muted">{role === 'TEACHER' ? 'Create a draft, add your notes and publish when it is ready.' : 'Published lessons will appear here when your teacher shares them.'}</p>
              {role === 'TEACHER' && writable && <Link className="lesson-button" to={lessonHref(lessonsBase, 'new')}><Plus size={16} aria-hidden="true" />Create first lesson</Link>}
            </section>
          ) : (
            <>
              <div className="lesson-filter-bar" inert={metadataPending || undefined}>
              <div className="lesson-filter-tabs" role="tablist" aria-label="Filter lessons">
                {filterOptions.map((option, index) => (
                  <button
                    key={option.id}
                    type="button"
                    role="tab"
                    tabIndex={filter === option.id ? 0 : -1}
                    aria-selected={filter === option.id}
                    data-active={filter === option.id}
                    className="lesson-filter-pill"
                    onClick={() => setFilter(option.id)}
                    onKeyDown={event => {
                      let nextIndex: number | null = null;
                      if (event.key === 'ArrowRight') nextIndex = (index + 1) % filterOptions.length;
                      else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + filterOptions.length) % filterOptions.length;
                      else if (event.key === 'Home') nextIndex = 0;
                      else if (event.key === 'End') nextIndex = filterOptions.length - 1;
                      if (nextIndex === null) return;
                      event.preventDefault();
                      setFilter(filterOptions[nextIndex].id);
                      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus();
                    }}
                  >
                    <span>{option.label}</span>
                    <span className="lesson-filter-count">{pending ? <LessonValue className="lesson-loading-number" /> : option.count}</span>
                  </button>
                ))}
              </div>

              <div className="lesson-search">
                <Search size={14} className="lesson-search-icon" aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search lessons..."
                  aria-label="Search curriculum lessons"
                />
              </div>
            </div>

            {pending ? (
              <div role="status"><span className="sr-only">Loading lessons…</span><ol className="lesson-list" aria-busy="true">
                {[0, 1, 2].map(row => <li key={row}><LessonListRowSkeleton role={role} /></li>)}
              </ol></div>
            ) : filteredItems.length === 0 ? (
              <div className="lesson-panel text-center py-10 space-y-3 classroom-content-reveal">
                <p className="text-sm font-semibold text-slate-900">No matching lessons found</p>
                <p className="lesson-muted">Adjust the status filter or search query to see all lessons.</p>
                <button
                  type="button"
                  className="lesson-button secondary"
                  onClick={() => { setFilter('ALL'); setSearch(''); }}
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <ol className="lesson-list classroom-content-reveal">
                {filteredItems.map((lesson) => {
                  const originalIdx = items.findIndex(item => item.id === lesson.id);
                  const completed = role === 'STUDENT' && Boolean(lesson.progress?.completed);
                  const readMinutes = estimateReadingMinutes(lesson);

                  return (
                    <li key={lesson.id}>
                      <LessonListRow
                        href={lessonHref(lessonsBase, lesson.id)}
                        completed={completed}
                        status={lesson.status}
                        number={String(page * 20 + originalIdx + 1).padStart(2, '0')}
                        metadata={<>
                          <StatusBadge status={lesson.status} />
                          {completed && <span className="lesson-completed"><CheckCircle2 size={13} aria-hidden="true" />Completed</span>}
                          <span className="lesson-duration"><Clock size={12} aria-hidden="true" />~{readMinutes} min read</span>
                        </>}
                        title={lesson.title}
                        description={<>{lesson.completionMode === 'MANUAL' ? 'Mark complete when you are ready' : 'Complete linked assignments or quizzes'} · {lesson.materialCount ?? lesson.attachments.length} materials</>}
                        updated={<>Updated {lessonDate(lesson.updatedAt)} · UTC+7</>}
                        action={<>{role === 'TEACHER' ? 'Manage' : completed ? 'Review' : 'Open lesson'}<ArrowUpRight size={15} /></>}
                        quickAction={role === 'TEACHER' && writable ? <LessonStatusAction classId={classId} userId={userId} lesson={lesson} /> : undefined}
                      />
                    </li>
                  );
                })}
              </ol>
            )}
            <LessonPagination page={page} totalPages={metadataPending ? 0 : query.data?.pagination.totalPages || 0} onPage={setPage} />
            </>
          )}
          </div>

          {/* Right Sticky Context Rail: Progress / Up Next / Class Navigation */}
          <aside className="lesson-list-rail" aria-label="Curriculum overview">
            {role === 'STUDENT' ? (
              <div className="lesson-rail-card" data-completed={publishedItems.length > 0 && completedCount === publishedItems.length}>
                <div className="lesson-rail-head">
                  <span className="lesson-rail-eyebrow">COURSE PROGRESS</span>
                  {!source.isPreview && <span className="lesson-rail-pct">{pending ? <LessonValue className="lesson-loading-number" /> : `${coursePercent}%`}</span>}
                </div>
                {source.isPreview ? <p className="lesson-rail-meta">Student preview · Progress is not tracked.</p> : <>
                <div className="lesson-meter-track" role={pending ? undefined : "progressbar"} aria-label="Course completion" aria-valuemin={pending ? undefined : 0} aria-valuemax={pending ? undefined : 100} aria-valuenow={pending ? undefined : coursePercent}>
                  <div className="lesson-meter-fill" style={{ width: `${coursePercent}%` }} />
                </div>
                <p className="lesson-rail-meta">
                  {pending ? <LessonValue /> : <>{completedCount} of {publishedItems.length} published lessons completed
                  {remainingMinutes > 0 ? ` · ~${remainingMinutes} min remaining` : ''}</>}
                </p>
                </>}

                {pending ? <div className="mt-4 pt-4 border-t border-slate-200 space-y-2.5"><span className="lesson-rail-eyebrow block">UP NEXT</span><LessonValue /></div> : nextLesson ? (
                  <div className="mt-4 pt-4 border-t border-slate-200 space-y-2.5">
                    <span className="lesson-rail-eyebrow block">UP NEXT</span>
                    <p className="text-sm font-bold text-slate-900 leading-snug">{nextLesson.title}</p>
                    <Link to={lessonHref(lessonsBase, nextLesson.id)} className="lesson-button w-full">
                      <span>Continue next lesson</span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  </div>
                ) : publishedItems.length > 0 ? (
                  <div className="mt-4 pt-4 border-t border-slate-200 space-y-2.5">
                    <p className="lesson-completed"><CheckCircle2 size={14} aria-hidden="true" />All lessons completed</p>
                    <Link to={lessonHref(lessonsBase, publishedItems[0].id)} className="lesson-button secondary w-full">
                      <span>Review from lesson 01</span>
                    </Link>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="lesson-rail-card space-y-3">
                <div className="lesson-rail-head">
                  <span className="lesson-rail-eyebrow">CURRICULUM STATUS</span>
                  <span className="text-xs font-mono font-bold text-slate-700">{pending ? <LessonValue className="lesson-loading-number" /> : items.length} total</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                    <strong className="block text-base font-extrabold text-emerald-800">{pending ? <LessonValue className="lesson-loading-number" /> : publishedItems.length}</strong>
                    <span className="text-[11px] font-semibold text-emerald-700">Published</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                    <strong className="block text-base font-extrabold text-amber-800">{pending ? <LessonValue className="lesson-loading-number" /> : draftCount}</strong>
                    <span className="text-[11px] font-semibold text-amber-700">Drafts</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-100 border border-slate-200">
                    <strong className="block text-base font-extrabold text-slate-700">{pending ? <LessonValue className="lesson-loading-number" /> : archivedCount}</strong>
                    <span className="text-[11px] font-semibold text-slate-600">Archived</span>
                  </div>
                </div>
                {(writable || metadataPending) && (
                  metadataPending ? <button className="lesson-button w-full" type="button" disabled><Plus size={15} aria-hidden="true" /><span>Create new lesson</span></button> : <Link className="lesson-button w-full" to={lessonHref(lessonsBase, 'new')}>
                    <Plus size={15} aria-hidden="true" />
                    <span>Create new lesson</span>
                  </Link>
                )}
              </div>
            )}

            <div className="lesson-rail-card space-y-2.5">
              <span className="lesson-rail-eyebrow block">CLASSROOM SHORTCUTS</span>
              <p className="text-xs font-semibold text-slate-800 truncate">{metadataPending ? <LessonValue /> : classroomName}</p>
              <div className="flex flex-col gap-1.5 pt-1">
                <Link to={classroomBase} className="lesson-rail-shortcut">
                  <span>Classroom overview</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
                <Link to={classroomHref({ role: source.authRole, classId, section: 'announcements', preview: source.isPreview })} className="lesson-rail-shortcut">
                  <span>Announcements</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
                {role === 'TEACHER' && (
                  <Link to={classroomHref({ role: source.authRole, classId, section: 'members', preview: source.isPreview })} className="lesson-rail-shortcut">
                    <span>Members &amp; access</span>
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </Link>
                )}
              </div>
            </div>
          </aside>
        </div>
    )}
  </>;
}

const lifecycle = {
  publish: { title: 'Publish lesson?', message: 'Students in this classroom will be able to read this lesson and its available materials.' },
  draft: { title: 'Move lesson to draft?', message: 'This hides the lesson from students. Previously saved progress and learning history are preserved.' },
  archive: { title: 'Archive lesson?', message: 'The lesson and affected linked activities become unavailable to students. Learning history is preserved.' },
  restore: { title: 'Restore lesson?', message: 'The server restores the lesson and linked items to their states before archiving. Progress is preserved.' },
  delete: { title: 'Delete lesson permanently?', message: 'This cannot be undone. The server allows deletion only when no learning data or linked activities need to be preserved.' },
};
type Action = keyof typeof lifecycle;

function LessonDetail({
  classId,
  classroomName,
  classroomCode,
  userId,
  role,
  lessonId = '',
  writable,
  create = false,
}: {
  classId: string;
  classroomName: string;
  classroomCode?: string | null;
  userId: string;
  role: LessonRole;
  lessonId?: string;
  writable: boolean;
  create?: boolean;
}) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [, setSearchParams] = useSearchParams();
  const source = useClassroomSource();
  const preview = source.isPreview;
  const authRole = role;
  const viewRole = preview ? 'STUDENT' : authRole;
  const [previewCompleted, setPreviewCompleted] = useState(false);
  function setPreview(enabled: boolean) {
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      if (enabled) next.set('preview', 'student'); else next.delete('preview');
      return next;
    });
  }
  const isPrototypeDemo = source.lesson === 'mock';
  const classroomBase = classroomHref({ role: authRole, classId, section: 'overview', preview });
  const base = classroomHref({ role: authRole, classId, section: 'lessons', preview });
  const [editing, setEditing] = useState(create);
  const [action, setAction] = useState<Action | null>(null);
  const [notice, setNotice] = useState('');
  const readingRef = useRef<HTMLElement>(null);
  const [readPercent, setReadPercent] = useState<number>(() =>
    create || !lessonId || preview ? 0 : readSavedLessonProgress(userId, lessonId),
  );
  const [activeSectionId, setActiveSectionId] = useState<string>('');

  const listQuery = useQuery({
    queryKey: lessonListQueryKey({ userId, classId, source: source.lesson, viewRole, preview }),
    queryFn: ({ signal }) => isPrototypeDemo
      ? Promise.resolve(lessonMockStore.list(classId, viewRole, userId, 0))
      : lessonApi.list(classId, 0, signal),
    enabled: !create,
    retry: false,
    staleTime: 0,
  });
  const orderedLessons = visibleLessons(listQuery.data?.items || [], viewRole);
  const currentIdx = orderedLessons.findIndex(item => item.id === lessonId);
  const prevLesson = currentIdx > 0 ? orderedLessons[currentIdx - 1] : null;
  const nextLesson = currentIdx >= 0 && currentIdx + 1 < orderedLessons.length ? orderedLessons[currentIdx + 1] : null;

  const detail = useQuery({
    queryKey: [...lessonKeys.detail(userId, classId, lessonId), source.lesson, viewRole],
    queryFn: ({ signal }) => isPrototypeDemo
      ? Promise.resolve(lessonMockStore.get(classId, lessonId, role, userId))
      : lessonApi.get(classId, lessonId, signal),
    enabled: !create,
    retry: false,
    staleTime: 0,
    refetchInterval: !isPrototypeDemo && role === 'STUDENT' ? 15_000 : false,
  });
  const policy = useQuery({
    queryKey: [...lessonKeys.capabilities(userId, classId), isPrototypeDemo],
    queryFn: () => isPrototypeDemo ? Promise.resolve(lessonMockStore.getCapabilities()) : lessonApi.capabilities(classId),
    enabled: role === 'TEACHER' && !preview,
    retry: false,
  });
  const options = useQuery({
    queryKey: [...lessonKeys.activities(userId, classId), isPrototypeDemo],
    queryFn: () => isPrototypeDemo ? Promise.resolve(lessonMockStore.getActivities(classId)) : lessonApi.activities(classId),
    enabled: viewRole === 'TEACHER' && editing && policy.data?.activityLinkingAvailable === true,
    retry: false,
  });
  const mutation = useMutation({ mutationFn: async (operation: () => Promise<void>) => operation(), onError: () => { if (!create) void client.invalidateQueries({ queryKey: lessonKeys.detail(userId, classId, lessonId) }); } });
  const refresh = async () => { await client.invalidateQueries({ queryKey: lessonKeys.root(userId, classId) }); };
  const rootKey = lessonKeys.root(userId, classId);
  const listFilter = { queryKey: [...rootKey, 'list'] };

  async function patchLessonCache(saved: Lesson, mode: 'create' | 'update') {
    const detailKey = lessonKeys.detail(userId, classId, saved.id);
    await Promise.all([
      client.cancelQueries(listFilter),
      client.cancelQueries({ queryKey: detailKey }),
    ]);
    client.setQueryData([...detailKey, source.lesson, viewRole], saved);
    client.setQueriesData<Lesson>({ queryKey: detailKey }, old => (old ? saved : old));
    client.setQueriesData<PaginatedData<Lesson>>(listFilter, old => {
      if (!old) return old;
      const idx = old.items.findIndex(item => item.id === saved.id);
      if (idx >= 0) {
        const nextItems = [...old.items];
        nextItems[idx] = saved;
        return { ...old, items: nextItems };
      }
      if (mode !== 'create') return old;
      const size = Math.max(1, old.pagination.size);
      const totalElements = old.pagination.totalElements + 1;
      const totalPages = Math.ceil(totalElements / size);
      const items = old.pagination.page === 0 ? [saved, ...old.items].slice(0, size) : old.items;
      return {
        items,
        pagination: {
          ...old.pagination,
          totalElements,
          totalPages,
          isLast: totalPages === 0 || old.pagination.page >= totalPages - 1,
        },
      };
    });
    void client.invalidateQueries({ queryKey: rootKey });
  }

  async function removeLessonFromCache(targetLessonId: string) {
    const detailKey = lessonKeys.detail(userId, classId, targetLessonId);
    await Promise.all([
      client.cancelQueries(listFilter),
      client.cancelQueries({ queryKey: detailKey }),
    ]);
    client.removeQueries({ queryKey: detailKey });
    client.setQueriesData<PaginatedData<Lesson>>(listFilter, old => {
      if (!old) return old;
      const removed = old.items.some(item => item.id === targetLessonId);
      const items = old.items.filter(item => item.id !== targetLessonId);
      const size = Math.max(1, old.pagination.size);
      const totalElements = removed ? Math.max(0, old.pagination.totalElements - 1) : old.pagination.totalElements;
      const totalPages = totalElements === 0 ? 0 : Math.ceil(totalElements / size);
      return {
        items,
        pagination: {
          ...old.pagination,
          totalElements,
          totalPages,
          isLast: totalPages === 0 || old.pagination.page >= totalPages - 1,
        },
      };
    });
    void client.invalidateQueries({ queryKey: rootKey });
  }

  const lesson = detail.data;
  const editable = viewRole === 'TEACHER' && writable && lesson?.status !== 'ARCHIVED';

  const outline = useMemo(
    () => (lesson ? extractLessonOutline(lesson, true) : []),
    [lesson],
  );
  const totalMinutes = useMemo(
    () => (lesson ? estimateReadingMinutes(lesson) : 1),
    [lesson],
  );
  const isCompleted = preview ? previewCompleted : Boolean(lesson?.progress?.completed);
  const displayPercent = isCompleted ? 100 : readPercent;
  const remainingMinutes = displayPercent >= 95 ? 0 : Math.max(1, Math.ceil(totalMinutes * (1 - displayPercent / 100)));
  const activeOutlineIndex = Math.max(0, outline.findIndex(item => item.id === activeSectionId));

  useEffect(() => {
    if (create || editing || !lesson) return;
    if (!preview && lesson.progress?.completed) {
      setReadPercent(100);
      saveLessonReadProgress(userId, lesson.id, 100);
    }

    const measure = () => {
      const container = readingRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const vh = window.innerHeight;
      let computed = 0;

      if (rect.bottom <= vh - 32) {
        computed = 100;
      } else {
        const scrollableSpan = Math.max(rect.height - vh * 0.45, 1);
        const passed = Math.max(0, vh * 0.55 - rect.top);
        computed = Math.min(100, Math.round((passed / scrollableSpan) * 100));
      }

      setReadPercent(prev => {
        const next = Math.max(prev, computed);
        if (!preview && next > prev) {
          saveLessonReadProgress(userId, lesson.id, next);
        }
        return next;
      });

      let currentSection = outline[0]?.id || '';
      for (const item of outline) {
        const target = document.getElementById(item.id);
        if (target && target.getBoundingClientRect().top <= vh * 0.35) {
          currentSection = item.id;
        }
      }
      if (currentSection) {
        setActiveSectionId(currentSection);
      }
    };

    const raf = requestAnimationFrame(measure);
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [create, editing, lesson, outline, userId, preview]);

  async function save(input: LessonInput) {
    if (viewRole !== 'TEACHER' || !writable) return;
    await mutation.mutateAsync(async () => {
      const saved = isPrototypeDemo
        ? (create ? lessonMockStore.create(classId, input, userId) : lessonMockStore.update(classId, lessonId, input, userId))
        : (create ? await lessonApi.create(classId, input) : await lessonApi.update(classId, lessonId, input, lesson));
      await patchLessonCache(saved, create ? 'create' : 'update');
      setEditing(false);
      setNotice('Lesson saved.');
      if (create) navigate(lessonHref(base, saved.id), { replace: true });
    });
  }
  async function transition() {
    if (!action || viewRole !== 'TEACHER' || !writable) return;
    setNotice('');
    try {
      await mutation.mutateAsync(async () => {
        if (action === 'delete') {
          if (isPrototypeDemo) lessonMockStore.remove(classId, lessonId);
          else await lessonApi.remove(classId, lessonId);
          await removeLessonFromCache(lessonId);
          setAction(null);
          setNotice('Lesson updated.');
          navigate(base, { replace: true });
          return;
        }
        const updated = isPrototypeDemo
          ? lessonMockStore.transition(classId, lessonId, action, userId)
          : await lessonApi.transition(classId, lessonId, action);
        await patchLessonCache(updated, 'update');
        setAction(null);
        setNotice('Lesson updated.');
      });
    } catch { setAction(null); }
  }
  async function complete() {
    if (preview) { setPreviewCompleted(true); return; }
    if (viewRole !== 'STUDENT' || !writable || !lesson || !canCompleteLesson(lesson)) return;
    setNotice('');
    try { await mutation.mutateAsync(async () => {
      const saved = isPrototypeDemo
        ? lessonMockStore.complete(classId, lessonId, userId)
        : await lessonApi.complete(classId, lessonId);
      if (!saved.progress?.completed) throw new Error('The server did not confirm completion. Refresh and try again.');
      saveLessonReadProgress(userId, lessonId, 100);
      setReadPercent(100);
      await patchLessonCache(saved, 'update');
      setNotice('Your completion has been saved.');
    }); } catch { /* Mutation feedback is rendered below. */ }
  }

  if (!create && detail.isPending) return <LessonDetailSkeleton backTo={base} classroomBase={classroomBase} classroomName={classroomName} />;
  if (!create && detail.isError) return <LessonErrorState error={detail.error} retry={() => void detail.refetch()} />;
  if (!create && (!lesson || lesson.classroomId !== classId || (role === 'STUDENT' && lesson.status !== 'PUBLISHED'))) return <LessonErrorState error={new Error('This lesson is not available to you.')} />;
  const activities = [...(options.data || []), ...(lesson?.activities || []).filter(activity => !options.data?.some(option => option.id === activity.id))];

  const compactBar = (
    <div className="lesson-compact-bar">
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <Link className="lesson-back" to={base}>
          <ArrowLeft size={15} aria-hidden="true" />
          <span>All lessons</span>
        </Link>
        <span className="text-slate-300" aria-hidden="true">·</span>
        <Link to={classroomBase} className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline truncate max-w-[260px]">
          {classroomName}
        </Link>
      </div>
      {!create && currentIdx >= 0 && (
        <div className="lesson-top-nav">
          {prevLesson ? (
            <Link to={lessonHref(base, prevLesson.id)} className="lesson-top-nav-btn" aria-label={`Previous lesson: ${prevLesson.title}`}>
              <ArrowLeft size={13} aria-hidden="true" />
              <span>Prev</span>
            </Link>
          ) : (
            <span className="lesson-top-nav-btn" aria-disabled="true">
              <ArrowLeft size={13} aria-hidden="true" />
              <span>Prev</span>
            </span>
          )}
          <span className="text-xs font-mono font-semibold text-slate-600 px-1">
            Lesson {currentIdx + 1} of {orderedLessons.length}
          </span>
          {nextLesson ? (
            <Link to={lessonHref(base, nextLesson.id)} className="lesson-top-nav-btn" aria-label={`Next lesson: ${nextLesson.title}`}>
              <span>Next</span>
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          ) : (
            <span className="lesson-top-nav-btn" aria-disabled="true">
              <span>Next</span>
              <ArrowRight size={13} aria-hidden="true" />
            </span>
          )}
        </div>
      )}
    </div>
  );

  if (!create && !editing && lesson) {
    return (
      <>
        <StudentLessonNotebook
          lesson={lesson}
          classroomName={classroomName}
          classroomCode={classroomCode}
          classId={classId}
          authRole={authRole}
          base={base}
          preview={preview}
          writable={writable}
          displayPercent={displayPercent}
          totalMinutes={totalMinutes}
          remainingMinutes={remainingMinutes}
          isCompleted={isCompleted}
          outline={outline}
          activeSectionId={activeSectionId}
          onSelectSection={setActiveSectionId}
          orderedLessons={orderedLessons}
          currentIdx={currentIdx}
          prevLesson={prevLesson}
          nextLesson={nextLesson}
          readingRef={readingRef}
          policy={policy.data || null}
          completing={mutation.isPending}
          refreshingCompletion={detail.isFetching}
          mutationError={mutation.isError ? lessonError(mutation.error) : null}
          notice={notice}
          onComplete={complete}
          onRefreshCompletion={async () => { await detail.refetch(); }}
          onAttachmentsChanged={refresh}
          viewRole={viewRole}
          editable={editable}
          userId={userId}
          mutationPending={mutation.isPending}
          serviceDependencyError={viewRole === 'TEACHER' && (policy.isError || options.isError)}
          onRetryServices={() => {
            void policy.refetch();
            if (policy.data?.activityLinkingAvailable) void options.refetch();
          }}
          onPreviewAsStudent={() => setPreview(true)}
          onEditLesson={() => {
            mutation.reset();
            setNotice('');
            setEditing(true);
          }}
          onLifecycleAction={nextAction => setAction(nextAction)}
        />
        {action && (
          <LessonConfirm
            {...lifecycle[action]}
            pending={mutation.isPending}
            onConfirm={() => void transition()}
            onCancel={() => setAction(null)}
          />
        )}
      </>
    );
  }

  return <>
    {compactBar}
    {mutation.isError && <p className="lesson-alert" role="alert">{lessonError(mutation.error)}</p>}
    {notice && <p className="lesson-notice" role="status">{notice}</p>}
    {viewRole === 'TEACHER' && (policy.isError || options.isError) && <div className="lesson-dependency" role="status"><p>File uploads or activity linking are currently unavailable. You can continue editing lesson content.</p><button className="lesson-button text" type="button" onClick={() => { void policy.refetch(); if (policy.data?.activityLinkingAvailable) void options.refetch(); }}>Retry available services</button></div>}
    {editing && (create || editable) ? <LessonEditor lesson={lesson} activities={activities} activityLinkingAvailable={policy.data?.activityLinkingAvailable === true && options.isSuccess} pending={mutation.isPending} onSave={save} onCancel={() => create ? navigate(base) : setEditing(false)} /> : lesson && (
      <div className="lesson-detail-layout">
        <div className="lesson-detail-main">
          <LessonReadingPanel sectionRef={readingRef} percent={displayPercent} title={lesson.title} metadata={<>
              <div className="flex items-center gap-2.5 flex-wrap">
                {!preview && <StatusBadge status={lesson.status} />}
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                  <Clock size={13} aria-hidden="true" />
                  ~{totalMinutes} min read
                </span>
              </div>
              <span className="lesson-muted">Updated {lessonDate(lesson.updatedAt)} · UTC+7</span>
            </>}>
            {viewRole === 'TEACHER' && <div className="lesson-actions lesson-lifecycle">
              <button className="lesson-button secondary" type="button" onClick={() => setPreview(true)}>Preview as student</button>
              {writable && <>
              {editable && <button className="lesson-button secondary" type="button" disabled={mutation.isPending} onClick={() => { mutation.reset(); setNotice(''); setEditing(true); }}>Edit lesson</button>}
              {lesson.status === 'DRAFT' && <button className="lesson-button" type="button" disabled={mutation.isPending} onClick={() => setAction('publish')}>Publish lesson</button>}
              {lesson.status === 'PUBLISHED' && <button className="lesson-button secondary" type="button" disabled={mutation.isPending} onClick={() => setAction('draft')}>Move to draft</button>}
              {lesson.status === 'ARCHIVED' ? <button className="lesson-button" type="button" disabled={mutation.isPending} onClick={() => setAction('restore')}>Restore lesson</button> : <button className="lesson-button secondary" type="button" disabled={mutation.isPending} onClick={() => setAction('archive')}>Archive lesson</button>}
              <button className="lesson-button text danger" type="button" disabled={mutation.isPending || !lesson.canDelete} aria-describedby={!lesson.canDelete ? 'lesson-delete-reason' : undefined} onClick={() => setAction('delete')}>Delete lesson</button>
              {!lesson.canDelete && <p id="lesson-delete-reason" className="lesson-muted">This lesson has related learning data. Archive it to preserve history.</p>}
              </>}
            </div>}
            <LessonContent lesson={lesson} />
          </LessonReadingPanel>

          <div id="lesson-materials-completion" className="lesson-support-grid">
            <LessonAttachments lesson={lesson} editable={editable} policy={policy.data || null} onChanged={refresh} />
            <section className="lesson-panel"><h2><FileText size={18} aria-hidden="true" />Linked activities</h2>
              {lesson.activities.filter(activity => viewRole === 'TEACHER' || activity.available).length === 0 && <p className="lesson-muted">No available activities linked yet.</p>}
              <ul className="lesson-activity-list">{lesson.activities.filter(activity => viewRole === 'TEACHER' || activity.available).map(activity => {
                const path = activity.available ? resolveLessonActivityPath(activity, classId, authRole) : null;
                let href: string | null = null;
                if (path) {
                  const url = new URL(path, 'https://algolearner.invalid');
                  const canonical = classroomHref({ role: authRole, classId,
                    section: activity.type === 'QUIZ' ? 'quizzes' : 'assignments', search: url.search, preview });
                  url.search = canonical.split('?')[1] || '';
                  href = url.pathname + url.search;
                }
                return <li key={activity.id}><div><small>{activity.type.toLowerCase()}{lesson.requiredActivityIds.includes(activity.id) ? ' · Required for completion' : ''}</small><strong>{activity.title}</strong></div>{href ? <Link className="lesson-button text" to={href}>Open <ArrowUpRight size={15} aria-hidden="true" /><span className="sr-only">{activity.title}</span></Link> : <span className="lesson-muted">Unavailable</span>}</li>;
              })}</ul>
              <div className="lesson-completion"><h3>{viewRole === 'TEACHER' ? 'Completion mode' : 'Your completion'}</h3><p>{lesson.completionMode === 'MANUAL' ? 'Students mark this lesson as completed.' : 'Completion depends on the configured requirements of linked assignments or quizzes.'}</p>
                {viewRole === 'STUDENT' && (isCompleted ? <p className="lesson-completed"><CheckCircle2 size={17} aria-hidden="true" />{preview ? 'Completed in preview' : <>Completed · {lessonDate(lesson.progress?.completedAt || null)} · UTC+7</>}</p>
                  : lesson.completionMode === 'MANUAL' ? <button className="lesson-button" type="button" disabled={!preview && (!writable || !canCompleteLesson(lesson) || mutation.isPending)} onClick={() => void complete()}>Mark as completed</button>
                  : <><p className="lesson-muted">Not completed yet. Return here after completing the required activities.</p><button className="lesson-button secondary" type="button" disabled={detail.isFetching} onClick={() => void detail.refetch()}>Refresh completion</button></>)}
              </div>
            </section>
          </div>

          {viewRole === 'TEACHER' && <LessonProgress userId={userId} classId={classId} lessonId={lesson.id} />}

          {(prevLesson || nextLesson) && (
            <nav className="mt-6 flex flex-wrap items-center justify-between gap-3 pt-5 border-t border-slate-200" aria-label="Lesson sequence">
              {prevLesson ? (
                <Link
                  to={lessonHref(base, prevLesson.id)}
                  className="lesson-button secondary"
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Previous: {prevLesson.title}</span>
                </Link>
              ) : (
                <span />
              )}
              {nextLesson && (
                <Link
                  to={lessonHref(base, nextLesson.id)}
                  className="lesson-button"
                >
                  <span>Next: {nextLesson.title}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              )}
            </nav>
          )}
        </div>

        <aside className="lesson-rail" aria-label="Lesson reading progress and outline">
          <div className="lesson-console" data-completed={isCompleted}>
            {/* 1. Dashboard-Style Constellation Progress Head */}
            <div className="lesson-console-head">
              <InteractiveCourseBackground variant="subtle" />
              <div className="lesson-console-head-inner">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="lesson-console-eyebrow">
                      READ · <span aria-live="polite">{displayPercent}%</span>
                    </span>
                    <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                      {isCompleted ? (
                        <span className="lesson-console-badge is-done">
                          <CheckCircle2 size={12} aria-hidden="true" />
                          <span>Completed</span>
                        </span>
                      ) : lesson.completionMode === 'CONDITION_BASED' ? (
                        <span className="lesson-console-badge is-quiz">Quiz required</span>
                      ) : (
                        <span className="lesson-console-badge">Self-paced</span>
                      )}
                    </div>
                  </div>

                  <div className="lesson-ring" aria-hidden="true">
                    <svg width="52" height="52" viewBox="0 0 52 52">
                      <circle cx="26" cy="26" r="21" className="lesson-ring-track" />
                      <circle
                        cx="26"
                        cy="26"
                        r="21"
                        className="lesson-ring-fill"
                        strokeDasharray={131.95}
                        strokeDashoffset={131.95 * (1 - displayPercent / 100)}
                      />
                    </svg>
                    <span>{displayPercent}%</span>
                  </div>
                </div>

                <div
                  className="lesson-console-meter"
                  role="progressbar"
                  aria-label="Lesson reading progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={displayPercent}
                >
                  <div className="lesson-console-meter-fill" style={{ width: `${displayPercent}%` }} />
                </div>

                <p className="lesson-console-meta">
                  {displayPercent >= 100
                    ? isCompleted
                      ? 'Reached end of lesson.'
                      : lesson.completionMode === 'CONDITION_BASED'
                        ? 'Finished reading · Complete linked activity below.'
                        : 'Reached the end of this lesson.'
                    : `~${remainingMinutes} min left · ${100 - displayPercent}% remaining`}
                </p>

                {viewRole === 'STUDENT' && !isCompleted && lesson.completionMode === 'MANUAL' && (
                  <button
                    type="button"
                    className="lesson-console-cta"
                    disabled={!preview && (!writable || !canCompleteLesson(lesson) || mutation.isPending)}
                    onClick={() => void complete()}
                  >
                    Complete this lesson
                  </button>
                )}
              </div>
            </div>

            {/* 2. Vertical Timeline Outline */}
            {outline.length > 0 && (
              <div className="lesson-console-section">
                <div className="lesson-rail-head">
                  <span className="lesson-rail-eyebrow">ON THIS PAGE</span>
                  <span className="text-[11px] font-mono text-slate-500">
                    {activeOutlineIndex + 1} / {outline.length}
                  </span>
                </div>
                <nav aria-label="Lesson outline">
                  <ul className="lesson-timeline-outline">
                    {outline.map((item, idx) => {
                      const isActive = activeSectionId === item.id || (!activeSectionId && idx === 0);
                      const state = isActive ? 'active' : idx < activeOutlineIndex ? 'past' : 'upcoming';
                      return (
                        <li key={item.id}>
                          <a
                            href={`#${item.id}`}
                            className="lesson-outline-node"
                            data-level={item.level}
                            data-active={isActive}
                            data-state={state}
                            onClick={event => {
                              event.preventDefault();
                              setActiveSectionId(item.id);
                              document.getElementById(item.id)?.scrollIntoView({
                                behavior: 'smooth',
                                block: 'start',
                              });
                            }}
                          >
                            {item.label}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </nav>
              </div>
            )}

            {/* 3. Stepper Course Lessons Switcher */}
            {orderedLessons.length > 0 && (
              <div className="lesson-console-section">
                <div className="lesson-rail-head">
                  <span className="lesson-rail-eyebrow">COURSE LESSONS</span>
                  <span className="text-[11px] font-mono text-slate-500">
                    {orderedLessons.length}
                  </span>
                </div>
                <nav aria-label="Course lessons">
                  <ul className="lesson-stepper-list">
                    {orderedLessons.map((item, idx) => {
                      const isCurrent = item.id === lesson.id;
                      const done = viewRole === 'STUDENT' && (!preview && Boolean(item.progress?.completed));
                      return (
                        <li key={item.id}>
                          <Link
                            to={lessonHref(base, item.id)}
                            className="lesson-stepper-link"
                            data-current={isCurrent}
                            data-done={done}
                          >
                            <span className="lesson-stepper-badge">
                              {done && !isCurrent ? (
                                <CheckCircle2 size={13} aria-hidden="true" />
                              ) : (
                                String(idx + 1).padStart(2, '0')
                              )}
                            </span>
                            <span className="lesson-mini-title">{item.title}</span>
                            {isCurrent && <span className="lesson-stepper-tag">Active</span>}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </nav>
              </div>
            )}
          </div>
        </aside>
      </div>
    )}
    {action && <LessonConfirm {...lifecycle[action]} pending={mutation.isPending} onConfirm={() => void transition()} onCancel={() => setAction(null)} />}
  </>;
}

function StatusBadge({ status }: { status: Lesson['status'] }) {
  return <span className={`lesson-status ${status.toLowerCase()}`}>{status === 'DRAFT' ? 'Draft' : status === 'PUBLISHED' ? 'Published' : 'Archived'}</span>;
}
