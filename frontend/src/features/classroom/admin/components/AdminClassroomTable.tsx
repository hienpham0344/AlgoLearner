import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Archive, ArchiveRestore, ArrowLeftRight, Eye, MoreHorizontal, Plus, Search, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ClassroomStatus } from '../../types';
import '@/features/admin/styles/admin-editorial.css';
import './admin-classroom-list.css';

export interface AdminClassroomRow {
  id: string;
  name: string;
  description?: string | null;
  classCode: string | null;
  owner: { id: string; name?: string | null; email?: string | null };
  status: ClassroomStatus;
  activeStudentCount: number | null;
}

export type AdminClassroomStatusFilter = 'ALL' | ClassroomStatus;

export interface AdminClassroomMetrics {
  totalClassrooms: number;
  activeClassrooms: number;
  archivedClassrooms: number;
  totalActiveStudents: number | null;
  pageScopeNote?: string;
}

export interface AdminClassroomTableProps {
  base: string;
  rows: AdminClassroomRow[];
  metrics: AdminClassroomMetrics;
  onCreateForTeacher: () => void;
  onTransfer: (row: AdminClassroomRow) => void;
  onToggleArchive: (row: AdminClassroomRow) => void;
  notice?: string;
  error?: string;
  onClearFeedback: () => void;
  isLoading?: boolean;
  isError?: boolean;
  listError?: string;
  onRetry?: () => void;
  actionsDisabled?: boolean;
  dialogOpen?: boolean;
  footer?: ReactNode;
}

export function filterAdminClassroomRows(
  rows: AdminClassroomRow[],
  search: string,
  statusFilter: AdminClassroomStatusFilter,
): AdminClassroomRow[] {
  const query = search.trim().toLowerCase();
  return rows.filter(row => {
    if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
    if (!query) return true;
    return [row.name, row.classCode, row.owner.name, row.owner.email, row.description]
      .some(value => value?.toLowerCase().includes(query));
  });
}

const numberFormat = new Intl.NumberFormat('en-US');

