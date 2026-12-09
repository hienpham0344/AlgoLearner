import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, RotateCcw, Search } from 'lucide-react';
import { Select } from '@/components/ui/Select';
import { adminAuditApi, adminAuditKeys, type SystemLogQueryParams } from '../api/adminAuditApi';
import { SYSTEM_LOG_SERVICES, type SystemLogItem, type SystemLogService, type TechnicalLogLevel } from '../types/admin';
import { formatUtcToVn, vnDateToUtcRange } from '../utils/adminFormatters';
import { AdminPageHeader, AdminStatusPill } from './AdminEditorialPrimitives';
import { systemLogLevelTone, TechnicalLogDetailDrawer } from './AuditDetailDrawer';

const PAGE_SIZE = 20;
const LEVELS = ['ALL', 'INFO', 'WARN', 'ERROR'] as const;

function matchesFilters(log: SystemLogItem, params: SystemLogQueryParams): boolean {
  if (params.level && log.level !== params.level) return false;
  if (params.service && log.service !== params.service) return false;
  const timestamp = Date.parse(log.timestamp);
  if (params.from && timestamp < Date.parse(params.from)) return false;
  if (params.to && timestamp > Date.parse(params.to)) return false;
  const query = params.q?.toLowerCase();
  return !query || [log.event, log.message, log.correlationId, log.path, log.actorUsername]
    .some(value => value?.toLowerCase().includes(query));
}

