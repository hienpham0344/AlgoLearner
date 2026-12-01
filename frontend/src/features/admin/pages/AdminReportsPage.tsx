import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  Layers,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Table2,
  Users,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import type { ApiErrorResponse } from '@/types/api';
import {
  adminReportKeys,
  adminReportsApi,
  buildLiveReportTemplates,
  type AdminDashboardInterval,
  type AdminDashboardReportParams,
} from '../api/adminReportsApi';
import {
  AdminPageHeader,
  AdminPrototypeBanner,
  AdminStatusPill,
} from '../components/AdminEditorialPrimitives';
import { useAdminMockStore } from '../store/adminMockStore';
import type {
  AdminExportFormat,
  AdminExportHistoryItem,
  AdminReportRow,
  AdminReportTemplate,
  AdminReportTemplateKey,
} from '../types/admin';
import {
  exportAdminDataset,
  formatUtcToVn,
  formatVnDateOnly,
  vnDateToUtcRange,
} from '../utils/adminFormatters';
import '../styles/admin-editorial.css';
import '../../dashboard/styles/role-dashboard.css';

type PreviewMode = 'chart' | 'table';

interface ExportFeedback {
  filename: string;
  format: AdminExportFormat;
  rowCount: number;
  templateTitle: string;
  isLiveMode: boolean;
}

const TEMPLATE_META: Record<
  AdminReportTemplateKey,
  {
    Icon: typeof Users;
    secondaryLabel: string;
  }
> = {
  USERS: { Icon: Users, secondaryLabel: 'teachers / registrations' },
  CLASSROOMS: { Icon: BookOpen, secondaryLabel: 'new students' },
  CONTENT: { Icon: Layers, secondaryLabel: 'new problems' },
  JUDGE: { Icon: Cpu, secondaryLabel: 'new students' },
};

const DEMO_TEMPLATE_SECONDARY_LABEL: Record<AdminReportTemplateKey, string> = {
  USERS: 'new registrations',
  CLASSROOMS: 'active learners',
  CONTENT: 'published items',
  JUDGE: 'accepted verdicts',
};

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)?$/;
const MAX_DASHBOARD_RANGE_MS = 366 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function getReportErrorMessage(error: unknown, fallback: string): string {
  if (isAxiosError<ApiErrorResponse>(error)) {
    return error.response?.data?.message || error.message || fallback;
  }
  return error instanceof Error ? error.message : fallback;
}

function formatCellValue(value: AdminReportRow[string]): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return value.toLocaleString('en-US');
  if (ISO_DATE_PATTERN.test(value) && value.includes('T')) return formatUtcToVn(value);
  return value;
}

function isNumericCell(value: AdminReportRow[string]): boolean {
  if (typeof value === 'number') return true;
  if (typeof value === 'string') return /^\d+(?:,\d{3})*(?:\.\d+)?%?$/.test(value.trim());
  return false;
}

function buildExportFilename(
  templateKey: AdminReportTemplateKey,
  fromDate: string,
  toDate: string,
): string {
  const keySlug = templateKey.toLowerCase();
  if (fromDate && toDate) return `algolearner-${keySlug}-${fromDate}_to_${toDate}`;
  if (fromDate) return `algolearner-${keySlug}-from-${fromDate}`;
  if (toDate) return `algolearner-${keySlug}-until-${toDate}`;
  const todayVn = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return `algolearner-${keySlug}-report-${todayVn}`;
}

function rowMatchesDateRange(
  row: AdminReportRow,
  fromUtc: string | null,
  toUtc: string | null,
): boolean {
  if (!fromUtc && !toUtc) return true;
  const dateEntry = Object.entries(row).find(
    ([key, val]) =>
      typeof val === 'string' &&
      /(?:date|at)$/i.test(key) &&
      ISO_DATE_PATTERN.test(val),
  );
  if (!dateEntry || typeof dateEntry[1] !== 'string') return true;
  const normalized = dateEntry[1].includes('T') ? dateEntry[1] : `${dateEntry[1]}T00:00:00+07:00`;
  const ms = Date.parse(normalized);
  if (Number.isNaN(ms)) return true;
  if (fromUtc && ms < Date.parse(fromUtc)) return false;
  if (toUtc && ms > Date.parse(toUtc)) return false;
  return true;
}

function pickDashboardInterval(spanMs: number): AdminDashboardInterval {
  const days = spanMs / DAY_MS;
  if (days <= 14) return 'day';
  if (days <= 120) return 'week';
  return 'month';
}

