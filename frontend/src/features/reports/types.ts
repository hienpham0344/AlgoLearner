export type ReportRoleScope = 'TEACHER' | 'ADMIN';

export type ReportExportFormat = 'csv' | 'xlsx';

export type TeacherReportCategory =
  | 'CLASSROOM_OVERVIEW'
  | 'ASSIGNMENT_COMPLETION'
  | 'QUIZ_PERFORMANCE'
  | 'CODING_PRACTICE';

export type SystemReportType = 'USERS' | 'CLASSROOMS' | 'CONTENT' | 'JUDGE';

export type AdminReportCategory =
  | SystemReportType
  | 'PLATFORM_ACTIVITY'
  | 'CLASSROOM_ENGAGEMENT';

export interface ReportDateRange {
  /** Date-only string in YYYY-MM-DD (interpreted in UTC+7, inclusive) */
  fromDate: string;
  /** Date-only string in YYYY-MM-DD (interpreted in UTC+7, inclusive in UI) */
  toDate: string;
}

export interface TeacherReportFilters extends ReportDateRange {
  classroomId: string;
  category: TeacherReportCategory;
  search?: string;
  page: number;
  size: number;
}

export interface AdminReportFilters extends ReportDateRange {
  category: AdminReportCategory;
  search?: string;
  page: number;
  size: number;
}

export interface ReportSummaryMetric {
  key: string;
  label: string;
  value: string | number;
  unit?: string;
}

export interface ReportChartPoint {
  label: string;
  value: number;
  secondaryValue?: number;
}

export interface ReportTableColumn {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
}

export interface ReportTableRow {
  id: string;
  cells: Record<string, string | number | boolean | null>;
}

export interface ReportDataset {
  title: string;
  generatedAtUtc: string;
  timezone: 'UTC+7';
  summary: ReportSummaryMetric[];
  chartTitle: string;
  chartPoints: ReportChartPoint[];
  columns: ReportTableColumn[];
  rows: ReportTableRow[];
  totalElements: number;
  totalPages: number;
  page: number;
  size: number;
}

export interface ExportResult {
  filename: string;
  mimeType: string;
  sizeBytes: number;
}

export interface ReportValidationResult {
  valid: boolean;
  errors: {
    fromDate?: string;
    toDate?: string;
    range?: string;
  };
}
