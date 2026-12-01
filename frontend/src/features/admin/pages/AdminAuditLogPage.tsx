import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronRight,
  Cpu,
  Filter,
  Info,
  Link2,
  RotateCcw,
  Search,
  Server,
  ShieldAlert,
  X,
} from 'lucide-react';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import type {
  AuditCategory,
  AuditLogEntry,
  AuditOutcome,
  TechnicalLogLevel,
} from '../types/admin';
import { useAdminMockStore } from '../store/adminMockStore';
import { formatUtcToVn, vnDateToUtcRange } from '../utils/adminFormatters';
import {
  AdminKpiStrip,
  AdminPageHeader,
  AdminPrototypeBanner,
  AdminStatusPill,
} from '../components/AdminEditorialPrimitives';
import { AuditDetailDrawer } from '../components/AuditDetailDrawer';
import '../../dashboard/styles/role-dashboard.css';
import '../../classroom/styles/classroom.css';

export type AuditWorkspaceTab = 'security' | 'technical';

export interface AdminAuditLogPageProps {
  initialTab?: AuditWorkspaceTab;
}

const AUDIT_CATEGORIES: readonly AuditCategory[] = [
  'AUTH',
  'GRADING',
  'ACCOUNT',
  'CLASSROOM',
  'PUBLICATION',
  'CONFIG',
  'REPORT',
];

const ACTOR_ROLES = ['ALL', 'ADMIN', 'TEACHER', 'STUDENT', 'SYSTEM'] as const;
const OUTCOME_OPTIONS: readonly ('ALL' | AuditOutcome)[] = ['ALL', 'SUCCESS', 'FAILURE'];
const TECH_LEVELS: readonly ('ALL' | TechnicalLogLevel)[] = ['ALL', 'INFO', 'WARN', 'ERROR'];
const SECURITY_QUERY_KEYS = ['from', 'to', 'category', 'actorRole', 'outcome', 'action', 'q'] as const;

function parseTabParam(raw: string | null, fallback: AuditWorkspaceTab): AuditWorkspaceTab {
  if (raw === 'security' || raw === 'technical') return raw;
  return fallback;
}

