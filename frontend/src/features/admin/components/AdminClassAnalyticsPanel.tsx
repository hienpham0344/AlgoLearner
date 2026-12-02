import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  GraduationCap,
  Info,
  RefreshCw,
  Table2,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import type { ApiErrorResponse } from '@/types/api';
import { adminReportKeys, adminReportsApi } from '../api/adminReportsApi';
import {
  AdminKpiStrip,
  AdminStatusPill,
  type AdminKpiItem,
  type AdminStatusPillProps,
} from './AdminEditorialPrimitives';
import { useAdminMockStore } from '../store/adminMockStore';
import type {
  AdminClassAnalyticsSnapshot,
  AdminClassAssessmentCompletion,
} from '../types/admin';
import { formatUtcToVn, formatVnDateOnly } from '../utils/adminFormatters';
import '../styles/admin-editorial.css';
import '../../dashboard/styles/role-dashboard.css';

export interface AdminClassAnalyticsPanelProps {
  classroomId: string;
  classroomName?: string;
  classroomCode?: string;
  teacherName?: string;
  studentCount?: number;
}

type DistributionViewMode = 'chart' | 'table';

function getAnalyticsErrorMessage(error: unknown): string {
  if (isAxiosError<ApiErrorResponse>(error)) {
    return (
      error.response?.data?.message ||
      error.message ||
      'Unable to load read-only classroom analytics.'
    );
  }
  return error instanceof Error
    ? error.message
    : 'Unable to load read-only classroom analytics.';
}

type GradeBandTone = 'crimson' | 'amber' | 'sage' | 'forest';

const GRADE_BAND_TONES: readonly GradeBandTone[] = ['crimson', 'amber', 'sage', 'forest'];

function gradeBandTone(index: number, total: number): GradeBandTone {
  if (total <= 1) return 'forest';
  const scaled = Math.round((index / (total - 1)) * (GRADE_BAND_TONES.length - 1));
  return GRADE_BAND_TONES[Math.min(GRADE_BAND_TONES.length - 1, Math.max(0, scaled))];
}

function assessmentTypeTone(
  type: AdminClassAssessmentCompletion['type'],
): AdminStatusPillProps['tone'] {
  switch (type) {
    case 'LESSON':
      return 'neutral';
    case 'ASSIGNMENT':
      return 'ink';
    case 'QUIZ':
      return 'amber';
    case 'PRACTICE':
      return 'sage';
  }
}

