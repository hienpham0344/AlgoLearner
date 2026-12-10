import { apiClient } from '@/services/apiClient';
import type { ApiResponse, PaginatedData } from '@/types/api';
import type { AuditCategory, AuditLogEntry, AuditOutcome, SystemLogItem, SystemLogService, TechnicalLogLevel } from '../types/admin';

const VALID_AUDIT_CATEGORIES = new Set<AuditCategory>([
  'AUTH',
  'GRADING',
  'ACCOUNT',
  'CLASSROOM',
  'PUBLICATION',
  'CONFIG',
  'REPORT',
]);

export interface AdminAuditLogQueryParams {
  q?: string;
  category?: string;
  action?: string;
  outcome?: string;
  actorRole?: string;
  classroomId?: string;
  from?: string;
  to?: string;
  page?: number;
  size?: number;
}

export interface SystemLogQueryParams {
  level?: TechnicalLogLevel;
  service?: SystemLogService;
  q?: string;
  from?: string;
  to?: string;
  page?: number;
  size?: number;
}

interface RawSystemLogItem extends Partial<SystemLogItem> {
  id: string;
  createdAt?: string | null;
  module?: string | null;
  requestId?: string | null;
}

interface RawSystemLogPage {
  items?: RawSystemLogItem[];
  pagination?: RawPagination;
}

function normalizeSystemLogItem(raw: RawSystemLogItem): SystemLogItem {
  return {
    id: raw.id,
    timestamp: raw.timestamp ?? raw.createdAt ?? '',
    level: raw.level ?? 'INFO',
    service: raw.service ?? raw.module ?? '',
    event: raw.event ?? '',
    message: raw.message ?? '',
    correlationId: raw.correlationId ?? raw.requestId ?? '',
    httpMethod: raw.httpMethod ?? null,
    path: raw.path ?? null,
    statusCode: raw.statusCode ?? null,
    durationMs: raw.durationMs ?? null,
    actorUsername: raw.actorUsername ?? null,
  };
}

export interface LiveAuditLogEntry extends AuditLogEntry {
  actorUsername: string | null;
  rawBeforeState: string | null;
  rawAfterState: string | null;
}

interface RawAuditLogView {
  id: string;
  outcome?: string | null;
  actorId?: string | null;
  actorUsername?: string | null;
  actorRole?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  classroomId?: string | null;
  action?: string | null;
  category?: string | null;
  beforeState?: string | Record<string, unknown> | null;
  afterState?: string | Record<string, unknown> | null;
  reason?: string | null;
  correlationId?: string | null;
  clientIp?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt?: string | null;
}

interface RawPagination {
  page?: number;
  size?: number;
  totalElements?: number;
  totalPages?: number;
  isFirst?: boolean;
  isLast?: boolean;
  first?: boolean;
  last?: boolean;
}

interface RawPaginatedAuditResponse {
  items?: RawAuditLogView[];
  pagination?: RawPagination;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeCategory(raw: string | null | undefined): AuditCategory {
  const upper = raw?.trim().toUpperCase() as AuditCategory | undefined;
  if (upper && VALID_AUDIT_CATEGORIES.has(upper)) {
    return upper;
  }
  return 'CONFIG';
}

function normalizeOutcome(raw: string | null | undefined): AuditOutcome {
  return raw?.trim().toUpperCase() === 'FAILURE' ? 'FAILURE' : 'SUCCESS';
}

function normalizeAuditState(
  raw: string | Record<string, unknown> | null | undefined,
): { parsed: Record<string, unknown> | null; rawText: string | null } {
  if (raw === null || raw === undefined) {
    return { parsed: null, rawText: null };
  }
  if (isPlainRecord(raw)) {
    return { parsed: raw, rawText: null };
  }
  if (typeof raw !== 'string') {
    return { parsed: null, rawText: String(raw) };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { parsed: null, rawText: null };
  }

  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (isPlainRecord(parsed)) {
      return { parsed, rawText: null };
    }
    return { parsed: { value: parsed }, rawText: trimmed };
  } catch {
    return { parsed: { value: trimmed }, rawText: trimmed };
  }
}

export function normalizeAuditLogEntry(raw: RawAuditLogView): LiveAuditLogEntry {
  const before = normalizeAuditState(raw.beforeState);
  const after = normalizeAuditState(raw.afterState);

  return {
    id: String(raw.id),
    outcome: normalizeOutcome(raw.outcome),
    actorId: raw.actorId?.trim() || 'system',
    actorUsername: raw.actorUsername?.trim() || null,
    actorRole: raw.actorRole?.trim().toUpperCase() || 'SYSTEM',
    targetType: raw.targetType?.trim() || 'SYSTEM',
    targetId: raw.targetId?.trim() || '—',
    classroomId: raw.classroomId?.trim() || null,
    action: raw.action?.trim() || 'UNKNOWN_ACTION',
    category: normalizeCategory(raw.category),
    beforeState: before.parsed,
    afterState: after.parsed,
    rawBeforeState: before.rawText,
    rawAfterState: after.rawText,
    reason: raw.reason?.trim() ?? '',
    correlationId: raw.correlationId?.trim() ?? '',
    clientIp: raw.clientIp?.trim() ?? '',
    userAgent: raw.userAgent?.trim() ?? '',
    metadata: isPlainRecord(raw.metadata) ? raw.metadata : {},
    createdAt: raw.createdAt?.trim() ?? '',
  };
}