export function TechnicalLogsPanel({ demoLogs }: { demoLogs?: readonly SystemLogItem[] }) {
  const [level, setLevel] = useState<TechnicalLogLevel | 'ALL'>('ALL');
  const [service, setService] = useState<SystemLogService | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<SystemLogItem | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const { fromUtc, toUtc } = vnDateToUtcRange(from, to);
  const invalidRange = Boolean((from && !fromUtc) || (to && !toUtc) || (fromUtc && toUtc && fromUtc > toUtc));
  const params: SystemLogQueryParams = {
    level: level === 'ALL' ? undefined : level,
    service: service === 'ALL' ? undefined : service,
    q: debouncedSearch || undefined, from: fromUtc ?? undefined, to: toUtc ?? undefined, page, size: PAGE_SIZE,
  };
  const live = demoLogs === undefined;
  const query = useQuery({
    queryKey: adminAuditKeys.systemLogs(params),
    queryFn: ({ signal }) => adminAuditApi.listSystemLogs(params, signal),
    enabled: live && !invalidRange && search.trim() === debouncedSearch,
    retry: false,
  });
  const filtered = invalidRange ? [] : demoLogs?.filter(log => matchesFilters(log, params))
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  const items = filtered ? filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE) : query.data?.items ?? [];
  const total = filtered?.length ?? query.data?.pagination.totalElements ?? 0;
  const totalPages = Math.max(1, filtered ? Math.ceil(total / PAGE_SIZE) : query.data?.pagination.totalPages ?? 0);
  const loading = !invalidRange && (search.trim() !== debouncedSearch || (live && (query.isPending || query.isFetching)));

  function resetFilters() {
    setLevel('ALL');
    setService('ALL');
    setSearch('');
    setDebouncedSearch('');
    setFrom('');
    setTo('');
    setPage(0);
  }

  return <section id="panel-technical-logs" role="tabpanel" aria-labelledby="tab-technical-logs" className="admin-audit-panel">
    <AdminPageHeader title="Technical Logs" subtitle="Service diagnostics and runtime events. Timestamps use Vietnam time (UTC+7)." />
    <section className="admin-card space-y-4 p-4" aria-label="Technical log events">
      <div className="admin-audit-technical-toolbar">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter technical logs by severity">
          {LEVELS.map(value => <button key={value} type="button" aria-label={value} aria-pressed={level === value}
            className={`admin-btn ${level === value ? 'admin-btn-ink' : 'admin-btn-secondary'}`}
            onClick={() => { setLevel(value); setPage(0); }}>{value}</button>)}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label className="admin-field-label" htmlFor="system-log-service">Service</label>
            <Select id="system-log-service" value={service} onValueChange={value => {
              setService(SYSTEM_LOG_SERVICES.find(option => option === value) ?? 'ALL');
              setPage(0);
            }}>
              <option value="ALL">All services</option>
              {SYSTEM_LOG_SERVICES.map(value => <option key={value} value={value}>{value}</option>)}
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="admin-field-label" htmlFor="system-log-search">Search technical logs</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5" size={15} aria-hidden="true" />
              <input type="search" id="system-log-search" className="admin-input !pl-9" value={search}
                onChange={event => { setSearch(event.target.value); setPage(0); }} />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label className="admin-field-label" htmlFor="system-log-from">From (UTC+7)</label>
            <input type="date" id="system-log-from" className="admin-input" value={from}
              onChange={event => { setFrom(event.target.value); setPage(0); }} />
          </div>
          <div className="flex flex-col gap-1">
            <label className="admin-field-label" htmlFor="system-log-to">To (UTC+7)</label>
            <input type="date" id="system-log-to" className="admin-input" value={to}
              onChange={event => { setTo(event.target.value); setPage(0); }} />
          </div>
          <button type="button" className="admin-btn admin-btn-secondary" onClick={resetFilters}>
            <RotateCcw size={14} aria-hidden="true" /> Reset filters
          </button>
        </div>
      </div>

      {invalidRange ? <p role="alert" className="text-sm text-red-800">Choose a valid range. The start date must be on or before the end date.</p>
        : loading ? <p role="status" className="text-sm text-slate-700">Loading technical logs…</p>
          : live && query.isError ? <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-800">
            <p>Could not load technical logs.</p>
            <button type="button" className="admin-btn admin-btn-secondary" aria-label="Retry loading technical logs" onClick={() => void query.refetch()}>Try again</button>
          </div>
            : items.length === 0 ? <p role="status" className="py-6 text-center text-sm text-slate-700">No technical logs matched.</p>
              : <div className="overflow-x-auto">
                <table className="admin-table admin-audit-technical-table" aria-label="Technical log events">
                  <thead><tr>{['Timestamp (UTC+7)', 'Severity', 'Service / Event', 'Message', 'Correlation ID', 'Action'].map(label =>
                    <th scope="col" key={label}>{label}</th>)}</tr></thead>
                  <tbody>{items.map(log => {
                    const http = [[log.httpMethod, log.path].filter(Boolean).join(' '), log.statusCode, log.durationMs === null ? null : `${log.durationMs} ms`]
                      .filter(value => value !== null && value !== '').join(' · ');
                    return <tr key={log.id} className="cursor-pointer" onClick={() => setSelected(log)}>
                      <td><time dateTime={log.timestamp}>{formatUtcToVn(log.timestamp)}</time></td>
                      <td><AdminStatusPill tone={systemLogLevelTone[log.level]} dot mono>{log.level}</AdminStatusPill></td>
                      <td className="admin-audit-runtime-module">{log.service}<span className="block font-normal">{log.event}</span></td>
                      <td className="admin-audit-runtime-message">{log.message}{http && <span className="mt-1 block w-fit rounded bg-slate-100 px-2 py-1 text-xs text-slate-800">{http}</span>}</td>
                      <td className="admin-audit-runtime-meta"><code>{log.correlationId || '—'}</code></td>
                      <td><button type="button" className="admin-btn admin-btn-secondary" aria-label={`Inspect technical log ${log.event || log.id}`}
                        onClick={event => { event.stopPropagation(); setSelected(log); }}>Inspect</button></td>
                    </tr>;
                  })}</tbody>
                </table>
              </div>}
      {!invalidRange && total > 0 && <nav aria-label="Technical log pagination" className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
        <span className="font-mono text-xs text-slate-700" role="status">Page {page + 1} of {totalPages} · {total.toLocaleString('en-US')} total events</span>
        <div className="flex gap-2">
          <button type="button" className="admin-btn admin-btn-secondary" aria-label="Previous technical log page" disabled={page === 0 || loading}
            onClick={() => setPage(page - 1)}><ChevronLeft size={14} aria-hidden="true" /> Previous</button>
          <button type="button" className="admin-btn admin-btn-secondary" aria-label="Next technical log page" disabled={page + 1 >= totalPages || loading}
            onClick={() => setPage(page + 1)}>Next <ChevronRight size={14} aria-hidden="true" /></button>
        </div>
      </nav>}
    </section>
    {selected && <TechnicalLogDetailDrawer key={selected.id} entry={selected} onClose={() => setSelected(null)} onFilterCorrelation={id => {
      resetFilters();
      setSearch(id);
      setDebouncedSearch(id);
      setSelected(null);
    }} />}
  </section>;
}
