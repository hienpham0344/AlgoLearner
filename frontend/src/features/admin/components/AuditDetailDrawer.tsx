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
import '../styles/admin-audit-receipt.css';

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

function formatAuditActionLabel(value: string): string {
  return value.toLowerCase().replace(/_/g, ' ').replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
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
      title="Audit event"
      closeLabel="Close audit event"
      panelClassName="admin-audit-receipt-drawer"
      backdropClassName="admin-audit-receipt-backdrop"
      footer={
        <>
          <span className="admin-audit-receipt-readonly">Read-only audit record</span>
          <button type="button" className="admin-btn admin-btn-primary" onClick={onClose}>Close</button>
        </>
      }
    >
      {activeEntry && (
        <div className="admin-audit-receipt-stack">
          {!isDemoMode && detailQuery.isFetching && (
            <div className="admin-audit-receipt-loading" role="status" aria-live="polite">
              <RefreshCw size={14} aria-hidden="true" className="animate-spin" />
              Refreshing full audit record from backend…
            </div>
          )}

          {!isDemoMode && detailQuery.isError && (
            <div className="admin-audit-receipt-error" role="alert">
              <span><AlertCircle size={15} aria-hidden="true" /> Showing cached list summary ({getErrorMessage(detailQuery.error)})</span>
              <button type="button" className="admin-btn admin-btn-secondary" onClick={() => { void detailQuery.refetch(); }}>Retry</button>
            </div>
          )}

          <article className="admin-audit-receipt" aria-label={`Audit record ${activeEntry.id}`}>
            <div className="admin-audit-receipt-strip">
              <span className="admin-audit-receipt-id">{activeEntry.id}</span>
              <span className="admin-audit-receipt-strip-meta">{activeEntry.category}</span>
              <span className={`admin-audit-receipt-outcome ${activeEntry.outcome === 'SUCCESS' ? 'is-success' : 'is-failure'}`}>
                <span aria-hidden="true" />{activeEntry.outcome}
              </span>
            </div>

            <div className="admin-audit-receipt-identity">
              {isDemoMode && <span className="admin-audit-receipt-demo">Demo record · Local storage</span>}
              <h3>{formatAuditActionLabel(activeEntry.action)}</h3>
              <code>{activeEntry.action}</code>
              <time dateTime={activeEntry.createdAt}>{formatUtcToVn(activeEntry.createdAt)} · UTC+7</time>
            </div>

            <div className="admin-audit-receipt-perforation" aria-hidden="true" />

            <div className="admin-audit-receipt-content">
              <section aria-label="Event details">
                <dl className="admin-audit-receipt-ledger">
                  <div><dt>Actor</dt><dd>{activeEntry.actorUsername && activeEntry.actorUsername !== activeEntry.actorId ? `@${activeEntry.actorUsername} · ` : ''}<span className="admin-audit-receipt-mono">{activeEntry.actorId || '—'}</span></dd></div>
                  <div><dt>Role</dt><dd>{activeEntry.actorRole || '—'}</dd></div>
                  <div><dt>Target type</dt><dd className="admin-audit-receipt-mono">{activeEntry.targetType || '—'}</dd></div>
                  <div><dt>Target ID</dt><dd className="admin-audit-receipt-mono">{activeEntry.targetId || '—'}</dd></div>
                  {activeEntry.classroomId && <div><dt>Classroom ID</dt><dd className="admin-audit-receipt-mono">{activeEntry.classroomId}</dd></div>}
                  <div><dt>Client IP</dt><dd className="admin-audit-receipt-mono">{activeEntry.clientIp || '—'}</dd></div>
                </dl>
              </section>

              <section className="admin-audit-receipt-section" aria-labelledby="audit-receipt-reason">
                <h4 id="audit-receipt-reason">Reason</h4>
                <p>{activeEntry.reason || '—'}</p>
              </section>

              <section className="admin-audit-receipt-section" aria-labelledby="audit-receipt-diff">
                <div className="admin-audit-receipt-section-head">
                  <h4 id="audit-receipt-diff">State changes</h4>
                  <div className="admin-audit-receipt-diff-counts">
                    {diffData.plainTransition && <span>{diffData.plainTransition.before} → {diffData.plainTransition.after}</span>}
                    {diffData.removedCount > 0 && <span className="is-removed">−{diffData.removedCount} removed</span>}
                    {diffData.addedCount > 0 && <span className="is-added">+{diffData.addedCount} added</span>}
                  </div>
                </div>
                <div className="admin-audit-receipt-diff" role="region" aria-label="Before and after state diff">
                  {diffData.lines.length === 0 ? (
                    <p>No state transition recorded for this event.</p>
                  ) : diffData.lines.map((line) => (
                    <div key={line.id} className={`admin-audit-receipt-diff-line is-${line.kind}`}><code>{line.text}</code></div>
                  ))}
                </div>
              </section>
            </div>

            <div className="admin-audit-receipt-perforation" aria-hidden="true" />

            <section className="admin-audit-receipt-trace" aria-label="Correlation trace">
              <div>
                <h4>Correlation ID</h4>
                <code>{correlationId || '—'}</code>
              </div>
              {correlationId && onFilterCorrelation && (
                <button type="button" className="admin-btn admin-btn-primary" onClick={() => { onFilterCorrelation(correlationId); onClose(); }}>
                  <Filter size={14} aria-hidden="true" />Filter trace
                </button>
              )}
            </section>
          </article>

          <details className="admin-audit-receipt-metadata">
            <summary>Technical metadata</summary>
            <div className="admin-audit-receipt-metadata-body">
              <dl className="admin-audit-receipt-ledger">
                <div><dt>Original UTC timestamp</dt><dd className="admin-audit-receipt-mono">{activeEntry.createdAt || '—'}</dd></div>
                <div><dt>Exact action</dt><dd className="admin-audit-receipt-mono">{activeEntry.action}</dd></div>
                <div><dt>User-Agent</dt><dd className="admin-audit-receipt-mono">{activeEntry.userAgent || '—'}</dd></div>
              </dl>
              <div className="admin-audit-receipt-metadata-head">
                <h4>Event metadata</h4>
                {metadataResult.redactedCount > 0 && <span><ShieldCheck size={13} aria-hidden="true" />{metadataResult.redactedCount} redacted</span>}
                <button type="button" className="admin-btn admin-btn-secondary" aria-pressed={showRawJson} onClick={() => setShowRawJson((prev) => !prev)}>
                  <Code2 size={13} aria-hidden="true" />{showRawJson ? 'Structured view' : 'Raw JSON'}
                </button>
              </div>
              {showRawJson ? (
                <pre className="admin-audit-receipt-json">{JSON.stringify(metadataResult.sanitized, null, 2)}</pre>
              ) : metadataEntries.length === 0 ? (
                <p className="admin-audit-receipt-empty">No event metadata attached.</p>
              ) : (
                <dl className="admin-audit-receipt-ledger admin-audit-receipt-json-ledger">
                  {metadataEntries.map(([key, value]) => (
                    <div key={key}>
                      <dt className="admin-audit-receipt-mono">{key}</dt>
                      <dd className="admin-audit-receipt-mono">
                        {typeof value === 'object' && value !== null ? <pre>{formatStructuredValue(value)}</pre> : formatStructuredValue(value)}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          </details>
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
