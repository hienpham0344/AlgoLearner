import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Filter,
  Info,
  Link2,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  ShieldAlert,
  Terminal,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import type { ApiErrorResponse } from '@/types/api';
import {
  adminAuditApi,
  adminAuditKeys,
  type AdminAuditLogQueryParams,
} from '../api/adminAuditApi';
import type {
  AuditCategory,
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
import {
  AuditDetailDrawer,
  type AuditDetailEntry,
} from '../components/AuditDetailDrawer';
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
const SECURITY_QUERY_KEYS = [
  'from',
  'to',
  'category',
  'actorRole',
  'outcome',
  'action',
  'classroomId',
  'q',
] as const;

const LIVE_PAGE_SIZE = 20;

const KNOWN_LIVE_AUDIT_ACTIONS: readonly string[] = [
  'SUSPEND',
  'UNSUSPEND',
  'REACTIVATE',
  'VIOLATION_CONFIRMED',
  'VIOLATION_REVOKED',
  'PUBLIC_COURSE_REVIEWED',
  'PUBLIC_COURSE_PUBLICATION_CHANGED',
  'PROBLEM_REVIEW',
  'PROBLEM_PUBLICATION_CHANGED',
  'PROBLEM_REPORT_STATUS_CHANGED',
  'FILE_POLICY_UPDATED',
  'EVALUATION_OVERRIDE',
  'QUIZ_GRADE_OVERRIDE',
  'EVALUATION_REJUDGE',
  'PRACTICE_REJUDGE_REQUESTED',
];

function parseTabParam(raw: string | null, fallback: AuditWorkspaceTab): AuditWorkspaceTab {
  if (raw === 'security' || raw === 'technical') return raw;
  return fallback;
}

function getTechnicalLevelTone(level: TechnicalLogLevel): 'neutral' | 'amber' | 'crimson' {
  if (level === 'ERROR') return 'crimson';
  if (level === 'WARN') return 'amber';
  return 'neutral';
}

function getApiErrorMessage(error: unknown): string {
  if (isAxiosError<ApiErrorResponse>(error)) {
    return error.response?.data?.message || error.message || 'Unable to load security audit logs.';
  }
  return error instanceof Error ? error.message : 'Unable to load security audit logs.';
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
  const isDemoMode = useIsDemoMode();
  const { user } = useAuth();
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
  const classroomIdFilter = searchParams.get('classroomId') ?? '';
  const queryFilter = searchParams.get('q') ?? '';

  // Live server-side pagination & debounced search query
  const [page, setPage] = useState(0);
  const [debouncedQuery, setDebouncedQuery] = useState(queryFilter);

  // Drawer & Copy confirmation state
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [selectedLiveEntry, setSelectedLiveEntry] = useState<AuditDetailEntry | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  // Technical logs filters (Demo mode)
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

  useEffect(() => {
    if (!queryFilter.trim()) {
      setDebouncedQuery('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(queryFilter);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [queryFilter]);

  // Reset server-side page whenever any filter changes
  useEffect(() => {
    setPage(0);
  }, [
    fromDate,
    toDate,
    categoryFilter,
    actorRoleFilter,
    outcomeFilter,
    actionFilter,
    classroomIdFilter,
    debouncedQuery,
  ]);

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
    setDebouncedQuery('');
    setPage(0);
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
    const trimmed = correlationId.trim();
    if (!trimmed) return;
    setDebouncedQuery(trimmed);
    setPage(0);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', 'security');
        next.set('q', trimmed);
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

  const { fromUtc, toUtc } = useMemo(
    () => vnDateToUtcRange(fromDate || null, toDate || null),
    [fromDate, toDate],
  );

  const hasInvalidDateRange = Boolean(
    fromUtc && toUtc && Date.parse(fromUtc) > Date.parse(toUtc),
  );

  const liveQueryParams = useMemo<AdminAuditLogQueryParams>(() => {
    const params: AdminAuditLogQueryParams = {
      page,
      size: LIVE_PAGE_SIZE,
    };
    if (debouncedQuery.trim()) params.q = debouncedQuery.trim();
    if (categoryFilter !== 'ALL') params.category = categoryFilter;
    if (actionFilter !== 'ALL' && actionFilter.trim()) params.action = actionFilter.trim();
    if (outcomeFilter !== 'ALL') params.outcome = outcomeFilter;
    if (actorRoleFilter !== 'ALL') params.actorRole = actorRoleFilter;
    if (classroomIdFilter.trim()) params.classroomId = classroomIdFilter.trim();
    if (fromUtc) params.from = fromUtc;
    if (toUtc) params.to = toUtc;
    return params;
  }, [
    page,
    debouncedQuery,
    categoryFilter,
    actionFilter,
    outcomeFilter,
    actorRoleFilter,
    classroomIdFilter,
    fromUtc,
    toUtc,
  ]);

  const liveAuditQuery = useQuery({
    queryKey: adminAuditKeys.list(liveQueryParams),
    queryFn: ({ signal }) => adminAuditApi.list(liveQueryParams, signal),
    enabled:
      !isDemoMode &&
      activeTab === 'security' &&
      !hasInvalidDateRange &&
      user?.role === 'ADMIN',
    placeholderData: keepPreviousData,
  });

  const liveItems = useMemo(
    () => liveAuditQuery.data?.items ?? [],
    [liveAuditQuery.data],
  );

  const livePagination = liveAuditQuery.data?.pagination ?? {
    page,
    size: LIVE_PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
    isFirst: page <= 0,
    isLast: true,
  };

  const actionOptions = useMemo(() => {
    const unique = new Set<string>(
      isDemoMode
        ? auditLogs.map((entry) => entry.action)
        : [...KNOWN_LIVE_AUDIT_ACTIONS, ...liveItems.map((entry) => entry.action)],
    );
    if (actionFilter !== 'ALL' && actionFilter.trim()) {
      unique.add(actionFilter);
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [isDemoMode, auditLogs, liveItems, actionFilter]);

  const filteredDemoAuditLogs = useMemo(() => {
    if (!isDemoMode || hasInvalidDateRange) return [];

    const fromMs = fromUtc ? Date.parse(fromUtc) : null;
    const toMs = toUtc ? Date.parse(toUtc) : null;
    const normalizedQuery = queryFilter.trim().toLowerCase();
    const normalizedClassroomId = classroomIdFilter.trim().toLowerCase();

    return [...auditLogs]
      .filter((entry) => {
        if (categoryFilter !== 'ALL' && entry.category !== categoryFilter) return false;
        if (actorRoleFilter !== 'ALL' && entry.actorRole.toUpperCase() !== actorRoleFilter) {
          return false;
        }
        if (outcomeFilter !== 'ALL' && entry.outcome !== outcomeFilter) return false;
        if (actionFilter !== 'ALL' && entry.action !== actionFilter) return false;
        if (
          normalizedClassroomId &&
          (entry.classroomId ?? '').toLowerCase() !== normalizedClassroomId
        ) {
          return false;
        }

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
    isDemoMode,
    auditLogs,
    categoryFilter,
    actorRoleFilter,
    outcomeFilter,
    actionFilter,
    classroomIdFilter,
    fromUtc,
    toUtc,
    hasInvalidDateRange,
    queryFilter,
  ]);

  const displayedAuditLogs: readonly AuditDetailEntry[] = isDemoMode
    ? filteredDemoAuditLogs
    : hasInvalidDateRange
      ? []
      : liveItems;

  const hasActiveSecurityFilters = Boolean(
    fromDate ||
      toDate ||
      categoryFilter !== 'ALL' ||
      actorRoleFilter !== 'ALL' ||
      outcomeFilter !== 'ALL' ||
      actionFilter !== 'ALL' ||
      classroomIdFilter.trim() ||
      queryFilter.trim(),
  );

  const activeCorrelationMatch = useMemo(() => {
    const trimmed = queryFilter.trim();
    if (!trimmed) return null;
    const sourceList: readonly AuditDetailEntry[] = isDemoMode ? auditLogs : liveItems;
    const found = sourceList.find(
      (entry) =>
        entry.correlationId.trim().length > 0 &&
        entry.correlationId.toLowerCase() === trimmed.toLowerCase(),
    );
    return found ? found.correlationId : null;
  }, [isDemoMode, auditLogs, liveItems, queryFilter]);

  const selectedEntry: AuditDetailEntry | null = useMemo(() => {
    if (isDemoMode) {
      return selectedEntryId
        ? auditLogs.find((item) => item.id === selectedEntryId) ?? null
        : null;
    }
    return selectedLiveEntry;
  }, [isDemoMode, auditLogs, selectedEntryId, selectedLiveEntry]);

  const handleSelectEntry = (entry: AuditDetailEntry) => {
    if (isDemoMode) {
      setSelectedEntryId(entry.id);
    } else {
      setSelectedLiveEntry(entry);
    }
  };

  const handleCloseDrawer = () => {
    setSelectedEntryId(null);
    setSelectedLiveEntry(null);
  };

  // Technical logs derived metrics and filters (Demo mode)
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

  const securityTabLabel = isDemoMode
    ? `Security Audit Log (${auditLogs.length})`
    : liveAuditQuery.data
      ? `Security Audit Log (${livePagination.totalElements.toLocaleString('en-US')})`
      : 'Security Audit Log';

  const technicalTabLabel = isDemoMode
    ? `Technical Logs (${technicalLogs.length})`
    : 'Technical Logs';

  const totalLivePages = Math.max(1, livePagination.totalPages);
  const isLiveLoading = !isDemoMode && liveAuditQuery.isLoading && !hasInvalidDateRange;
  const isLiveError = !isDemoMode && liveAuditQuery.isError && !hasInvalidDateRange;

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
        {isDemoMode && <AdminPrototypeBanner />}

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
              {securityTabLabel}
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
              {technicalTabLabel}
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
                  {!isDemoMode && (
                    <button
                      type="button"
                      className="admin-btn admin-btn-secondary"
                      disabled={liveAuditQuery.isFetching || hasInvalidDateRange}
                      onClick={() => {
                        void liveAuditQuery.refetch();
                      }}
                    >
                      <RefreshCw
                        size={14}
                        aria-hidden="true"
                        className={liveAuditQuery.isFetching ? 'animate-spin' : undefined}
                      />
                      Refresh
                    </button>
                  )}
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
                    Search correlation ID, target ID, action, actor, or reason
                  </label>
                  <input
                    id="audit-filter-query"
                    type="search"
                    className="admin-input"
                    style={{ width: '100%', paddingLeft: '32px' }}
                    placeholder="Search correlationId, targetId, action, actor, or reason..."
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
                  {isDemoMode ? (
                    <>
                      Showing <strong style={{ color: 'var(--dash-ink)' }}>{displayedAuditLogs.length}</strong> of{' '}
                      {auditLogs.length} audit events
                    </>
                  ) : isLiveLoading ? (
                    'Querying live audit trail…'
                  ) : (
                    <>
                      Showing{' '}
                      <strong style={{ color: 'var(--dash-ink)' }}>
                        {displayedAuditLogs.length}
                      </strong>{' '}
                      of {livePagination.totalElements.toLocaleString('en-US')} audit events · Page{' '}
                      {livePagination.page + 1} of {totalLivePages}
                      {liveAuditQuery.isFetching ? ' · Updating…' : ''}
                    </>
                  )}
                </span>

                <div style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  {classroomIdFilter.trim() && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <AdminStatusPill tone="sage" mono>
                        Classroom: {classroomIdFilter.trim()}
                      </AdminStatusPill>
                      <button
                        type="button"
                        className="admin-btn admin-btn-ghost"
                        style={{ minHeight: '24px', padding: '2px 6px', fontSize: '11px' }}
                        onClick={() => updateParam('classroomId', '')}
                      >
                        <X size={12} aria-hidden="true" />
                        Clear
                      </button>
                    </span>
                  )}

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

              {isLiveLoading ? (
                <div
                  role="status"
                  aria-live="polite"
                  style={{ display: 'grid', gap: '10px', padding: '12px 0' }}
                >
                  <span className="sr-only">Loading security audit events…</span>
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <div
                      key={idx}
                      style={{
                        border: '1px solid var(--dash-line)',
                        borderRadius: '8px',
                        padding: '12px 14px',
                        background: 'var(--admin-paper)',
                        display: 'grid',
                        gap: '8px',
                      }}
                    >
                      <div
                        style={{
                          height: '14px',
                          width: '42%',
                          borderRadius: '4px',
                          background: '#e5e5e1',
                        }}
                      />
                      <div
                        style={{
                          height: '12px',
                          width: '74%',
                          borderRadius: '4px',
                          background: '#ecece8',
                        }}
                      />
                    </div>
                  ))}
                </div>
              ) : isLiveError ? (
                <div
                  role="alert"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: '10px',
                    padding: '16px',
                    borderRadius: '8px',
                    border: '1px solid #eed2d8',
                    background: '#fae9ec',
                    color: '#8c2635',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '13px' }}>
                    <AlertCircle size={16} aria-hidden="true" />
                    <span>Failed to load security audit events</span>
                  </div>
                  <p style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.5 }}>
                    {getApiErrorMessage(liveAuditQuery.error)}
                  </p>
                  <button
                    type="button"
                    className="admin-btn admin-btn-secondary"
                    onClick={() => {
                      void liveAuditQuery.refetch();
                    }}
                  >
                    <RefreshCw size={14} aria-hidden="true" />
                    Retry
                  </button>
                </div>
              ) : displayedAuditLogs.length === 0 ? (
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
                <>
                  <div className="role-ledger-list" role="list" aria-label="Security audit events">
                    {displayedAuditLogs.map((entry) => {
                      const entryCorrelationId = entry.correlationId.trim();
                      const isActiveTrace =
                        entryCorrelationId.length > 0 &&
                        queryFilter.trim().toLowerCase() === entryCorrelationId.toLowerCase();

                      return (
                        <div
                          key={entry.id}
                          role="listitem"
                          className="role-ledger-row"
                          style={{ cursor: 'pointer', alignItems: 'flex-start' }}
                          onClick={() => handleSelectEntry(entry)}
                        >
                          <div className="role-ledger-main">
                            <div className="role-ledger-head" style={{ flexWrap: 'wrap', rowGap: '4px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', minWidth: 0 }}>
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    handleSelectEntry(entry);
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
                                color: entry.reason ? 'var(--dash-ink)' : 'var(--admin-secondary-ink)',
                                lineHeight: 1.45,
                              }}
                            >
                              {entry.reason || 'No reason recorded.'}
                            </p>

                            <div className="role-ledger-meta">
                              <span>
                                Actor:{' '}
                                {entry.actorUsername && entry.actorUsername !== entry.actorId ? (
                                  <>
                                    <strong style={{ color: 'var(--dash-ink)', fontWeight: 600 }}>
                                      @{entry.actorUsername}
                                    </strong>{' '}
                                    <span className="role-mono-code" style={{ opacity: 0.78 }}>
                                      ({entry.actorId})
                                    </span>{' '}
                                  </>
                                ) : (
                                  <>
                                    <span className="role-mono-code">{entry.actorId}</span>{' '}
                                  </>
                                )}
                                <span className="role-ledger-tag" data-emphasis={entry.actorRole === 'ADMIN' ? 'true' : undefined}>
                                  {entry.actorRole}
                                </span>
                              </span>
                              {entry.classroomId && (
                                <span>
                                  Classroom: <span className="role-mono-code">{entry.classroomId}</span>
                                </span>
                              )}
                              {entry.clientIp && (
                                <span>
                                  IP: <span className="role-mono-code">{entry.clientIp}</span>
                                </span>
                              )}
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

                            {entryCorrelationId && (
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  handleFilterCorrelation(entryCorrelationId);
                                }}
                                aria-label={`Filter audit log by correlation trace ${entryCorrelationId}`}
                                title={`Filter by trace ${entryCorrelationId}`}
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
                                {entryCorrelationId}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Live Server-Side Pagination Controls */}
                  {!isDemoMode && livePagination.totalElements > 0 && (
                    <nav
                      aria-label="Audit log pagination"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '10px',
                        marginTop: '16px',
                        paddingTop: '14px',
                        borderTop: '1px solid var(--dash-line)',
                      }}
                    >
                      <span
                        style={{
                          fontFamily: 'var(--admin-mono)',
                          fontSize: '11.5px',
                          color: 'var(--admin-secondary-ink)',
                        }}
                      >
                        Page {livePagination.page + 1} of {totalLivePages} ·{' '}
                        {livePagination.totalElements.toLocaleString('en-US')} total events
                      </span>

                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                        <button
                          type="button"
                          className="admin-btn admin-btn-secondary"
                          disabled={livePagination.isFirst || page <= 0 || liveAuditQuery.isFetching}
                          onClick={() => setPage((prev) => Math.max(0, prev - 1))}
                        >
                          <ChevronLeft size={14} aria-hidden="true" />
                          Previous
                        </button>
                        <button
                          type="button"
                          className="admin-btn admin-btn-secondary"
                          disabled={
                            livePagination.isLast ||
                            page + 1 >= totalLivePages ||
                            liveAuditQuery.isFetching
                          }
                          onClick={() => setPage((prev) => prev + 1)}
                        >
                          Next
                          <ChevronRight size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </nav>
                  )}
                </>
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

            {!isDemoMode ? (
              <div className="admin-card" style={{ padding: '24px 22px', display: 'grid', gap: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                  <span
                    aria-hidden="true"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '36px',
                      height: '36px',
                      borderRadius: '8px',
                      border: '1px solid #d6e2d1',
                      background: '#eaf0e5',
                      color: '#315641',
                      flexShrink: 0,
                    }}
                  >
                    <Terminal size={17} />
                  </span>
                  <div style={{ display: 'grid', gap: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <h2 className="admin-card-title" style={{ fontSize: '15.5px' }}>
                        Collected in Server &amp; Observability Logs
                      </h2>
                      <AdminStatusPill tone="neutral" mono>
                        Server-Side Only · MVP
                      </AdminStatusPill>
                    </div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: '13px',
                        lineHeight: 1.6,
                        color: 'var(--admin-secondary-ink)',
                        maxWidth: '72ch',
                      }}
                    >
                      In live backend environments, Technical Runtime Logs (<code style={{ fontFamily: 'var(--admin-mono)', fontSize: '12px' }}>FR-AUD-002</code>) — including Spring Boot application diagnostics, HTTP traces, and isolated Judge Sandbox worker logs — are streamed to server stdout and infrastructure observability storage rather than exposed through the <code style={{ fontFamily: 'var(--admin-mono)', fontSize: '12px' }}>tbl_audit_log</code> MVP endpoint.
                    </p>
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: '10px',
                    paddingTop: '12px',
                    borderTop: '1px solid var(--dash-line)',
                  }}
                >
                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: '8px',
                      border: '1px solid var(--dash-line)',
                      background: 'var(--admin-paper)',
                    }}
                  >
                    <div className="admin-eyebrow">SECURITY &amp; GOVERNANCE (FR-AUD-001)</div>
                    <p style={{ margin: '6px 0 0', fontSize: '12.5px', color: 'var(--dash-ink)', lineHeight: 1.5 }}>
                      Queryable live in the <strong>Security Audit Log</strong> tab across account moderation, grading, classroom, publication, and policy changes.
                    </p>
                  </div>
                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: '8px',
                      border: '1px solid var(--dash-line)',
                      background: 'var(--admin-paper)',
                    }}
                  >
                    <div className="admin-eyebrow">RUNTIME DIAGNOSTICS (FR-AUD-002)</div>
                    <p style={{ margin: '6px 0 0', fontSize: '12.5px', color: 'var(--dash-ink)', lineHeight: 1.5 }}>
                      Inspect backend container logs or structured observability streams using a request <code style={{ fontFamily: 'var(--admin-mono)', fontSize: '11.5px' }}>correlationId</code> from the Security Audit Log.
                    </p>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="admin-btn admin-btn-sage"
                    onClick={() => handleTabChange('security')}
                  >
                    <ArrowLeft size={14} aria-hidden="true" />
                    Back to Security Audit Log
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* 3 Compact Health Cards (Demo Mode) */}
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
              </>
            )}
          </section>
        )}

        <AuditDetailDrawer
          entry={selectedEntry}
          onClose={handleCloseDrawer}
          onFilterCorrelation={handleFilterCorrelation}
        />
      </div>
    </WorkspaceLayout>
  );
}
