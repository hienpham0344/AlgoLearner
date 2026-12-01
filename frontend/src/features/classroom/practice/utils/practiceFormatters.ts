import type {
  PracticeLanguage,
  PracticeProblemType,
  PracticeStatus,
  PracticeVerdict,
} from '../types';

export function formatLanguageLabel(language: PracticeLanguage): string {
  return language === 'JAVA' ? 'Java 21' : 'Python 3';
}

export function formatProblemTypeLabel(type: PracticeProblemType): string {
  return type === 'FUNCTION_METHOD' ? 'Function / Method' : 'Standard I/O';
}

export function formatPracticeStatusLabel(status: PracticeStatus): string {
  if (status === 'PUBLISHED') return 'Published';
  if (status === 'ARCHIVED') return 'Archived';
  return 'Draft';
}

export function formatVerdictLabel(verdict: PracticeVerdict): string {
  switch (verdict) {
    case 'ACCEPTED':
      return 'Accepted';
    case 'WRONG_ANSWER':
      return 'Wrong Answer';
    case 'COMPILATION_ERROR':
      return 'Compile Error';
    case 'RUNTIME_ERROR':
      return 'Runtime Error';
    case 'TIME_LIMIT_EXCEEDED':
      return 'Time Limit';
    case 'MEMORY_LIMIT_EXCEEDED':
      return 'Memory Limit';
    case 'INTERNAL_ERROR':
      return 'Judge Error';
  }
}

/** Format ISO-8601 UTC timestamp in Asia/Ho_Chi_Minh (UTC+7) matching project convention. */
export function formatVietnamDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

/** Compact editorial date (e.g. "Nov 28") formatted in Asia/Ho_Chi_Minh (UTC+7). */
export function formatCompactDateUtc7(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  const currentYear = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric' }).format(
      new Date(),
    ),
  );
  const valueYear = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric' }).format(date),
  );

  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    month: 'short',
    day: 'numeric',
    ...(valueYear !== currentYear ? { year: 'numeric' } : {}),
  }).format(date);
}

/** Compact editorial date + 24h time (e.g. "Nov 28, 17:20") in UTC+7. */
export function formatCompactDateTimeUtc7(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  const datePart = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    month: 'short',
    day: 'numeric',
  }).format(date);
  const timePart = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);

  return `${datePart}, ${timePart}`;
}

/** Compact 24h time (e.g. "17:35") in UTC+7 for scannable submission tables. */
export function formatCompactTimeUtc7(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

/** Gracefully run Document View Transitions when supported and motion is enabled. */
export function runViewTransition(update: () => void): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    update();
    return;
  }

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const docWithTransition = document as Document & {
    startViewTransition?: (cb: () => void) => void;
  };

  if (!reduced && typeof docWithTransition.startViewTransition === 'function') {
    docWithTransition.startViewTransition(update);
  } else {
    update();
  }
}
