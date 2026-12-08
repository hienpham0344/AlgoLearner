import axios from 'axios';
import { apiClient } from '@/services/apiClient';
import { getApiSource } from '@/services/apiSource';
import type { ApiErrorResponse, ApiResponse, PaginatedData } from '@/types/api';
import type {
  AdminReportFilters,
  ExportResult,
  ReportChartPoint,
  ReportDataset,
  ReportExportFormat,
  ReportSummaryMetric,
  ReportTableColumn,
  ReportTableRow,
  SystemReportType,
  TeacherReportCategory,
  TeacherReportFilters,
} from '../types';
import {
  buildFallbackExportFilename,
  dateOnlyUtc7ToExclusiveEndDate,
  extractFilenameFromDisposition,
  formatUtcTimestampToUtc7,
  resolveSystemReportType,
} from '../utils/reportValidation';

const MIME_BY_FORMAT: Record<ReportExportFormat, string> = {
  csv: 'text/csv;charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

export interface BackendTeacherMetrics {
  completedItemCount: number;
  completionRate: number | null;
  submissionCount: number;
  lateSubmissionCount: number;
  lateSubmissionRate: number | null;
  currentGradePercentage: number | null;
}

export interface BackendTeacherStudentAnalytics {
  studentId: string;
  username: string;
  fullName: string | null;
  metrics: BackendTeacherMetrics;
}

export interface BackendTeacherAnalytics {
  classroomId: string;
  fromInclusive: string | null;
  toExclusive: string | null;
  activeStudentCount: number;
  trackableItemCount: number;
  metrics: BackendTeacherMetrics;
  students: BackendTeacherStudentAnalytics[];
}

export interface BackendSystemReportPreview {
  summary: {
    matchingRows: number;
  };
  metadata: {
    reportType: string;
    columns: string[];
    from: string | null;
    to: string | null;
    filters: Record<string, string>;
    sort: string;
    timezone: string;
  };
  items: Array<Record<string, unknown>>;
  pagination: PaginatedData<unknown>['pagination'];
}

export interface ReportRequestOptions {
  demoMode?: boolean;
  signal?: AbortSignal;
}

function isMockOrDemoActive(explicitDemo?: boolean): boolean {
  if (explicitDemo !== undefined) return explicitDemo;
  return getApiSource() === 'mock';
}

export function classifyReportApiError(error: unknown): {
  status?: number;
  message: string;
} {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const rawData = error.response?.data;
    const data =
      rawData && typeof rawData === 'object' && !(rawData instanceof Blob)
        ? (rawData as Partial<ApiErrorResponse>)
        : undefined;

    if (status === 401) {
      return { status, message: 'Your session has expired. Please sign in again.' };
    }
    if (status === 403) {
      return {
        status,
        message: data?.message || 'You do not have permission to access this report.',
      };
    }
    if (status === 404) {
      return {
        status,
        message: data?.message || 'The requested classroom or report resource was not found.',
      };
    }
    if (status === 422) {
      return {
        status,
        message: data?.message || 'Report export exceeds the configured row or file size limit.',
      };
    }
    if (status === 400) {
      return {
        status,
        message: data?.message || 'Invalid report filter parameters.',
      };
    }
    if (status && status >= 500) {
      return {
        status,
        message: 'A server error occurred while generating the report. Please try again later.',
      };
    }
    if (error.code === 'ECONNABORTED') {
      return { message: 'The report request timed out. Please narrow your date range and retry.' };
    }
    return { message: 'Network error while contacting the reporting service.' };
  }

  if (error instanceof Error) {
    return { message: error.message };
  }

  return { message: 'Unexpected error while loading report.' };
}

async function normalizeBlobAxiosError(error: unknown): Promise<never> {
  if (axios.isAxiosError(error) && error.response?.data instanceof Blob) {
    try {
      const text = await error.response.data.text();
      const parsed = JSON.parse(text) as Partial<ApiErrorResponse>;
      if (parsed && typeof parsed === 'object') {
        error.response.data = parsed;
      }
    } catch {
      // Keep original Blob when payload is not JSON
    }
  }
  throw error;
}

function triggerBrowserBlobDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return;
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function formatDecimalMetric(value: number | null | undefined): string | number {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }
  return Number(Number(value).toFixed(1));
}

