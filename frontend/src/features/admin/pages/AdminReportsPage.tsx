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
  RotateCcw,
  ShieldCheck,
  Table2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { Select } from '@/components/ui/Select';
import type { ApiErrorResponse } from '@/types/api';
import {
  adminReportKeys,
  adminReportsApi,
  buildLiveReportTemplates,
  type AdminDashboardInterval,
  type AdminDashboardReportParams,
} from '../api/adminReportsApi';
import { AdminStatusPill } from '../components/AdminEditorialPrimitives';
import { AdminComboChart, type ComboChartPoint } from '../components/AdminComboChart';
import { resetAdminMockStore, useAdminMockStore } from '../store/adminMockStore';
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

interface ComboSeriesSpec {
  barLabel: string;
  lineLabel: string;
  barSource: 'primary' | 'secondary';
  lineSource: 'primary' | 'secondary';
  barSuffix?: string;
  lineSuffix?: string;
}

const TEMPLATE_META: Record<
  AdminReportTemplateKey,
  {
    Icon: typeof Users;
    shortTitle: string;
    combo: ComboSeriesSpec;
  }
> = {
  USERS: {
    Icon: Users,
    shortTitle: 'Accounts',
    combo: {
      barLabel: 'New sign-ups',
      lineLabel: 'New teachers',
      barSource: 'primary',
      lineSource: 'secondary',
      barSuffix: 'users',
      lineSuffix: 'teachers',
    },
  },
  CLASSROOMS: {
    Icon: BookOpen,
    shortTitle: 'Classrooms',
    combo: {
      barLabel: 'New classrooms',
      lineLabel: 'New students',
      barSource: 'primary',
      lineSource: 'secondary',
      barSuffix: 'classes',
      lineSuffix: 'students',
    },
  },
  CONTENT: {
    Icon: Layers,
    shortTitle: 'Content',
    combo: {
      barLabel: 'New courses & problems',
      lineLabel: 'New problems',
      barSource: 'primary',
      lineSource: 'secondary',
      barSuffix: 'items',
      lineSuffix: 'problems',
    },
  },
  JUDGE: {
    Icon: Cpu,
    shortTitle: 'Code Judge',
    combo: {
      barLabel: 'Official submissions',
      lineLabel: 'New students',
      barSource: 'primary',
      lineSource: 'secondary',
      barSuffix: 'runs',
      lineSuffix: 'students',
    },
  },
};

const DEMO_COMBO_SPEC: Record<AdminReportTemplateKey, ComboSeriesSpec> = {
  USERS: {
    barLabel: 'New sign-ups',
    lineLabel: 'Total active accounts',
    barSource: 'secondary',
    lineSource: 'primary',
    barSuffix: 'users',
    lineSuffix: 'accounts',
  },
  CLASSROOMS: {
    barLabel: 'Active learners',
    lineLabel: 'Avg. completion rate',
    barSource: 'secondary',
    lineSource: 'primary',
    barSuffix: 'learners',
    lineSuffix: '%',
  },
  CONTENT: {
    barLabel: 'Items reviewed',
    lineLabel: 'Published items',
    barSource: 'primary',
    lineSource: 'secondary',
    barSuffix: 'items',
    lineSuffix: 'published',
  },
  JUDGE: {
    barLabel: 'Total submissions',
    lineLabel: 'Accepted verdicts',
    barSource: 'primary',
    lineSource: 'secondary',
    barSuffix: 'runs',
    lineSuffix: 'accepted',
  },
};

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)?$/;
const MAX_DASHBOARD_RANGE_MS = 366 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const REPORT_AUDIT_URL = '/admin/security-audit?category=REPORT';

function extractCompactDelta(deltaLabel: string): string | null {
  const pctMatch = deltaLabel.match(/[+-]\d+(?:\.\d+)?%/);
  if (pctMatch) return pctMatch[0];
  const signedMatch = deltaLabel.match(/[+-]\d[\d,]*/);
  if (signedMatch) return signedMatch[0];
  return null;
}