export function AdminClassAnalyticsPanel({
  classroomId,
  classroomName,
  classroomCode,
  teacherName,
  studentCount,
}: AdminClassAnalyticsPanelProps) {
  const isDemoMode = useIsDemoMode();
  const { user } = useAuth();
  const { getClassAnalyticsSnapshot } = useAdminMockStore();
  const [distributionView, setDistributionView] = useState<DistributionViewMode>('chart');
  const [activeBucketIndex, setActiveBucketIndex] = useState<number | null>(null);

  const liveAnalyticsQuery = useQuery({
    queryKey: adminReportKeys.classAnalytics(classroomId),
    queryFn: ({ signal }) => adminReportsApi.getClassAnalytics(classroomId, signal),
    enabled: !isDemoMode && Boolean(classroomId) && user?.role === 'ADMIN',
    retry: 1,
  });

  const demoSnapshot = useMemo(
    () =>
      isDemoMode
        ? getClassAnalyticsSnapshot(classroomId, {
            classroomName,
            classroomCode,
            teacherName,
            studentCount,
          })
        : null,
    [
      isDemoMode,
      getClassAnalyticsSnapshot,
      classroomId,
      classroomName,
      classroomCode,
      teacherName,
      studentCount,
    ],
  );

  const snapshot: AdminClassAnalyticsSnapshot | null = useMemo(() => {
    if (isDemoMode) return demoSnapshot;
    const live = liveAnalyticsQuery.data;
    if (!live) return null;
    return {
      ...live,
      classroomName: live.classroomName || classroomName || 'Classroom',
      classroomCode:
        live.classroomCode && live.classroomCode !== '—'
          ? live.classroomCode
          : classroomCode || '—',
      teacherName:
        live.teacherName && live.teacherName !== '—'
          ? live.teacherName
          : teacherName || '—',
    };
  }, [isDemoMode, demoSnapshot, liveAnalyticsQuery.data, classroomName, classroomCode, teacherName]);

  const maxBucketCount = useMemo(() => {
    if (!snapshot || !snapshot.scoreDistribution.length) return 1;
    return Math.max(1, ...snapshot.scoreDistribution.map((bucket) => bucket.count));
  }, [snapshot]);

  const activeBucket =
    snapshot &&
    activeBucketIndex !== null &&
    activeBucketIndex >= 0 &&
    activeBucketIndex < snapshot.scoreDistribution.length
      ? snapshot.scoreDistribution[activeBucketIndex]
      : null;

  const kpiItems = useMemo<readonly AdminKpiItem[]>(() => {
    if (!snapshot) return [];
    return [
      {
        label: 'Completion Rate',
        value: `${snapshot.completionRate}%`,
        detail: `${snapshot.studentCount} active ${snapshot.studentCount === 1 ? 'student' : 'students'}`,
        icon: <CheckCircle2 size={15} aria-hidden="true" />,
      },
      {
        label: 'Class Average',
        value: `${snapshot.averageScore.toFixed(1)} / 10`,
        delta: `Median ${snapshot.medianScore.toFixed(1)} / 10`,
        detail: 'Composite score on 0–10 scale',
        icon: <GraduationCap size={15} aria-hidden="true" />,
      },
      {
        label: 'Total Submissions',
        value: snapshot.totalSubmissions.toLocaleString('en-US'),
        delta: `${snapshot.onTimeRate}% on-time`,
        detail: 'Assignments, quizzes, and practice',
        icon: <FileCheck2 size={15} aria-hidden="true" />,
      },
      {
        label: 'Late Submissions',
        value: snapshot.lateSubmissions.toLocaleString('en-US'),
        detail: 'Late submissions do not automatically deduct grade (SRS)',
        icon: <Clock size={15} aria-hidden="true" />,
      },
    ];
  }, [snapshot]);

  // Live loading skeleton state
  if (!isDemoMode && liveAnalyticsQuery.isLoading) {
    return (
      <section
        aria-label="Read-only Admin Class Analytics"
        className="admin-page"
        style={{ padding: 0, background: 'transparent' }}
      >
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#d6e2d1] bg-[#f4f8f1] px-4 py-3 text-[12.5px] text-[#315641]"
        >
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-full border border-[#c8dcc0] bg-[#eaf0e5] text-[#315641]"
              aria-hidden="true"
            >
              <Eye size={14} />
            </span>
            <p className="m-0 font-medium leading-snug">
              Loading read-only Admin Class Analytics…
            </p>
          </div>
          {classroomCode && (
            <AdminStatusPill tone="sage" mono>
              {classroomCode}
            </AdminStatusPill>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="admin-card space-y-3 p-4">
              <div className="h-3 w-24 rounded bg-[#e7e7e5]" />
              <div className="h-7 w-20 rounded bg-[#efefec]" />
              <div className="h-3 w-36 rounded bg-[#efefec]" />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2" aria-hidden="true">
          <div className="admin-card space-y-3 p-5">
            <div className="h-3 w-32 rounded bg-[#e7e7e5]" />
            <div className="h-40 w-full rounded bg-[#f6f6f4]" />
          </div>
          <div className="admin-card space-y-3 p-5">
            <div className="h-3 w-36 rounded bg-[#e7e7e5]" />
            <div className="h-40 w-full rounded bg-[#f6f6f4]" />
          </div>
        </div>
      </section>
    );
  }

  // Live error + retry state
  if (!isDemoMode && liveAnalyticsQuery.isError && !snapshot) {
    return (
      <section
        aria-label="Read-only Admin Class Analytics"
        className="admin-page"
        style={{ padding: 0, background: 'transparent' }}
      >
        <div
          role="alert"
          className="admin-card flex flex-col items-start gap-3 border-[#eed2d8] bg-[#fae9ec] p-5 text-[#8c2635]"
        >
          <div className="flex items-center gap-2 text-[14px] font-bold">
            <AlertCircle size={16} aria-hidden="true" />
            <span>Unable to load read-only class analytics</span>
          </div>
          <p className="m-0 text-[12.5px] leading-relaxed">
            {getAnalyticsErrorMessage(liveAnalyticsQuery.error)}
          </p>
          <button
            type="button"
            className="admin-btn admin-btn-secondary"
            onClick={() => {
              void liveAnalyticsQuery.refetch();
            }}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      </section>
    );
  }

  if (!snapshot) {
    return null;
  }

  const isEmptyClassroom = snapshot.studentCount === 0;

  return (
    <section
      aria-label="Read-only Admin Class Analytics"
      className="admin-page"
      style={{ padding: 0, background: 'transparent' }}
    >
      {/* Crisp Read-Only Notice */}
      <div
        role="note"
        className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#d6e2d1] bg-[#f4f8f1] px-4 py-3 text-[12.5px] text-[#315641]"
      >
        <div className="flex items-center gap-2.5">
          <span
            className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-full border border-[#c8dcc0] bg-[#eaf0e5] text-[#315641]"
            aria-hidden="true"
          >
            <Eye size={14} />
          </span>
          <p className="m-0 font-medium leading-snug">
            Read-only Admin Class Analytics · Viewing analytics does not modify grades,
            submissions, or audit records
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AdminStatusPill tone="sage" mono>
            {snapshot.classroomCode}
          </AdminStatusPill>
          <span
            className="font-mono text-[11px] text-[#4b6354]"
            title={`ISO UTC: ${snapshot.updatedAt}`}
          >
            Updated {formatUtcToVn(snapshot.updatedAt)} UTC+7
          </span>
          {!isDemoMode && (
            <button
              type="button"
              className="admin-btn admin-btn-ghost"
              style={{ minHeight: '26px', padding: '2px 8px', fontSize: '11px' }}
              disabled={liveAnalyticsQuery.isFetching}
              onClick={() => {
                void liveAnalyticsQuery.refetch();
              }}
            >
              <RefreshCw
                size={12}
                aria-hidden="true"
                className={liveAnalyticsQuery.isFetching ? 'animate-spin' : undefined}
              />
              <span>Refresh</span>
            </button>
          )}
        </div>
      </div>

      {/* Empty-Classroom Editorial Callout */}
      {isEmptyClassroom && (
        <aside
          role="note"
          className="flex items-center gap-2.5 rounded-[10px] border border-[#e7e7e5] bg-white px-4 py-3 text-[12.5px] text-[#60646a]"
        >
          <Info size={15} aria-hidden="true" className="flex-none text-[#315641]" />
          <span>
            <strong className="font-semibold text-[#222427]">{snapshot.classroomName}</strong>{' '}
            currently has 0 active enrolled students. Completion percentages, score bands, and
            at-risk indicators will populate automatically as learners join and submit coursework.
          </span>
        </aside>
      )}

      {/* 4 Editorial KPI Cards */}
      <AdminKpiStrip items={kpiItems} columns={4} />

      {/* Middle 2-Column Grid: Score Distribution + Assessment Completion */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        {/* Score Distribution Histogram */}
        <article className="admin-card">
          <div className="admin-card-header items-start">
            <div className="min-w-0">
              <p className="admin-eyebrow">SCORE DISTRIBUTION</p>
              <h2 className="admin-card-title mt-1">Grade Bands</h2>
              <p className="mt-1 text-[12px] text-[#60646a]">
                Distribution across {snapshot.studentCount} evaluated{' '}
                {snapshot.studentCount === 1 ? 'student' : 'students'}.
              </p>
            </div>

            <div
              role="group"
              aria-label="Score distribution view"
              className="inline-flex flex-none items-center rounded-[8px] border border-[#e7e7e5] bg-[#f6f6f4] p-0.5"
            >
              <button
                type="button"
                aria-pressed={distributionView === 'chart'}
                onClick={() => setDistributionView('chart')}
                className={[
                  'inline-flex min-h-[28px] items-center gap-1.5 rounded-[6px] px-2.5 text-[11.5px] font-semibold transition-colors',
                  distributionView === 'chart'
                    ? 'border border-[#d6e2d1] bg-white text-[#315641]'
                    : 'border border-transparent text-[#60646a] hover:text-[#222427]',
                ].join(' ')}
              >
                <BarChart3 size={13} aria-hidden="true" />
                <span>Chart</span>
              </button>
              <button
                type="button"
                aria-pressed={distributionView === 'table'}
                onClick={() => setDistributionView('table')}
                className={[
                  'inline-flex min-h-[28px] items-center gap-1.5 rounded-[6px] px-2.5 text-[11.5px] font-semibold transition-colors',
                  distributionView === 'table'
                    ? 'border border-[#d6e2d1] bg-white text-[#315641]'
                    : 'border border-transparent text-[#60646a] hover:text-[#222427]',
                ].join(' ')}
              >
                <Table2 size={13} aria-hidden="true" />
                <span>Table View</span>
              </button>
            </div>
          </div>

          {distributionView === 'chart' ? (
            <div
              className="grade-bands-studio"
              onMouseLeave={() => setActiveBucketIndex(null)}
            >
              <div className="grade-bands-meta">
                <span className="grade-bands-scale-label">SCORE BANDS (0–10)</span>
                <strong
                  aria-live="polite"
                  className={[
                    'grade-bands-summary',
                    activeBucketIndex !== null
                      ? `grade-band-col--${gradeBandTone(
                          activeBucketIndex,
                          snapshot.scoreDistribution.length,
                        )}`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {activeBucket && (
                    <span className="grade-bands-dot" aria-hidden="true" />
                  )}
                  {activeBucket
                    ? `${activeBucket.range} · ${activeBucket.label} — ${activeBucket.count} ${
                        activeBucket.count === 1 ? 'student' : 'students'
                      } (${activeBucket.percentage}%)`
                    : `Avg ${snapshot.averageScore.toFixed(1)} / 10 · Median ${snapshot.medianScore.toFixed(1)} / 10`}
                </strong>
              </div>

              {snapshot.scoreDistribution.length > 0 ? (
                <div
                  className="grade-bands-plot"
                  role="group"
                  aria-label="Classroom score distribution histogram"
                  data-has-active={activeBucketIndex !== null}
                >
                  <div className="grade-bands-guides" aria-hidden="true">
                    <span className="grade-bands-guide-line" />
                    <span className="grade-bands-guide-line" />
                    <span className="grade-bands-guide-line" />
                    <span className="grade-bands-guide-line grade-bands-guide-line--base" />
                  </div>
                  {snapshot.scoreDistribution.map((bucket, index) => {
                    const isEmpty = bucket.count === 0;
                    const barHeight = isEmpty
                      ? 0
                      : Math.max(12, Math.round((bucket.count / maxBucketCount) * 100));
                    const isActive = activeBucketIndex === index;
                    const tone = gradeBandTone(index, snapshot.scoreDistribution.length);
                    return (
                      <button
                        key={bucket.range}
                        type="button"
                        className={`grade-band-col grade-band-col--${tone}`}
                        data-active={isActive}
                        data-empty={isEmpty}
                        aria-pressed={isActive}
                        aria-label={`Range ${bucket.range} (${bucket.label}): ${bucket.count} ${
                          bucket.count === 1 ? 'student' : 'students'
                        }, ${bucket.percentage}%`}
                        onMouseEnter={() => setActiveBucketIndex(index)}
                        onFocus={() => setActiveBucketIndex(index)}
                        onClick={() =>
                          setActiveBucketIndex((current) => (current === index ? null : index))
                        }
                      >
                        <span className="grade-band-metric" aria-hidden="true">
                          <span className="grade-band-count">{bucket.count}</span>
                          <span className="grade-band-pct">{bucket.percentage}%</span>
                        </span>
                        <span className="grade-band-track" aria-hidden="true">
                          <span
                            className={
                              isEmpty
                                ? 'grade-band-fill grade-band-fill--empty'
                                : 'grade-band-fill'
                            }
                            style={isEmpty ? undefined : { height: `${barHeight}%` }}
                          />
                        </span>
                        <span className="grade-band-axis">
                          <span className="grade-band-range">
                            <span className="grade-bands-dot" aria-hidden="true" />
                            <span>{bucket.range}</span>
                          </span>
                          <span className="grade-band-label" title={bucket.label}>
                            {bucket.label}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="role-empty-inline">
                  {isEmptyClassroom
                    ? 'No active students enrolled yet.'
                    : 'No score distribution records available yet.'}
                </p>
              )}
            </div>
          ) : snapshot.scoreDistribution.length > 0 ? (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <caption className="sr-only">
                  Score distribution table for {snapshot.classroomName}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Score Range</th>
                    <th scope="col">Band</th>
                    <th scope="col" className="admin-table-number">
                      Students
                    </th>
                    <th scope="col" className="admin-table-number">
                      Share
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.scoreDistribution.map((bucket, index) => {
                    const tone = gradeBandTone(index, snapshot.scoreDistribution.length);
                    return (
                      <tr key={bucket.range}>
                        <td className="font-mono font-semibold text-[#222427]">{bucket.range}</td>
                        <td>
                          <span
                            className={`inline-flex items-center gap-2 grade-band-col--${tone}`}
                          >
                            <span className="grade-bands-dot" aria-hidden="true" />
                            <span>{bucket.label}</span>
                          </span>
                        </td>
                        <td className="admin-table-number font-mono">{bucket.count}</td>
                        <td className="admin-table-number font-mono">{bucket.percentage}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="admin-empty-state">
              <h3>No grade bands recorded</h3>
              <p>
                {isEmptyClassroom
                  ? 'Score distribution bands appear once active students receive graded coursework.'
                  : 'No evaluated student scores are available for this classroom yet.'}
              </p>
            </div>
          )}
        </article>

        {/* Assessment Completion Horizontal Progress Bars */}
        <article className="admin-card">
          <div className="admin-card-header items-start">
            <div className="min-w-0">
              <p className="admin-eyebrow">MODULE PROGRESS</p>
              <h2 className="admin-card-title mt-1">Assessment Completion</h2>
              <p className="mt-1 text-[12px] text-[#60646a]">
                Completion rates and average scores across lessons, assignments, quizzes, and
                practice.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#315641]">
              <TrendingUp size={13} aria-hidden="true" />
              <span>{snapshot.completionRate}% overall</span>
            </span>
          </div>

          {snapshot.assessmentCompletion.length > 0 ? (
            <ul className="m-0 grid list-none gap-3.5 p-0">
              {snapshot.assessmentCompletion.map((item) => {
                const clamped = Math.min(100, Math.max(0, item.completionRate));
                return (
                  <li
                    key={item.id}
                    className="grid gap-1.5 border-b border-[#e7e7e5] pb-3.5 last:border-b-0 last:pb-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="text-[13px] font-semibold text-[#222427]">
                          {item.title}
                        </span>
                        <AdminStatusPill tone={assessmentTypeTone(item.type)} mono>
                          {item.type}
                        </AdminStatusPill>
                      </div>
                      <span className="font-mono text-[12px] font-bold tabular-nums text-[#222427]">
                        {item.completionRate}%
                      </span>
                    </div>

                    <div
                      className="h-2 w-full overflow-hidden rounded-full bg-[#efefec]"
                      role="progressbar"
                      aria-valuenow={Math.round(clamped)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${item.title} completion rate: ${item.completionRate}%`}
                    >
                      <div
                        className="h-full rounded-full bg-[#315641] transition-all"
                        style={{ width: `${clamped}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#60646a]">
                      <span className="font-mono tabular-nums">
                        {item.completedCount} / {item.totalCount} students completed
                      </span>
                      <div className="flex flex-wrap items-center gap-2.5 font-mono">
                        {item.averageScore !== null && (
                          <span>Avg {item.averageScore.toFixed(1)} / 10</span>
                        )}
                        {item.dueAt && (
                          <span title={`ISO UTC: ${item.dueAt}`}>
                            Due {formatVnDateOnly(item.dueAt)} UTC+7
                          </span>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="admin-empty-state">
              <h3>No assessments published</h3>
              <p>Completion bars appear once classroom modules receive student submissions.</p>
            </div>
          )}
        </article>
      </div>

      {/* Bottom Full-Width Table: Students Needing Attention */}
      <article className="admin-card">
        <div className="admin-card-header items-center">
          <div>
            <p className="admin-eyebrow">EARLY INTERVENTION SIGNALS</p>
            <h2 className="admin-card-title mt-1">Students Needing Attention</h2>
            <p className="mt-1 text-[12px] text-[#60646a]">
              Read-only ledger identifying learners with low completion, missed items, or repeated
              late submissions.
            </p>
          </div>
          <AdminStatusPill
            tone={snapshot.atRiskStudents.length > 0 ? 'amber' : 'sage'}
            dot
          >
            {snapshot.atRiskStudents.length}{' '}
            {snapshot.atRiskStudents.length === 1 ? 'student flagged' : 'students flagged'}
          </AdminStatusPill>
        </div>

        {snapshot.atRiskStudents.length > 0 ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <caption className="sr-only">
                Students needing attention in {snapshot.classroomName}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col" className="admin-table-number">
                    Completion
                  </th>
                  <th scope="col" className="admin-table-number">
                    Average Score
                  </th>
                  <th scope="col" className="admin-table-number">
                    Late
                  </th>
                  <th scope="col" className="admin-table-number">
                    Missed
                  </th>
                  <th scope="col">Attention Signal</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.atRiskStudents.map((student) => {
                  const highSeverity =
                    student.averageScore < 5.5 || student.missedCount >= 2;
                  return (
                    <tr key={student.studentId}>
                      <td>
                        <div className="font-semibold text-[#222427]">{student.fullName}</div>
                        <div className="font-mono text-[11px] text-[#60646a]">
                          @{student.username}
                        </div>
                      </td>
                      <td className="admin-table-number font-mono">
                        {student.completionRate}%
                      </td>
                      <td className="admin-table-number font-mono font-semibold text-[#222427]">
                        {student.averageScore.toFixed(1)} / 10
                      </td>
                      <td className="admin-table-number font-mono">
                        {student.lateSubmissions}
                      </td>
                      <td className="admin-table-number font-mono">
                        {student.missedCount}
                      </td>
                      <td>
                        <AdminStatusPill tone={highSeverity ? 'crimson' : 'amber'}>
                          <AlertTriangle size={11} aria-hidden="true" />
                          <span>{student.riskReason}</span>
                        </AdminStatusPill>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-empty-state">
            <h3>
              {isEmptyClassroom
                ? 'No enrolled students to evaluate'
                : 'All enrolled students are on track'}
            </h3>
            <p>
              {isEmptyClassroom
                ? `Enroll students into ${snapshot.classroomName} to monitor completion and intervention signals.`
                : `No students currently fall below completion or score thresholds in ${snapshot.classroomName}.`}
            </p>
          </div>
        )}
      </article>
    </section>
  );
}