function teacherCategoryMeta(category: TeacherReportCategory): {
  title: string;
  chartTitle: string;
  pickChartValue: (m: BackendTeacherMetrics) => number;
} {
  switch (category) {
    case 'ASSIGNMENT_COMPLETION':
      return {
        title: 'Assignment & Lesson Completion Analytics',
        chartTitle: 'Completion Rate by Student (%)',
        pickChartValue: (m) => Number(Number(m.completionRate ?? 0).toFixed(1)),
      };
    case 'QUIZ_PERFORMANCE':
      return {
        title: 'Classroom Grade & Quiz Performance',
        chartTitle: 'Current Grade Percentage by Student (%)',
        pickChartValue: (m) => Number(Number(m.currentGradePercentage ?? 0).toFixed(1)),
      };
    case 'CODING_PRACTICE':
      return {
        title: 'Coding Practice & Valid Submissions',
        chartTitle: 'Valid Submissions by Student',
        pickChartValue: (m) => Number(m.submissionCount ?? 0),
      };
    case 'CLASSROOM_OVERVIEW':
    default:
      return {
        title: 'Classroom Analytics Overview',
        chartTitle: 'Completion Rate by Student (%)',
        pickChartValue: (m) => Number(Number(m.completionRate ?? 0).toFixed(1)),
      };
  }
}

export function mapTeacherAnalyticsToDataset(
  analytics: BackendTeacherAnalytics,
  filters: TeacherReportFilters,
  generatedAtUtc: string,
): ReportDataset {
  const meta = teacherCategoryMeta(filters.category);
  const needle = (filters.search ?? '').trim().toLowerCase();
  const allStudents = Array.isArray(analytics.students) ? analytics.students : [];
  const filteredStudents = needle
    ? allStudents.filter((student) => {
        const hay = `${student.username} ${student.fullName ?? ''}`.toLowerCase();
        return hay.includes(needle);
      })
    : allStudents;

  const size = Math.max(1, filters.size || 20);
  const totalElements = filteredStudents.length;
  const totalPages = totalElements === 0 ? 0 : Math.ceil(totalElements / size);
  const safePage = Math.max(0, filters.page);
  const pageStudents = filteredStudents.slice(safePage * size, (safePage + 1) * size);

  const summary: ReportSummaryMetric[] = [
    {
      key: 'activeStudentCount',
      label: 'Active Students',
      value: analytics.activeStudentCount ?? 0,
    },
    {
      key: 'trackableItemCount',
      label: 'Trackable Items',
      value: analytics.trackableItemCount ?? 0,
    },
    {
      key: 'completionRate',
      label: 'Completion Rate',
      value: formatDecimalMetric(analytics.metrics?.completionRate),
      unit: analytics.metrics?.completionRate !== null && analytics.metrics?.completionRate !== undefined ? '%' : undefined,
    },
    {
      key: 'submissionCount',
      label: 'Valid Submissions',
      value: analytics.metrics?.submissionCount ?? 0,
      unit:
        (analytics.metrics?.lateSubmissionCount ?? 0) > 0
          ? `(${analytics.metrics.lateSubmissionCount} late)`
          : undefined,
    },
  ];

  const chartPoints: ReportChartPoint[] = filteredStudents.slice(0, 12).map((student) => ({
    label: student.username,
    value: meta.pickChartValue(student.metrics),
  }));

  const columns: ReportTableColumn[] = [
    { key: 'username', label: 'Username', align: 'left' },
    { key: 'fullName', label: 'Full Name', align: 'left' },
    { key: 'completedItemCount', label: 'Completed Items', align: 'right' },
    { key: 'completionRate', label: 'Completion (%)', align: 'right' },
    { key: 'submissionCount', label: 'Submissions', align: 'right' },
    { key: 'lateSubmissionCount', label: 'Late', align: 'right' },
    { key: 'currentGradePercentage', label: 'Current Grade (%)', align: 'right' },
  ];

  const rows: ReportTableRow[] = pageStudents.map((student) => ({
    id: student.studentId,
    cells: {
      username: student.username,
      fullName: student.fullName || student.username,
      completedItemCount: student.metrics?.completedItemCount ?? 0,
      completionRate:
        student.metrics?.completionRate !== null && student.metrics?.completionRate !== undefined
          ? `${Number(student.metrics.completionRate).toFixed(1)}%`
          : '—',
      submissionCount: student.metrics?.submissionCount ?? 0,
      lateSubmissionCount: student.metrics?.lateSubmissionCount ?? 0,
      currentGradePercentage:
        student.metrics?.currentGradePercentage !== null &&
        student.metrics?.currentGradePercentage !== undefined
          ? `${Number(student.metrics.currentGradePercentage).toFixed(1)}%`
          : '—',
    },
  }));

  return {
    title: meta.title,
    generatedAtUtc,
    timezone: 'UTC+7',
    summary,
    chartTitle: meta.chartTitle,
    chartPoints,
    columns,
    rows,
    totalElements,
    totalPages,
    page: safePage,
    size,
  };
}

