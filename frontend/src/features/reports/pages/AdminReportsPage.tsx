import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Info, RotateCcw, ShieldCheck } from 'lucide-react';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { useAuth } from '@/hooks/useAuth';
import { classifyReportApiError, reportsApi } from '../api/reportsApi';
import { reportsKeys } from '../api/reportsKeys';
import { ExportActions } from '../components/ExportActions';
import { ReportBarChart } from '../components/ReportBarChart';
import { ReportDataTable } from '../components/ReportDataTable';
import { ReportFiltersBar, type ReportCategoryOption } from '../components/ReportFiltersBar';
import { ReportSummaryCards } from '../components/ReportSummaryCards';
import type { AdminReportCategory, AdminReportFilters, ExportResult, ReportExportFormat } from '../types';
import {
  createDefaultAdminFilters,
  formatUtcTimestampToUtc7,
  validateReportDateRange,
} from '../utils/reportValidation';

const ADMIN_APPROVED_CATEGORIES: Array<ReportCategoryOption<AdminReportCategory>> = [
  { value: 'PLATFORM_ACTIVITY', label: 'Platform Activity' },
  { value: 'CLASSROOM_ENGAGEMENT', label: 'Classroom Engagement' },
];

export const AdminReportsPage: React.FC = () => {
  const { user } = useAuth();
  const userId = user?.id ?? 'anonymous';

  const [draftFilters, setDraftFilters] = useState<AdminReportFilters>(() =>
    createDefaultAdminFilters(),
  );
  const [appliedFilters, setAppliedFilters] = useState<AdminReportFilters>(() =>
    createDefaultAdminFilters(),
  );

  const [isExporting, setIsExporting] = useState<ReportExportFormat | null>(null);
  const [lastExport, setLastExport] = useState<ExportResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const isRangeValid = validateReportDateRange(appliedFilters).valid;

  const reportQuery = useQuery({
    queryKey: reportsKeys.adminReport(userId, appliedFilters),
    queryFn: () => reportsApi.getAdminReport(appliedFilters),
    enabled: isRangeValid,
    retry: false,
  });

  const handleApply = () => {
    setExportError(null);
    setLastExport(null);
    setAppliedFilters({ ...draftFilters, page: 0 });
  };

  const handleReset = () => {
    const defaults = createDefaultAdminFilters();
    setDraftFilters(defaults);
    setAppliedFilters(defaults);
    setExportError(null);
    setLastExport(null);
  };

  const handlePageChange = (nextPage: number) => {
    setAppliedFilters((prev) => ({ ...prev, page: Math.max(0, nextPage) }));
  };

  const handleExport = async (format: ReportExportFormat) => {
    setIsExporting(format);
    setExportError(null);
    setLastExport(null);
    try {
      const result = await reportsApi.exportAdminReport(appliedFilters, format);
      setLastExport(result);
    } catch (error) {
      setExportError(classifyReportApiError(error).message);
    } finally {
      setIsExporting(null);
    }
  };

  const apiError = reportQuery.isError ? classifyReportApiError(reportQuery.error) : null;

  return (
    <WorkspaceLayout role="ADMIN">
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#d64527]" aria-hidden="true" />
            <h1 className="text-xl font-semibold tracking-tight text-neutral-900">
              System Reports &amp; Export
            </h1>
          </div>
          <p className="mt-1 text-xs text-neutral-500">
            Approved administrator system reports (UC-RPT-20). Dates are evaluated in UTC+7.
          </p>
        </div>

        <ExportActions
          disabled={!isRangeValid || reportQuery.isPending || reportQuery.isError}
          isExporting={isExporting}
          lastExport={lastExport}
          exportError={exportError}
          onExport={handleExport}
        />
      </div>

      <div
        role="note"
        className="flex items-start gap-2.5 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs text-neutral-700"
      >
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500" aria-hidden="true" />
        <span>
          Only approved system report categories are shown. Additional catalog categories pending
          specification (`needs-decision`) are intentionally omitted.
        </span>
      </div>

      <ReportFiltersBar
        category={draftFilters.category}
        categories={ADMIN_APPROVED_CATEGORIES}
        fromDate={draftFilters.fromDate}
        toDate={draftFilters.toDate}
        onCategoryChange={(category) => setDraftFilters((prev) => ({ ...prev, category }))}
        onFromDateChange={(fromDate) => setDraftFilters((prev) => ({ ...prev, fromDate }))}
        onToDateChange={(toDate) => setDraftFilters((prev) => ({ ...prev, toDate }))}
        onApply={handleApply}
        onReset={handleReset}
        isFetching={reportQuery.isFetching}
      />

      {reportQuery.isPending && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-600"
        >
          Loading system report...
        </div>
      )}

      {apiError && (
        <div
          role="alert"
          className="flex flex-col items-center justify-center gap-3 rounded-xl border border-neutral-200 bg-white p-8 text-center"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-red-600">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{apiError.message}</span>
          </div>
          <button
            type="button"
            onClick={() => reportQuery.refetch()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {reportQuery.isSuccess && reportQuery.data && (
        <div className="space-y-5">
          <div className="flex items-center justify-between text-xs text-neutral-500">
            <span className="font-medium text-neutral-700">{reportQuery.data.title}</span>
            <span>Generated: {formatUtcTimestampToUtc7(reportQuery.data.generatedAtUtc)} (UTC+7)</span>
          </div>

          <ReportSummaryCards metrics={reportQuery.data.summary} />

          <ReportBarChart
            title={reportQuery.data.chartTitle}
            points={reportQuery.data.chartPoints}
          />

          <ReportDataTable
            columns={reportQuery.data.columns}
            rows={reportQuery.data.rows}
            page={reportQuery.data.page}
            totalPages={reportQuery.data.totalPages}
            totalElements={reportQuery.data.totalElements}
            onPageChange={handlePageChange}
          />
        </div>
      )}
      </div>
    </WorkspaceLayout>
  );
};
