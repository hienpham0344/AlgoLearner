import { useId, useRef, useState } from 'react';
import { Search, ShieldCheck, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AdminStatusPill } from '@/features/admin/components/AdminEditorialPrimitives';
import { formatVnDateOnly } from '@/features/admin/utils/adminFormatters';
import { UserAvatar } from '../../components/UserAvatar';
import type { MembershipStatus } from '../../types';
import '@/features/admin/styles/admin-editorial.css';
import './admin-members-audit.css';

export interface AdminAuditMemberRow {
  studentId: string;
  fullName: string;
  username?: string;
  email?: string;
  status: MembershipStatus;
  joinedAt: string;
  endedAt?: string | null;
}

interface AdminClassroomMembersAuditPanelProps {
  classroomCode: string;
  ownerName: string;
  ownerEmail?: string;
  members: AdminAuditMemberRow[];
  totalElements?: number;
  activeTotalCount?: number;
  page?: number;
  totalPages?: number;
  onPageChange?: (page: number) => void;
  loading?: boolean;
  error?: string;
}

type StatusFilter = 'ALL' | 'ACTIVE' | 'HISTORICAL';

const statusTones = { ACTIVE: 'sage', LEFT: 'neutral', REMOVED: 'crimson' } as const;
const numbers = new Intl.NumberFormat('en-US');