const SYSTEM_COLUMN_LABELS: Record<string, { label: string; align?: 'left' | 'right' | 'center' }> = {
  role: { label: 'Role', align: 'left' },
  username: { label: 'Username', align: 'left' },
  fullName: { label: 'Full Name', align: 'left' },
  email: { label: 'Email', align: 'left' },
  status: { label: 'Status', align: 'left' },
  activeViolationCount: { label: 'Active Violations', align: 'right' },
  createdAt: { label: 'Created (UTC+7)', align: 'left' },
  updatedAt: { label: 'Updated (UTC+7)', align: 'left' },
  name: { label: 'Classroom Name', align: 'left' },
  classCode: { label: 'Class Code', align: 'left' },
  joinMode: { label: 'Join Mode', align: 'left' },
  joiningOpen: { label: 'Joining Open', align: 'center' },
  contentType: { label: 'Content Type', align: 'left' },
  title: { label: 'Title', align: 'left' },
  author: { label: 'Author', align: 'left' },
  publicationStatus: { label: 'Publication Status', align: 'left' },
  reviewOrLevel: { label: 'Review / Level', align: 'left' },
  activityMetric: { label: 'Activity', align: 'right' },
  period: { label: 'Period (UTC+7)', align: 'left' },
  startsAt: { label: 'Period Start (UTC+7)', align: 'left' },
  endsAt: { label: 'Period End (UTC+7)', align: 'left' },
  officialSubmissionCount: { label: 'Official Submissions', align: 'right' },
  studentCreatedCount: { label: 'New Students', align: 'right' },
  classroomCreatedCount: { label: 'New Classrooms', align: 'right' },
};

const UTC_TIMESTAMP_KEYS = new Set(['createdAt', 'updatedAt', 'startsAt', 'endsAt']);

const SYSTEM_REPORT_TITLES: Record<SystemReportType, { title: string; chartTitle: string }> = {
  USERS: {
    title: 'System Users & Roles Report',
    chartTitle: 'Current Page Accounts by Role',
  },
  CLASSROOMS: {
    title: 'System Classrooms Report',
    chartTitle: 'Current Page Classrooms by Status',
  },
  CONTENT: {
    title: 'Learning Content & Moderation Report',
    chartTitle: 'Current Page Content by Type',
  },
  JUDGE: {
    title: 'Judge & Official Submissions Activity',
    chartTitle: 'Official Submissions by Period',
  },
};

function buildAdminChartPoints(
  reportType: SystemReportType,
  items: Array<Record<string, unknown>>,
): ReportChartPoint[] {
  if (items.length === 0) return [];
  if (reportType === 'JUDGE') {
    return items.slice(0, 12).map((item, idx) => ({
      label: String(item.period ?? `#${idx + 1}`),
      value: Number(item.officialSubmissionCount ?? 0),
    }));
  }

  const groupKey =
    reportType === 'USERS' ? 'role' : reportType === 'CLASSROOMS' ? 'status' : 'contentType';
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = String(item[groupKey] ?? 'UNKNOWN');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts.entries()).map(([label, value]) => ({ label, value }));
}

