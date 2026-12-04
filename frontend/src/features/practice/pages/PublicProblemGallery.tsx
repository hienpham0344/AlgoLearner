import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Bookmark, BookmarkCheck, RotateCcw, Search } from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { FilterSelect } from '@/components/ui/FilterSelect';
import type { PaginatedData } from '@/types/api';
import { classifyPracticeError, practiceKeys, publicPracticeApi } from '../api/practiceApi';
import { ProblemFolio } from '../components/folio/ProblemFolio';
import { PracticeMarkdown } from '../components/shared/PracticeMarkdown';
import type {
  PublicProblemDifficulty,
  PublicProblemListParams,
  PublicProblemOrder,
  PublicProblemSummary,
  SavedDraftMetadata,
} from '../types';
import {
  buildProblemWorkspacePath,
  formatLanguageLabel,
} from '../utils/practiceFormatters';
import { prefetchProblemWorkspace } from '../utils/practicePrefetch';
import { hasAnySavedDraft } from '../utils/practiceStorage';

type GalleryView = 'gallery' | 'index';
type CatalogTab = 'all' | 'saved';
type DifficultyFilter = 'ALL' | PublicProblemDifficulty;
type StatusFilter = 'all' | 'solved' | 'unsolved' | 'in_progress';
const PAGE_SIZE = 20;

const DIFFICULTY_RANK: Record<PublicProblemDifficulty, number> = {
  EASY: 1,
  MEDIUM: 2,
  HARD: 3,
};

function parseDifficulty(raw: string | null): DifficultyFilter {
  if (raw === 'EASY' || raw === 'MEDIUM' || raw === 'HARD') return raw;
  return 'ALL';
}

function parseOrder(raw: string | null): PublicProblemOrder {
  if (raw === 'DIFFICULTY' || raw === 'POPULARITY' || raw === 'NEWEST') return raw;
  return 'NEWEST';
}

function parseStatus(raw: string | null): StatusFilter {
  if (raw === 'solved' || raw === 'unsolved' || raw === 'in_progress') return raw;
  return 'all';
}

function formatDifficultyLabel(difficulty?: PublicProblemDifficulty): string {
  if (difficulty === 'EASY') return 'Easy';
  if (difficulty === 'MEDIUM') return 'Medium';
  if (difficulty === 'HARD') return 'Hard';
  return '';
}

function getProblemProgress(
  item: PublicProblemSummary,
  userId: string,
): { kind: 'solved' | 'in_progress' | 'unsolved'; label: string } {
  if (item.solved) {
    return { kind: 'solved', label: '✓ Solved' };
  }
  if (hasAnySavedDraft(userId, 'public', null, item.id)) {
    return { kind: 'in_progress', label: '◐ In progress' };
  }
  return { kind: 'unsolved', label: '○ Unsolved' };
}

