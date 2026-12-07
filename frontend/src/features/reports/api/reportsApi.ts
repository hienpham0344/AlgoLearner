import axios from 'axios';
import { apiClient } from '@/services/apiClient';
import type { ApiErrorResponse, ApiResponse } from '@/types/api';
import type {
  AdminReportFilters,
  ExportResult,
  ReportDataset,
  ReportExportFormat,
  TeacherReportFilters,
} from '../types';
import {
  buildFallbackExportFilename,
  dateOnlyUtc7ToIsoUtcBoundary,
  extractFilenameFromDisposition,
} from '../utils/reportValidation';

/**
 * Backend Issue #32 Integration Boundary.
 *
 * NOTE: BE #32 is not yet implemented in the repository. All endpoint paths,
 * query parameter serialization, and binary export handling are isolated here
 * so UI components remain decoupled from backend contract changes.
 */

const MIME_BY_FORMAT: Record<ReportExportFormat, string> = {
  csv: 'text/csv;charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

export function classifyReportApiError(error: unknown): {
  status?: number;
  message: string;
} {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const data = error.response?.data as Partial<ApiErrorResponse> | undefined;

    if (status === 401) {
      return { status, message: 'Your session has expired. Please sign in again.' };
    }
    if (status === 403) {
      return { status, message: 'You do not have permission to access this report.' };
    }
    if (status === 404) {
      return {
        status,
        message: 'Reporting endpoint is not available yet (waiting for Backend #32).',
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

function triggerBrowserBlobDownload(blob: Blob, filename: string): void {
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

export const reportsApi = {
  async getTeacherReport(filters: TeacherReportFilters): Promise<ReportDataset> {
    const response = await apiClient.get<ApiResponse<ReportDataset>>(
      `/reports/classrooms/${encodeURIComponent(filters.classroomId)}`,
      {
        params: {
          category: filters.category,
          from: dateOnlyUtc7ToIsoUtcBoundary(filters.fromDate, 'start'),
          to: dateOnlyUtc7ToIsoUtcBoundary(filters.toDate, 'end'),
          page: filters.page,
          size: filters.size,
        },
      },
    );
    return response.data.data;
  },

  async getAdminReport(filters: AdminReportFilters): Promise<ReportDataset> {
    const response = await apiClient.get<ApiResponse<ReportDataset>>('/reports/admin', {
      params: {
        category: filters.category,
        from: dateOnlyUtc7ToIsoUtcBoundary(filters.fromDate, 'start'),
        to: dateOnlyUtc7ToIsoUtcBoundary(filters.toDate, 'end'),
        page: filters.page,
        size: filters.size,
      },
    });
    return response.data.data;
  },

  async exportTeacherReport(
    filters: TeacherReportFilters,
    format: ReportExportFormat,
  ): Promise<ExportResult> {
    const response = await apiClient.get<Blob>(
      `/reports/classrooms/${encodeURIComponent(filters.classroomId)}/export`,
      {
        params: {
          category: filters.category,
          format,
          from: dateOnlyUtc7ToIsoUtcBoundary(filters.fromDate, 'start'),
          to: dateOnlyUtc7ToIsoUtcBoundary(filters.toDate, 'end'),
        },
        responseType: 'blob',
      },
    );

    const fallbackName = buildFallbackExportFilename('teacher', filters.category, format, filters);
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
  ): Promise<ExportResult> {
    const response = await apiClient.get<Blob>('/reports/admin/export', {
      params: {
        category: filters.category,
        format,
        from: dateOnlyUtc7ToIsoUtcBoundary(filters.fromDate, 'start'),
        to: dateOnlyUtc7ToIsoUtcBoundary(filters.toDate, 'end'),
      },
      responseType: 'blob',
    });

    const fallbackName = buildFallbackExportFilename('admin', filters.category, format, filters);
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
