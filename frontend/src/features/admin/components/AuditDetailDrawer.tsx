import { useEffect, useMemo, useState } from 'react';
import { Code2, Filter, ShieldCheck } from 'lucide-react';
import type { AuditLogEntry } from '../types/admin';
import {
  formatUtcToVn,
  SENSITIVE_EXPORT_KEY_PATTERN,
} from '../utils/adminFormatters';
import { AdminSlideDrawer, AdminStatusPill } from './AdminEditorialPrimitives';

export interface AuditDetailDrawerProps {
  entry: AuditLogEntry | null;
  onClose: () => void;
  onFilterCorrelation?: (correlationId: string) => void;
}

type DiffLineKind = 'added' | 'removed' | 'context';

interface DiffLine {
  id: string;
  kind: DiffLineKind;
  text: string;
}

const REDACTED_VALUE = '[REDACTED]';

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

function formatFieldLines(key: string, value: unknown): string[] {
  const serialized = JSON.stringify(value, null, 2);
  if (serialized === undefined) return [`"${key}": null`];
  const parts = serialized.split('\n');
  if (parts.length === 1) return [`"${key}": ${parts[0]}`];
  return [`"${key}": ${parts[0]}`, ...parts.slice(1).map((line) => `  ${line}`)];
}

function buildStateDiffLines(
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
  const [showRawJson, setShowRawJson] = useState(false);

  useEffect(() => {
    setShowRawJson(false);
  }, [entry?.id]);

  const diffData = useMemo(() => {
    if (!entry) {
      return { lines: [] as DiffLine[], addedCount: 0, removedCount: 0 };
    }
    const cleanBefore = redactRecord(entry.beforeState).sanitized;
    const cleanAfter = redactRecord(entry.afterState).sanitized;
    const lines = buildStateDiffLines(cleanBefore, cleanAfter);
    const addedCount = lines.filter((line) => line.kind === 'added').length;
    const removedCount = lines.filter((line) => line.kind === 'removed').length;
    return { lines, addedCount, removedCount };
  }, [entry]);

  const metadataResult = useMemo(() => {
    if (!entry) {
      return { sanitized: {} as Record<string, unknown>, redactedCount: 0 };
    }
    const result = redactRecord(entry.metadata);
    return {
      sanitized: result.sanitized ?? {},
      redactedCount: result.redactedCount,
    };
  }, [entry]);

  const metadataEntries = Object.entries(metadataResult.sanitized);

  return (
    <AdminSlideDrawer
      open={Boolean(entry)}
      onClose={onClose}
      width="lg"
      eyebrow={entry ? `${entry.category} · ${entry.id}` : undefined}
      headerBadge={
        entry ? (
          <AdminStatusPill
            tone={entry.outcome === 'SUCCESS' ? 'sage' : 'crimson'}
            dot
            mono
          >
            {entry.outcome}
          </AdminStatusPill>
        ) : undefined
      }
      title={entry?.action ?? 'Audit Event'}
      subtitle={entry ? `${entry.targetType} / ${entry.targetId}` : undefined}
      footer={
        <>
          {entry && onFilterCorrelation && (
            <button
              type="button"
              className="admin-btn admin-btn-secondary"
              onClick={() => {
                onFilterCorrelation(entry.correlationId);
                onClose();
              }}
            >
              <Filter size={14} aria-hidden="true" />
              Filter Trace ({entry.correlationId})
            </button>
          )}
          <button type="button" className="admin-btn admin-btn-primary" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      {entry && (
        <div style={{ display: 'grid', gap: '24px' }}>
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
                  <span style={{ fontFamily: 'var(--admin-mono)', fontSize: '12px' }}>
                    {entry.actorId}
                  </span>
                  <AdminStatusPill tone={getActorRoleTone(entry.actorRole)} mono>
                    {entry.actorRole}
                  </AdminStatusPill>
                </dd>
              </div>

              <div className="admin-detail-item">
                <dt>Target</dt>
                <dd style={{ fontFamily: 'var(--admin-mono)', fontSize: '12px' }}>
                  {entry.targetType} / {entry.targetId}
                </dd>
              </div>

              {entry.classroomId && (
                <div className="admin-detail-item">
                  <dt>Classroom ID</dt>
                  <dd style={{ fontFamily: 'var(--admin-mono)', fontSize: '12px' }}>
                    {entry.classroomId}
                  </dd>
                </div>
              )}

              <div className="admin-detail-item">
                <dt>Timestamp (UTC+7)</dt>
                <dd>
                  <time dateTime={entry.createdAt} title={`UTC: ${entry.createdAt}`}>
                    {formatUtcToVn(entry.createdAt)}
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
                    UTC: {entry.createdAt}
                  </div>
                </dd>
              </div>

              <div className="admin-detail-item">
                <dt>Correlation ID</dt>
                <dd>
                  {onFilterCorrelation ? (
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
                        onFilterCorrelation(entry.correlationId);
                        onClose();
                      }}
                      title={`Filter Security Audit Log by ${entry.correlationId}`}
                    >
                      {entry.correlationId}
                    </button>
                  ) : (
                    <span style={{ fontFamily: 'var(--admin-mono)', fontSize: '12px' }}>
                      {entry.correlationId}
                    </span>
                  )}
                </dd>
              </div>

              <div className="admin-detail-item">
                <dt>Client IP</dt>
                <dd style={{ fontFamily: 'var(--admin-mono)', fontSize: '12px' }}>
                  {entry.clientIp || '—'}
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
                  {entry.userAgent || '—'}
                </dd>
              </div>

              <div className="admin-detail-item" style={{ gridColumn: '1 / -1' }}>
                <dt>Reason</dt>
                <dd style={{ fontWeight: 550, lineHeight: 1.5 }}>
                  {entry.reason || '—'}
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
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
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
