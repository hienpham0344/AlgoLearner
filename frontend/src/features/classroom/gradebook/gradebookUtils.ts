import type { GradebookHistoryEntry, GradeTotals, OverallGrade } from './types';

export const WEIGHT_TOTAL_UNITS = 1_000_000;

export function parseWeightUnits(value: string): number | null {
  const clean = value.trim();
  if (!/^(?:100(?:\.0{1,4})?|\d{1,2}(?:\.\d{1,4})?)$/.test(clean)) return null;
  const [whole, fraction = ''] = clean.split('.');
  const units = Number(whole) * 10_000 + Number(fraction.padEnd(4, '0'));
  return units <= WEIGHT_TOTAL_UNITS ? units : null;
}

export function formatWeight(units: number): string {
  return (units / 10_000).toFixed(4);
}

export function formatGrade(earned: number | null, possible: number | null): string {
  if (earned === null) return '—';
  const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
  return `${number.format(earned)} / ${possible === null ? '—' : number.format(possible)}`;
}

export function formatNumber(value: number | null, maxDecimals = 2): string {
  if (value === null || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: maxDecimals }).format(value);
}

export function formatPercentage(value: number | null): string {
  if (value === null || Number.isNaN(value)) return '—';
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)}%`;
}

export function formatVietnamTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

export function gradeItemKey(sourceType: string, sourceId: string): string {
  return `${sourceType}:${sourceId}`;
}

export function createIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `gb-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

export interface OverrideValidationResult {
  valid: boolean;
  numericValue: number | null;
  error: string | null;
  warning: string | null;
}

export function validateOverrideInput(
  rawScore: string,
  reason: string,
  options: { sourceType: 'ASSIGNMENT' | 'QUIZ'; possiblePoints: number | null },
): OverrideValidationResult {
  const cleanScore = rawScore.trim();
  if (!cleanScore) {
    return { valid: false, numericValue: null, error: 'Enter a score value.', warning: null };
  }
  if (!/^\d+(?:\.\d{1,4})?$/.test(cleanScore)) {
    return {
      valid: false,
      numericValue: null,
      error: 'Score must be a non-negative number with up to 4 decimal places.',
      warning: null,
    };
  }
  const numericValue = Number(cleanScore);
  if (!Number.isFinite(numericValue) || numericValue < 0) {
    return {
      valid: false,
      numericValue: null,
      error: 'Score must be zero or higher.',
      warning: null,
    };
  }

  if (options.sourceType === 'QUIZ' && numericValue > 100) {
    return {
      valid: false,
      numericValue,
      error: 'Quiz score must be between 0 and 100%.',
      warning: null,
    };
  }

  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    return {
      valid: false,
      numericValue,
      error: 'An audit reason is required before saving an override.',
      warning: null,
    };
  }
  const maxReasonLen = options.sourceType === 'QUIZ' ? 1000 : 500;
  if (trimmedReason.length > maxReasonLen) {
    return {
      valid: false,
      numericValue,
      error: `Audit reason must be ${maxReasonLen} characters or fewer.`,
      warning: null,
    };
  }

  let warning: string | null = null;
  if (
    options.sourceType === 'ASSIGNMENT' &&
    options.possiblePoints !== null &&
    options.possiblePoints > 0 &&
    numericValue > options.possiblePoints
  ) {
    warning = `Exceeds nominal maximum (${formatNumber(options.possiblePoints)} pts) as bonus credit.`;
  }

  return { valid: true, numericValue, error: null, warning };
}

export interface OverrideDelta {
  deltaPoints: number | null;
  deltaPercentage: number | null;
  nextPercentage: number | null;
  currentPercentage: number | null;
}

