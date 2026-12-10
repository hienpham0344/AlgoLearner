import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, BarChart3 } from 'lucide-react';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import { useAuth } from '@/hooks/useAuth';
import { classifyReportApiError, reportsApi } from '../api/reportsApi';
import { reportsKeys } from '../api/reportsKeys';
import { ExportActions } from '../components/ExportActions';
import { ReportBarChart } from '../components/ReportBarChart';
import { ReportDataTable } from '../components/ReportDataTable';
import { ReportFiltersBar, type ReportCategoryOption } from '../components/ReportFiltersBar';
import { ReportSummaryCards } from '../components/ReportSummaryCards';
import type { ExportResult, ReportExportFormat, TeacherReportCategory, TeacherReportFilters } from '../types';
import {
  createDefaultTeacherFilters,
  formatUtcTimestampToUtc7,
  validateReportDateRange,
} from '../utils/reportValidation';

const TEACHER_CATEGORIES: Array<ReportCategoryOption<TeacherReportCategory>> = [
  { value: 'CLASSROOM_OVERVIEW', label: 'Classroom Overview' },
  { value: 'ASSIGNMENT_COMPLETION', label: 'Assignment Completion' },
  { value: 'QUIZ_PERFORMANCE', label: 'Quiz Performance' },
  { value: 'CODING_PRACTICE', label: 'Coding Practice' },
];

export const TeacherReportsPage: React.FC = () => {
  const { id: classroomId = '' } = useParams<{ id: string }>();
  const { user } = useAuth();
  const isDemoMode = useIsDemoMode();
  const userId = user?.id ?? 'anonymous';

  const [draftFilters, setDraftFilters] = useState<TeacherReportFilters>(() =>
    createDefaultTeacherFilters(classroomId),
  );
  const [appliedFilters, setAppliedFilters] = useState<TeacherReportFilters>(() =>
    createDefaultTeacherFilters(classroomId),
  );

  useEffect(() => {
    setDraftFilters((prev) => (prev.classroomId === classroomId ? prev : { ...prev, classroomId, page: 0 }));
    setAppliedFilters((prev) => (prev.classroomId === classroomId ? prev : { ...prev, classroomId, page: 0 }));
  }, [classroomId]);

  const [isExporting, setIsExporting] = useState<ReportExportFormat | null>(null);
  const [lastExport, setLastExport] = useState<ExportResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const isRangeValid = validateReportDateRange(appliedFilters).valid;

  const reportQuery = useQuery({
    queryKey: reportsKeys.teacherReport(userId, appliedFilters),
    queryFn: ({ signal }) =>
      reportsApi.getTeacherReport(appliedFilters, { demoMode: isDemoMode, signal }),
    enabled: Boolean(classroomId) && isRangeValid,
    retry: false,
  });

  const handleApply = () => {
    setExportError(null);
    setLastExport(null);
    setAppliedFilters({ ...draftFilters, classroomId, page: 0 });
  };

  const handleReset = () => {
    const defaults = createDefaultTeacherFilters(classroomId);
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
      const result = await reportsApi.exportTeacherReport(appliedFilters, format, {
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
    <main className="mx-auto max-w-7xl min-w-0 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            to={`/teacher/classrooms/${classroomId}`}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 hover:text-neutral-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Classroom</span>
          </Link>
          <div className="flex items-center gap-2.5">
            <BarChart3 className="h-5 w-5 text-[#b8381d]" aria-hidden="true" />
            <h1 className="text-xl font-semibold tracking-tight text-neutral-900">
              Classroom Reports &amp; Export
            </h1>
          </div>
          <p className="mt-1 text-xs text-neutral-600">
            All dates are evaluated in UTC+7. Data reflects authorized classroom records.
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

      <ReportFiltersBar
        category={draftFilters.category}
        categories={TEACHER_CATEGORIES}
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
          Loading classroom report...
        </div>
      )}

      {apiError && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-medium">Unable to load classroom report</p>
            <p className="text-xs text-red-800">{apiError.message}</p>
          </div>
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
    </main>
  );
};
