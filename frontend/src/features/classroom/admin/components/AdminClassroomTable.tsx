import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Archive, ArchiveRestore, ArrowLeftRight, Eye, Plus, Search, X } from 'lucide-react';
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
const percentageFormat = new Intl.NumberFormat('en-US', { style: 'percent' });

export function AdminClassroomTable({
  base, rows, metrics, onCreateForTeacher, onTransfer, onToggleArchive,
  notice, error, onClearFeedback, isLoading, isError, listError, onRetry,
  actionsDisabled, dialogOpen, footer,
}: AdminClassroomTableProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<AdminClassroomStatusFilter>('ALL');
  const searchRef = useRef<HTMLInputElement>(null);
  const scopeId = useId();
  const visibleRows = filterAdminClassroomRows(rows, search, statusFilter);
  const hasFilters = search.trim() !== '' || statusFilter !== 'ALL';
  const { totalClassrooms, activeClassrooms, archivedClassrooms, totalActiveStudents, pageScopeNote } = metrics;
  const statusOptions = [
    { value: 'ALL', label: 'All', count: rows.length },
    { value: 'ACTIVE', label: 'Active', count: activeClassrooms },
    { value: 'ARCHIVED', label: 'Archived', count: archivedClassrooms },
  ] as const;
  const metricCards = [
    { label: 'Total Classrooms', value: totalClassrooms, meta: pageScopeNote },
    { label: 'Active', value: activeClassrooms, meta: pageScopeNote ?? (
      totalClassrooms ? `${percentageFormat.format(activeClassrooms / totalClassrooms)} of classrooms` : undefined
    ) },
    { label: 'Archived', value: archivedClassrooms, meta: pageScopeNote ?? 'Archived classrooms' },
    { label: 'Active Enrolled Students', value: totalActiveStudents, meta: totalActiveStudents === null ? 'Open classroom for roster' : 'Active roster seats' },
  ];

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
          <p className="admin-eyebrow">Admin Governance</p>
          <h1 className="admin-page-title">Classrooms</h1>
          <p className="admin-page-subtitle">Manage classrooms, teacher ownership, and archive status across the platform.</p>
        </div>
        <button type="button" className="admin-btn admin-btn-primary" disabled={actionsDisabled} onClick={onCreateForTeacher}>
          <Plus size={16} aria-hidden="true" /> Create for Teacher
        </button>
      </header>

      <dl className="admin-kpi-strip" aria-label="Classroom summary">
        {metricCards.map(({ label, value, meta }) => (
          <div className="admin-kpi-card" key={label}>
            <dt className="admin-kpi-label">{label}</dt>
            <dd className="admin-kpi-value">
              {value === null || isLoading || (isError && !totalClassrooms) ? '—' : numberFormat.format(value)}
            </dd>
            {meta && <dd className="admin-kpi-meta">{meta}</dd>}
          </div>
        ))}
      </dl>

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

      <section className="admin-card admin-cls-list" aria-label="Manage classrooms">
        <div className="admin-cls-toolbar">
          <div className="admin-cls-search">
            <Search size={16} aria-hidden="true" />
            <input ref={searchRef} type="text" className="admin-input"
              aria-label="Search classrooms by name, class code, or owner teacher"
              aria-describedby={pageScopeNote ? scopeId : undefined}
              aria-keyshortcuts="/"
              placeholder="Search by classroom name, code, or owner teacher..."
              value={search} onChange={event => setSearch(event.target.value)} />
            {search && (
              <button type="button" className="admin-btn admin-btn-ghost admin-cls-icon" aria-label="Clear search" onClick={() => {
                setSearch('');
                searchRef.current?.focus();
              }}><X size={15} aria-hidden="true" /></button>
            )}
          </div>
          <div className="admin-cls-filters" role="group" aria-label="Classroom status filter">
            {statusOptions.map(({ value, label, count }) => (
              <button type="button" className="admin-btn admin-btn-secondary admin-cls-filter" key={value}
                aria-pressed={statusFilter === value} onClick={() => setStatusFilter(value)}>
                {label} <span>{isLoading || (isError && !totalClassrooms) ? '—' : numberFormat.format(count)}</span>
              </button>
            ))}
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
          <div className="admin-table-wrap admin-cls-table-wrap" role="region" aria-label="Classroom table" tabIndex={0}>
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
                        <div className="admin-cls-actions">
                          <Link
                            to={`${href}?tab=inspect`}
                            className="admin-btn admin-btn-secondary admin-cls-action-btn admin-cls-action-inspect"
                            aria-label={`Inspect ${row.name}`}
                          >
                            <Eye size={13} aria-hidden="true" />
                            Inspect
                          </Link>
                          <button
                            type="button"
                            className="admin-btn admin-btn-secondary admin-cls-action-btn admin-cls-action-transfer"
                            disabled={actionsDisabled || !active}
                            title={!active ? 'Unarchive this classroom before transferring ownership' : undefined}
                            onClick={() => onTransfer(row)}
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
                            disabled={actionsDisabled}
                            onClick={() => onToggleArchive(row)}
                            aria-label={`${archiveAction} ${row.name}`}
                          >
                            {active ? <Archive size={13} aria-hidden="true" /> : <ArchiveRestore size={13} aria-hidden="true" />}
                            {archiveAction}
                          </button>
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