export function AdminClassroomMembersAuditPanel({
  classroomCode, ownerName, ownerEmail, members, totalElements = members.length, activeTotalCount,
  page = 0, totalPages = 1, onPageChange, loading = false, error,
}: AdminClassroomMembersAuditPanelProps) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const searchRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const scopeId = useId();
  const query = search.trim().toLowerCase();
  const activeCount = members.filter(member => member.status === 'ACTIVE').length;
  const historicalCount = members.length - activeCount;
  const filters = [
    { key: 'ALL', label: 'All', count: members.length },
    { key: 'ACTIVE', label: 'Active', count: activeCount },
    { key: 'HISTORICAL', label: 'Historical', count: historicalCount },
  ] as const;
  const visible = members.filter(member => {
    if (status === 'ACTIVE' && member.status !== 'ACTIVE') return false;
    if (status === 'HISTORICAL' && member.status === 'ACTIVE') return false;
    const username = member.username?.trim().toLowerCase();
    return !query || member.fullName.toLowerCase().includes(query) || member.email?.toLowerCase().includes(query)
      || (username && `@${username}`.includes(query));
  });
  const paginated = totalPages > 1;
  const pageLabel = `Page ${page + 1} of ${totalPages}`;
  const countsPending = (loading || Boolean(error)) && members.length === 0;

  function clearSearch() {
    setSearch('');
    searchRef.current?.focus();
  }

  return (
    <div className="admin-members-audit">
      <div className="admin-members-notice">
        <ShieldCheck size={18} aria-hidden="true" />
        <p><strong>Read-only Enrollment Audit</strong> · Viewing classroom enrollment history does not modify student memberships or grades.</p>
        {classroomCode && <AdminStatusPill tone="sage" mono className="admin-members-code">{classroomCode}</AdminStatusPill>}
      </div>

      <dl className="admin-kpi-strip admin-kpi-strip--3 admin-members-summary" aria-label="Enrollment summary">
        <div className="admin-kpi-card">
          <dt className="admin-kpi-label">Active Students</dt>
          <dd className="admin-kpi-value">{activeTotalCount === undefined && countsPending ? '—' : numbers.format(activeTotalCount ?? activeCount)}</dd>
          <dd className="admin-kpi-meta">Currently enrolled</dd>
        </div>
        <div className="admin-kpi-card">
          <dt className="admin-kpi-label">Historical Records</dt>
          <dd className="admin-kpi-value">{countsPending ? '—' : numbers.format(historicalCount)}</dd>
          <dd className="admin-kpi-meta">{paginated ? pageLabel : 'Preserved for audit & gradebook'}</dd>
        </div>
        <div className="admin-kpi-card">
          <dt className="admin-kpi-label">Classroom Owner</dt>
          <dd className="admin-members-identity admin-members-owner">
            <UserAvatar name={ownerName} size="sm" />
            <div className="admin-members-person">
              <strong>{ownerName}</strong>
              {ownerEmail && <span className="admin-members-secondary">{ownerEmail}</span>}
            </div>
            <AdminStatusPill tone="neutral">Owner</AdminStatusPill>
          </dd>
        </div>
      </dl>

      <section className="admin-card admin-members-card" aria-labelledby={titleId}>
        <header className="admin-card-header admin-members-header">
          <div>
            <h2 className="admin-card-title" id={titleId}>Members Audit</h2>
            <p>Active and historical enrollment records</p>
          </div>
          {!countsPending && <span aria-live="polite">
            <AdminStatusPill tone="neutral" mono>
              {visible.length === totalElements
                ? `${numbers.format(totalElements)} records`
                : `${numbers.format(visible.length)} shown / ${numbers.format(totalElements)} total`}
            </AdminStatusPill>
          </span>}
        </header>

        <div className="admin-toolbar admin-members-toolbar">
          <div className="admin-members-search">
            <Search size={16} aria-hidden="true" />
            <input ref={searchRef} className="admin-input" type="search" value={search}
              placeholder="Search student name, @username, or email..."
              aria-label="Filter enrollment records" aria-describedby={paginated ? scopeId : undefined}
              onChange={event => setSearch(event.target.value)} />
            {search && <button type="button" className="admin-icon-btn" aria-label="Clear search" onClick={clearSearch}>
              <X size={15} aria-hidden="true" />
            </button>}
          </div>
          <div className="admin-members-filters" role="group" aria-label="Enrollment status">
            {filters.map(({ key, label, count }) => {
              const text = countsPending ? label : `${label} (${numbers.format(count)})`;
              return <button type="button" key={key} className="admin-btn admin-btn-secondary"
                aria-label={text} aria-pressed={status === key} onClick={() => setStatus(key)}>{text}</button>;
            })}
          </div>
          {paginated && <p className="admin-members-scope" id={scopeId}>Search and status filters apply to the current page.</p>}
        </div>

        {loading ? <p className="admin-members-state" role="status">Loading enrollment records…</p>
          : error ? <p className="admin-members-state admin-members-error" role="alert">{error}</p>
            : visible.length === 0 ? (
              <div className="admin-empty-state">
                {members.length === 0 ? <p>No enrollment records.</p> : <>
                  <p>No enrollment records match your filters.</p>
                  <button type="button" className="admin-btn admin-btn-secondary" aria-label="Reset filters"
                    onClick={() => { setStatus('ALL'); clearSearch(); }}>Reset filters</button>
                </>}
              </div>
            ) : (
              <div className="admin-table-wrap admin-members-scroll" tabIndex={0} role="region" aria-label="Enrollment records table">
                <table className="admin-table admin-members-table">
                  <thead>
                    <tr>
                      <th scope="col">Student</th>
                      <th scope="col">Email</th>
                      <th scope="col">Status</th>
                      <th scope="col">Joined (UTC+7)</th>
                      <th scope="col">Ended (UTC+7)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map(member => {
                      const username = member.username?.trim();
                      return (
                        <tr key={member.studentId}>
                          <th scope="row">
                            <div className="admin-members-identity">
                              <UserAvatar name={member.fullName} size="sm" presence={member.status === 'ACTIVE' ? 'ACTIVE' : 'OFFLINE'} />
                              <div className="admin-members-person">
                                {username ? <Link to={`/u/${encodeURIComponent(username)}`}>{member.fullName}</Link> : <strong>{member.fullName}</strong>}
                                {username && username !== member.fullName && <span className="admin-members-secondary admin-members-mono">@{username}</span>}
                              </div>
                            </div>
                          </th>
                          <td className="admin-members-secondary">{member.email?.trim() || '—'}</td>
                          <td><AdminStatusPill tone={statusTones[member.status]}>{member.status}</AdminStatusPill></td>
                          <td className="admin-members-mono"><time dateTime={member.joinedAt}>{formatVnDateOnly(member.joinedAt)}</time></td>
                          <td className="admin-members-mono">
                            {member.endedAt ? <time dateTime={member.endedAt}>{formatVnDateOnly(member.endedAt)}</time> : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

        {paginated && (
          <nav className="admin-members-pagination" aria-label="Enrollment pages">
            <button type="button" className="admin-btn admin-btn-secondary" aria-label="Previous page"
              disabled={loading || page === 0 || !onPageChange} onClick={() => onPageChange?.(page - 1)}>Previous</button>
            <span className="admin-members-mono">{pageLabel}</span>
            <button type="button" className="admin-btn admin-btn-secondary" aria-label="Next page"
              disabled={loading || page >= totalPages - 1 || !onPageChange} onClick={() => onPageChange?.(page + 1)}>Next</button>
          </nav>
        )}
      </section>
    </div>
  );
}