function ReportDemoIndicator() {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;

  return (
    <aside
      aria-label="Frontend prototype"
      className="inline-flex items-center gap-1 rounded-md border border-[#d6e2d1] bg-[#f4f8f1] px-1 text-[#315641]"
    >
      <span className="pl-1.5 text-xs font-semibold" title="Demo data is stored locally">
        Demo
      </span>
      <button
        type="button"
        aria-label="Reset Demo Data"
        title="Reset Demo Data"
        className="inline-grid size-6 place-items-center rounded hover:bg-[#eaf0e5] focus-visible:outline-2"
        onClick={resetAdminMockStore}
      >
        <RotateCcw size={13} aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Dismiss prototype notice"
        title="Dismiss prototype notice"
        className="inline-grid size-6 place-items-center rounded hover:bg-[#eaf0e5] focus-visible:outline-2"
        onClick={() => setDismissed(true)}
      >
        <X size={14} aria-hidden="true" />
      </button>
    </aside>
  );
}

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

  const templateKey = selectedTemplate?.key ?? 'USERS';
  const comboSpec = isDemoMode ? DEMO_COMBO_SPEC[templateKey] : TEMPLATE_META[templateKey].combo;

  const comboPoints = useMemo<ComboChartPoint[]>(
    () =>
      filteredSeries.map((pt) => {
        const primaryVal = pt.value;
        const secondaryVal = pt.secondaryValue ?? null;
        return {
          label: pt.label,
          date: pt.date,
          barValue:
            comboSpec.barSource === 'secondary'
              ? (secondaryVal ?? primaryVal)
              : primaryVal,
          lineValue:
            comboSpec.lineSource === 'secondary'
              ? secondaryVal
              : primaryVal,
        };
      }),
    [filteredSeries, comboSpec],
  );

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
      <div className="admin-page gap-4! py-5!">
        <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 sm:items-center">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="admin-page-title mt-0! text-[clamp(25px,3vw,36px)]!">Reports &amp; Export</h1>
            {isDemoMode && <ReportDemoIndicator />}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Link to="/admin/reports/system" className="admin-btn admin-btn-secondary">System reports</Link>
            <Link to={REPORT_AUDIT_URL} className="admin-btn admin-btn-secondary">
              <span>Audit Log</span>
              <ExternalLink size={14} aria-hidden="true" />
            </Link>
          </div>
        </header>

        {/* Live Loading / Error State for Dashboard Telemetry */}
        {isLiveDashboardLoading && (
          <section aria-label="Loading live report templates" role="status">
            <span className="sr-only">Loading live administrative report metrics…</span>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="admin-card space-y-2 p-3!">
                  <div className="h-6 w-28 rounded bg-[#efefec]" />
                  <div className="h-7 w-20 rounded bg-[#e7e7e5]" />
                  <div className="h-3 w-36 max-w-full rounded bg-[#efefec]" />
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
          <section aria-label="Report templates" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {reportTemplates.map((template) => {
              const isSelected = selectedTemplate?.key === template.key;
              const { Icon, shortTitle } = TEMPLATE_META[template.key];
              const compactDelta = extractCompactDelta(template.deltaLabel);
              return (
                <button
                  key={template.key}
                  type="button"
                  aria-pressed={isSelected}
                  title={template.deltaLabel}
                  onClick={() => handleSelectTemplate(template.key)}
                  className={[
                    'flex min-w-0 flex-col gap-2 rounded-[12px] border px-4 py-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700',
                    isSelected
                      ? 'border-emerald-700 bg-[#f4f8f1] ring-1 ring-inset ring-emerald-700/20'
                      : 'border-[#e7e7e5] bg-white hover:bg-[#f6f6f4]',
                  ].join(' ')}
                >
                  <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#60646a]">
                    <Icon size={15} aria-hidden="true" className={isSelected ? 'text-emerald-700' : 'text-[#7b8087]'} />
                    <span className={isSelected ? 'font-semibold text-[#222427]' : undefined}>{shortTitle}</span>
                    {isSelected && <span aria-hidden="true" className="ml-auto size-1.5 shrink-0 rounded-full bg-emerald-700" />}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[26px] font-bold leading-none tracking-[-0.03em] tabular-nums text-[#222427]">
                      {template.metricValue}
                    </span>
                    {compactDelta && (
                      <span className="shrink-0 rounded-full bg-[#eaf0e5] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#315641]">
                        {compactDelta}
                      </span>
                    )}
                  </div>

                  <span className="truncate text-[11.5px] text-[#7b8087]">
                    {template.metricLabel}
                  </span>
                </button>
              );
            })}
          </section>
        )}

        {selectedTemplate && (
          <section aria-label="Export controls" aria-describedby="report-export-caption" className="admin-card p-3!">
            <div className="grid grid-cols-2 items-end gap-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto_auto]">
              <div className="grid min-w-0 gap-1">
                <label
                  htmlFor="admin-report-from-date"
                  className="text-[11.5px] font-semibold text-[#60646a]"
                >
                  From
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

              <div className="grid min-w-0 gap-1">
                <label
                  htmlFor="admin-report-to-date"
                  className="text-[11.5px] font-semibold text-[#60646a]"
                >
                  To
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

              <div className="col-span-2 grid min-w-0 gap-1 xl:col-span-1">
                <label
                  htmlFor="admin-report-scope"
                  className="text-[11.5px] font-semibold text-[#60646a]"
                >
                  {primaryColumn?.label ?? 'Scope'}
                </label>
                <Select
                  id="admin-report-scope"
                  size="sm"
                  value={scopeFilter}
                  disabled={isLiveDatasetLoading}
                  onValueChange={(value) => setScopeFilter(value)}
                >
                  <option value="ALL">
                    {isLiveDatasetLoading ? 'Loading options…' : 'All records'}
                  </option>
                  {scopeOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="grid justify-items-start gap-1">
                <span
                  id="admin-report-format-label"
                  className="text-[11.5px] font-semibold text-[#60646a]"
                >
                  Format
                </span>
                <div
                  role="group"
                  aria-labelledby="admin-report-format-label"
                  className="inline-flex min-h-9 items-center rounded-[8px] border border-[#e7e7e5] bg-[#f6f6f4] p-0.5"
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

              <div className="flex flex-wrap items-center justify-end gap-1.5">
                {!isDemoMode && (
                  <button
                    type="button"
                    aria-label="Refresh Live Data"
                    title="Refresh Live Data"
                    className="admin-icon-btn min-h-9!"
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
                  </button>
                )}
                <button
                  type="button"
                  className="admin-btn admin-btn-sage min-h-9! whitespace-nowrap"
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
                  <span>{isExporting ? 'Exporting…' : `Export ${format.toUpperCase()}`}</span>
                </button>
              </div>
            </div>
            <p id="report-export-caption" className="mt-2 flex items-center gap-1.5 text-xs text-[#60646a]">
              <ShieldCheck size={13} aria-hidden="true" className="shrink-0" />
              <span>Times in UTC+7 · Passwords, OTPs &amp; tokens excluded</span>
            </p>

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
                className="mt-3 rounded-[8px] border border-[#d6e2d1] bg-[#eaf0e5] px-3 py-2 text-[12px] text-[#315641]"
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <CheckCircle2 size={15} aria-hidden="true" className="shrink-0" />
                  <span className="min-w-0 break-words">
                    Exported <strong className="font-mono">{exportFeedback.filename}</strong> (
                    {exportFeedback.rowCount}{' '}
                    {exportFeedback.rowCount === 1 ? 'row' : 'rows'},{' '}
                    {exportFeedback.format.toUpperCase()}) for {exportFeedback.templateTitle}
                    {exportFeedback.isLiveMode
                      ? ' and recorded in session export history.'
                      : ' and logged to Security Audit Trail.'}
                  </span>
                </span>
              </div>
            )}
          </section>
        )}

        {selectedTemplate && (
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
            <section aria-labelledby="report-preview-heading" className="admin-card p-3! sm:p-4!">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                <h2 id="report-preview-heading" className="admin-card-title">
                  {selectedTemplate.title}
                </h2>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] whitespace-nowrap tabular-nums text-[#60646a]">
                    {seriesDateSpan}
                  </span>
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
                      <span>Chart</span>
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
                      <span>Table</span>
                    </button>
                  </div>
                </div>
              </div>

              {previewMode === 'chart' ? (
                <div className="space-y-2">
                  {comboPoints.length > 0 ? (
                    <>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-[#60646a]">
                        <span className="inline-flex items-center gap-1.5">
                          <span aria-hidden="true" className="size-2.5 rounded-xs bg-[#494d53]" />
                          {comboSpec.barLabel}
                        </span>
                        {comboPoints.some((point) => point.lineValue !== null && Number.isFinite(point.lineValue)) && (
                          <span className="inline-flex items-center gap-1.5">
                            <span aria-hidden="true" className="relative inline-flex w-4 items-center justify-center">
                              <span className="h-0.5 w-full rounded-full bg-[#315641]" />
                              <span className="absolute size-1.5 rounded-full bg-[#315641]" />
                            </span>
                            {comboSpec.lineLabel}
                          </span>
                        )}
                      </div>
                      {/* Use the page legend and retain the chart's live announcements for assistive technology. */}
                      <div className="[&>.role-chart-studio]:py-0 [&>.role-chart-studio>div:first-child]:hidden [&>.role-chart-studio>[aria-live]]:sr-only">
                        <AdminComboChart
                          title={selectedTemplate.title}
                          points={comboPoints}
                          barLabel={comboSpec.barLabel}
                          lineLabel={comboSpec.lineLabel}
                          barSuffix={comboSpec.barSuffix}
                          lineSuffix={comboSpec.lineSuffix}
                          dateSpanLabel={seriesDateSpan}
                          scopeNote={scopeFilter !== 'ALL' ? scopeFilter : null}
                          activeIndex={activeBarIndex}
                          onActiveIndexChange={setActiveBarIndex}
                        />
                      </div>
                    </>
                  ) : (
                    <p className="rounded-md bg-[#f6f6f4] px-3 py-4 text-xs text-[#60646a]">
                      No matching trend data. Clear or widen the date range.
                    </p>
                  )}
                  <p className="text-xs text-[#60646a]">
                    {isLiveDatasetLoading
                      ? 'Loading export rows…'
                      : isLiveDatasetError
                        ? 'Dataset unavailable. Refresh live data or try exporting again.'
                        : `${filteredRows.length} export ${filteredRows.length === 1 ? 'row' : 'rows'}${scopeFilter === 'ALL' ? '' : ` · ${scopeFilter}`}`}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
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
                                  {column.label.replace(/ \(UTC\+7\)$/, '')}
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

                  {comboPoints.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="m-0 text-[11.5px] font-semibold text-[#60646a]">
                        Period trend data
                      </p>
                      <div className="admin-table-wrap">
                        <table className="admin-table">
                          <caption className="sr-only">
                            {selectedTemplate.title} time-series values
                          </caption>
                          <thead>
                            <tr>
                              <th scope="col">Period</th>
                              <th scope="col">Date</th>
                              <th scope="col" className="admin-table-number">
                                {comboSpec.barLabel}
                              </th>
                              <th scope="col" className="admin-table-number">
                                {comboSpec.lineLabel}
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {comboPoints.map((point, index) => (
                              <tr key={`${selectedTemplate.key}-series-${point.date ?? point.label}-${index}`}>
                                <td className="font-medium text-[#222427]">{point.label}</td>
                                <td className="font-mono text-[12px] text-[#60646a]">
                                  {point.date ? formatVnDateOnly(point.date) : '—'}
                                </td>
                                <td className="admin-table-number font-mono font-semibold text-[#315641]">
                                  {point.barValue.toLocaleString('en-US')}
                                  {comboSpec.barSuffix === '%' ? '%' : ''}
                                </td>
                                <td className="admin-table-number font-mono font-semibold text-[#222427]">
                                  {point.lineValue !== null
                                    ? `${point.lineValue.toLocaleString('en-US')}${comboSpec.lineSuffix === '%' ? '%' : ''}`
                                    : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            <section aria-labelledby="recent-exports-heading" className="admin-card p-3! sm:p-4!">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h2 id="recent-exports-heading" className="admin-card-title">
                  Recent Exports
                </h2>
                {isDemoMode && (
                  <Link
                    to={REPORT_AUDIT_URL}
                    className="inline-flex min-h-6 items-center gap-1 text-xs font-semibold text-[#315641] hover:underline"
                  >
                    <span>Audit Log</span>
                    <ExternalLink size={12} aria-hidden="true" />
                  </Link>
                )}
              </div>

              {exportHistory.length > 0 ? (
                <ul role="list" className="divide-y divide-[#e7e7e5] border-t border-[#e7e7e5]">
                  {exportHistory.map((item) => (
                    <li key={item.id} className="space-y-0.5 py-2">
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium" title={item.filename}>
                          {item.filename}
                        </span>
                        <AdminStatusPill tone={item.format === 'csv' ? 'sage' : 'ink'} mono>
                          {item.format.toUpperCase()}
                        </AdminStatusPill>
                        {isDemoMode && (
                          <Link
                            to={REPORT_AUDIT_URL}
                            aria-label={`View audit record for ${item.filename}`}
                            title="View audit record"
                            className="inline-grid size-6 shrink-0 place-items-center rounded text-[#315641] hover:bg-[#eaf0e5] focus-visible:outline-2"
                          >
                            <ExternalLink size={13} aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                      <div className="truncate text-xs tabular-nums text-[#60646a]">
                        <time dateTime={item.exportedAt} title={item.exportedAt}>
                          {formatUtcToVn(item.exportedAt).replace(/\/\d{4}(?= )/, '')}
                        </time>
                        {' · '}{item.rowCount} {item.rowCount === 1 ? 'row' : 'rows'}
                        {' · '}{TEMPLATE_META[item.templateKey]?.shortTitle ?? item.templateTitle}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="border-t border-[#e7e7e5] py-3 text-xs text-[#60646a]">
                  {isDemoMode ? 'No exports yet.' : 'No exports this session.'}
                </p>
              )}
            </section>
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
