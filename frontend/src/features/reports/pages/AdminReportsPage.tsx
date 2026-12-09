import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Info, RotateCcw, ShieldCheck } from 'lucide-react';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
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
  { value: 'USERS', label: 'Users & Accounts' },
  { value: 'CLASSROOMS', label: 'Classrooms' },
  { value: 'CONTENT', label: 'Learning Content' },
  { value: 'JUDGE', label: 'Judge & Submissions' },
];

export const AdminReportsPage: React.FC = () => {
  const { user } = useAuth();
  const isDemoMode = useIsDemoMode();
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
    queryFn: ({ signal }) =>
      reportsApi.getAdminReport(appliedFilters, { demoMode: isDemoMode, signal }),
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
      const result = await reportsApi.exportAdminReport(appliedFilters, format, {
        demoMode: isDemoMode,
      });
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
      <div className="mx-auto max-w-7xl min-w-0 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 text-[#b8381d]" aria-hidden="true" />
              <h1 className="text-xl font-semibold tracking-tight text-neutral-900">
                System Reports &amp; Export
              </h1>
            </div>
            <p className="mt-1 text-xs text-neutral-600">
              Platform-wide reporting across Users, Classrooms, Content, and Judge activity (UTC+7).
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
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-neutral-600" aria-hidden="true" />
          <span>
            Date filters apply inclusive UTC+7 day boundaries (`[from, to+1d)`). CSV and Excel exports
            capture a consistent snapshot bounded to 10,000 rows and 32 MiB per file.
          </span>
        </div>

        <ReportFiltersBar
          category={draftFilters.category}
          categories={ADMIN_APPROVED_CATEGORIES}
          fromDate={draftFilters.fromDate}
          toDate={draftFilters.toDate}
          searchQuery={draftFilters.search ?? ''}
          onCategoryChange={(category) => setDraftFilters((prev) => ({ ...prev, category }))}
          onFromDateChange={(fromDate) => setDraftFilters((prev) => ({ ...prev, fromDate }))}
          onToDateChange={(toDate) => setDraftFilters((prev) => ({ ...prev, toDate }))}
          onSearchQueryChange={(search) => setDraftFilters((prev) => ({ ...prev, search }))}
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
            <div className="flex items-center gap-2 text-sm font-medium text-red-700">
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
          <div className="min-w-0 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
              <span className="font-medium text-neutral-800">{reportQuery.data.title}</span>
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