export function mapSystemPreviewToDataset(
  preview: BackendSystemReportPreview,
  reportType: SystemReportType,
  filters: AdminReportFilters,
  generatedAtUtc: string,
): ReportDataset {
  const titles = SYSTEM_REPORT_TITLES[reportType];
  const rawItems = Array.isArray(preview.items) ? preview.items : [];
  const needle = (filters.search ?? '').trim().toLowerCase();
  const visibleItems = needle
    ? rawItems.filter((item) =>
        Object.values(item).some((val) =>
          val !== null && val !== undefined && String(val).toLowerCase().includes(needle),
        ),
      )
    : rawItems;

  const columnKeys = preview.metadata?.columns ?? [];
  const columns: ReportTableColumn[] = columnKeys.map((key) => ({
    key,
    label: SYSTEM_COLUMN_LABELS[key]?.label ?? key,
    align: SYSTEM_COLUMN_LABELS[key]?.align ?? 'left',
  }));

  const rows: ReportTableRow[] = visibleItems.map((item, index) => {
    const cells: Record<string, string | number | boolean | null> = {};
    for (const key of columnKeys) {
      const raw = item[key];
      if (raw === null || raw === undefined) {
        cells[key] = null;
      } else if (typeof raw === 'string' && UTC_TIMESTAMP_KEYS.has(key)) {
        cells[key] = formatUtcTimestampToUtc7(raw);
      } else if (typeof raw === 'boolean') {
        cells[key] = raw ? 'Yes' : 'No';
      } else if (typeof raw === 'string' || typeof raw === 'number') {
        cells[key] = raw;
      } else {
        cells[key] = JSON.stringify(raw);
      }
    }
    const rowId = String(
      item.username ?? item.classCode ?? item.period ?? `${reportType}-${preview.pagination?.page ?? 0}-${index}`,
    );
    return { id: rowId, cells };
  });

  const matchingRows = needle ? visibleItems.length : (preview.summary?.matchingRows ?? 0);
  const totalPages = needle
    ? visibleItems.length === 0
      ? 0
      : 1
    : (preview.pagination?.totalPages ?? 0);

  const summary: ReportSummaryMetric[] = [
    {
      key: 'matchingRows',
      label: 'Matching Records',
      value: matchingRows,
    },
    {
      key: 'reportType',
      label: 'Report Scope',
      value: reportType,
    },
    {
      key: 'pageRows',
      label: 'Rows Shown',
      value: rows.length,
    },
    {
      key: 'totalPages',
      label: 'Total Pages',
      value: totalPages,
    },
  ];

  return {
    title: titles.title,
    generatedAtUtc,
    timezone: 'UTC+7',
    summary,
    chartTitle: titles.chartTitle,
    chartPoints: buildAdminChartPoints(reportType, visibleItems),
    columns,
    rows,
    totalElements: matchingRows,
    totalPages,
    page: preview.pagination?.page ?? filters.page,
    size: preview.pagination?.size ?? filters.size,
  };
}

function buildDemoTeacherDataset(filters: TeacherReportFilters): ReportDataset {
  return mapTeacherAnalyticsToDataset(
    {
      classroomId: filters.classroomId,
      fromInclusive: `${filters.fromDate}T00:00:00Z`,
      toExclusive: `${filters.toDate}T23:59:59Z`,
      activeStudentCount: 2,
      trackableItemCount: 5,
      metrics: {
        completedItemCount: 8,
        completionRate: 80,
        submissionCount: 12,
        lateSubmissionCount: 1,
        lateSubmissionRate: 8.33,
        currentGradePercentage: 86.5,
      },
      students: [
        {
          studentId: 'demo-student-1',
          username: 'minh.tran',
          fullName: 'Minh Tran',
          metrics: {
            completedItemCount: 5,
            completionRate: 100,
            submissionCount: 7,
            lateSubmissionCount: 0,
            lateSubmissionRate: 0,
            currentGradePercentage: 92,
          },
        },
        {
          studentId: 'demo-student-2',
          username: 'linh.nguyen',
          fullName: 'Linh Nguyen',
          metrics: {
            completedItemCount: 3,
            completionRate: 60,
            submissionCount: 5,
            lateSubmissionCount: 1,
            lateSubmissionRate: 20,
            currentGradePercentage: 81,
          },
        },
      ],
    },
    filters,
    new Date().toISOString(),
  );
}

function buildDemoAdminDataset(filters: AdminReportFilters): ReportDataset {
  const reportType = resolveSystemReportType(filters.category);
  return mapSystemPreviewToDataset(
    {
      summary: { matchingRows: 2 },
      metadata: {
        reportType,
        columns: ['role', 'username', 'fullName', 'email', 'status', 'activeViolationCount', 'createdAt'],
        from: null,
        to: null,
        filters: {},
        sort: 'createdAt,desc',
        timezone: 'Asia/Ho_Chi_Minh',
      },
      items: [
        {
          role: 'TEACHER',
          username: 'demo.teacher',
          fullName: 'Demo Teacher',
          email: 'teacher@algolearner.demo',
          status: 'ACTIVE',
          activeViolationCount: 0,
          createdAt: '2026-12-01T08:00:00Z',
        },
        {
          role: 'STUDENT',
          username: 'demo.student',
          fullName: 'Demo Student',
          email: 'student@algolearner.demo',
          status: 'ACTIVE',
          activeViolationCount: 0,
          createdAt: '2026-12-02T09:30:00Z',
        },
      ],
      pagination: {
        page: 0,
        size: filters.size,
        totalElements: 2,
        totalPages: 1,
        isFirst: true,
        isLast: true,
      },
    },
    reportType,
    filters,
    new Date().toISOString(),
  );
}