export function computeOverrideDelta(
  currentEarned: number | null,
  nextScore: number | null,
  possiblePoints: number | null,
  sourceType: 'ASSIGNMENT' | 'QUIZ',
): OverrideDelta {
  const denom = sourceType === 'QUIZ' ? 100 : possiblePoints;
  const currentPercentage =
    currentEarned !== null && denom !== null && denom > 0
      ? (currentEarned / denom) * 100
      : null;
  const nextPercentage =
    nextScore !== null && denom !== null && denom > 0 ? (nextScore / denom) * 100 : null;

  return {
    deltaPoints:
      currentEarned !== null && nextScore !== null ? nextScore - currentEarned : null,
    deltaPercentage:
      currentPercentage !== null && nextPercentage !== null
        ? nextPercentage - currentPercentage
        : null,
    nextPercentage,
    currentPercentage,
  };
}

export interface HistoryDiffLine {
  label: string;
  before: string;
  after: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asTotals(value: unknown): GradeTotals | null {
  const rec = asRecord(value);
  if (!rec) return null;
  return {
    earnedPoints: typeof rec.earnedPoints === 'number' ? rec.earnedPoints : null,
    possiblePoints: typeof rec.possiblePoints === 'number' ? rec.possiblePoints : null,
    percentage: typeof rec.percentage === 'number' ? rec.percentage : null,
  };
}

function asOverall(value: unknown): OverallGrade | null {
  const rec = asRecord(value);
  if (!rec) return null;
  if (!('current' in rec) && !('finalGrade' in rec)) return null;
  return {
    current: asTotals(rec.current),
    finalGrade: asTotals(rec.finalGrade),
  };
}

function formatOverallSummary(overall: OverallGrade | null): { current: string; final: string } {
  if (!overall) return { current: '—', final: '—' };
  return {
    current: overall.current ? formatPercentage(overall.current.percentage) : '—',
    final: overall.finalGrade ? formatPercentage(overall.finalGrade.percentage) : 'Pending',
  };
}

export function describeHistoryDiff(entry: GradebookHistoryEntry): HistoryDiffLine[] {
  const prev = asRecord(entry.previousValue);
  const curr = asRecord(entry.currentValue);

  if (entry.action === 'SCHEME_APPLIED') {
    const prevMode = typeof prev?.mode === 'string' ? prev.mode : 'None';
    const currMode = typeof curr?.mode === 'string' ? curr.mode : 'None';
    const prevCount = Array.isArray(prev?.items) ? prev.items.length : 0;
    const currCount = Array.isArray(curr?.items) ? curr.items.length : 0;
    const prevRev = typeof prev?.revisionNumber === 'number' ? `Rev ${prev.revisionNumber}` : 'Unconfigured';
    const currRev = typeof curr?.revisionNumber === 'number' ? `Rev ${curr.revisionNumber}` : 'Active';
    return [
      { label: 'Scheme revision', before: prevRev, after: currRev },
      { label: 'Grading mode', before: prevMode, after: currMode },
      { label: 'Tracked items', before: `${prevCount} items`, after: `${currCount} items` },
    ];
  }

  if (entry.action === 'SCHEME_RECALCULATED') {
    const prevTeacher = formatOverallSummary(asOverall(prev?.teacher));
    const currTeacher = formatOverallSummary(asOverall(curr?.teacher));
    const prevPub = formatOverallSummary(asOverall(prev?.published));
    const currPub = formatOverallSummary(asOverall(curr?.published));
    const lines: HistoryDiffLine[] = [
      { label: 'Current grade', before: prevTeacher.current, after: currTeacher.current },
      { label: 'Final grade', before: prevTeacher.final, after: currTeacher.final },
    ];
    if (prevPub.current !== '—' || currPub.current !== '—') {
      lines.push({
        label: 'Published overall',
        before: prevPub.final !== 'Pending' && prevPub.final !== '—' ? `${prevPub.final} final` : prevPub.current,
        after: currPub.final !== 'Pending' && currPub.final !== '—' ? `${currPub.final} final` : currPub.current,
      });
    }
    return lines;
  }

  const prevOverall = formatOverallSummary(asOverall(prev));
  const currOverall = formatOverallSummary(asOverall(curr));
  return [
    { label: 'Published current', before: prevOverall.current, after: currOverall.current },
    { label: 'Published final', before: prevOverall.final, after: currOverall.final },
  ];
}

