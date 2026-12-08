import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { AlertCircle, Code2, Filter, RefreshCw, ShieldCheck } from 'lucide-react';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import type { ApiErrorResponse } from '@/types/api';
import { adminAuditApi, adminAuditKeys } from '../api/adminAuditApi';
import type { AuditLogEntry, SystemLogItem } from '../types/admin';
import {
  formatUtcToVn,
  SENSITIVE_EXPORT_KEY_PATTERN,
} from '../utils/adminFormatters';
import { AdminSlideDrawer, AdminStatusPill } from './AdminEditorialPrimitives';

export type AuditStateInput = Record<string, unknown> | string | null;

export interface AuditDetailEntry extends Omit<AuditLogEntry, 'beforeState' | 'afterState'> {
  actorUsername?: string | null;
  beforeState: AuditStateInput;
  afterState: AuditStateInput;
  rawBeforeState?: string | null;
  rawAfterState?: string | null;
}

export interface AuditDetailDrawerProps {
  entry: AuditDetailEntry | null;
  onClose: () => void;
  onFilterCorrelation?: (correlationId: string) => void;
}

type DiffLineKind = 'added' | 'removed' | 'context';

interface DiffLine {
  id: string;
  kind: DiffLineKind;
  text: string;
}

type ResolvedState =
  | { kind: 'empty' }
  | { kind: 'record'; record: Record<string, unknown>; redactedCount: number }
  | { kind: 'text'; text: string };

const REDACTED_VALUE = '[REDACTED]';

function getErrorMessage(error: unknown): string {
  if (isAxiosError<ApiErrorResponse>(error)) {
    return error.response?.data?.message || error.message || 'Unable to load full audit record.';
  }
  return error instanceof Error ? error.message : 'Unable to load full audit record.';
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function redactSensitiveValue(value: unknown, seen = new WeakSet<object>()): {
  sanitized: unknown;
  redactedCount: number;
} {
  if (typeof value === 'bigint') {
    return { sanitized: String(value), redactedCount: 0 };
  }
  if (typeof value === 'function' || typeof value === 'symbol') {
    return { sanitized: null, redactedCount: 0 };
  }
  if (typeof value !== 'object' || value === null) {
    return { sanitized: value, redactedCount: 0 };
  }
  if (value instanceof Date) {
    return {
      sanitized: Number.isFinite(value.getTime()) ? value.toISOString() : null,
      redactedCount: 0,
    };
  }
  if (seen.has(value)) {
    return { sanitized: '[Circular]', redactedCount: 0 };
  }

  seen.add(value);
  let redactedCount = 0;

  if (Array.isArray(value)) {
    const sanitized = value.map((item) => {
      const result = redactSensitiveValue(item, seen);
      redactedCount += result.redactedCount;
      return result.sanitized;
    });
    seen.delete(value);
    return { sanitized, redactedCount };
  }

  const out: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (SENSITIVE_EXPORT_KEY_PATTERN.test(key)) {
      out[key] = REDACTED_VALUE;
      redactedCount += 1;
    } else {
      const result = redactSensitiveValue(raw, seen);
      out[key] = result.sanitized;
      redactedCount += result.redactedCount;
    }
  }
  seen.delete(value);
  return { sanitized: out, redactedCount };
}

function redactRecord(record: Record<string, unknown> | null): {
  sanitized: Record<string, unknown> | null;
  redactedCount: number;
} {
  if (!record) return { sanitized: null, redactedCount: 0 };
  const result = redactSensitiveValue(record);
  return {
    sanitized: isPlainRecord(result.sanitized) ? result.sanitized : null,
    redactedCount: result.redactedCount,
  };
}