function sortProblemSummaries(
  items: PublicProblemSummary[],
  order: PublicProblemOrder,
): PublicProblemSummary[] {
  const rows = [...items];
  if (order === 'DIFFICULTY') {
    return rows.sort((a, b) => {
      const diffA = a.difficulty ? DIFFICULTY_RANK[a.difficulty] : 99;
      const diffB = b.difficulty ? DIFFICULTY_RANK[b.difficulty] : 99;
      if (diffA !== diffB) return diffA - diffB;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }
  if (order === 'POPULARITY') {
    return rows.sort((a, b) => {
      const countDiff = (b.solvedCount ?? 0) - (a.solvedCount ?? 0);
      if (countDiff !== 0) return countDiff;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function fetchAllPublicPages(params: PublicProblemListParams): Promise<PublicProblemSummary[]> {
  const first = await publicPracticeApi.list({ ...params, page: 0, size: 100 });
  const pages: Array<PaginatedData<PublicProblemSummary>> = [];
  for (let start = 1; start < first.pagination.totalPages; start += 4) {
    const batch = await Promise.all(
      Array.from(
        { length: Math.min(4, first.pagination.totalPages - start) },
        (_, index) => publicPracticeApi.list({ ...params, page: start + index, size: 100 }),
      ),
    );
    pages.push(...batch);
  }
  return [first, ...pages].flatMap(result => result.items);
}

async function fetchAllSavedProblems(): Promise<PaginatedData<PublicProblemSummary>> {
  const first = await publicPracticeApi.saved(0, 100);
  if (first.pagination.totalPages <= 1) return first;
  const pages: Array<PaginatedData<PublicProblemSummary>> = [];
  for (let start = 1; start < first.pagination.totalPages; start += 4) {
    const batch = await Promise.all(
      Array.from(
        { length: Math.min(4, first.pagination.totalPages - start) },
        (_, index) => publicPracticeApi.saved(start + index, 100),
      ),
    );
    pages.push(...batch);
  }
  const allItems = [first, ...pages].flatMap(result => result.items);
  return {
    items: allItems,
    pagination: {
      page: 0,
      size: 100,
      totalElements: allItems.length,
      totalPages: allItems.length ? 1 : 0,
      isFirst: true,
      isLast: true,
    },
  };
}

interface PublicProblemGalleryProps {
  userId: string;
  canContribute?: boolean;
  recentDraft?: SavedDraftMetadata | null;
  onSwitchToClassroom?: () => void;
}

export function PublicProblemGallery({
  userId,
  canContribute = false,
  recentDraft = null,
  onSwitchToClassroom,
}: PublicProblemGalleryProps) {
  const queryClient = useQueryClient();
  const location = useLocation();
  const [params, setParams] = useSearchParams();

  const view: GalleryView = params.get('view') === 'index' ? 'index' : 'gallery';
  const catalogTab: CatalogTab = params.get('tab') === 'saved' ? 'saved' : 'all';
  const savedOnly = catalogTab === 'saved';
  const query = params.get('q') ?? '';
  const difficulty: DifficultyFilter = parseDifficulty(params.get('difficulty'));
  const tag = params.get('tag') ?? '';
  const order: PublicProblemOrder = parseOrder(params.get('order'));
  const status: StatusFilter = parseStatus(params.get('status'));
  const page = Math.max(0, Number(params.get('page') || '0') || 0);
  const selectedId = params.get('selected');

  const [fullOpen, setFullOpen] = useState(false);
  const [sampleIndex, setSampleIndex] = useState(0);
  const [knownTags, setKnownTags] = useState<string[]>([]);
  const [bookmarkError, setBookmarkError] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const previewTriggerRef = useRef<HTMLButtonElement>(null);

  const statsQuery = useQuery({
    queryKey: practiceKeys.publicStats(),
    queryFn: () => publicPracticeApi.statistics(),
    staleTime: 30_000,
    retry: false,
  });

  const savedQuery = useQuery({
    queryKey: practiceKeys.publicSaved(0),
    queryFn: fetchAllSavedProblems,
    staleTime: 30_000,
    retry: false,
  });

  const listParams: PublicProblemListParams = useMemo(
    () => ({
      q: query.trim() || undefined,
      difficulty: difficulty !== 'ALL' ? difficulty : undefined,
      tag: tag.trim() || undefined,
      order,
      page: 0,
      size: 100,
    }),
    [query, difficulty, tag, order],
  );

  const catalog = useQuery({
    queryKey: practiceKeys.publicList(listParams),
    queryFn: () => fetchAllPublicPages(listParams),
    enabled: !savedOnly,
    staleTime: 30_000,
    retry: false,
  });

  useEffect(() => {
    const incoming = [
      ...(catalog.data ?? []),
      ...(savedQuery.data?.items ?? []),
    ].flatMap(item => item.tags ?? []);
    if (incoming.length === 0) return;
    setKnownTags(prev => {
      const merged = new Set(prev);
      let changed = false;
      for (const value of incoming) {
        if (value && !merged.has(value)) {
          merged.add(value);
          changed = true;
        }
      }
      return changed ? Array.from(merged).sort((a, b) => a.localeCompare(b)) : prev;
    });
  }, [catalog.data, savedQuery.data]);

  const savedIds = useMemo(
    () => new Set((savedQuery.data?.items ?? []).map(item => item.id)),
    [savedQuery.data],
  );

  const toggleSaveMutation = useMutation({
    mutationFn: async ({ item, wasSaved }: { item: PublicProblemSummary; wasSaved: boolean }) => {
      if (wasSaved) {
        await publicPracticeApi.unsave(item.id);
      } else {
        await publicPracticeApi.save(item.id);
      }
    },
    onMutate: async ({ item, wasSaved }) => {
      setBookmarkError(null);
      const savedKey = practiceKeys.publicSaved(0);
      await queryClient.cancelQueries({ queryKey: savedKey });
      const previous = queryClient.getQueryData<PaginatedData<PublicProblemSummary>>(savedKey);

      queryClient.setQueryData<PaginatedData<PublicProblemSummary>>(savedKey, current => {
        const currentItems = current?.items ?? [];
        const nextItems = wasSaved
          ? currentItems.filter(existing => existing.id !== item.id)
          : currentItems.some(existing => existing.id === item.id)
            ? currentItems
            : [item, ...currentItems];
        return {
          items: nextItems,
          pagination: {
            page: current?.pagination.page ?? 0,
            size: current?.pagination.size ?? 100,
            totalElements: nextItems.length,
            totalPages: nextItems.length ? 1 : 0,
            isFirst: true,
            isLast: true,
          },
        };
      });

      return { previous };
    },
    onError: (error, _variables, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(practiceKeys.publicSaved(0), context.previous);
      }
      setBookmarkError(classifyPracticeError(error).message);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: [...practiceKeys.all, 'public-saved'] });
    },
  });

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) =>
      value ? next.set(key, value) : next.delete(key),
    );
    next.set('scope', 'public');
    setParams(next, { replace: true });
  };

  const activeQueryPending = savedOnly ? savedQuery.isPending : catalog.isPending;
  const activeQueryError = savedOnly ? savedQuery.error : catalog.error;
  const activeQueryIsError = savedOnly ? savedQuery.isError : catalog.isError;
  const rawItems = savedOnly ? (savedQuery.data?.items ?? []) : (catalog.data ?? []);

  const matching = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    const filtered = rawItems.filter(item => {
      if (savedOnly) {
        if (search && !item.title.toLocaleLowerCase().includes(search)) return false;
        if (difficulty !== 'ALL' && item.difficulty !== difficulty) return false;
        if (tag && !(item.tags ?? []).includes(tag)) return false;
      }
      const progress = getProblemProgress(item, userId);
      if (status === 'solved' && progress.kind !== 'solved') return false;
      if (status === 'in_progress' && progress.kind !== 'in_progress') return false;
      if (status === 'unsolved' && progress.kind !== 'unsolved') return false;
      return true;
    });
    return savedOnly ? sortProblemSummaries(filtered, order) : filtered;
  }, [rawItems, savedOnly, query, difficulty, tag, status, order, userId]);

  const visible = matching.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));

  useEffect(() => {
    if (!selectedId) return;
    const index = matching.findIndex(item => item.id === selectedId);
    if (index >= 0 && Math.floor(index / PAGE_SIZE) !== page) {
      update({ page: String(Math.floor(index / PAGE_SIZE)) });
    }
  }, [matching, selectedId, page]);

  const selected = matching.find(item => item.id === selectedId) ?? visible[0] ?? matching[0] ?? null;

  const detail = useQuery({
    queryKey: practiceKeys.publicDetail(selected?.id ?? ''),
    queryFn: () => publicPracticeApi.detail(selected!.id),
    enabled: Boolean(selected),
    staleTime: 30_000,
    retry: false,
  });

  const currentDetail = detail.data?.id === selected?.id ? detail.data : undefined;
  const samples = currentDetail?.samples.filter(s => s.sample) ?? [];
  const sample = samples[sampleIndex] ?? samples[0] ?? null;
  const origin = `${location.pathname}${location.search.includes('scope=public') ? location.search : '?scope=public'}`;
  const solveHref = selected
    ? buildProblemWorkspacePath('public', null, selected.id, origin)
    : '#';

  useEffect(() => {
    setSampleIndex(0);
  }, [selected?.id]);

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, []);

  const choose = (item: PublicProblemSummary) => {
    update({ selected: item.id });
  };

  const move = (delta: number) => {
    if (!selected) return;
    const next = matching[matching.findIndex(item => item.id === selected.id) + delta];
    if (next) {
      update({ selected: next.id, page: String(Math.floor(matching.indexOf(next) / PAGE_SIZE)) });
    }
  };

  const closeFolio = () => {
    setFullOpen(false);
    requestAnimationFrame(() => previewTriggerRef.current?.focus());
  };

  const handleToggleBookmark = (item: PublicProblemSummary) => {
    const wasSaved = savedIds.has(item.id);
    toggleSaveMutation.mutate({ item, wasSaved });
  };

  const selectedProgress = selected ? getProblemProgress(selected, userId) : null;
  const selectedStatus = selectedProgress?.label ?? '○ Unsolved';
  const isSelectedSaved = selected ? savedIds.has(selected.id) : false;

  const tagOptions = useMemo(() => {
    const values = new Set(knownTags);
    if (tag) values.add(tag);
    return [
      { value: '', label: 'All tags' },
      ...Array.from(values)
        .sort((a, b) => a.localeCompare(b))
        .map(tagName => ({ value: tagName, label: `#${tagName}` })),
    ];
  }, [knownTags, tag]);

  const hasActiveFilters =
    Boolean(query.trim()) ||
    difficulty !== 'ALL' ||
    Boolean(tag) ||
    status !== 'all' ||
    order !== 'NEWEST';

  const resetAllFilters = () =>
    update({
      q: null,
      difficulty: null,
      tag: null,
      status: null,
      order: null,
      page: null,
      selected: null,
    });

  return (
    <div className="problem-gallery practice-view-enter">
      <div className="practice-source-nav-bar">
        <nav className="practice-source-nav" aria-label="Practice source">
          {onSwitchToClassroom ? (
            <button
              type="button"
              className="practice-source-nav-btn"
              onClick={onSwitchToClassroom}
            >
              Classroom practice
            </button>
          ) : (
            <Link to="/practice">Classroom practice</Link>
          )}
          <span aria-current="page">Public catalog</span>
        </nav>

        {canContribute && <Link className="practice-inline-resume" to="/teacher/public-problems">My proposals</Link>}
        {recentDraft && recentDraft.scope === 'public' && (
          <Link
            className="practice-inline-resume"
            to={buildProblemWorkspacePath(
              recentDraft.scope,
              recentDraft.classroomId,
              recentDraft.problemId,
              origin,
            )}
          >
            <span className="practice-inline-resume-tag">CONTINUE DRAFT</span>
            <strong>{recentDraft.title}</strong>
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        )}
      </div>

      <header className="atelier-page-head">
        <div>
          <h1>Public catalog.</h1>
          <p>Explore open algorithm challenges available to practice anytime.</p>
        </div>
        {statsQuery.data && (
          <span className="atelier-enrolled">
            {statsQuery.data.solved} solved · {statsQuery.data.currentStreak}d current streak ·{' '}
            {statsQuery.data.highestStreak}d best
          </span>
        )}
      </header>

      <section className="public-practice-statistics" aria-label="My public practice statistics">
        <div className="public-practice-statistics-heading">
          <div><span className="practice-kicker">YOUR PRACTICE</span><h2>Progress at a glance</h2></div>
          <span>Accepted public submissions · Vietnam time (UTC+7)</span>
        </div>
        {statsQuery.isPending ? <p role="status">Loading practice statistics…</p> : statsQuery.isError ? (
          <div role="alert" className="atelier-notice">
            <p>{classifyPracticeError(statsQuery.error).message}</p>
            <button type="button" onClick={() => void statsQuery.refetch()}>Retry statistics</button>
          </div>
        ) : statsQuery.data ? (
          <dl className="public-practice-statistics-grid">
            <div><dt>Problems solved</dt><dd>{statsQuery.data.solved}</dd></div>
            <div><dt>Easy</dt><dd>{statsQuery.data.solvedByDifficulty?.EASY ?? 0}</dd></div>
            <div><dt>Medium</dt><dd>{statsQuery.data.solvedByDifficulty?.MEDIUM ?? 0}</dd></div>
            <div><dt>Hard</dt><dd>{statsQuery.data.solvedByDifficulty?.HARD ?? 0}</dd></div>
            <div><dt>Official submissions</dt><dd>{statsQuery.data.totalSubmissions ?? 0}</dd></div>
            <div><dt>Acceptance rate</dt><dd>{Number.isFinite(statsQuery.data.acceptanceRate) ? `${statsQuery.data.acceptanceRate.toFixed(1)}%` : '—'}</dd></div>
            <div><dt>Current streak</dt><dd>{statsQuery.data.currentStreak} days</dd></div>
            <div><dt>Best streak</dt><dd>{statsQuery.data.highestStreak} days</dd></div>
          </dl>
        ) : null}
      </section>

      <section className="practice-library-section" aria-label="Public problem library">
        {/* Unified Filter & Catalog Controls Toolbar */}
        <div className="practice-unified-controls">
          <div className="practice-toolbar problem-gallery-toolbar">
            <div className="practice-toolbar-left problem-gallery-toolbar-left">
              <div className="problem-gallery-view" role="group" aria-label="Catalog collection">
                <button
                  type="button"
                  aria-pressed={!savedOnly}
                  onClick={() => update({ tab: null, page: null, selected: null })}
                >
                  All problems
                </button>
                <button
                  type="button"
                  aria-pressed={savedOnly}
                  onClick={() => update({ tab: 'saved', page: null, selected: null })}
                >
                  Saved{savedIds.size > 0 ? ` (${savedIds.size})` : ''}
                </button>
              </div>

              <label className="practice-search-box">
                <Search size={15} className="text-slate-500 shrink-0" aria-hidden="true" />
                <span className="sr-only">Search public problems</span>
                <input
                  ref={searchRef}
                  type="search"
                  placeholder="Search problems…"
                  value={query}
                  onChange={event =>
                    update({ q: event.target.value || null, page: null, selected: null })
                  }
                />
                <kbd>Ctrl K</kbd>
              </label>
            </div>

            <div className="practice-toolbar-right problem-gallery-toolbar-right">
              <FilterSelect
                label="Difficulty filter"
                value={difficulty}
                options={[
                  { value: 'ALL', label: 'All difficulties' },
                  { value: 'EASY', label: 'Easy' },
                  { value: 'MEDIUM', label: 'Medium' },
                  { value: 'HARD', label: 'Hard' },
                ]}
                onValueChange={value =>
                  update({
                    difficulty: value === 'ALL' ? null : value,
                    page: null,
                    selected: null,
                  })
                }
              />

              <FilterSelect
                label="Tag filter"
                value={tag}
                options={tagOptions}
                onValueChange={value =>
                  update({
                    tag: value || null,
                    page: null,
                    selected: null,
                  })
                }
              />

              <FilterSelect
                label="Status filter"
                value={status}
                options={[
                  { value: 'all', label: 'All statuses' },
                  { value: 'solved', label: 'Solved' },
                  { value: 'unsolved', label: 'Unsolved' },
                  { value: 'in_progress', label: 'In progress' },
                ]}
                onValueChange={value =>
                  update({
                    status: value === 'all' ? null : value,
                    page: null,
                    selected: null,
                  })
                }
              />

              <FilterSelect
                label="Sort problems"
                value={order}
                options={[
                  { value: 'NEWEST', label: 'Newest' },
                  { value: 'DIFFICULTY', label: 'Difficulty' },
                  { value: 'POPULARITY', label: 'Most solved' },
                ]}
                onValueChange={value =>
                  update({
                    order: value === 'NEWEST' ? null : value,
                    page: null,
                  })
                }
              />

              <div className="problem-gallery-view" role="group" aria-label="Layout mode">
                <button
                  type="button"
                  aria-pressed={view === 'gallery'}
                  onClick={() => update({ view: null })}
                >
                  Gallery
                </button>
                <button
                  type="button"
                  aria-pressed={view === 'index'}
                  onClick={() => update({ view: 'index' })}
                >
                  Index
                </button>
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  className="practice-clear-btn inline-flex items-center gap-1"
                  onClick={resetAllFilters}
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  <span>Reset filters</span>
                </button>
              )}
            </div>
          </div>

          {bookmarkError && (
            <div role="alert" className="text-xs text-rose-700 font-medium px-1 pt-2">
              {bookmarkError}
            </div>
          )}
        </div>

        {activeQueryPending ? (
          <div role="status" className="problem-gallery-loading">
            <div />
            <div />
            <div />
            <span className="sr-only">
              {savedOnly ? 'Loading saved problems…' : 'Loading public problems…'}
            </span>
          </div>
        ) : activeQueryIsError ? (
          <div role="alert" className="atelier-notice">
            <h2>{classifyPracticeError(activeQueryError).heading}</h2>
            <p>{classifyPracticeError(activeQueryError).message}</p>
            <button
              type="button"
              onClick={() => void (savedOnly ? savedQuery.refetch() : catalog.refetch())}
            >
              Retry
            </button>
          </div>
        ) : !selected ? (
          savedOnly && rawItems.length === 0 ? (
            <div className="atelier-notice">
              <h2>No saved problems yet.</h2>
              <p>Bookmark challenges from the public catalog to build your personal study queue.</p>
              <button type="button" onClick={() => update({ tab: null, page: null, selected: null })}>
                Browse all problems
              </button>
            </div>
          ) : hasActiveFilters ? (
            <div className="atelier-notice">
              <h2>No problems match your filters.</h2>
              <button type="button" onClick={resetAllFilters}>
                Clear filters
              </button>
            </div>
          ) : (
            <div className="atelier-notice">
              <h2>No public problems available.</h2>
              <p>New problems will appear here when published.</p>
            </div>
          )
        ) : (
          <>
            {view === 'gallery' && (
              <section
                className="problem-gallery-preview"
                aria-label={`Featured problem: ${selected.title}`}
              >
                {/* Dark Charcoal Showcase Side */}
                <div className="problem-gallery-reading" key={selected.id}>
                  <div className="problem-gallery-eyebrow">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span>PUBLIC SHOWCASE</span>
                      {selected.difficulty && (
                        <span
                          className="problem-difficulty-badge problem-difficulty-badge--dark"
                          data-difficulty={selected.difficulty}
                        >
                          {formatDifficultyLabel(selected.difficulty)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      {typeof selected.solvedCount === 'number' && (
                        <span>{selected.solvedCount} solved</span>
                      )}
                      <span>{selectedStatus}</span>
                    </div>
                  </div>

                  {detail.isPending ? (
                    <div role="status" className="problem-gallery-preview-loading">
                      <div className="h-7 w-3/4 rounded bg-white/10 animate-pulse mb-4" />
                      <div className="h-4 w-full rounded bg-white/10 animate-pulse mb-2" />
                      <div className="h-4 w-5/6 rounded bg-white/10 animate-pulse" />
                      <span className="sr-only">Loading {selected.title}…</span>
                    </div>
                  ) : detail.isError ? (
                    <div role="alert" className="py-4 text-sm text-rose-300 space-y-3">
                      <p>{classifyPracticeError(detail.error).message}</p>
                      <button
                        type="button"
                        className="problem-gallery-ghost-btn"
                        onClick={() => void detail.refetch()}
                      >
                        Retry
                      </button>
                    </div>
                  ) : (
                    currentDetail && (
                      <>
                        <h2>{currentDetail.title}</h2>

                        {selected.tags && selected.tags.length > 0 && (
                          <div className="problem-tag-list problem-tag-list--dark" aria-label="Problem tags">
                            {selected.tags.map(tagName => (
                              <button
                                key={tagName}
                                type="button"
                                className="problem-tag-pill problem-tag-pill--dark"
                                aria-pressed={tag === tagName}
                                onClick={() =>
                                  update({
                                    tag: tag === tagName ? null : tagName,
                                    page: null,
                                    selected: null,
                                  })
                                }
                              >
                                #{tagName}
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="problem-gallery-excerpt light-scroll">
                          <PracticeMarkdown content={currentDetail.statement} />
                        </div>

                        <dl className="problem-gallery-meta">
                          <div>
                            <dt>LANGUAGES</dt>
                            <dd>{currentDetail.languages.map(formatLanguageLabel).join(' · ')}</dd>
                          </div>
                          <div>
                            <dt>FORMAT</dt>
                            <dd>Standard I/O</dd>
                          </div>
                          <div>
                            <dt>TIME LIMIT</dt>
                            <dd>{currentDetail.limits.runtimeMillis} ms</dd>
                          </div>
                        </dl>

                        <div className="problem-gallery-cta">
                          <Link
                            to={solveHref}
                            className="problem-gallery-solve"
                            onMouseEnter={() =>
                              prefetchProblemWorkspace(queryClient, 'public', null, selected.id)
                            }
                            onFocus={() =>
                              prefetchProblemWorkspace(queryClient, 'public', null, selected.id)
                            }
                          >
                            <span>Start solving</span>
                            <ArrowRight size={15} aria-hidden="true" />
                          </Link>
                          <button
                            ref={previewTriggerRef}
                            type="button"
                            className="problem-gallery-full-btn"
                            onClick={() => setFullOpen(true)}
                          >
                            Read full statement
                          </button>
                          <button
                            type="button"
                            className="problem-gallery-bookmark-btn"
                            aria-pressed={isSelectedSaved}
                            aria-label={
                              isSelectedSaved
                                ? 'Remove featured problem from saved list'
                                : 'Save featured problem'
                            }
                            onClick={() => handleToggleBookmark(selected)}
                          >
                            {isSelectedSaved ? (
                              <BookmarkCheck size={14} aria-hidden="true" />
                            ) : (
                              <Bookmark size={14} aria-hidden="true" />
                            )}
                            <span>{isSelectedSaved ? 'Saved' : 'Save'}</span>
                          </button>
                        </div>
                      </>
                    )
                  )}
                </div>

                {/* Crisp Architectural Paper Sample Side */}
                <div className="problem-gallery-technical">
                  <div className="problem-gallery-technical-head">
                    <span>SAMPLE CASE</span>
                    <span>
                      {samples.length ? `${sampleIndex + 1} / ${samples.length}` : 'None'}
                    </span>
                  </div>

                  {samples.length > 0 && sample ? (
                    <>
                      <div className="problem-gallery-io">
                        <div>
                          <span>INPUT</span>
                          <pre className="light-scroll">{sample.input || '(empty)'}</pre>
                        </div>
                        <div>
                          <span>EXPECTED OUTPUT</span>
                          <pre className="light-scroll">{sample.expectedOutput || '(empty)'}</pre>
                        </div>
                      </div>

                      {samples.length > 1 && (
                        <div className="problem-gallery-sample-nav">
                          {samples.map((_, idx) => (
                            <button
                              key={idx}
                              type="button"
                              aria-label={`Sample ${idx + 1}`}
                              aria-pressed={sampleIndex === idx}
                              onClick={() => setSampleIndex(idx)}
                            >
                              {String(idx + 1).padStart(2, '0')}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-slate-500 mt-4">No public sample cases.</p>
                  )}

                  <div className="problem-gallery-limit">
                    <span>{savedOnly ? 'SAVED QUEUE' : 'CATALOG'}</span>
                    <strong>
                      {matching.length} {savedOnly ? 'saved' : 'published'} challenges
                    </strong>
                  </div>
                </div>
              </section>
            )}

            {view === 'gallery' ? (
              <div className="problem-gallery-strip" aria-label="Problems on this page">
                {visible.map((item, index) => {
                  const isSelected = selected.id === item.id;
                  const itemProgress = getProblemProgress(item, userId);
                  const itemSaved = savedIds.has(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="problem-gallery-tile"
                      aria-pressed={isSelected}
                      onClick={() => choose(item)}
                      onKeyDown={event => {
                        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                        event.preventDefault();
                        const nextIndex = index + (event.key === 'ArrowRight' ? 1 : -1);
                        const next = visible[nextIndex];
                        if (next) {
                          choose(next);
                          (event.currentTarget.parentElement?.children[nextIndex] as
                            | HTMLElement
                            | undefined)?.focus();
                        }
                      }}
                    >
                      <div className="problem-gallery-tile-head">
                        <span>{String(page * PAGE_SIZE + index + 1).padStart(2, '0')}</span>
                        <div className="flex items-center gap-1.5">
                          {item.difficulty && (
                            <span
                              className={`problem-difficulty-badge ${
                                isSelected ? 'problem-difficulty-badge--dark' : ''
                              }`}
                              data-difficulty={item.difficulty}
                            >
                              {formatDifficultyLabel(item.difficulty)}
                            </span>
                          )}
                          {itemSaved && (
                            <BookmarkCheck
                              size={13}
                              className="shrink-0 opacity-85"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                      </div>
                      <strong>{item.title}</strong>
                      {item.tags && item.tags.length > 0 && (
                        <div className="problem-tile-tags">
                          {item.tags.slice(0, 2).map(tagName => (
                            <span key={tagName} className="problem-tile-tag">
                              #{tagName}
                            </span>
                          ))}
                        </div>
                      )}
                      <small className="problem-gallery-tile-foot">
                        <span>{itemProgress.label}</span>
                        {typeof item.solvedCount === 'number' && (
                          <span>{item.solvedCount} solved</span>
                        )}
                      </small>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="problem-gallery-index">
                {visible.map((item, index) => {
                  const itemProgress = getProblemProgress(item, userId);
                  const itemSaved = savedIds.has(item.id);
                  return (
                    <div key={item.id} className="problem-gallery-index-row">
                      <span>{String(page * PAGE_SIZE + index + 1).padStart(2, '0')}</span>
                      <div className="problem-gallery-index-main">
                        <button
                          type="button"
                          className="problem-gallery-index-title-btn"
                          onClick={() => update({ selected: item.id, view: null })}
                        >
                          {item.title}
                        </button>
                        {item.tags && item.tags.length > 0 && (
                          <div className="problem-tag-list">
                            {item.tags.slice(0, 3).map(tagName => (
                              <span key={tagName} className="problem-tag-pill">
                                #{tagName}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="problem-gallery-index-meta">
                        {item.difficulty && (
                          <span
                            className="problem-difficulty-badge"
                            data-difficulty={item.difficulty}
                          >
                            {formatDifficultyLabel(item.difficulty)}
                          </span>
                        )}
                        {typeof item.solvedCount === 'number' && (
                          <span className="problem-solved-count">{item.solvedCount} solved</span>
                        )}
                      </div>
                      <small>{itemProgress.label}</small>
                      <button
                        type="button"
                        className="problem-index-bookmark-btn"
                        aria-pressed={itemSaved}
                        aria-label={
                          itemSaved
                            ? `Remove problem ${String(page * PAGE_SIZE + index + 1).padStart(2, '0')} from saved`
                            : `Save problem ${String(page * PAGE_SIZE + index + 1).padStart(2, '0')}`
                        }
                        onClick={() => handleToggleBookmark(item)}
                      >
                        {itemSaved ? (
                          <BookmarkCheck size={15} aria-hidden="true" />
                        ) : (
                          <Bookmark size={15} aria-hidden="true" />
                        )}
                      </button>
                      <Link
                        to={buildProblemWorkspacePath('public', null, item.id, origin)}
                        onMouseEnter={() =>
                          prefetchProblemWorkspace(queryClient, 'public', null, item.id)
                        }
                        onFocus={() =>
                          prefetchProblemWorkspace(queryClient, 'public', null, item.id)
                        }
                      >
                        Solve →
                      </Link>
                    </div>
                  );
                })}
              </div>
            )}

            <footer className="problem-gallery-footer">
              <span>
                {matching.length} problems · Page {page + 1} of {totalPages}
              </span>
              <div>
                <button
                  type="button"
                  disabled={page === 0}
                  onClick={() => update({ page: String(page - 1), selected: null })}
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={(page + 1) * PAGE_SIZE >= matching.length}
                  onClick={() => update({ page: String(page + 1), selected: null })}
                >
                  Next
                </button>
              </div>
            </footer>
          </>
        )}
      </section>

      {fullOpen && selected && (
        <ProblemFolio
          selected={selected}
          detail={currentDetail}
          loading={detail.isPending}
          error={detail.isError ? classifyPracticeError(detail.error).message : null}
          status={selectedStatus}
          position={matching.findIndex(item => item.id === selected.id) + 1}
          total={matching.length}
          solveHref={solveHref}
          onClose={closeFolio}
          onPrevious={() => move(-1)}
          onNext={() => move(1)}
          onRetry={() => void detail.refetch()}
        />
      )}
    </div>
  );
}
