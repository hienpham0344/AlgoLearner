import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Filter,
  Link2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { Select } from '@/components/ui/Select';
import type { ApiErrorResponse } from '@/types/api';
import {
  adminAuditApi,
  adminAuditKeys,
  type AdminAuditLogQueryParams,
} from '../api/adminAuditApi';
import type {
  AuditCategory,
  AuditOutcome,
} from '../types/admin';
import { useAdminMockStore } from '../store/adminMockStore';
import { formatUtcToVn, vnDateToUtcRange } from '../utils/adminFormatters';
import {
  AdminPageHeader,
  AdminPrototypeBanner,
  AdminStatusPill,
  type AdminStatusPillProps,
} from '../components/AdminEditorialPrimitives';
import {
  AuditDetailDrawer,
  type AuditDetailEntry,
} from '../components/AuditDetailDrawer';
import { TechnicalLogsPanel } from '../components/TechnicalLogsPanel';
import '../../classroom/styles/classroom.css';
import '../styles/admin-trace-explorer.css';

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

function formatAuditActionLabel(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function getAuditCategoryTone(category: string): AdminStatusPillProps['tone'] {
  switch (category) {
    case 'SECURITY':
    case 'MODERATION':
    case 'VIOLATION':
      return 'crimson';
    case 'ACCOUNT':
    case 'GRADING':
    case 'CONFIG':
    case 'SETTINGS':
      return 'amber';
    case 'AUTH':
    case 'COURSE':
    case 'CLASSROOM':
    case 'CONTENT':
      return 'sage';
    default:
      return 'neutral';
  }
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
      <div className="admin-page admin-audit-page">
        {isDemoMode && <AdminPrototypeBanner />}

        <AdminPageHeader
          title={activeTab === 'security' ? 'Security Audit Log' : 'Technical Logs'}
          subtitle={activeTab === 'security'
            ? 'Immutable administrative and security trail · Displayed in UTC+7 (Asia/Ho_Chi_Minh)'
            : 'Operational service diagnostics and runtime alerts · Displayed in UTC+7 (Asia/Ho_Chi_Minh)'}
          actions={activeTab === 'security' ? (
            <>
              {!isDemoMode && (
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  disabled={liveAuditQuery.isFetching || hasInvalidDateRange}
                  onClick={() => { void liveAuditQuery.refetch(); }}
                >
                  <RefreshCw size={14} aria-hidden="true" className={liveAuditQuery.isFetching ? 'animate-spin' : undefined} />
                  Refresh
                </button>
              )}
              <button
                type="button"
                className={`admin-btn ${copiedLink ? 'admin-btn-sage' : 'admin-btn-secondary'}`}
                onClick={handleCopyFilterLink}
              >
                {copiedLink ? <Check size={14} aria-hidden="true" /> : <Link2 size={14} aria-hidden="true" />}
                {copiedLink ? 'Copied Filter Link' : 'Copy Filter Link'}
              </button>
              <span className="sr-only" aria-live="polite">
                {copiedLink ? 'Current audit filter link copied to clipboard.' : ''}
              </span>
            </>
          ) : undefined}
        />

        {/* Editorial Tab Switcher synced with ?tab=security|technical */}
        <div className="admin-audit-tabbar">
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
        </div>

        {/* TAB 1: SECURITY AUDIT LOG (FR-AUD-001) */}
        {activeTab === 'security' && (
          <section
            id="panel-security-audit"
            role="tabpanel"
            aria-labelledby="tab-security-audit"
            className="admin-audit-panel"
          >
            <div className="admin-card admin-audit-toolbar">
              <div className="admin-audit-console-heading">
                <h2>Search events</h2>
                <span aria-live="polite">{isLiveLoading
                  ? 'Querying events…'
                  : `${(isDemoMode ? displayedAuditLogs.length : livePagination.totalElements).toLocaleString('en-US')} matching records`}</span>
              </div>
              <div className="admin-audit-toolbar-primary">
                <div className="admin-audit-search">
                  <Search size={14} aria-hidden="true" />
                  <label htmlFor="audit-filter-query" className="sr-only">
                    Search correlation ID, target ID, action, actor, or reason
                  </label>
                  <input
                    id="audit-filter-query"
                    type="search"
                    className="admin-input"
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

                <span className="admin-audit-result" aria-live="polite">
                  {isLiveLoading ? (
                    'Querying live audit trail…'
                  ) : (
                    <>
                      Showing <strong>{displayedAuditLogs.length}</strong> of{' '}
                      {(isDemoMode ? auditLogs.length : livePagination.totalElements).toLocaleString('en-US')} events
                      {!isDemoMode && (
                        <span className="admin-audit-result-detail">
                          Page {livePagination.page + 1} of {totalLivePages}
                          {liveAuditQuery.isFetching ? ' · Updating…' : ''}
                        </span>
                      )}
                    </>
                  )}
                </span>
              </div>

              <div className="admin-audit-facets">
                <div className="admin-audit-facet">
                  <label htmlFor="audit-filter-from" className="admin-field-label">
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

                <div className="admin-audit-facet">
                  <label htmlFor="audit-filter-to" className="admin-field-label">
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

                <div className="admin-audit-facet">
                  <label htmlFor="audit-filter-category" className="admin-field-label">
                    Category
                  </label>
                  <Select
                    id="audit-filter-category"
                    size="sm"
                    value={categoryFilter}
                    onValueChange={(value) => updateParam('category', value)}
                  >
                    <option value="ALL">All Categories</option>
                    {AUDIT_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="admin-audit-facet">
                  <label htmlFor="audit-filter-actor-role" className="admin-field-label">
                    Actor Role
                  </label>
                  <Select
                    id="audit-filter-actor-role"
                    size="sm"
                    value={actorRoleFilter}
                    onValueChange={(value) => updateParam('actorRole', value)}
                  >
                    {ACTOR_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {role === 'ALL' ? 'All Roles' : role}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="admin-audit-facet">
                  <label htmlFor="audit-filter-outcome" className="admin-field-label">
                    Outcome
                  </label>
                  <Select
                    id="audit-filter-outcome"
                    size="sm"
                    value={outcomeFilter}
                    onValueChange={(value) => updateParam('outcome', value)}
                  >
                    {OUTCOME_OPTIONS.map((outcome) => (
                      <option key={outcome} value={outcome}>
                        {outcome === 'ALL' ? 'All Outcomes' : outcome}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="admin-audit-facet">
                  <label htmlFor="audit-filter-action" className="admin-field-label">
                    Action
                  </label>
                  <Select
                    id="audit-filter-action"
                    size="sm"
                    value={actionFilter}
                    onValueChange={(value) => updateParam('action', value)}
                  >
                    <option value="ALL">All Actions</option>
                    {actionOptions.map((action) => (
                      <option key={action} value={action}>
                        {action}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {hasInvalidDateRange && (
                <p className="admin-field-error" role="alert">
                  Start date (From) must be on or before end date (To).
                </p>
              )}

              {(classroomIdFilter.trim() || activeCorrelationMatch) && (
                <div className="admin-audit-filter-chips">
                  {classroomIdFilter.trim() && (
                    <span className="admin-audit-filter-chip">
                      <AdminStatusPill tone="sage" mono>
                        Classroom: {classroomIdFilter.trim()}
                      </AdminStatusPill>
                      <button
                        type="button"
                        className="admin-btn admin-btn-ghost"
                        onClick={() => updateParam('classroomId', '')}
                      >
                        <X size={12} aria-hidden="true" />
                        Clear
                      </button>
                    </span>
                  )}

                  {activeCorrelationMatch && (
                    <span className="admin-audit-filter-chip">
                      <AdminStatusPill tone="ink" mono>
                        <Filter size={11} aria-hidden="true" />
                        Trace: {activeCorrelationMatch}
                      </AdminStatusPill>
                      <button
                        type="button"
                        className="admin-btn admin-btn-ghost"
                        onClick={() => updateParam('q', '')}
                      >
                        <X size={12} aria-hidden="true" />
                        Clear trace
                      </button>
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="admin-card admin-audit-ledger">
              <div className="admin-audit-ledger-header">
                <h2 className="admin-card-title">Event stream</h2>
                <span>Times: UTC+7 · Select an event to inspect its details</span>
                <span className="admin-audit-scroll-hint">Scroll the table sideways to see target, actor, outcome and trace.</span>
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
                  <div
                    className="admin-table-wrap admin-audit-table-wrap"
                    role="region"
                    aria-label="Audit Event Ledger"
                    tabIndex={0}
                  >
                    <table className="admin-table admin-audit-table" aria-label="Security audit events">
                      <thead>
                        <tr>
                          <th scope="col" className="admin-audit-time-col">Time (UTC+7)</th>
                          <th scope="col">Event &amp; Reason</th>
                          <th scope="col" className="admin-audit-target-col">Target</th>
                          <th scope="col" className="admin-audit-actor-col">Actor</th>
                          <th scope="col" className="admin-audit-outcome-col">Outcome &amp; Trace</th>
                        </tr>
                      </thead>
                      <tbody>
                        {displayedAuditLogs.map((entry) => {
                          const [date, time] = formatUtcToVn(entry.createdAt).split(' ');
                          const entryCorrelationId = entry.correlationId.trim();
                          const isActiveTrace =
                            entryCorrelationId.length > 0 &&
                            queryFilter.trim().toLowerCase() === entryCorrelationId.toLowerCase();
                          const actorName = entry.actorUsername && entry.actorUsername !== entry.actorId
                            ? `@${entry.actorUsername}`
                            : entry.actorId;
                          const actorTone = entry.actorRole === 'ADMIN'
                            ? 'ink'
                            : entry.actorRole === 'TEACHER' ? 'amber' : 'neutral';

                          return (
                            <tr
                              key={entry.id}
                              data-failed={entry.outcome !== 'SUCCESS'}
                              data-selected={selectedEntry?.id === entry.id}
                              onClick={() => handleSelectEntry(entry)}
                            >
                              <td>
                                <time className="admin-audit-time" dateTime={entry.createdAt} title={`UTC: ${entry.createdAt}`}>
                                  <span>{date}</span>
                                  {time && <span className="admin-audit-time-clock">{time}</span>}
                                </time>
                              </td>
                              <td>
                                <div className="admin-audit-event-heading">
                                  <button
                                    type="button"
                                    className="admin-audit-action-btn"
                                    aria-label={`Inspect ${entry.action} on ${entry.targetType} ${entry.targetId}`}
                                    aria-haspopup="dialog"
                                    title={entry.action}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      handleSelectEntry(entry);
                                    }}
                                  >
                                    {formatAuditActionLabel(entry.action)}
                                  </button>
                                  <AdminStatusPill tone={getAuditCategoryTone(entry.category)} className="admin-audit-cat" mono>
                                    {entry.category}
                                  </AdminStatusPill>
                                </div>
                                {entry.reason ? (
                                  <p className="admin-audit-reason" title={entry.reason}>{entry.reason}</p>
                                ) : (
                                  <p className="admin-audit-reason admin-audit-reason-empty">No reason recorded.</p>
                                )}
                              </td>
                              <td>
                                <div className="admin-audit-target">
                                  <span className="admin-audit-target-id" title={entry.targetId}>{entry.targetId}</span>
                                  <span className="admin-audit-target-type">{formatAuditActionLabel(entry.targetType)}</span>
                                </div>
                              </td>
                              <td>
                                <div className="admin-audit-actor-heading">
                                  <span className="admin-audit-actor-name" title={actorName}>{actorName}</span>
                                  <AdminStatusPill tone={actorTone} mono>{entry.actorRole}</AdminStatusPill>
                                </div>
                                <div className="admin-audit-actor-meta">
                                  {actorName !== entry.actorId && <span title={entry.actorId}>({entry.actorId})</span>}
                                  {entry.clientIp && <span title={entry.clientIp}>IP {entry.clientIp}</span>}
                                  {entry.classroomId && <span title={entry.classroomId}>Classroom {entry.classroomId}</span>}
                                </div>
                              </td>
                              <td>
                                <div className="admin-audit-outcome">
                                  <div className="admin-audit-outcome-stack">
                                    <AdminStatusPill tone={entry.outcome === 'SUCCESS' ? 'sage' : 'crimson'} dot mono>
                                      {entry.outcome}
                                    </AdminStatusPill>
                                    {entryCorrelationId && (
                                      <button
                                        type="button"
                                        className="admin-audit-trace-btn"
                                        data-active={isActiveTrace}
                                        aria-label={`Filter audit log by correlation trace ${entryCorrelationId}`}
                                        title={`Filter by trace ${entryCorrelationId}`}
                                        onClick={(event) => {
                                          event.stopPropagation();
                                          handleFilterCorrelation(entryCorrelationId);
                                        }}
                                      >
                                        <Filter size={12} aria-hidden="true" />
                                        <span>{entryCorrelationId}</span>
                                      </button>
                                    )}
                                  </div>
                                  <ChevronRight className="admin-audit-chevron" size={15} aria-hidden="true" />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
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

        {activeTab === 'technical' && <TechnicalLogsPanel key={isDemoMode ? 'demo' : 'live'} demoLogs={isDemoMode ? technicalLogs : undefined} />}

        <AuditDetailDrawer
          entry={selectedEntry}
          onClose={handleCloseDrawer}
          onFilterCorrelation={handleFilterCorrelation}
        />
      </div>
    </WorkspaceLayout>
  );
}