function resolveStateInput(
  state: AuditStateInput | undefined,
  rawText?: string | null,
): ResolvedState {
  const tryParseString = (input: string): ResolvedState => {
    const trimmed = input.trim();
    if (!trimmed) return { kind: 'empty' };
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (isPlainRecord(parsed)) {
        const redacted = redactRecord(parsed);
        return redacted.sanitized
          ? { kind: 'record', record: redacted.sanitized, redactedCount: redacted.redactedCount }
          : { kind: 'empty' };
      }
      if (Array.isArray(parsed)) {
        const redacted = redactSensitiveValue(parsed);
        return { kind: 'text', text: JSON.stringify(redacted.sanitized, null, 2) };
      }
      return { kind: 'text', text: String(parsed) };
    } catch {
      return { kind: 'text', text: trimmed };
    }
  };

  if (typeof rawText === 'string' && rawText.trim().length > 0) {
    return tryParseString(rawText);
  }
  if (typeof state === 'string') {
    return tryParseString(state);
  }
  if (isPlainRecord(state)) {
    const redacted = redactRecord(state);
    return redacted.sanitized
      ? { kind: 'record', record: redacted.sanitized, redactedCount: redacted.redactedCount }
      : { kind: 'empty' };
  }
  return { kind: 'empty' };
}

function formatFieldLines(key: string, value: unknown): string[] {
  const serialized = JSON.stringify(value, null, 2);
  if (serialized === undefined) return [`"${key}": null`];
  const parts = serialized.split('\n');
  if (parts.length === 1) return [`"${key}": ${parts[0]}`];
  return [`"${key}": ${parts[0]}`, ...parts.slice(1).map((line) => `  ${line}`)];
}

function buildRecordDiffLines(
  beforeState: Record<string, unknown> | null,
  afterState: Record<string, unknown> | null,
): DiffLine[] {
  if (!beforeState && !afterState) return [];

  const keys = Array.from(
    new Set([
      ...Object.keys(beforeState ?? {}),
      ...Object.keys(afterState ?? {}),
    ]),
  ).sort((a, b) => a.localeCompare(b));

  if (keys.length === 0) return [];

  const lines: DiffLine[] = [];
  let index = 0;

  const pushLines = (kind: DiffLineKind, prefix: string, rawLines: string[]) => {
    for (const line of rawLines) {
      lines.push({
        id: `${kind}-${index}`,
        kind,
        text: `${prefix}${line}`,
      });
      index += 1;
    }
  };

  for (const key of keys) {
    const hasBefore = beforeState !== null && Object.prototype.hasOwnProperty.call(beforeState, key);
    const hasAfter = afterState !== null && Object.prototype.hasOwnProperty.call(afterState, key);
    const beforeVal = hasBefore ? beforeState[key] : undefined;
    const afterVal = hasAfter ? afterState[key] : undefined;

    if (hasBefore && !hasAfter) {
      pushLines('removed', '- ', formatFieldLines(key, beforeVal));
      continue;
    }
    if (!hasBefore && hasAfter) {
      pushLines('added', '+ ', formatFieldLines(key, afterVal));
      continue;
    }

    const beforeJson = JSON.stringify(beforeVal);
    const afterJson = JSON.stringify(afterVal);
    if (beforeJson === afterJson) {
      pushLines('context', '  ', formatFieldLines(key, afterVal));
    } else {
      pushLines('removed', '- ', formatFieldLines(key, beforeVal));
      pushLines('added', '+ ', formatFieldLines(key, afterVal));
    }
  }

  return lines;
}

function stateToDisplayLines(state: ResolvedState): string[] {
  if (state.kind === 'empty') return [];
  if (state.kind === 'text') return state.text.split('\n');
  return JSON.stringify(state.record, null, 2).split('\n');
}