export function AdminReportsPage() {
  const isDemoMode = useIsDemoMode();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const {
    reportTemplates: demoReportTemplates,
    exportHistory: demoExportHistory,
    recordReportExport,
  } = useAdminMockStore();

  const [selectedKey, setSelectedKey] = useState<AdminReportTemplateKey>('USERS');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [scopeFilter, setScopeFilter] = useState('ALL');
  const [format, setFormat] = useState<AdminExportFormat>('csv');
  const [previewMode, setPreviewMode] = useState<PreviewMode>('chart');
  const [activeBarIndex, setActiveBarIndex] = useState<number | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [liveExportHistory, setLiveExportHistory] = useState<AdminExportHistoryItem[]>([]);
  const [exportFeedback, setExportFeedback] = useState<ExportFeedback | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const dateRangeValidation = useMemo(() => {
    if (fromDate && toDate && fromDate > toDate) {
      return {
        error: 'Start date must be on or before end date (UTC+7).',
        fromUtc: null,
        toUtc: null,
      };
    }
    const { fromUtc, toUtc } = vnDateToUtcRange(fromDate || null, toDate || null);
    if (!isDemoMode && fromUtc && toUtc) {
      const spanMs = Date.parse(toUtc) - Date.parse(fromUtc);
      if (spanMs > MAX_DASHBOARD_RANGE_MS) {
        return {
          error: 'Live dashboard chart window cannot exceed 366 days. Select a narrower date range.',
          fromUtc,
          toUtc,
        };
      }
    }
    return { error: null, fromUtc, toUtc };
  }, [fromDate, toDate, isDemoMode]);

  const liveDashboardParams = useMemo<AdminDashboardReportParams>(() => {
    const { fromUtc, toUtc } = dateRangeValidation;
    if (fromUtc && toUtc) {
      const spanMs = Math.max(DAY_MS, Date.parse(toUtc) - Date.parse(fromUtc));
      return {
        from: fromUtc,
        to: toUtc,
        interval: pickDashboardInterval(spanMs),
      };
    }
    if (fromUtc) {
      const nowMs = Date.now();
      const fromMs = Date.parse(fromUtc);
      if (Number.isFinite(fromMs) && fromMs < nowMs && nowMs - fromMs <= MAX_DASHBOARD_RANGE_MS) {
        return {
          from: fromUtc,
          interval: pickDashboardInterval(nowMs - fromMs),
        };
      }
      if (Number.isFinite(fromMs)) {
        return {
          from: fromUtc,
          to: new Date(fromMs + 30 * DAY_MS).toISOString(),
          interval: 'week',
        };
      }
    }
    if (toUtc) {
      return {
        to: toUtc,
        interval: 'week',
      };
    }
    return { interval: 'week' };
  }, [dateRangeValidation]);

  const liveDashboardQuery = useQuery({
    queryKey: adminReportKeys.dashboard(liveDashboardParams),
    queryFn: ({ signal }) => adminReportsApi.getAdminDashboard(liveDashboardParams, signal),
    enabled: !isDemoMode && user?.role === 'ADMIN' && !dateRangeValidation.error,
    placeholderData: keepPreviousData,
  });

  const liveDatasetQuery = useQuery({
    queryKey: adminReportKeys.dataset(selectedKey),
    queryFn: ({ signal }) =>
      adminReportsApi.fetchTemplateDataset(selectedKey, liveDashboardQuery.data, signal),
    enabled: !isDemoMode && user?.role === 'ADMIN' && selectedKey !== 'JUDGE',
    staleTime: 60_000,
  });

  const reportTemplates = useMemo<AdminReportTemplate[]>(() => {
    if (isDemoMode) return demoReportTemplates;
    if (!liveDashboardQuery.data) return [];

    const liveRowsByTemplate: Partial<Record<AdminReportTemplateKey, AdminReportRow[]>> = {};
    if (selectedKey !== 'JUDGE' && liveDatasetQuery.data) {
      liveRowsByTemplate[selectedKey] = liveDatasetQuery.data.rows;
    }

    return buildLiveReportTemplates(liveDashboardQuery.data, liveRowsByTemplate);
  }, [isDemoMode, demoReportTemplates, liveDashboardQuery.data, selectedKey, liveDatasetQuery.data]);

  const exportHistory = isDemoMode ? demoExportHistory : liveExportHistory;

  const selectedTemplate: AdminReportTemplate | undefined = useMemo(
    () => reportTemplates.find((tpl) => tpl.key === selectedKey) ?? reportTemplates[0],
    [reportTemplates, selectedKey],
  );

  const primaryColumn = selectedTemplate?.columns[0];

  const scopeOptions = useMemo(() => {
    if (!selectedTemplate || !primaryColumn) return [];
    const seen = new Set<string>();
    const options: string[] = [];
    for (const row of selectedTemplate.rows) {
      const raw = row[primaryColumn.key];
      if (raw !== null && raw !== undefined) {
        const text = String(raw);
        if (!seen.has(text)) {
          seen.add(text);
          options.push(text);
        }
      }
    }
    return options;
  }, [selectedTemplate, primaryColumn]);

  const filteredRows = useMemo(() => {
    if (!selectedTemplate) return [];
    return selectedTemplate.rows.filter((row) => {
      if (scopeFilter !== 'ALL' && primaryColumn) {
        if (String(row[primaryColumn.key] ?? '') !== scopeFilter) return false;
      }
      return rowMatchesDateRange(row, dateRangeValidation.fromUtc, dateRangeValidation.toUtc);
    });
  }, [selectedTemplate, scopeFilter, primaryColumn, dateRangeValidation.fromUtc, dateRangeValidation.toUtc]);

  const filteredSeries = useMemo(() => {
    if (!selectedTemplate) return [];
    if (!isDemoMode) {
      // Backend /admin/dashboard already filters UTC+7 buckets to [from, to)
      return selectedTemplate.series;
    }
    const { fromUtc, toUtc } = dateRangeValidation;
    if (!fromUtc && !toUtc) return selectedTemplate.series;
    return selectedTemplate.series.filter((point) => {
      if (!point.date) return true;
      const ms = Date.parse(point.date);
      if (Number.isNaN(ms)) return true;
      if (fromUtc && ms < Date.parse(fromUtc)) return false;
      if (toUtc && ms > Date.parse(toUtc)) return false;
      return true;
    });
  }, [selectedTemplate, isDemoMode, dateRangeValidation]);

  const maxSeriesValue = useMemo(() => {
    if (!filteredSeries.length) return 1;
    return Math.max(1, ...filteredSeries.map((pt) => pt.value));
  }, [filteredSeries]);

  const activePoint =
    activeBarIndex !== null && activeBarIndex >= 0 && activeBarIndex < filteredSeries.length
      ? filteredSeries[activeBarIndex]
      : null;

  const handleSelectTemplate = (key: AdminReportTemplateKey) => {
    setSelectedKey(key);
    setScopeFilter('ALL');
    setActiveBarIndex(null);
    setExportError(null);
  };

  const handleGenerateExport = async () => {
    if (!selectedTemplate) return;
    if (dateRangeValidation.error) {
      setExportError(dateRangeValidation.error);
      return;
    }

    const baseFilename = buildExportFilename(selectedTemplate.key, fromDate, toDate);
    const scopeSummary =
      scopeFilter === 'ALL'
        ? `Scope: All ${primaryColumn ? primaryColumn.label.toLowerCase() + 's' : 'records'}`
        : `${primaryColumn?.label ?? 'Scope'}: ${scopeFilter}`;
    const rangeSummary =
      fromDate || toDate
        ? `Window (UTC+7): ${fromDate || 'Start'} → ${toDate || 'Latest'}`
        : 'Window (UTC+7): Trailing 30 days';
    const filtersSummary = `${scopeSummary} · ${rangeSummary} · Secrets stripped`;

    if (isDemoMode) {
      const exportResult = exportAdminDataset({
        format,
        filename: baseFilename,
        sheetName: selectedTemplate.title,
        headers: selectedTemplate.columns,
        rows: filteredRows,
      });

      const mutation = recordReportExport({
        templateKey: selectedTemplate.key,
        format,
        filename: exportResult.filename,
        rowCount: exportResult.rowCount,
        fromDate: fromDate || null,
        toDate: toDate || null,
        filtersSummary,
      });

      if (!mutation.ok) {
        setExportError(mutation.error);
        setExportFeedback(null);
        return;
      }

      setExportError(null);
      setExportFeedback({
        filename: exportResult.filename,
        format,
        rowCount: exportResult.rowCount,
        templateTitle: selectedTemplate.title,
        isLiveMode: false,
      });
      return;
    }

    setIsExporting(true);
    setExportError(null);

    try {
      const liveDataset = await adminReportsApi.fetchTemplateDataset(
        selectedTemplate.key,
        liveDashboardQuery.data,
      );
      if (selectedTemplate.key !== 'JUDGE') {
        queryClient.setQueryData(adminReportKeys.dataset(selectedTemplate.key), liveDataset);
      }

      const col0 = liveDataset.columns[0];
      const exportRows = liveDataset.rows.filter((row) => {
        if (scopeFilter !== 'ALL' && col0) {
          if (String(row[col0.key] ?? '') !== scopeFilter) return false;
        }
        return rowMatchesDateRange(row, dateRangeValidation.fromUtc, dateRangeValidation.toUtc);
      });

      if (exportRows.length === 0) {
        setExportError('No live records match the active scope and UTC+7 date range to export.');
        setExportFeedback(null);
        return;
      }

      const exportResult = exportAdminDataset({
        format,
        filename: baseFilename,
        sheetName: selectedTemplate.title,
        headers: liveDataset.columns,
        rows: exportRows,
      });

      const nowIso = new Date().toISOString();
      const historyEntry: AdminExportHistoryItem = {
        id: `live-export-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        templateKey: selectedTemplate.key,
        templateTitle: selectedTemplate.title,
        format,
        filename: exportResult.filename,
        rowCount: exportResult.rowCount,
        fromDate: fromDate || null,
        toDate: toDate || null,
        exportedBy: user?.username ?? 'admin',
        exportedAt: nowIso,
        filtersSummary,
      };

      setLiveExportHistory((prev) => [historyEntry, ...prev]);
      setExportFeedback({
        filename: exportResult.filename,
        format,
        rowCount: exportResult.rowCount,
        templateTitle: selectedTemplate.title,
        isLiveMode: true,
      });
    } catch (error) {
      setExportError(
        getReportErrorMessage(
          error,
          `Failed to fetch live ${selectedTemplate.title} dataset for export.`,
        ),
      );
      setExportFeedback(null);
    } finally {
      setIsExporting(false);
    }
  };

  const seriesDateSpan = useMemo(() => {
    if (!filteredSeries.length) return 'No period matched';
    const first = filteredSeries[0]?.date;
    const last = filteredSeries[filteredSeries.length - 1]?.date;
    if (first && last) return `${formatVnDateOnly(first)} – ${formatVnDateOnly(last)}`;
    return `${filteredSeries[0].label} – ${filteredSeries[filteredSeries.length - 1].label}`;
  }, [filteredSeries]);

  const templateKey = selectedTemplate?.key ?? 'USERS';
  const secondarySeriesLabel = isDemoMode
    ? DEMO_TEMPLATE_SECONDARY_LABEL[templateKey]
    : TEMPLATE_META[templateKey].secondaryLabel;

  const isLiveDashboardLoading = !isDemoMode && liveDashboardQuery.isLoading;
  const isLiveDashboardError =
    !isDemoMode && liveDashboardQuery.isError && !dateRangeValidation.error;
  const isLiveDatasetLoading =
    !isDemoMode && selectedKey !== 'JUDGE' && liveDatasetQuery.isLoading;
  const isLiveDatasetError =
    !isDemoMode && selectedKey !== 'JUDGE' && liveDatasetQuery.isError;

  const isExportButtonDisabled =
    isExporting ||
    Boolean(dateRangeValidation.error) ||
    (!selectedTemplate) ||
    (isDemoMode && filteredRows.length === 0);

  return (
    <WorkspaceLayout role="ADMIN">
      <div className="admin-page">
        {isDemoMode && <AdminPrototypeBanner />}

        <AdminPageHeader
          eyebrow="Admin · FR-ADM-008 & FR-RPT-002"
          title="Reports & Export"
          subtitle="Generate system-level CSV and Excel datasets for administrative oversight. All timestamps display in UTC+7 (Asia/Ho_Chi_Minh), and Password, OTP, Token, and credential secrets are strictly excluded per FR-ADM-008."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {!isDemoMode && (
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  disabled={liveDashboardQuery.isFetching || Boolean(dateRangeValidation.error)}
                  onClick={() => {
                    void liveDashboardQuery.refetch();
                    if (selectedKey !== 'JUDGE') {
                      void liveDatasetQuery.refetch();
                    }
                  }}
                >
                  <RefreshCw
                    size={14}
                    aria-hidden="true"
                    className={liveDashboardQuery.isFetching ? 'animate-spin' : undefined}
                  />
                  <span>Refresh Live Data</span>
                </button>
              )}
              <Link
                to="/admin/security-audit?category=REPORT"
                className="admin-btn admin-btn-secondary"
              >
                <span>Report Audit Trail</span>
                <ExternalLink size={14} aria-hidden="true" />
              </Link>
            </div>
          }
        />

        {/* Live Loading / Error State for Dashboard Telemetry */}
        {isLiveDashboardLoading && (
          <section aria-label="Loading live report templates" role="status" className="space-y-4">
            <span className="sr-only">Loading live administrative report metrics…</span>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="admin-card space-y-3 p-4">
                  <div className="h-8 w-8 rounded-[8px] bg-[#efefec]" />
                  <div className="h-4 w-36 rounded bg-[#e7e7e5]" />
                  <div className="h-3 w-44 rounded bg-[#efefec]" />
                  <div className="h-6 w-20 rounded bg-[#e7e7e5]" />
                </div>
              ))}
            </div>
          </section>
        )}

        {isLiveDashboardError && (
          <div
            role="alert"
            className="admin-card flex flex-col items-start gap-3 border-[#eed2d8] bg-[#fae9ec] p-5 text-[#8c2635]"
          >
            <div className="flex items-center gap-2 text-[14px] font-bold">
              <AlertCircle size={16} aria-hidden="true" />
              <span>Failed to load live system report metrics</span>
            </div>
            <p className="m-0 text-[12.5px] leading-relaxed">
              {getReportErrorMessage(
                liveDashboardQuery.error,
                'Unable to reach /api/v1/admin/dashboard.',
              )}
            </p>
            <button
              type="button"
              className="admin-btn admin-btn-secondary"
              onClick={() => {
                void liveDashboardQuery.refetch();
              }}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* 1. Four Selectable Report Template Cards */}
        {reportTemplates.length > 0 && (
          <section aria-labelledby="report-templates-heading">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 id="report-templates-heading" className="admin-eyebrow">
                01 / SELECT REPORT TEMPLATE
              </h2>
              <span className="text-[11px] font-medium text-[#60646a]">
                {reportTemplates.length} system datasets available
                {!isDemoMode && liveDashboardQuery.data
                  ? ` · Synced ${formatUtcToVn(liveDashboardQuery.data.generatedAt)} UTC+7`
                  : ''}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {reportTemplates.map((template) => {
                const isSelected = selectedTemplate?.key === template.key;
                const { Icon } = TEMPLATE_META[template.key];
                return (
                  <button
                    key={template.key}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleSelectTemplate(template.key)}
                    className={[
                      'flex min-w-0 flex-col justify-between gap-3 rounded-[12px] border p-4 text-left transition-colors',
                      isSelected
                        ? 'border-[#315641] bg-[#f4f8f1] shadow-[0_0_0_1px_rgba(49,86,65,0.16)]'
                        : 'border-[#e7e7e5] bg-white hover:bg-[#efefec]',
                    ].join(' ')}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={[
                          'inline-flex h-8 w-8 flex-none items-center justify-center rounded-[8px] border',
                          isSelected
                            ? 'border-[#c8dcc0] bg-[#eaf0e5] text-[#315641]'
                            : 'border-[#e7e7e5] bg-[#f6f6f4] text-[#60646a]',
                        ].join(' ')}
                        aria-hidden="true"
                      >
                        <Icon size={16} />
                      </span>
                      {isSelected ? (
                        <AdminStatusPill tone="sage" dot>
                          Selected
                        </AdminStatusPill>
                      ) : (
                        <AdminStatusPill tone="neutral" mono>
                          {template.key}
                        </AdminStatusPill>
                      )}
                    </div>

                    <div className="min-w-0">
                      <p className="m-0 text-[14px] font-bold tracking-[-0.015em] text-[#222427]">
                        {template.title}
                      </p>
                      <p className="mt-0.5 text-[12px] leading-snug text-[#60646a]">
                        {template.subtitle}
                      </p>
                    </div>

                    <div className="border-t border-[#e7e7e5] pt-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[22px] font-bold leading-none tracking-[-0.03em] tabular-nums text-[#222427]">
                          {template.metricValue}
                        </span>
                        <span className="text-[11px] font-medium text-[#60646a]">
                          {template.metricLabel}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[10.5px] font-semibold text-[#315641]">
                        {template.deltaLabel}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 2. Export Builder Bar */}
        {selectedTemplate && (
          <section aria-labelledby="export-builder-heading" className="admin-card">
            <div className="admin-card-header items-center">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="export-builder-heading" className="admin-card-title">
                  Export Builder
                </h2>
                <AdminStatusPill tone="sage" mono>
                  {selectedTemplate.key}
                </AdminStatusPill>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#d6e2d1] bg-[#eaf0e5] px-2.5 py-1 text-[11px] font-semibold text-[#315641]">
                <ShieldCheck size={13} aria-hidden="true" />
                <span>FR-ADM-008: Password / OTP / Token secrets stripped</span>
              </div>
            </div>

            <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto_auto]">
              <div className="grid gap-1.5">
                <label
                  htmlFor="admin-report-from-date"
                  className="text-[11.5px] font-semibold text-[#60646a]"
                >
                  From Date (UTC+7)
                </label>
                <input
                  id="admin-report-from-date"
                  type="date"
                  className="admin-input w-full"
                  value={fromDate}
                  onChange={(event) => {
                    setFromDate(event.target.value);
                    setActiveBarIndex(null);
                    setExportError(null);
                  }}
                />
              </div>

              <div className="grid gap-1.5">
                <label
                  htmlFor="admin-report-to-date"
                  className="text-[11.5px] font-semibold text-[#60646a]"
                >
                  To Date (UTC+7)
                </label>
                <input
                  id="admin-report-to-date"
                  type="date"
                  className="admin-input w-full"
                  value={toDate}
                  onChange={(event) => {
                    setToDate(event.target.value);
                    setActiveBarIndex(null);
                    setExportError(null);
                  }}
                />
              </div>

              <div className="grid gap-1.5">
                <label
                  htmlFor="admin-report-scope"
                  className="text-[11.5px] font-semibold text-[#60646a]"
                >
                  Scope Filter ({primaryColumn?.label ?? 'Dataset'})
                </label>
                <select
                  id="admin-report-scope"
                  className="admin-select w-full"
                  value={scopeFilter}
                  disabled={isLiveDatasetLoading}
                  onChange={(event) => setScopeFilter(event.target.value)}
                >
                  <option value="ALL">
                    {isLiveDatasetLoading
                      ? 'Loading live scope options…'
                      : `All ${primaryColumn ? `${primaryColumn.label.toLowerCase()}s` : 'records'} (${selectedTemplate.rows.length})`}
                  </option>
                  {scopeOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-1.5">
                <span
                  id="admin-report-format-label"
                  className="text-[11.5px] font-semibold text-[#60646a]"
                >
                  Format
                </span>
                <div
                  role="group"
                  aria-labelledby="admin-report-format-label"
                  className="inline-flex min-h-[34px] items-center rounded-[8px] border border-[#e7e7e5] bg-[#f6f6f4] p-0.5"
                >
                  {(['csv', 'xlsx'] as const).map((option) => {
                    const active = format === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setFormat(option)}
                        className={[
                          'min-h-[28px] rounded-[6px] px-3 font-mono text-[11px] font-semibold uppercase tracking-[0.04em] transition-colors',
                          active
                            ? 'border border-[#d6e2d1] bg-[#eaf0e5] text-[#315641]'
                            : 'border border-transparent bg-transparent text-[#60646a] hover:text-[#222427]',
                        ].join(' ')}
                      >
                        {option.toUpperCase()}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                className="admin-btn admin-btn-sage"
                disabled={isExportButtonDisabled}
                onClick={() => {
                  void handleGenerateExport();
                }}
              >
                {isExporting ? (
                  <Loader2 size={15} aria-hidden="true" className="animate-spin" />
                ) : (
                  <Download size={15} aria-hidden="true" />
                )}
                <span>{isExporting ? 'Generating Report…' : 'Generate & Download Report'}</span>
              </button>
            </div>

            {(dateRangeValidation.error || exportError) && (
              <div
                role="alert"
                className="mt-3 flex items-center gap-2 rounded-[8px] border border-[#eed2d8] bg-[#fae9ec] px-3 py-2 text-[12px] font-medium text-[#8c2635]"
              >
                <AlertCircle size={15} aria-hidden="true" />
                <span>{dateRangeValidation.error ?? exportError}</span>
              </div>
            )}

            {exportFeedback && (
              <div
                role="status"
                aria-live="polite"
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[#d6e2d1] bg-[#eaf0e5] px-3 py-2 text-[12px] text-[#315641]"
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <CheckCircle2 size={15} aria-hidden="true" />
                  <span>
                    Exported <strong className="font-mono">{exportFeedback.filename}</strong> (
                    {exportFeedback.rowCount}{' '}
                    {exportFeedback.rowCount === 1 ? 'row' : 'rows'},{' '}
                    {exportFeedback.format.toUpperCase()}) for {exportFeedback.templateTitle}
                    {exportFeedback.isLiveMode
                      ? ' and recorded in session export history.'
                      : ' and logged to Security Audit Trail.'}
                  </span>
                </span>
                <Link
                  to="/admin/security-audit?category=REPORT"
                  className="font-semibold text-[#315641] underline hover:no-underline"
                >
                  View audit event →
                </Link>
              </div>
            )}
          </section>
        )}

        {/* 3. Bottom 2-Column Grid: Visual Preview + Recent Exports Ledger */}
        {selectedTemplate && (
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
            {/* Left: Visual Preview with Chart / Accessible Table View Toggle */}
            <section aria-labelledby="report-preview-heading" className="admin-card">
              <div className="admin-card-header items-start">
                <div className="min-w-0">
                  <p className="admin-eyebrow">02 / VISUAL PREVIEW</p>
                  <h2 id="report-preview-heading" className="admin-card-title mt-1">
                    {selectedTemplate.title}
                  </h2>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-[#60646a]">
                    {selectedTemplate.description}
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Preview representation"
                  className="inline-flex flex-none items-center rounded-[8px] border border-[#e7e7e5] bg-[#f6f6f4] p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={previewMode === 'chart'}
                    onClick={() => setPreviewMode('chart')}
                    className={[
                      'inline-flex min-h-[30px] items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] font-semibold transition-colors',
                      previewMode === 'chart'
                        ? 'border border-[#d6e2d1] bg-white text-[#315641]'
                        : 'border border-transparent text-[#60646a] hover:text-[#222427]',
                    ].join(' ')}
                  >
                    <BarChart3 size={13} aria-hidden="true" />
                    <span>Chart View</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={previewMode === 'table'}
                    onClick={() => setPreviewMode('table')}
                    className={[
                      'inline-flex min-h-[30px] items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] font-semibold transition-colors',
                      previewMode === 'table'
                        ? 'border border-[#d6e2d1] bg-white text-[#315641]'
                        : 'border border-transparent text-[#60646a] hover:text-[#222427]',
                    ].join(' ')}
                  >
                    <Table2 size={13} aria-hidden="true" />
                    <span>Table View</span>
                  </button>
                </div>
              </div>

              {previewMode === 'chart' ? (
                <div className="space-y-4">
                  <div
                    className="role-chart-studio"
                    onMouseLeave={() => setActiveBarIndex(null)}
                  >
                    <div className="role-chart-header">
                      <span>
                        {seriesDateSpan} · UTC+7
                        {scopeFilter !== 'ALL' ? ` · ${scopeFilter}` : ''}
                      </span>
                      <strong aria-live="polite">
                        {activePoint
                          ? `${activePoint.label}${activePoint.date ? ` (${formatVnDateOnly(activePoint.date)})` : ''} · ${activePoint.value.toLocaleString('en-US')} ${selectedTemplate.metricLabel.toLowerCase()}${activePoint.secondaryValue !== undefined ? ` · ${activePoint.secondaryValue.toLocaleString('en-US')} ${secondarySeriesLabel}` : ''}`
                          : `Peak: ${maxSeriesValue.toLocaleString('en-US')} · ${selectedTemplate.metricLabel}`}
                      </strong>
                    </div>

                    {filteredSeries.length > 0 ? (
                      <div
                        className="role-chart-bars"
                        role="group"
                        aria-label={`${selectedTemplate.title} period breakdown`}
                        data-has-active={activeBarIndex !== null}
                      >
                        {filteredSeries.map((point, index) => {
                          const barHeight =
                            point.value === 0
                              ? 4
                              : Math.max(8, Math.round((point.value / maxSeriesValue) * 100));
                          const isActive = activeBarIndex === index;
                          return (
                            <button
                              key={`${selectedTemplate.key}-${point.date ?? point.label}-${index}`}
                              type="button"
                              className="role-chart-bar-btn"
                              data-active={isActive}
                              aria-pressed={isActive}
                              aria-label={`${point.label}: ${point.value.toLocaleString('en-US')} ${selectedTemplate.metricLabel}${point.secondaryValue !== undefined ? `, ${point.secondaryValue.toLocaleString('en-US')} ${secondarySeriesLabel}` : ''}`}
                              onMouseEnter={() => setActiveBarIndex(index)}
                              onFocus={() => setActiveBarIndex(index)}
                              onClick={() =>
                                setActiveBarIndex((current) => (current === index ? null : index))
                              }
                            >
                              <span
                                className="role-chart-bar-fill"
                                style={{ height: `${barHeight}%` }}
                              />
                              <small>{point.label}</small>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="role-empty-inline">
                        No trend intervals match the selected UTC+7 date range. Clear or expand the
                        date filter to inspect period points.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#60646a]">
                    <span>
                      {isLiveDatasetLoading ? (
                        'Loading live dataset rows for preview…'
                      ) : isLiveDatasetError ? (
                        'Preview rows unavailable right now — retry or click Generate & Download Report.'
                      ) : (
                        <>
                          Export preview ready:{' '}
                          <strong className="font-semibold text-[#222427]">
                            {filteredRows.length}{' '}
                            {filteredRows.length === 1 ? 'record' : 'records'}
                          </strong>{' '}
                          across {selectedTemplate.columns.length} non-sensitive columns.
                        </>
                      )}
                    </span>
                    <button
                      type="button"
                      className="font-semibold text-[#315641] underline hover:no-underline"
                      onClick={() => setPreviewMode('table')}
                    >
                      Inspect exact rows in Table View
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {isLiveDatasetLoading ? (
                    <div
                      role="status"
                      className="rounded-[8px] border border-[#e7e7e5] bg-[#f6f6f4] px-4 py-6 text-center text-[12.5px] text-[#60646a]"
                    >
                      Loading live {selectedTemplate.title.toLowerCase()} records…
                    </div>
                  ) : isLiveDatasetError ? (
                    <div
                      role="alert"
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[#eed2d8] bg-[#fae9ec] px-3.5 py-3 text-[12px] text-[#8c2635]"
                    >
                      <span>
                        {getReportErrorMessage(
                          liveDatasetQuery.error,
                          'Unable to load live dataset preview.',
                        )}
                      </span>
                      <button
                        type="button"
                        className="admin-btn admin-btn-secondary"
                        style={{ minHeight: '28px', padding: '4px 10px', fontSize: '11.5px' }}
                        onClick={() => {
                          void liveDatasetQuery.refetch();
                        }}
                      >
                        Retry
                      </button>
                    </div>
                  ) : (
                    <div className="admin-table-wrap">
                      <table className="admin-table">
                        <caption className="sr-only">
                          {selectedTemplate.title} exportable dataset rows ({filteredRows.length}{' '}
                          records)
                        </caption>
                        <thead>
                          <tr>
                            {selectedTemplate.columns.map((column) => (
                              <th key={column.key} scope="col">
                                {column.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {filteredRows.length > 0 ? (
                            filteredRows.map((row, rowIndex) => (
                              <tr key={`${selectedTemplate.key}-row-${rowIndex}`}>
                                {selectedTemplate.columns.map((column) => {
                                  const raw = row[column.key];
                                  const numeric = isNumericCell(raw);
                                  return (
                                    <td
                                      key={column.key}
                                      className={numeric ? 'admin-table-number font-mono' : undefined}
                                    >
                                      {formatCellValue(raw)}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={selectedTemplate.columns.length} className="text-center text-[#60646a]">
                                No dataset rows match the active scope filter.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {filteredSeries.length > 0 && (
                    <div className="admin-table-wrap">
                      <table className="admin-table">
                        <caption className="sr-only">
                          {selectedTemplate.title} time-series values in UTC+7
                        </caption>
                        <thead>
                          <tr>
                            <th scope="col">Period</th>
                            <th scope="col">Date (UTC+7)</th>
                            <th scope="col" className="admin-table-number">
                              {selectedTemplate.metricLabel}
                            </th>
                            <th scope="col" className="admin-table-number">
                              {secondarySeriesLabel}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredSeries.map((point, index) => (
                            <tr key={`${selectedTemplate.key}-series-${point.date ?? point.label}-${index}`}>
                              <td className="font-medium text-[#222427]">{point.label}</td>
                              <td className="font-mono text-[12px] text-[#60646a]">
                                {point.date ? formatVnDateOnly(point.date) : '—'}
                              </td>
                              <td className="admin-table-number font-mono font-semibold text-[#222427]">
                                {point.value.toLocaleString('en-US')}
                              </td>
                              <td className="admin-table-number font-mono text-[#60646a]">
                                {point.secondaryValue !== undefined
                                  ? point.secondaryValue.toLocaleString('en-US')
                                  : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Right: Recent Exports Ledger */}
            <section aria-labelledby="recent-exports-heading" className="admin-card">
              <div className="admin-card-header items-center">
                <div>
                  <p className="admin-eyebrow">
                    {isDemoMode ? '03 / AUDIT LEDGER' : '03 / SESSION HISTORY'}
                  </p>
                  <h2 id="recent-exports-heading" className="admin-card-title mt-1">
                    {isDemoMode ? 'Recent Exports (Audit Linked)' : 'Recent Session Exports'}
                  </h2>
                </div>
                <Link
                  to="/admin/security-audit?category=REPORT"
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#315641] hover:underline"
                >
                  <span>Open Audit Log</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </Link>
              </div>

              {exportHistory.length > 0 ? (
                <div className="role-ledger-list">
                  {exportHistory.map((item) => (
                    <article key={item.id} className="role-ledger-row">
                      <div className="role-ledger-main">
                        <div className="role-ledger-head">
                          <strong className="break-all font-mono text-[12px]">
                            {item.filename}
                          </strong>
                          <AdminStatusPill
                            tone={item.format === 'csv' ? 'sage' : 'ink'}
                            mono
                          >
                            {item.format.toUpperCase()}
                          </AdminStatusPill>
                        </div>

                        <div className="role-ledger-meta">
                          <span>{item.templateTitle}</span>
                          <span className="font-mono">
                            {item.rowCount} {item.rowCount === 1 ? 'row' : 'rows'}
                          </span>
                          <time dateTime={item.exportedAt} title={`ISO UTC: ${item.exportedAt}`}>
                            {formatUtcToVn(item.exportedAt)} UTC+7
                          </time>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-[#60646a]">
                          <span className="truncate">{item.filtersSummary}</span>
                          <Link
                            to="/admin/security-audit?category=REPORT"
                            className="flex-none font-semibold text-[#315641] hover:underline"
                          >
                            Audit record →
                          </Link>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="admin-empty-state">
                  <h3>No exports recorded yet</h3>
                  <p>
                    {isDemoMode
                      ? 'Generate a CSV or Excel report above to record an immutable audit entry.'
                      : 'Generate a CSV or Excel report above to download sanitized live data and track exports in this session.'}
                  </p>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
