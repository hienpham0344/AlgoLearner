import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, RotateCcw, Search } from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { FilterSelect } from '@/components/ui/FilterSelect';
import { classifyPracticeError, practiceKeys, publicPracticeApi } from '../api/practiceApi';
import { ProblemFolio } from '../components/folio/ProblemFolio';
import { PracticeMarkdown } from '../components/shared/PracticeMarkdown';
import type { PublicProblemSummary, SavedDraftMetadata } from '../types';
import {
  buildProblemWorkspacePath,
  formatLanguageLabel,
} from '../utils/practiceFormatters';
import { prefetchProblemWorkspace } from '../utils/practicePrefetch';
import { hasAnySavedDraft } from '../utils/practiceStorage';

type GalleryView = 'gallery' | 'index';
type Status = 'all' | 'unsolved' | 'in_progress';
type Sort = 'newest' | 'title_asc';
const PAGE_SIZE = 20;

interface PublicProblemGalleryProps {
  userId: string;
  recentDraft?: SavedDraftMetadata | null;
  onSwitchToClassroom?: () => void;
}

export function PublicProblemGallery({
  userId,
  recentDraft = null,
  onSwitchToClassroom,
}: PublicProblemGalleryProps) {
  const queryClient = useQueryClient();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const view: GalleryView = params.get('view') === 'index' ? 'index' : 'gallery';
  const query = params.get('q') ?? '';
  const status: Status =
    params.get('status') === 'in_progress'
      ? 'in_progress'
      : params.get('status') === 'unsolved'
        ? 'unsolved'
        : 'all';
  const sort: Sort = params.get('sort') === 'title_asc' ? 'title_asc' : 'newest';
  const page = Math.max(0, Number(params.get('page') || '0') || 0);
  const selectedId = params.get('selected');

  const [fullOpen, setFullOpen] = useState(false);
  const [sampleIndex, setSampleIndex] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const previewTriggerRef = useRef<HTMLButtonElement>(null);

  const statsQuery = useQuery({
    queryKey: practiceKeys.publicStats(),
    queryFn: () => publicPracticeApi.statistics(),
    staleTime: 30_000,
    retry: false,
  });

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) =>
      value ? next.set(key, value) : next.delete(key),
    );
    next.set('scope', 'public');
    setParams(next, { replace: true });
  };

  // List API provides pages cleanly; fetch summaries once and full statement for selected item.
  const catalog = useQuery({
    queryKey: [...practiceKeys.all, 'public-gallery-summaries'],
    queryFn: async () => {
      const first = await publicPracticeApi.list(0);
      const pages = [];
      for (let start = 1; start < first.pagination.totalPages; start += 4) {
        const batch = await Promise.all(
          Array.from(
            { length: Math.min(4, first.pagination.totalPages - start) },
            (_, index) => publicPracticeApi.list(start + index),
          ),
        );
        pages.push(...batch);
      }
      return [first, ...pages].flatMap(result => result.items);
    },
    staleTime: 30_000,
    retry: false,
  });

  const matching = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    const rows = (catalog.data ?? []).filter(item => {
      const draft = hasAnySavedDraft(userId, 'public', null, item.id);
      if (search && !item.title.toLocaleLowerCase().includes(search)) return false;
      if (status === 'in_progress' && !draft) return false;
      if (status === 'unsolved' && draft) return false;
      return true;
    });
    return sort === 'title_asc' ? [...rows].sort((a, b) => a.title.localeCompare(b.title)) : rows;
  }, [catalog.data, query, status, sort, userId]);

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

  const selectedStatus =
    selected && hasAnySavedDraft(userId, 'public', null, selected.id)
      ? '◐ In progress'
      : '○ Unsolved';

  const hasActiveFilters = Boolean(query.trim()) || status !== 'all' || sort !== 'newest';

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

      {catalog.isPending ? (
        <div role="status" className="problem-gallery-loading">
          <div />
          <div />
          <div />
          <span className="sr-only">Loading public problems…</span>
        </div>
      ) : catalog.isError ? (
        <div role="alert" className="atelier-notice">
          <h2>{classifyPracticeError(catalog.error).heading}</h2>
          <p>{classifyPracticeError(catalog.error).message}</p>
          <button type="button" onClick={() => void catalog.refetch()}>
            Retry
          </button>
        </div>
      ) : !catalog.data?.length ? (
        <div className="atelier-notice">
          <h2>No public problems available.</h2>
          <p>New problems will appear here when published.</p>
        </div>
      ) : (
        <section className="practice-library-section" aria-label="Public problem library">
          {/* Single-row Unified Filter Toolbar */}
          <div className="practice-unified-controls">
            <div className="practice-toolbar">
              <div className="practice-toolbar-left">
                <label className="practice-search-box">
                  <Search size={15} className="text-slate-500 shrink-0" aria-hidden="true" />
                  <span className="sr-only">Search public problems</span>
                  <input
                    ref={searchRef}
                    type="search"
                    placeholder="Search problems…"
                    value={query}
                    onChange={event => update({ q: event.target.value || null, page: null, selected: null })}
                  />
                  <kbd>Ctrl K</kbd>
                </label>
              </div>

              <div className="practice-toolbar-right">
                <FilterSelect
                  label="Status filter"
                  value={status}
                  options={[
                    { value: 'all', label: 'All statuses' },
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
                  value={sort}
                  options={[
                    { value: 'newest', label: 'Newest' },
                    { value: 'title_asc', label: 'Title A–Z' },
                  ]}
                  onValueChange={value => update({ sort: value === 'newest' ? null : value })}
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
                    onClick={() => update({ q: null, status: null, sort: null, page: null })}
                  >
                    <RotateCcw size={12} aria-hidden="true" />
                    <span>Reset filters</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {!selected ? (
            <div className="atelier-notice">
              <h2>No problems match your filters.</h2>
              <button
                type="button"
                onClick={() => update({ q: null, status: null, page: null, sort: null })}
              >
                Clear filters
              </button>
            </div>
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
                      <span>PUBLIC SHOWCASE</span>
                      <span>{selectedStatus}</span>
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
                      <span>CATALOG</span>
                      <strong>{matching.length} published challenges</strong>
                    </div>
                  </div>
                </section>
              )}

              {view === 'gallery' ? (
                <div className="problem-gallery-strip" aria-label="Problems on this page">
                  {visible.map((item, index) => {
                    const isSelected = selected.id === item.id;
                    const itemDraft = hasAnySavedDraft(userId, 'public', null, item.id);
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
                        <span>{String(page * PAGE_SIZE + index + 1).padStart(2, '0')}</span>
                        <strong>{item.title}</strong>
                        <small>{itemDraft ? '◐ In progress' : '○ Unsolved'}</small>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="problem-gallery-index">
                  {visible.map((item, index) => {
                    const itemDraft = hasAnySavedDraft(userId, 'public', null, item.id);
                    return (
                      <div key={item.id} className="problem-gallery-index-row">
                        <span>{String(page * PAGE_SIZE + index + 1).padStart(2, '0')}</span>
                        <button
                          type="button"
                          onClick={() => update({ selected: item.id, view: null })}
                        >
                          {item.title}
                        </button>
                        <small>{itemDraft ? '◐ In progress' : '○ Unsolved'}</small>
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
      )}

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
