import type {
  AdminReportCategory,
  AdminReportFilters,
  ReportDateRange,
  ReportExportFormat,
  ReportValidationResult,
  SystemReportType,
  TeacherReportFilters,
} from '../types';

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Formats a Date into YYYY-MM-DD in UTC+7 (Asia/Ho_Chi_Minh).
 */
export function formatDateOnlyUtc7(date: Date): string {
  const utc7Ms = date.getTime() + 7 * 60 * 60 * 1000;
  const shifted = new Date(utc7Ms);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns default 30-day date range in UTC+7.
 */
export function getDefaultReportDateRange(now: Date = new Date()): ReportDateRange {
  const toDate = formatDateOnlyUtc7(now);
  const from = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);
  const fromDate = formatDateOnlyUtc7(from);
  return { fromDate, toDate };
}

export function createDefaultTeacherFilters(
  classroomId: string,
  now: Date = new Date(),
): TeacherReportFilters {
  const range = getDefaultReportDateRange(now);
  return {
    classroomId,
    category: 'CLASSROOM_OVERVIEW',
    search: '',
    fromDate: range.fromDate,
    toDate: range.toDate,
    page: 0,
    size: 20,
  };
}

export function createDefaultAdminFilters(now: Date = new Date()): AdminReportFilters {
  const range = getDefaultReportDateRange(now);
  return {
    category: 'USERS',
    search: '',
    fromDate: range.fromDate,
    toDate: range.toDate,
    page: 0,
    size: 20,
  };
}

/**
 * Resolves any AdminReportCategory (including legacy aliases) to an official Backend 4.15 SystemReportType.
 */
export function resolveSystemReportType(category: AdminReportCategory): SystemReportType {
  switch (category) {
    case 'USERS':
    case 'CLASSROOMS':
    case 'CONTENT':
    case 'JUDGE':
      return category;
    case 'CLASSROOM_ENGAGEMENT':
      return 'CLASSROOMS';
    case 'PLATFORM_ACTIVITY':
    default:
      return 'JUDGE';
  }
}

/**
 * Converts an inclusive UI end date (YYYY-MM-DD in UTC+7) into Backend 4.15's
 * exclusive `to` date parameter (`toDate + 1 calendar day`).
 */
export function dateOnlyUtc7ToExclusiveEndDate(dateOnly: string): string {
  if (!DATE_ONLY_REGEX.test(dateOnly)) {
    throw new Error(`Invalid date-only format: ${dateOnly}`);
  }
  const [y, m, d] = dateOnly.split('-').map(Number);
  const nextDayUtc = new Date(Date.UTC(y, m - 1, d) + 24 * 60 * 60 * 1000);
  const year = nextDayUtc.getUTCFullYear();
  const month = String(nextDayUtc.getUTCMonth() + 1).padStart(2, '0');
  const day = String(nextDayUtc.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Converts a UTC+7 date-only string (YYYY-MM-DD) to an ISO-8601 UTC boundary string.
 * Start of day in UTC+7 (00:00:00+07:00) -> 17:00:00Z of previous UTC day.
 * End of day in UTC+7 (23:59:59.999+07:00) -> 16:59:59.999Z of same UTC day.
 */
export function dateOnlyUtc7ToIsoUtcBoundary(dateOnly: string, boundary: 'start' | 'end'): string {
  if (!DATE_ONLY_REGEX.test(dateOnly)) {
    throw new Error(`Invalid date-only format: ${dateOnly}`);
  }
  const [y, m, d] = dateOnly.split('-').map(Number);
  if (boundary === 'start') {
    const utcMs = Date.UTC(y, m - 1, d, 0, 0, 0, 0) - 7 * 60 * 60 * 1000;
    return new Date(utcMs).toISOString();
  }
  const utcMs = Date.UTC(y, m - 1, d, 23, 59, 59, 999) - 7 * 60 * 60 * 1000;
  return new Date(utcMs).toISOString();
}

/**
 * Formats an ISO-8601 UTC timestamp for display in UTC+7.
 */
export function formatUtcTimestampToUtc7(isoUtc: string): string {
  const parsed = new Date(isoUtc);
  if (Number.isNaN(parsed.getTime())) {
    return isoUtc;
  }
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(parsed);
}

/**
 * Validates report date range filters.
 */
export function validateReportDateRange(range: ReportDateRange): ReportValidationResult {
  const errors: ReportValidationResult['errors'] = {};

  if (!range.fromDate || !DATE_ONLY_REGEX.test(range.fromDate)) {
    errors.fromDate = 'Start date must be in YYYY-MM-DD format.';
  }
  if (!range.toDate || !DATE_ONLY_REGEX.test(range.toDate)) {
    errors.toDate = 'End date must be in YYYY-MM-DD format.';
  }

  if (!errors.fromDate && !errors.toDate) {
    if (range.fromDate > range.toDate) {
      errors.range = 'Start date cannot be after end date.';
    } else {
      const fromMs = Date.parse(`${range.fromDate}T00:00:00Z`);
      const toMs = Date.parse(`${range.toDate}T00:00:00Z`);
      const diffDays = Math.floor((toMs - fromMs) / (24 * 60 * 60 * 1000)) + 1;
      if (diffDays > 366) {
        errors.range = 'Date range cannot exceed 366 days.';
      }
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function buildFallbackExportFilename(
  scope: 'teacher' | 'admin',
  category: string,
  format: ReportExportFormat,
  range: ReportDateRange,
): string {
  const safeCategory = category.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
  return `${scope}-${safeCategory}-${range.fromDate}-to-${range.toDate}.${format}`;
}

export function extractFilenameFromDisposition(
  disposition: string | undefined,
  fallback: string,
): string {
  if (!disposition) return fallback;
  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      return utf8Match[1].trim();
    }
  }
  const plainMatch = /filename="?([^";]+)"?/i.exec(disposition);
  if (plainMatch?.[1]) {
    return plainMatch[1].trim();
  }
  return fallback;
}