function buildStateDiff(beforeState: ResolvedState, afterState: ResolvedState): {
  lines: DiffLine[];
  plainTransition: { before: string; after: string } | null;
} {
  if (beforeState.kind === 'empty' && afterState.kind === 'empty') {
    return { lines: [], plainTransition: null };
  }

  if (
    (beforeState.kind === 'record' || beforeState.kind === 'empty') &&
    (afterState.kind === 'record' || afterState.kind === 'empty')
  ) {
    return {
      lines: buildRecordDiffLines(
        beforeState.kind === 'record' ? beforeState.record : null,
        afterState.kind === 'record' ? afterState.record : null,
      ),
      plainTransition: null,
    };
  }

  const beforeLines = stateToDisplayLines(beforeState);
  const afterLines = stateToDisplayLines(afterState);
  const beforeJoined = beforeLines.join('\n');
  const afterJoined = afterLines.join('\n');

  const lines: DiffLine[] = [];
  let index = 0;

  if (beforeLines.length > 0 && beforeJoined === afterJoined) {
    for (const line of afterLines) {
      lines.push({ id: `context-${index}`, kind: 'context', text: `  ${line}` });
      index += 1;
    }
  } else {
    for (const line of beforeLines) {
      lines.push({ id: `removed-${index}`, kind: 'removed', text: `- ${line}` });
      index += 1;
    }
    for (const line of afterLines) {
      lines.push({ id: `added-${index}`, kind: 'added', text: `+ ${line}` });
      index += 1;
    }
  }

  const plainTransition =
    beforeState.kind === 'text' &&
    afterState.kind === 'text' &&
    !beforeState.text.includes('\n') &&
    !afterState.text.includes('\n') &&
    beforeState.text.length <= 48 &&
    afterState.text.length <= 48 &&
    beforeState.text !== afterState.text
      ? { before: beforeState.text, after: afterState.text }
      : null;

  return { lines, plainTransition };
}

function formatStructuredValue(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return '—';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value, null, 2);
}

function getActorRoleTone(role: string): 'ink' | 'sage' | 'neutral' {
  const normalized = role.toUpperCase();
  if (normalized === 'ADMIN') return 'ink';
  if (normalized === 'TEACHER') return 'sage';
  return 'neutral';
}