export const reportsApi = {
  async getTeacherReport(
    filters: TeacherReportFilters,
    options?: ReportRequestOptions,
  ): Promise<ReportDataset> {
    if (isMockOrDemoActive(options?.demoMode)) {
      return buildDemoTeacherDataset(filters);
    }

    const response = await apiClient.get<ApiResponse<BackendTeacherAnalytics>>(
      `/classrooms/${encodeURIComponent(filters.classroomId)}/reports/analytics`,
      {
        params: {
          from: filters.fromDate,
          to: dateOnlyUtc7ToExclusiveEndDate(filters.toDate),
        },
        signal: options?.signal,
      },
    );
    return mapTeacherAnalyticsToDataset(
      response.data.data,
      filters,
      response.data.timestamp || new Date().toISOString(),
    );
  },

  async getAdminReport(
    filters: AdminReportFilters,
    options?: ReportRequestOptions,
  ): Promise<ReportDataset> {
    if (isMockOrDemoActive(options?.demoMode)) {
      return buildDemoAdminDataset(filters);
    }

    const reportType = resolveSystemReportType(filters.category);
    const response = await apiClient.get<ApiResponse<BackendSystemReportPreview>>(
      `/admin/reports/${encodeURIComponent(reportType.toLowerCase())}`,
      {
        params: {
          from: filters.fromDate,
          to: dateOnlyUtc7ToExclusiveEndDate(filters.toDate),
          page: filters.page,
          size: filters.size,
        },
        signal: options?.signal,
      },
    );
    return mapSystemPreviewToDataset(
      response.data.data,
      reportType,
      filters,
      response.data.timestamp || new Date().toISOString(),
    );
  },

  async exportTeacherReport(
    filters: TeacherReportFilters,
    format: ReportExportFormat,
    options?: ReportRequestOptions,
  ): Promise<ExportResult> {
    const fallbackName = buildFallbackExportFilename('teacher', filters.category, format, filters);
    if (isMockOrDemoActive(options?.demoMode)) {
      const mimeType = MIME_BY_FORMAT[format];
      const blob = new Blob(['Username,Completion\nminh.tran,100%\n'], { type: mimeType });
      triggerBrowserBlobDownload(blob, fallbackName);
      return { filename: fallbackName, mimeType, sizeBytes: blob.size };
    }

    const trimmedSearch = filters.search?.trim();
    const response = await apiClient
      .get<Blob>(`/classrooms/${encodeURIComponent(filters.classroomId)}/gradebook/export`, {
        params: {
          format,
          ...(trimmedSearch ? { search: trimmedSearch } : {}),
        },
        responseType: 'blob',
        signal: options?.signal,
      })
      .catch(normalizeBlobAxiosError);

    const filename = extractFilenameFromDisposition(
      response.headers['content-disposition'],
      fallbackName,
    );
    const mimeType = response.data.type || MIME_BY_FORMAT[format];
    const blob = new Blob([response.data], { type: mimeType });
    triggerBrowserBlobDownload(blob, filename);

    return {
      filename,
      mimeType,
      sizeBytes: blob.size,
    };
  },

  async exportAdminReport(
    filters: AdminReportFilters,
    format: ReportExportFormat,
    options?: ReportRequestOptions,
  ): Promise<ExportResult> {
    const reportType = resolveSystemReportType(filters.category);
    const fallbackName = `system-report-${reportType.toLowerCase()}.${format}`;
    if (isMockOrDemoActive(options?.demoMode)) {
      const mimeType = MIME_BY_FORMAT[format];
      const blob = new Blob(['role,username,status\nADMIN,demo.admin,ACTIVE\n'], { type: mimeType });
      triggerBrowserBlobDownload(blob, fallbackName);
      return { filename: fallbackName, mimeType, sizeBytes: blob.size };
    }

    const response = await apiClient
      .get<Blob>(`/admin/reports/${encodeURIComponent(reportType.toLowerCase())}/export`, {
        params: {
          format,
          from: filters.fromDate,
          to: dateOnlyUtc7ToExclusiveEndDate(filters.toDate),
        },
        responseType: 'blob',
        signal: options?.signal,
      })
      .catch(normalizeBlobAxiosError);

    const filename = extractFilenameFromDisposition(
      response.headers['content-disposition'],
      fallbackName,
    );
    const mimeType = response.data.type || MIME_BY_FORMAT[format];
    const blob = new Blob([response.data], { type: mimeType });
    triggerBrowserBlobDownload(blob, filename);

    return {
      filename,
      mimeType,
      sizeBytes: blob.size,
    };
  },
};