function getTechnicalLevelTone(level: TechnicalLogLevel): 'neutral' | 'amber' | 'crimson' {
  if (level === 'ERROR') return 'crimson';
  if (level === 'WARN') return 'amber';
  return 'neutral';
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to execCommand below for non-secure or headless contexts.
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function AdminAuditLogPage({ initialTab }: AdminAuditLogPageProps = {}) {
  const { auditLogs, technicalLogs } = useAdminMockStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const fallbackTab: AuditWorkspaceTab = initialTab ?? 'security';
  const activeTab = parseTabParam(searchParams.get('tab'), fallbackTab);

  // URL-synced Security Audit filters
  const fromDate = searchParams.get('from') ?? '';
  const toDate = searchParams.get('to') ?? '';
  const rawCategory = searchParams.get('category') ?? 'ALL';
  const categoryFilter: 'ALL' | AuditCategory = AUDIT_CATEGORIES.includes(rawCategory as AuditCategory)
    ? (rawCategory as AuditCategory)
    : 'ALL';
  const rawActorRole = searchParams.get('actorRole') ?? 'ALL';
  const actorRoleFilter = (ACTOR_ROLES as readonly string[]).includes(rawActorRole)
    ? rawActorRole
    : 'ALL';
  const rawOutcome = searchParams.get('outcome') ?? 'ALL';
  const outcomeFilter: 'ALL' | AuditOutcome =
    rawOutcome === 'SUCCESS' || rawOutcome === 'FAILURE' ? rawOutcome : 'ALL';
  const actionFilter = searchParams.get('action') ?? 'ALL';
  const queryFilter = searchParams.get('q') ?? '';

  // Drawer & Copy confirmation state
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  // Technical logs filters
  const [techLevel, setTechLevel] = useState<'ALL' | TechnicalLogLevel>('ALL');
  const [techModule, setTechModule] = useState<string>('ALL');
  const [techQuery, setTechQuery] = useState<string>('');

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const updateParam = (key: string, value: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        const cleaned = value.trim();
        if (!cleaned || cleaned === 'ALL') {
          next.delete(key);
        } else {
          next.set(key, value);
        }
        return next;
      },
      { replace: true },
    );
  };

  const handleTabChange = (nextTab: AuditWorkspaceTab) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', nextTab);
        return next;
      },
      { replace: true },
    );
  };

  const handleResetSecurityFilters = () => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const key of SECURITY_QUERY_KEYS) {
          next.delete(key);
        }
        next.set('tab', 'security');
        return next;
      },
      { replace: true },
    );
  };

  const handleFilterCorrelation = (correlationId: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', 'security');
        next.set('q', correlationId);
        return next;
      },
      { replace: true },
    );
  };

  const handleCopyFilterLink = async () => {
    if (typeof window === 'undefined') return;
    const copied = await copyTextToClipboard(window.location.href);
    if (!copied) return;
    setCopiedLink(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedLink(false);
    }, 2500);
  };

  const actionOptions = useMemo(() => {
    const unique = new Set(auditLogs.map((entry) => entry.action));
    if (actionFilter !== 'ALL' && actionFilter.trim()) {
      unique.add(actionFilter);
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [auditLogs, actionFilter]);

  const { fromUtc, toUtc } = useMemo(
    () => vnDateToUtcRange(fromDate || null, toDate || null),
    [fromDate, toDate],
  );

  const hasInvalidDateRange = Boolean(
    fromUtc && toUtc && Date.parse(fromUtc) > Date.parse(toUtc),
  );

  const filteredAuditLogs = useMemo(() => {
    if (hasInvalidDateRange) return [];

    const fromMs = fromUtc ? Date.parse(fromUtc) : null;
    const toMs = toUtc ? Date.parse(toUtc) : null;
    const normalizedQuery = queryFilter.trim().toLowerCase();

    return [...auditLogs]
      .filter((entry) => {
        if (categoryFilter !== 'ALL' && entry.category !== categoryFilter) return false;
        if (actorRoleFilter !== 'ALL' && entry.actorRole.toUpperCase() !== actorRoleFilter) {
          return false;
        }
        if (outcomeFilter !== 'ALL' && entry.outcome !== outcomeFilter) return false;
        if (actionFilter !== 'ALL' && entry.action !== actionFilter) return false;

        if (fromMs !== null || toMs !== null) {
          const createdMs = Date.parse(entry.createdAt);
          if (!Number.isFinite(createdMs)) return false;
          if (fromMs !== null && createdMs < fromMs) return false;
          if (toMs !== null && createdMs > toMs) return false;
        }

        if (normalizedQuery) {
          const haystacks = [
            entry.correlationId,
            entry.targetId,
            entry.action,
            entry.actorId,
            entry.reason,
          ];
          const matched = haystacks.some((field) =>
            field.toLowerCase().includes(normalizedQuery),
          );
          if (!matched) return false;
        }

        return true;
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [
    auditLogs,
    categoryFilter,
    actorRoleFilter,
    outcomeFilter,
    actionFilter,
    fromUtc,
    toUtc,
    hasInvalidDateRange,
    queryFilter,
  ]);

  const hasActiveSecurityFilters = Boolean(
    fromDate ||
      toDate ||
      categoryFilter !== 'ALL' ||
      actorRoleFilter !== 'ALL' ||
      outcomeFilter !== 'ALL' ||
      actionFilter !== 'ALL' ||
      queryFilter.trim(),
  );

  const activeCorrelationMatch = useMemo(() => {
    const trimmed = queryFilter.trim();
    if (!trimmed) return null;
    const found = auditLogs.find(
      (entry) => entry.correlationId.toLowerCase() === trimmed.toLowerCase(),
    );
    return found ? found.correlationId : null;
  }, [auditLogs, queryFilter]);

  const selectedEntry: AuditLogEntry | null = useMemo(
    () => (selectedEntryId ? auditLogs.find((item) => item.id === selectedEntryId) ?? null : null),
    [auditLogs, selectedEntryId],
  );

  // Technical logs derived metrics and filters
  const techModules = useMemo(() => {
    return Array.from(new Set(technicalLogs.map((log) => log.module))).sort((a, b) =>
      a.localeCompare(b),
    );
  }, [technicalLogs]);

  const filteredTechnicalLogs = useMemo(() => {
    const normalizedQuery = techQuery.trim().toLowerCase();
    return [...technicalLogs]
      .filter((log) => {
        if (techLevel !== 'ALL' && log.level !== techLevel) return false;
        if (techModule !== 'ALL' && log.module !== techModule) return false;
        if (normalizedQuery) {
          const matched =
            log.requestId.toLowerCase().includes(normalizedQuery) ||
            log.message.toLowerCase().includes(normalizedQuery);
          if (!matched) return false;
        }
        return true;
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [technicalLogs, techLevel, techModule, techQuery]);

  const hasActiveTechFilters = Boolean(
    techLevel !== 'ALL' || techModule !== 'ALL' || techQuery.trim(),
  );

  const technicalHealthKpis = useMemo(() => {
    const total = technicalLogs.length;
    const errors = technicalLogs.filter((log) => log.level === 'ERROR').length;
    const warns = technicalLogs.filter((log) => log.level === 'WARN').length;
    const errorRatePct = total > 0 ? ((errors / total) * 100).toFixed(1) : '0.0';

    return [
      {
        id: 'api-gateway',
        label: 'API Gateway · Operational',
        value: 'Operational',
        detail: 'REST /api/v1 · 99.98% availability',
        delta: 'Healthy',
        icon: <Server size={15} />,
      },
      {
        id: 'judge-workers',
        label: 'Judge Sandbox Worker · 4/4 idle',
        value: '4/4 idle',
        detail: 'Isolated Docker runner (--network none)',
        delta: '0 queued',
        icon: <Cpu size={15} />,
      },
      {
        id: 'error-rate',
        label: 'Error Rate (24h)',
        value: `${errorRatePct}%`,
        detail: `${errors} errors · ${warns} warnings across ${total} events`,
        delta: errors > 0 ? 'Investigate' : 'Nominal',
        icon: <Activity size={15} />,
      },
    ];
  }, [technicalLogs]);

  return (
    <WorkspaceLayout
      role="ADMIN"
      breadcrumb={
        <>
          <span>Workspace</span>
          <ChevronRight size={13} aria-hidden="true" />
          <span>{activeTab === 'security' ? 'Security Audit Log' : 'Technical Logs'}</span>
        </>
      }
    >
      <div className="admin-page">
        <AdminPrototypeBanner />

        {/* Editorial Tab Switcher synced with ?tab=security|technical */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <div
            className="classroom-tabs"
            role="tablist"
            aria-label="Audit and technical log workspaces"
          >
            <button
              type="button"
              role="tab"
              id="tab-security-audit"
              aria-selected={activeTab === 'security'}
              aria-controls="panel-security-audit"
              data-active={activeTab === 'security' ? 'true' : 'false'}
              className="classroom-tab-btn"
              onClick={() => handleTabChange('security')}
            >
              Security Audit Log ({auditLogs.length})
            </button>
            <button
              type="button"
              role="tab"
              id="tab-technical-logs"
              aria-selected={activeTab === 'technical'}
              aria-controls="panel-technical-logs"
              data-active={activeTab === 'technical' ? 'true' : 'false'}
              className="classroom-tab-btn"
              onClick={() => handleTabChange('technical')}
            >
              Technical Logs ({technicalLogs.length})
            </button>
          </div>
          <span
            style={{
              fontFamily: 'var(--admin-mono)',
              fontSize: '10.5px',
              color: 'var(--admin-secondary-ink)',
            }}
          >
            SRS 4.16 · FR-AUD-001 &amp; FR-AUD-002
          </span>
        </div>

        {/* TAB 1: SECURITY AUDIT LOG (FR-AUD-001) */}
        {activeTab === 'security' && (
          <section
            id="panel-security-audit"
            role="tabpanel"
            aria-labelledby="tab-security-audit"
            style={{ display: 'grid', gap: '16px' }}
          >
            <AdminPageHeader
              eyebrow="FR-AUD-001 · IMMUTABLE GOVERNANCE LEDGER"
              title="Security Audit Log"
              subtitle="Immutable administrative & security trail · Displayed in UTC+7 (Asia/Ho_Chi_Minh)"
              actions={
                <>
                  <button
                    type="button"
                    className={`admin-btn ${copiedLink ? 'admin-btn-sage' : 'admin-btn-secondary'}`}
                    onClick={handleCopyFilterLink}
                  >
                    {copiedLink ? (
                      <Check size={14} aria-hidden="true" />
                    ) : (
                      <Link2 size={14} aria-hidden="true" />
                    )}
                    {copiedLink ? 'Copied Filter Link' : 'Copy Filter Link'}
                  </button>
                  <span className="sr-only" aria-live="polite">
                    {copiedLink ? 'Current audit filter link copied to clipboard.' : ''}
                  </span>
                </>
              }
            />

            {/* URL-synced Filter Bar */}
            <div className="admin-card" style={{ padding: '16px 18px' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: '10px',
                  alignItems: 'end',
                }}
              >
                <div style={{ display: 'grid', gap: '4px' }}>
                  <label htmlFor="audit-filter-from" className="admin-field-label" style={{ fontSize: '11.5px', color: 'var(--admin-secondary-ink)' }}>
                    From (UTC+7)
                  </label>
                  <input
                    id="audit-filter-from"
                    type="date"
                    className="admin-input"
                    value={fromDate}
                    onChange={(event) => updateParam('from', event.target.value)}
                    aria-invalid={hasInvalidDateRange || undefined}
                  />
                </div>

                <div style={{ display: 'grid', gap: '4px' }}>
                  <label htmlFor="audit-filter-to" className="admin-field-label" style={{ fontSize: '11.5px', color: 'var(--admin-secondary-ink)' }}>
                    To (UTC+7)
                  </label>
                  <input
                    id="audit-filter-to"
                    type="date"
                    className="admin-input"
                    value={toDate}
                    onChange={(event) => updateParam('to', event.target.value)}
                    aria-invalid={hasInvalidDateRange || undefined}
                  />
                </div>

                <div style={{ display: 'grid', gap: '4px' }}>
                  <label htmlFor="audit-filter-category" className="admin-field-label" style={{ fontSize: '11.5px', color: 'var(--admin-secondary-ink)' }}>
                    Category
                  </label>
                  <select
                    id="audit-filter-category"
                    className="admin-select"
                    value={categoryFilter}
                    onChange={(event) => updateParam('category', event.target.value)}
                  >
                    <option value="ALL">All Categories</option>
                    {AUDIT_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: 'grid', gap: '4px' }}>
                  <label htmlFor="audit-filter-actor-role" className="admin-field-label" style={{ fontSize: '11.5px', color: 'var(--admin-secondary-ink)' }}>
                    Actor Role
                  </label>
                  <select
                    id="audit-filter-actor-role"
                    className="admin-select"
                    value={actorRoleFilter}
                    onChange={(event) => updateParam('actorRole', event.target.value)}
                  >
                    {ACTOR_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {role === 'ALL' ? 'All Roles' : role}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: 'grid', gap: '4px' }}>
                  <label htmlFor="audit-filter-outcome" className="admin-field-label" style={{ fontSize: '11.5px', color: 'var(--admin-secondary-ink)' }}>
                    Outcome
                  </label>
                  <select
                    id="audit-filter-outcome"
                    className="admin-select"
                    value={outcomeFilter}
                    onChange={(event) => updateParam('outcome', event.target.value)}
                  >
                    {OUTCOME_OPTIONS.map((outcome) => (
                      <option key={outcome} value={outcome}>
                        {outcome === 'ALL' ? 'All Outcomes' : outcome}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: 'grid', gap: '4px' }}>
                  <label htmlFor="audit-filter-action" className="admin-field-label" style={{ fontSize: '11.5px', color: 'var(--admin-secondary-ink)' }}>
                    Action
                  </label>
                  <select
                    id="audit-filter-action"
                    className="admin-select"
                    value={actionFilter}
                    onChange={(event) => updateParam('action', event.target.value)}
                  >
                    <option value="ALL">All Actions</option>
                    {actionOptions.map((action) => (
                      <option key={action} value={action}>
                        {action}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '10px',
                  marginTop: '12px',
                  paddingTop: '12px',
                  borderTop: '1px solid var(--dash-line)',
                }}
              >
                <div style={{ position: 'relative', flex: '1 1 280px', minWidth: 0 }}>
                  <Search
                    size={14}
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--admin-secondary-ink)',
                      pointerEvents: 'none',
                    }}
                  />
                  <label htmlFor="audit-filter-query" className="sr-only">
                    Search correlation ID, target ID, action, actor ID, or reason
                  </label>
                  <input
                    id="audit-filter-query"
                    type="search"
                    className="admin-input"
                    style={{ width: '100%', paddingLeft: '32px' }}
                    placeholder="Search correlationId, targetId, action, actorId, or reason..."
                    value={queryFilter}
                    onChange={(event) => updateParam('q', event.target.value)}
                  />
                </div>

                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  onClick={handleResetSecurityFilters}
                  disabled={!hasActiveSecurityFilters}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  Reset
                </button>
              </div>

              {hasInvalidDateRange && (
                <p className="admin-field-error" role="alert" style={{ marginTop: '10px' }}>
                  Start date (From) must be on or before end date (To).
                </p>
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '8px',
                  marginTop: '10px',
                  fontSize: '12px',
                  color: 'var(--admin-secondary-ink)',
                }}
              >
                <span aria-live="polite">
                  Showing <strong style={{ color: 'var(--dash-ink)' }}>{filteredAuditLogs.length}</strong> of{' '}
                  {auditLogs.length} audit events
                </span>
                {activeCorrelationMatch && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <AdminStatusPill tone="ink" mono>
                      <Filter size={11} aria-hidden="true" />
                      Trace: {activeCorrelationMatch}
                    </AdminStatusPill>
                    <button
                      type="button"
                      className="admin-btn admin-btn-ghost"
                      style={{ minHeight: '24px', padding: '2px 6px', fontSize: '11px' }}
                      onClick={() => updateParam('q', '')}
                    >
                      <X size={12} aria-hidden="true" />
                      Clear trace
                    </button>
                  </span>
                )}
              </div>
            </div>

            {/* Editorial Ledger List */}
            <div className="admin-card" style={{ padding: '12px 18px 18px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '8px',
                  paddingBottom: '10px',
                }}
              >
                <h2 className="admin-card-title" style={{ fontSize: '15px' }}>
                  Audit Event Ledger
                </h2>
                <span
                  style={{
                    fontSize: '11.5px',
                    color: 'var(--admin-secondary-ink)',
                  }}
                >
                  Select an event to inspect state diff &amp; metadata · Click any correlation chip to isolate trace
                </span>
              </div>

              {filteredAuditLogs.length === 0 ? (
                <div className="admin-empty-state">
                  <ShieldAlert size={22} aria-hidden="true" />
                  <h3>No matching audit events</h3>
                  <p>
                    {hasInvalidDateRange
                      ? 'Adjust the UTC+7 date range so From is on or before To.'
                      : 'No security audit records match the active filter combination.'}
                  </p>
                  {hasActiveSecurityFilters && (
                    <button
                      type="button"
                      className="admin-btn admin-btn-secondary"
                      onClick={handleResetSecurityFilters}
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                      Reset Filters
                    </button>
                  )}
                </div>
              ) : (
                <div className="role-ledger-list" role="list" aria-label="Security audit events">
                  {filteredAuditLogs.map((entry) => {
                    const isActiveTrace =
                      queryFilter.trim().toLowerCase() === entry.correlationId.toLowerCase();

                    return (
                      <div
                        key={entry.id}
                        role="listitem"
                        className="role-ledger-row"
                        style={{ cursor: 'pointer', alignItems: 'flex-start' }}
                        onClick={() => setSelectedEntryId(entry.id)}
                      >
                        <div className="role-ledger-main">
                          <div className="role-ledger-head" style={{ flexWrap: 'wrap', rowGap: '4px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', minWidth: 0 }}>
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setSelectedEntryId(entry.id);
                                }}
                                style={{
                                  border: 'none',
                                  padding: 0,
                                  background: 'transparent',
                                  textAlign: 'left',
                                  cursor: 'pointer',
                                  font: 'inherit',
                                }}
                                aria-label={`Inspect ${entry.action} on ${entry.targetType} ${entry.targetId}`}
                              >
                                <strong style={{ fontFamily: 'var(--admin-mono)', fontSize: '12.5px' }}>
                                  {entry.action}
                                </strong>
                              </button>
                              <span className="role-ledger-tag">{entry.category}</span>
                              <span
                                className="role-mono-code"
                                style={{ color: 'var(--admin-secondary-ink)', fontWeight: 500 }}
                              >
                                {entry.targetType} / {entry.targetId}
                              </span>
                            </div>
                            <time dateTime={entry.createdAt} title={`UTC: ${entry.createdAt}`}>
                              {formatUtcToVn(entry.createdAt)}
                            </time>
                          </div>

                          <p
                            style={{
                              margin: '5px 0 0',
                              fontSize: '12.5px',
                              color: 'var(--dash-ink)',
                              lineHeight: 1.45,
                            }}
                          >
                            {entry.reason}
                          </p>

                          <div className="role-ledger-meta">
                            <span>
                              Actor:{' '}
                              <span className="role-mono-code">{entry.actorId}</span>{' '}
                              <span className="role-ledger-tag" data-emphasis={entry.actorRole === 'ADMIN' ? 'true' : undefined}>
                                {entry.actorRole}
                              </span>
                            </span>
                            {entry.classroomId && (
                              <span>
                                Classroom: <span className="role-mono-code">{entry.classroomId}</span>
                              </span>
                            )}
                            <span>
                              IP: <span className="role-mono-code">{entry.clientIp}</span>
                            </span>
                          </div>
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'flex-end',
                            gap: '6px',
                            flexShrink: 0,
                          }}
                        >
                          <AdminStatusPill
                            tone={entry.outcome === 'SUCCESS' ? 'sage' : 'crimson'}
                            dot
                            mono
                          >
                            {entry.outcome}
                          </AdminStatusPill>

                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              handleFilterCorrelation(entry.correlationId);
                            }}
                            aria-label={`Filter audit log by correlation trace ${entry.correlationId}`}
                            title={`Filter by trace ${entry.correlationId}`}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '2px 7px',
                              borderRadius: '999px',
                              border: isActiveTrace
                                ? '1px solid var(--admin-sage)'
                                : '1px solid var(--dash-line)',
                              background: isActiveTrace
                                ? 'var(--admin-sage-surface)'
                                : 'var(--admin-paper)',
                              color: isActiveTrace
                                ? 'var(--admin-sage)'
                                : 'var(--admin-secondary-ink)',
                              fontFamily: 'var(--admin-mono)',
                              fontSize: '10px',
                              fontWeight: 600,
                              cursor: 'pointer',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            <Filter size={10} aria-hidden="true" />
                            {entry.correlationId}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* TAB 2: TECHNICAL LOGS (FR-AUD-002) */}
        {activeTab === 'technical' && (
          <section
            id="panel-technical-logs"
            role="tabpanel"
            aria-labelledby="tab-technical-logs"
            style={{ display: 'grid', gap: '16px' }}
          >
            <AdminPageHeader
              eyebrow="FR-AUD-002 · RUNTIME OBSERVABILITY"
              title="Technical Logs"
              subtitle="Operational service diagnostics & runtime alerts · Displayed in UTC+7 (Asia/Ho_Chi_Minh)"
            />

            {/* Subtle SRS Separation Notice */}
            <aside
              role="note"
              aria-label="SRS audit separation policy"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '10px 14px',
                border: '1px solid var(--dash-line)',
                borderLeft: '3px solid var(--admin-sage)',
                borderRadius: '8px',
                background: 'var(--admin-surface)',
                fontSize: '12.5px',
                color: 'var(--admin-secondary-ink)',
              }}
            >
              <Info size={15} aria-hidden="true" style={{ flex: 'none', color: 'var(--admin-sage)' }} />
              <span>
                Technical runtime logs are separated from immutable Security Audit trails (SRS FR-AUD-002).
              </span>
            </aside>

            {/* 3 Compact Health Cards */}
            <AdminKpiStrip items={technicalHealthKpis} columns={3} />

            {/* Technical Log Filters */}
            <div className="admin-card" style={{ padding: '16px 18px' }}>
              <div
                className="admin-toolbar"
                style={{ paddingBottom: 0, justifyContent: 'space-between', rowGap: '10px' }}
              >
                <div
                  role="group"
                  aria-label="Filter technical logs by severity level"
                  style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}
                >
                  {TECH_LEVELS.map((level) => {
                    const active = techLevel === level;
                    const activeBtnClass =
                      level === 'ERROR'
                        ? 'admin-btn-danger'
                        : level === 'WARN'
                          ? 'admin-btn-amber'
                          : level === 'INFO'
                            ? 'admin-btn-sage'
                            : 'admin-btn-primary';
                    return (
                      <button
                        key={level}
                        type="button"
                        aria-pressed={active}
                        className={`admin-btn ${active ? activeBtnClass : 'admin-btn-secondary'}`}
                        style={{ minHeight: '30px', padding: '4px 10px', fontSize: '11.5px' }}
                        onClick={() => setTechLevel(level)}
                      >
                        {level}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', flex: '1 1 320px', justifyContent: 'flex-end' }}>
                  <label htmlFor="tech-module-filter" className="sr-only">
                    Filter by service module
                  </label>
                  <select
                    id="tech-module-filter"
                    className="admin-select"
                    value={techModule}
                    onChange={(event) => setTechModule(event.target.value)}
                  >
                    <option value="ALL">All Modules</option>
                    {techModules.map((mod) => (
                      <option key={mod} value={mod}>
                        {mod}
                      </option>
                    ))}
                  </select>

                  <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: '340px', minWidth: '180px' }}>
                    <Search
                      size={14}
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        left: '10px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: 'var(--admin-secondary-ink)',
                        pointerEvents: 'none',
                      }}
                    />
                    <label htmlFor="tech-log-search" className="sr-only">
                      Search by request ID or message
                    </label>
                    <input
                      id="tech-log-search"
                      type="search"
                      className="admin-input"
                      style={{ width: '100%', paddingLeft: '32px' }}
                      placeholder="Search requestId or message..."
                      value={techQuery}
                      onChange={(event) => setTechQuery(event.target.value)}
                    />
                  </div>

                  {hasActiveTechFilters && (
                    <button
                      type="button"
                      className="admin-btn admin-btn-secondary"
                      onClick={() => {
                        setTechLevel('ALL');
                        setTechModule('ALL');
                        setTechQuery('');
                      }}
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      Reset
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Monospace Technical Log Table */}
            <div className="admin-card" style={{ padding: '14px 18px 18px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '12px',
                  gap: '8px',
                  flexWrap: 'wrap',
                }}
              >
                <h2 className="admin-card-title" style={{ fontSize: '15px' }}>
                  Runtime Stream
                </h2>
                <span
                  aria-live="polite"
                  style={{ fontSize: '12px', color: 'var(--admin-secondary-ink)' }}
                >
                  {filteredTechnicalLogs.length} of {technicalLogs.length} entries
                </span>
              </div>

              {filteredTechnicalLogs.length === 0 ? (
                <div className="admin-empty-state">
                  <AlertTriangle size={20} aria-hidden="true" />
                  <h3>No technical logs matched</h3>
                  <p>Adjust level, module, or search criteria to inspect runtime events.</p>
                </div>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th scope="col">Timestamp (UTC+7)</th>
                        <th scope="col">Level</th>
                        <th scope="col">Module</th>
                        <th scope="col">Message</th>
                        <th scope="col">Request ID</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTechnicalLogs.map((log) => (
                        <tr key={log.id}>
                          <td
                            style={{
                              fontFamily: 'var(--admin-mono)',
                              fontSize: '11.5px',
                              whiteSpace: 'nowrap',
                              color: 'var(--admin-secondary-ink)',
                            }}
                          >
                            <time dateTime={log.createdAt} title={`UTC: ${log.createdAt}`}>
                              {formatUtcToVn(log.createdAt)}
                            </time>
                          </td>
                          <td>
                            <AdminStatusPill tone={getTechnicalLevelTone(log.level)} dot mono>
                              {log.level}
                            </AdminStatusPill>
                          </td>
                          <td
                            style={{
                              fontFamily: 'var(--admin-mono)',
                              fontSize: '11.5px',
                              fontWeight: 600,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {log.module}
                          </td>
                          <td
                            style={{
                              fontFamily: 'var(--admin-mono)',
                              fontSize: '12px',
                              lineHeight: 1.5,
                              color: 'var(--dash-ink)',
                            }}
                          >
                            {log.message}
                          </td>
                          <td
                            style={{
                              fontFamily: 'var(--admin-mono)',
                              fontSize: '11.5px',
                              whiteSpace: 'nowrap',
                              color: 'var(--admin-secondary-ink)',
                            }}
                          >
                            {log.requestId}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        <AuditDetailDrawer
          entry={selectedEntry}
          onClose={() => setSelectedEntryId(null)}
          onFilterCorrelation={handleFilterCorrelation}
        />
      </div>
    </WorkspaceLayout>
  );
}