export function AuditDetailDrawer({
  entry,
  onClose,
  onFilterCorrelation,
}: AuditDetailDrawerProps) {
  const isDemoMode = useIsDemoMode();
  const [showRawJson, setShowRawJson] = useState(false);

  const entryId = entry?.id ?? '';

  const detailQuery = useQuery({
    queryKey: adminAuditKeys.detail(entryId),
    queryFn: ({ signal }) => adminAuditApi.detail(entryId, signal),
    enabled: Boolean(!isDemoMode && entryId),
    staleTime: 30_000,
    retry: 1,
  });

  const activeEntry: AuditDetailEntry | null = !isDemoMode && detailQuery.data
    ? detailQuery.data
    : entry;

  useEffect(() => {
    setShowRawJson(false);
  }, [entry?.id]);

  const diffData = useMemo(() => {
    if (!activeEntry) {
      return {
        lines: [] as DiffLine[],
        addedCount: 0,
        removedCount: 0,
        plainTransition: null as { before: string; after: string } | null,
      };
    }
    const resolvedBefore = resolveStateInput(activeEntry.beforeState, activeEntry.rawBeforeState);
    const resolvedAfter = resolveStateInput(activeEntry.afterState, activeEntry.rawAfterState);
    const { lines, plainTransition } = buildStateDiff(resolvedBefore, resolvedAfter);
    const addedCount = lines.filter((line) => line.kind === 'added').length;
    const removedCount = lines.filter((line) => line.kind === 'removed').length;
    return { lines, addedCount, removedCount, plainTransition };
  }, [activeEntry]);

  const metadataResult = useMemo(() => {
    if (!activeEntry) {
      return { sanitized: {} as Record<string, unknown>, redactedCount: 0 };
    }
    const result = redactRecord(activeEntry.metadata ?? null);
    return {
      sanitized: result.sanitized ?? {},
      redactedCount: result.redactedCount,
    };
  }, [activeEntry]);

  const metadataEntries = Object.entries(metadataResult.sanitized);
  const correlationId = activeEntry?.correlationId?.trim() ?? '';

  return (
    <AdminSlideDrawer
      open={Boolean(activeEntry)}
      onClose={onClose}
      width="lg"
      eyebrow={activeEntry ? `${activeEntry.category} · ${activeEntry.id}` : undefined}
      headerBadge={
        activeEntry ? (
          <AdminStatusPill
            tone={activeEntry.outcome === 'SUCCESS' ? 'sage' : 'crimson'}
            dot
            mono
          >
            {activeEntry.outcome}
          </AdminStatusPill>
        ) : undefined
      }
      title={activeEntry?.action ?? 'Audit Event'}
      subtitle={activeEntry ? `${activeEntry.targetType} / ${activeEntry.targetId}` : undefined}
      footer={
        <>
          {activeEntry && correlationId && onFilterCorrelation && (
            <button
              type="button"
              className="admin-btn admin-btn-secondary"
              onClick={() => {
                onFilterCorrelation(correlationId);
                onClose();
              }}
            >
              <Filter size={14} aria-hidden="true" />
              Filter Trace ({correlationId})
            </button>
          )}
          <button type="button" className="admin-btn admin-btn-primary" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      {activeEntry && (
        <div style={{ display: 'grid', gap: '24px' }}>
          {!isDemoMode && detailQuery.isFetching && (
            <div
              role="status"
              aria-live="polite"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1px solid var(--dash-line)',
                background: 'var(--admin-paper)',
                fontSize: '12px',
                color: 'var(--admin-secondary-ink)',
              }}
            >
              <RefreshCw size={13} aria-hidden="true" className="animate-spin" />
              <span>Refreshing full audit record from backend…</span>
            </div>
          )}

          {!isDemoMode && detailQuery.isError && (
            <div
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '8px',
                padding: '10px 12px',
                borderRadius: '8px',
                border: '1px solid #eed2d8',
                background: '#fae9ec',
                fontSize: '12px',
                color: '#8c2635',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <AlertCircle size={14} aria-hidden="true" />
                <span>
                  Showing cached list summary ({getErrorMessage(detailQuery.error)})
                </span>
              </span>
              <button
                type="button"
                className="admin-btn admin-btn-secondary"
                style={{ minHeight: '26px', padding: '2px 8px', fontSize: '11.5px' }}
                onClick={() => {
                  void detailQuery.refetch();
                }}
              >
                Retry
              </button>
            </div>
          )}

          {/* 1. Summary Grid */}
          <section aria-labelledby="audit-summary-heading">
            <h3
              id="audit-summary-heading"
              className="admin-eyebrow"
              style={{ marginBottom: '10px' }}
            >
              Event Summary
            </h3>
            <dl className="admin-detail-grid">
              <div className="admin-detail-item">
                <dt>Actor</dt>
                <dd style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                  {activeEntry.actorUsername && activeEntry.actorUsername !== activeEntry.actorId && (
                    <span style={{ fontWeight: 600, fontSize: '12.5px', color: 'var(--dash-ink)' }}>
                      @{activeEntry.actorUsername}
                    </span>
                  )}
                  <span style={{ fontFamily: 'var(--admin-mono)', fontSize: '12px' }}>
                    {activeEntry.actorId}
                  </span>
                  <AdminStatusPill tone={getActorRoleTone(activeEntry.actorRole)} mono>
                    {activeEntry.actorRole}
                  </AdminStatusPill>
                </dd>
              </div>

              <div className="admin-detail-item">
                <dt>Target</dt>
                <dd style={{ fontFamily: 'var(--admin-mono)', fontSize: '12px' }}>
                  {activeEntry.targetType} / {activeEntry.targetId}
                </dd>
              </div>

              {activeEntry.classroomId && (
                <div className="admin-detail-item">
                  <dt>Classroom ID</dt>
                  <dd style={{ fontFamily: 'var(--admin-mono)', fontSize: '12px' }}>
                    {activeEntry.classroomId}
                  </dd>
                </div>
              )}

              <div className="admin-detail-item">
                <dt>Timestamp (UTC+7)</dt>
                <dd>
                  <time dateTime={activeEntry.createdAt} title={`UTC: ${activeEntry.createdAt}`}>
                    {formatUtcToVn(activeEntry.createdAt)}
                  </time>
                  <div
                    style={{
                      marginTop: '2px',
                      color: 'var(--admin-secondary-ink)',
                      fontFamily: 'var(--admin-mono)',
                      fontSize: '10.5px',
                      fontWeight: 500,
                    }}
                  >
                    UTC: {activeEntry.createdAt || '—'}
                  </div>
                </dd>
              </div>

              <div className="admin-detail-item">
                <dt>Correlation ID</dt>
                <dd>
                  {correlationId ? (
                    onFilterCorrelation ? (
                      <button
                        type="button"
                        className="admin-btn admin-btn-ghost"
                        style={{
                          minHeight: '24px',
                          padding: '2px 7px',
                          fontFamily: 'var(--admin-mono)',
                          fontSize: '11px',
                          border: '1px solid var(--dash-line)',
                          background: 'var(--admin-paper)',
                        }}
                        onClick={() => {
                          onFilterCorrelation(correlationId);
                          onClose();
                        }}
                        title={`Filter Security Audit Log by ${correlationId}`}
                      >
                        {correlationId}
                      </button>
                    ) : (
                      <span style={{ fontFamily: 'var(--admin-mono)', fontSize: '12px' }}>
                        {correlationId}
                      </span>
                    )
                  ) : (
                    <span style={{ fontFamily: 'var(--admin-mono)', fontSize: '12px', color: 'var(--admin-secondary-ink)' }}>
                      —
                    </span>
                  )}
                </dd>
              </div>

              <div className="admin-detail-item">
                <dt>Client IP</dt>
                <dd style={{ fontFamily: 'var(--admin-mono)', fontSize: '12px' }}>
                  {activeEntry.clientIp || '—'}
                </dd>
              </div>

              <div className="admin-detail-item" style={{ gridColumn: '1 / -1' }}>
                <dt>User-Agent</dt>
                <dd
                  style={{
                    fontFamily: 'var(--admin-mono)',
                    fontSize: '11.5px',
                    fontWeight: 500,
                    color: 'var(--admin-secondary-ink)',
                  }}
                >
                  {activeEntry.userAgent || '—'}
                </dd>
              </div>

              <div className="admin-detail-item" style={{ gridColumn: '1 / -1' }}>
                <dt>Reason</dt>
                <dd style={{ fontWeight: 550, lineHeight: 1.5 }}>
                  {activeEntry.reason || '—'}
                </dd>
              </div>
            </dl>
          </section>

          {/* 2. State Diff (Before -> After) */}
          <section aria-labelledby="audit-diff-heading">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '8px',
                marginBottom: '10px',
              }}
            >
              <h3 id="audit-diff-heading" className="admin-eyebrow">
                State Diff (Before → After)
              </h3>
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                {diffData.plainTransition && (
                  <AdminStatusPill tone="ink" mono>
                    {diffData.plainTransition.before} → {diffData.plainTransition.after}
                  </AdminStatusPill>
                )}
                {diffData.removedCount > 0 && (
                  <AdminStatusPill tone="crimson" mono>
                    -{diffData.removedCount} removed
                  </AdminStatusPill>
                )}
                {diffData.addedCount > 0 && (
                  <AdminStatusPill tone="sage" mono>
                    +{diffData.addedCount} added
                  </AdminStatusPill>
                )}
              </div>
            </div>

            <div
              className="admin-diff-box"
              role="region"
              aria-label="Before and after state diff"
              style={{
                border: '1px solid var(--dash-line)',
                borderRadius: '8px',
                background: 'var(--admin-paper)',
                fontFamily: 'var(--admin-mono)',
                fontSize: '11.5px',
                lineHeight: 1.65,
                overflowX: 'auto',
                padding: diffData.lines.length > 0 ? '8px 0' : '16px',
              }}
            >
              {diffData.lines.length === 0 ? (
                <p
                  style={{
                    margin: 0,
                    color: 'var(--admin-secondary-ink)',
                    fontFamily: 'Plus Jakarta Sans, system-ui, sans-serif',
                    fontSize: '12.5px',
                  }}
                >
                  No state transition recorded for this event.
                </p>
              ) : (
                diffData.lines.map((line) => {
                  const isAdded = line.kind === 'added';
                  const isRemoved = line.kind === 'removed';
                  return (
                    <div
                      key={line.id}
                      style={{
                        padding: '1px 12px',
                        whiteSpace: 'pre',
                        borderLeft: isAdded
                          ? '3px solid var(--admin-sage, #315641)'
                          : isRemoved
                            ? '3px solid var(--admin-crimson, #8c2635)'
                            : '3px solid transparent',
                        background: isAdded
                          ? 'var(--admin-sage-surface, #eaf0e5)'
                          : isRemoved
                            ? 'var(--admin-crimson-surface, #fae9ec)'
                            : 'transparent',
                        color: isAdded
                          ? 'var(--admin-sage, #315641)'
                          : isRemoved
                            ? 'var(--admin-crimson, #8c2635)'
                            : 'var(--admin-secondary-ink, #60646a)',
                      }}
                    >
                      {line.text}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* 3. Event Metadata (JSONB) */}
          <section aria-labelledby="audit-metadata-heading">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '8px',
                marginBottom: '10px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <h3 id="audit-metadata-heading" className="admin-eyebrow">
                  Event Metadata (JSONB)
                </h3>
                {metadataResult.redactedCount > 0 && (
                  <AdminStatusPill tone="amber" mono>
                    <ShieldCheck size={12} aria-hidden="true" />
                    {metadataResult.redactedCount} redacted
                  </AdminStatusPill>
                )}
              </div>
              <button
                type="button"
                className="admin-btn admin-btn-secondary"
                aria-pressed={showRawJson}
                onClick={() => setShowRawJson((prev) => !prev)}
                style={{ minHeight: '28px', padding: '4px 9px', fontSize: '11.5px' }}
              >
                <Code2 size={13} aria-hidden="true" />
                {showRawJson ? 'Structured View' : 'Raw JSON'}
              </button>
            </div>

            {showRawJson ? (
              <div className="admin-json-panel">
                <p className="admin-json-panel-title">Redacted Metadata Payload</p>
                <pre>{JSON.stringify(metadataResult.sanitized, null, 2)}</pre>
              </div>
            ) : metadataEntries.length === 0 ? (
              <div
                style={{
                  border: '1px solid var(--dash-line)',
                  borderRadius: '8px',
                  padding: '14px 16px',
                  background: 'var(--admin-paper)',
                  color: 'var(--admin-secondary-ink)',
                  fontSize: '12.5px',
                }}
              >
                No event metadata attached.
              </div>
            ) : (
              <div
                style={{
                  border: '1px solid var(--dash-line)',
                  borderRadius: '8px',
                  overflow: 'hidden',
                  background: 'var(--admin-surface)',
                }}
              >
                <dl style={{ margin: 0 }}>
                  {metadataEntries.map(([key, value], idx) => {
                    const isRedacted = value === REDACTED_VALUE;
                    const isStructuredObject = typeof value === 'object' && value !== null;
                    return (
                      <div
                        key={key}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'minmax(130px, 180px) minmax(0, 1fr)',
                          gap: '12px',
                          padding: '10px 14px',
                          borderTop: idx === 0 ? 'none' : '1px solid var(--dash-line)',
                          alignItems: 'baseline',
                        }}
                      >
                        <dt
                          style={{
                            fontFamily: 'var(--admin-mono)',
                            fontSize: '11.5px',
                            fontWeight: 600,
                            color: 'var(--admin-secondary-ink)',
                            overflowWrap: 'anywhere',
                          }}
                        >
                          {key}
                        </dt>
                        <dd style={{ margin: 0, minWidth: 0 }}>
                          {isRedacted ? (
                            <AdminStatusPill tone="amber" mono>
                              {REDACTED_VALUE}
                            </AdminStatusPill>
                          ) : isStructuredObject ? (
                            <pre
                              style={{
                                margin: 0,
                                padding: '6px 8px',
                                borderRadius: '6px',
                                background: 'var(--admin-paper)',
                                fontFamily: 'var(--admin-mono)',
                                fontSize: '11px',
                                overflowX: 'auto',
                              }}
                            >
                              {formatStructuredValue(value)}
                            </pre>
                          ) : (
                            <span
                              style={{
                                fontFamily: 'var(--admin-mono)',
                                fontSize: '12px',
                                color: 'var(--dash-ink)',
                                overflowWrap: 'anywhere',
                              }}
                            >
                              {formatStructuredValue(value)}
                            </span>
                          )}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            )}
          </section>
        </div>
      )}
    </AdminSlideDrawer>
  );
}

const technicalTimestamp = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'long', timeZone: 'Asia/Ho_Chi_Minh',
});

export const systemLogLevelTone = { INFO: 'neutral', WARN: 'amber', ERROR: 'crimson' } as const;

export function TechnicalLogDetailDrawer({ entry, onClose, onFilterCorrelation }: {
  entry: SystemLogItem;
  onClose: () => void;
  onFilterCorrelation: (id: string) => void;
}) {
  const [copyStatus, setCopyStatus] = useState<'copied' | 'failed'>();
  const timestamp = Date.parse(entry.timestamp);
  const details = [
    ['Timestamp (UTC+7)', Number.isFinite(timestamp) ? technicalTimestamp.format(timestamp) : '—'],
    ['Raw UTC timestamp', entry.timestamp],
    ['Service', entry.service],
    ['Event', entry.event],
    ['Actor username', entry.actorUsername],
    ['HTTP method', entry.httpMethod],
    ['HTTP path', entry.path],
    ['Status code', entry.statusCode],
    ['Duration', entry.durationMs === null ? null : `${entry.durationMs} ms`],
  ] as const;

  return <AdminSlideDrawer open onClose={onClose} title="Technical log details"
    headerBadge={<AdminStatusPill tone={systemLogLevelTone[entry.level]} dot mono>{entry.level}</AdminStatusPill>}>
    <dl className="grid gap-3 sm:grid-cols-2">
      {details.map(([label, value]) => <div className="admin-detail-item" key={label}>
        <dt>{label}</dt><dd className="break-all">{value ?? '—'}</dd>
      </div>)}
      <div className="admin-detail-item sm:col-span-2">
        <dt>Correlation ID</dt>
        <dd><code className="break-all">{entry.correlationId || '—'}</code></dd>
        {entry.correlationId && <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className="admin-btn admin-btn-secondary" aria-label="Copy correlation ID" onClick={async () => {
            try {
              await navigator.clipboard.writeText(entry.correlationId);
              setCopyStatus('copied');
            } catch {
              setCopyStatus('failed');
            }
          }}>Copy correlation ID</button>
          <button type="button" className="admin-btn admin-btn-secondary" aria-label="Filter by correlation ID"
            onClick={() => onFilterCorrelation(entry.correlationId)}>Filter by correlation ID</button>
        </div>}
        {copyStatus && <p className="mt-2 text-sm text-slate-800" role={copyStatus === 'failed' ? 'alert' : 'status'}>
          {copyStatus === 'copied' ? 'Copied correlation ID.' : 'Clipboard unavailable. Select and copy the ID manually.'}
        </p>}
      </div>
      <div className="admin-detail-item sm:col-span-2">
        <dt>Message</dt><dd className="whitespace-pre-wrap break-words">{entry.message}</dd>
      </div>
    </dl>
  </AdminSlideDrawer>;
}