function buildQueryParams(params: AdminAuditLogQueryParams): Record<string, string | number> {
  const query: Record<string, string | number> = {};

  const setText = (key: string, value: string | undefined) => {
    const cleaned = value?.trim();
    if (cleaned && cleaned !== 'ALL') {
      query[key] = cleaned;
    }
  };

  setText('q', params.q);
  setText('category', params.category);
  setText('action', params.action);
  setText('outcome', params.outcome);
  setText('actorRole', params.actorRole);
  setText('classroomId', params.classroomId);
  setText('from', params.from);
  setText('to', params.to);

  if (typeof params.page === 'number' && Number.isFinite(params.page) && params.page >= 0) {
    query.page = Math.trunc(params.page);
  }
  if (typeof params.size === 'number' && Number.isFinite(params.size) && params.size >= 1) {
    query.size = Math.min(100, Math.trunc(params.size));
  }

  return query;
}

function normalizePagination(
  raw: RawPagination | undefined,
  fallbackPage: number,
  fallbackSize: number,
  itemCount: number,
): PaginatedData<LiveAuditLogEntry>['pagination'] {
  const page = typeof raw?.page === 'number' && Number.isFinite(raw.page) ? raw.page : fallbackPage;
  const size = typeof raw?.size === 'number' && Number.isFinite(raw.size) ? raw.size : fallbackSize;
  const totalElements =
    typeof raw?.totalElements === 'number' && Number.isFinite(raw.totalElements)
      ? raw.totalElements
      : itemCount;
  const totalPages =
    typeof raw?.totalPages === 'number' && Number.isFinite(raw.totalPages)
      ? raw.totalPages
      : size > 0
        ? Math.ceil(totalElements / size)
        : 0;

  const isFirst = raw?.isFirst ?? raw?.first ?? page <= 0;
  const isLast = raw?.isLast ?? raw?.last ?? (totalPages <= 0 || page >= totalPages - 1);

  return {
    page,
    size,
    totalElements,
    totalPages,
    isFirst,
    isLast,
  };
}

export const adminAuditKeys = {
  all: ['admin', 'audit-logs'] as const,
  list: (params: AdminAuditLogQueryParams) => [...adminAuditKeys.all, 'list', params] as const,
  systemLogs: (params: SystemLogQueryParams) => [...adminAuditKeys.all, 'system-logs', params] as const,
  detail: (id: string) => [...adminAuditKeys.all, 'detail', id] as const,
};

export const adminAuditApi = {
  listSystemLogs: async (params: SystemLogQueryParams = {}, signal?: AbortSignal): Promise<PaginatedData<SystemLogItem>> => {
    const { level, service, q, from, to, page = 0, size = 20 } = params;
    const response = await apiClient.get<ApiResponse<RawSystemLogPage | ApiResponse<RawSystemLogPage>>>('/admin/system-logs', {
      params: { level, service, q: q?.trim() || undefined, from, to, page, size },
      signal,
    });
    const data = response.data.data;
    const payload = data && 'data' in data ? data.data : data;
    const items = payload?.items?.map(normalizeSystemLogItem) ?? [];
    return { items, pagination: normalizePagination(payload?.pagination, page, size, items.length) };
  },

  list: async (
    params: AdminAuditLogQueryParams = {},
    signal?: AbortSignal,
  ): Promise<PaginatedData<LiveAuditLogEntry>> => {
    const queryParams = buildQueryParams(params);
    const response = await apiClient.get<ApiResponse<RawPaginatedAuditResponse>>(
      '/admin/audit-logs',
      {
        params: queryParams,
        signal,
      },
    );
    const payload = response.data.data;
    const items = Array.isArray(payload?.items)
      ? payload.items.map(normalizeAuditLogEntry)
      : [];
    const fallbackPage = typeof queryParams.page === 'number' ? queryParams.page : 0;
    const fallbackSize = typeof queryParams.size === 'number' ? queryParams.size : 20;

    return {
      items,
      pagination: normalizePagination(payload?.pagination, fallbackPage, fallbackSize, items.length),
    };
  },

  detail: async (id: string, signal?: AbortSignal): Promise<LiveAuditLogEntry> => {
    const response = await apiClient.get<ApiResponse<RawAuditLogView>>(
      `/admin/audit-logs/${encodeURIComponent(id)}`,
      { signal },
    );
    return normalizeAuditLogEntry(response.data.data);
  },
};