export function AdminClassroomTable({
  base, rows, metrics, onCreateForTeacher, onTransfer, onToggleArchive,
  notice, error, onClearFeedback, isLoading, isError, listError, onRetry,
  actionsDisabled, dialogOpen, footer,
}: AdminClassroomTableProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<AdminClassroomStatusFilter>('ALL');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [upMenuId, setUpMenuId] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const filtersRef = useRef<HTMLDivElement>(null);
  const [filterIndicator, setFilterIndicator] = useState<{ left: number; width: number } | null>(null);
  const scopeId = useId();
  const visibleRows = filterAdminClassroomRows(rows, search, statusFilter);
  const hasFilters = search.trim() !== '' || statusFilter !== 'ALL';
  const { totalClassrooms, activeClassrooms, archivedClassrooms, totalActiveStudents, pageScopeNote } = metrics;
  const statusOptions = [
    { value: 'ALL', label: 'All', count: rows.length },
    { value: 'ACTIVE', label: 'Active', count: activeClassrooms },
    { value: 'ARCHIVED', label: 'Archived', count: archivedClassrooms },
  ] as const;
  const knownDistribution = !pageScopeNote && !isLoading && !isError;
  const activePercent = knownDistribution && totalClassrooms > 0 ? Math.round(activeClassrooms / totalClassrooms * 100) : 0;

  useLayoutEffect(() => {
    const rail = filtersRef.current;
    if (!rail) return;
    const update = () => {
      const selected = rail.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      if (selected) setFilterIndicator({ left: selected.offsetLeft, width: selected.offsetWidth });
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [statusFilter, rows.length]);

  useEffect(() => {
    if (!openMenuId) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.admin-cls-actions')) setOpenMenuId(null);
    };
    document.addEventListener('pointerdown', closeOnOutside);
    return () => document.removeEventListener('pointerdown', closeOnOutside);
  }, [openMenuId]);

  useEffect(() => {
    if (dialogOpen) return;
    function focusSearch(event: KeyboardEvent) {
      if (event.defaultPrevented || event.key !== '/' || event.ctrlKey || event.altKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.matches('input, textarea, select') || target.isContentEditable)) return;
      event.preventDefault();
      searchRef.current?.focus();
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, [dialogOpen]);

  return (
    <div className="admin-page admin-cls-page">
      <header className="admin-page-header">
        <div className="admin-header-heading">
          <h1 className="admin-page-title">Classrooms<span className="admin-cls-title-period">.</span></h1>
          <p className="admin-page-subtitle">Manage classrooms, teacher ownership, and archive status across the platform.</p>
        </div>
        <button type="button" className="admin-btn admin-btn-primary" disabled={actionsDisabled} onClick={onCreateForTeacher}>
          <Plus size={16} aria-hidden="true" /> Create for Teacher
        </button>
      </header>

      {(notice || error) && (
        <div className={`admin-cls-feedback${error ? ' admin-cls-feedback--error' : ''}`}>
          <div>
            {notice && <p role="status">{notice}</p>}
            {error && <p role="alert">{error}</p>}
          </div>
          <button type="button" className="admin-btn admin-btn-ghost admin-cls-icon" onClick={onClearFeedback} aria-label="Dismiss feedback">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      <dl className="admin-kpi-strip admin-cls-overview" aria-label="Classroom summary">
        <div className="admin-cls-overview-heading">Classroom overview</div>
        <div className="admin-kpi-card admin-cls-total">
          <dt className="admin-kpi-label">Total Classrooms</dt>
          <dd className="admin-kpi-value">{isLoading || (isError && !totalClassrooms) ? '—' : numberFormat.format(totalClassrooms)}</dd>
          <button type="button" className="admin-cls-metric-shortcut" onClick={() => setStatusFilter('ALL')}>Show all classrooms</button>
        </div>
        <div className="admin-cls-activity" role="img" aria-label={knownDistribution ? `${activeClassrooms} active and ${archivedClassrooms} archived classrooms` : 'Classroom activity distribution unavailable for this page'}>
          <div className="admin-cls-activity-track"><span style={{ width: `${activePercent}%` }} /></div>
          <small>{knownDistribution ? totalClassrooms ? `${activePercent}% active classrooms` : 'No classrooms yet' : `${pageScopeNote ?? 'Current page'} · status counts only`}</small>
        </div>
        <div className="admin-kpi-card admin-cls-metric-row"><dt className="admin-kpi-label">Active</dt><dd className="admin-kpi-value">{isLoading ? '—' : numberFormat.format(activeClassrooms)}</dd><button type="button" className="admin-cls-metric-shortcut" onClick={() => setStatusFilter('ACTIVE')}>Show active classrooms</button></div>
        <div className="admin-kpi-card admin-cls-metric-row"><dt className="admin-kpi-label">Archived</dt><dd className="admin-kpi-value">{isLoading ? '—' : numberFormat.format(archivedClassrooms)}</dd><button type="button" className="admin-cls-metric-shortcut" onClick={() => setStatusFilter('ARCHIVED')}>Show archived classrooms</button></div>
        <div className="admin-kpi-card admin-cls-metric-row"><dt className="admin-kpi-label">Active Enrolled Students</dt><dd className="admin-kpi-value">{totalActiveStudents === null || isLoading ? '—' : numberFormat.format(totalActiveStudents)}</dd>{totalActiveStudents === null && <small className="admin-cls-roster-hint">Open classroom for roster</small>}</div>
      </dl>

      <section className="admin-card admin-cls-list" aria-label="Manage classrooms">
        <div className="admin-cls-directory-heading"><h2>Classroom directory</h2><span aria-live="polite">{isLoading ? 'Loading…' : `${visibleRows.length} ${visibleRows.length === 1 ? 'result' : 'results'}`}</span></div>
        <div className="admin-cls-toolbar">
          <div className="admin-cls-search">
            <Search size={16} aria-hidden="true" />
            <input ref={searchRef} type="text" className="admin-input"
              aria-label="Search classrooms by name, class code, or owner teacher"
              aria-describedby={pageScopeNote ? scopeId : undefined}
              aria-keyshortcuts="/"
              placeholder="Search classroom name, code, or owner teacher..."
              value={search} onChange={event => setSearch(event.target.value)} />
            {search && (
              <button type="button" className="admin-btn admin-btn-ghost admin-cls-icon" aria-label="Clear search" onClick={() => {
                setSearch('');
                searchRef.current?.focus();
              }}><X size={15} aria-hidden="true" /></button>
            )}
          </div>
          <div className="admin-cls-filters" ref={filtersRef} role="group" aria-label="Classroom status filter">
            {statusOptions.map(({ value, label, count }) => (
              <button type="button" className="admin-btn admin-btn-secondary admin-cls-filter" key={value}
                aria-pressed={statusFilter === value} onClick={() => setStatusFilter(value)}>
                {label} <span>{isLoading || (isError && !totalClassrooms) ? '—' : numberFormat.format(count)}</span>
              </button>
            ))}
            {filterIndicator && <span className="admin-cls-filter-indicator" aria-hidden="true" style={{ transform: `translateX(${filterIndicator.left}px)`, width: filterIndicator.width }} />}
          </div>
        </div>
        {pageScopeNote && <p className="admin-cls-scope" id={scopeId}>Search and status filters apply to this page.</p>}
        {isError && (
          <div className="admin-cls-feedback admin-cls-feedback--error">
            <p role="alert">{listError || 'Unable to load classrooms.'}</p>
            {onRetry && <button type="button" className="admin-btn admin-btn-secondary" onClick={onRetry}>Retry</button>}
          </div>
        )}

        {isLoading ? (
          <div className="admin-cls-loading" role="status" aria-label="Loading classrooms" aria-busy="true">
            {[0, 1, 2].map(row => <div key={row} aria-hidden="true" className="admin-cls-loading-row"><span /><span /><span /><span /></div>)}
          </div>
        ) : visibleRows.length > 0 ? (
          <div className="admin-table-wrap admin-cls-table-wrap" role="region" aria-label="Classroom table">
            <table className="admin-table admin-cls-table">
              <thead><tr>
                <th scope="col">Classroom</th>
                <th scope="col">Owner Teacher</th>
                <th scope="col">Status</th>
                <th scope="col" className="admin-cls-number">Enrolled Students</th>
                <th scope="col" className="admin-cls-action-cell">Actions</th>
              </tr></thead>
              <tbody>
                {visibleRows.map(row => {
                  const href = `${base}/${encodeURIComponent(row.id)}`;
                  const active = row.status === 'ACTIVE';
                  const archiveAction = active ? 'Archive' : 'Unarchive';
                  return (
                    <tr key={row.id}>
                      <th scope="row" className="admin-cls-classroom">
                        <Link to={href} className="admin-cls-name">{row.name}</Link>
                        {row.description && <span className="admin-cls-secondary" title={row.description}>{row.description}</span>}
                        <span className="admin-cls-code">{row.classCode ?? 'No code'}</span>
                      </th>
                      <td className="admin-cls-owner">
                        {row.owner.name ? <strong>{row.owner.name}</strong> : (
                          <span className="admin-cls-owner-id" title={row.owner.id}>{row.owner.id.slice(0, 8)}…</span>
                        )}
                        {row.owner.email && <span className="admin-cls-secondary" title={row.owner.email}>{row.owner.email}</span>}
                      </td>
                      <td><span className={`admin-pill ${active ? 'admin-pill--sage' : 'admin-pill--neutral'}`}>
                        <span className="admin-pill-dot" aria-hidden="true" />{active ? 'Active' : 'Archived'}
                      </span></td>
                      <td className="admin-cls-number">{row.activeStudentCount === null
                        ? <span aria-label="Enrolled count available in classroom detail">—</span>
                        : numberFormat.format(row.activeStudentCount)}</td>
                      <td className="admin-cls-action-cell">
                        <div className="admin-cls-actions" data-open={openMenuId === row.id} data-up={upMenuId === row.id}>
                          <Link
                            to={`${href}?tab=inspect`}
                            className="admin-btn admin-btn-secondary admin-cls-action-btn admin-cls-action-inspect"
                            aria-label={`Inspect ${row.name}`}
                          >
                            <Eye size={13} aria-hidden="true" />
                            Inspect
                          </Link>
                          <button type="button" className="admin-cls-more" aria-label={`More actions for ${row.name}`} aria-haspopup="menu" aria-expanded={openMenuId === row.id} onClick={event => { setUpMenuId(window.innerHeight - event.currentTarget.getBoundingClientRect().bottom < 120 ? row.id : null); setOpenMenuId(current => current === row.id ? null : row.id); }} onKeyDown={event => {
                            if (event.key === 'Escape') { setOpenMenuId(null); event.currentTarget.focus(); }
                            if (event.key === 'ArrowDown') { event.preventDefault(); setOpenMenuId(row.id); requestAnimationFrame(() => event.currentTarget.parentElement?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()); }
                          }}><MoreHorizontal size={18} aria-hidden="true" /></button>
                          <div className="admin-cls-action-menu" role="menu" aria-label={`Classroom actions for ${row.name}`} onKeyDown={event => {
                            if (event.key === 'Escape') { setOpenMenuId(null); event.currentTarget.parentElement?.querySelector<HTMLButtonElement>('.admin-cls-more')?.focus(); }
                            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                              event.preventDefault();
                              const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'));
                              const index = items.indexOf(document.activeElement as HTMLButtonElement);
                              items[(index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
                            }
                          }}>
                          <button
                            type="button"
                            className="admin-btn admin-btn-secondary admin-cls-action-btn admin-cls-action-transfer"
                            role="menuitem"
                            disabled={actionsDisabled || !active}
                            title={!active ? 'Unarchive this classroom before transferring ownership' : undefined}
                            onClick={() => { setOpenMenuId(null); onTransfer(row); }}
                            aria-label={!active
                              ? `Transfer owner for ${row.name} (unarchive classroom first)`
                              : `Transfer owner for ${row.name}`}
                          >
                            <ArrowLeftRight size={13} aria-hidden="true" />
                            Transfer
                          </button>
                          <button
                            type="button"
                            className={`admin-btn admin-btn-secondary admin-cls-action-btn ${active ? 'admin-cls-archive' : 'admin-cls-unarchive'}`}
                            role="menuitem"
                            disabled={actionsDisabled}
                            onClick={() => { setOpenMenuId(null); onToggleArchive(row); }}
                            aria-label={`${archiveAction} ${row.name}`}
                          >
                            {active ? <Archive size={13} aria-hidden="true" /> : <ArchiveRestore size={13} aria-hidden="true" />}
                            {archiveAction}
                          </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (!isError || rows.length > 0) && (
          <div className="admin-empty-state">
            <h2>{rows.length ? 'No classrooms match your filters' : totalClassrooms ? 'No classrooms on this page' : 'No classrooms yet'}</h2>
            {hasFilters && (
              <button type="button" className="admin-btn admin-btn-secondary" onClick={() => {
                setSearch('');
                setStatusFilter('ALL');
                searchRef.current?.focus();
              }}>Clear filters</button>
            )}
          </div>
        )}
        {footer && <div className="admin-cls-footer">{footer}</div>}
      </section>
    </div>
  );
}
