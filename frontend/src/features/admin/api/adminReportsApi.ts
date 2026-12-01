import { apiClient } from '@/services/apiClient';
import type { ApiResponse, PaginatedData } from '@/types/api';
import type {
  AdminChartPoint,
  AdminDashboardResponse,
} from '@/features/dashboard/api/dashboardApi';
import type {
  AdminClassAnalyticsSnapshot,
  AdminClassAssessmentCompletion,
  AdminReportColumn,
  AdminReportRow,
  AdminReportSeriesPoint,
  AdminReportTemplate,
  AdminReportTemplateKey,
} from '../types/admin';

export type AdminDashboardInterval = 'day' | 'week' | 'month';

export interface AdminDashboardReportParams {
  from?: string;
  to?: string;
  interval?: AdminDashboardInterval;
  previewSize?: number;
}

interface RawScoreBucket {
  label?: string | null;
  range?: string | null;
  count?: number | null;
  percentage?: number | null;
}

interface RawAssessmentCompletion {
  id: string;
  title?: string | null;
  kind?: string | null;
  completedCount?: number | null;
  totalCount?: number | null;
  completionRate?: number | null;
  averageScore?: number | null;
  dueAt?: string | null;
}

interface RawAtRiskStudent {
  studentId: string;
  username?: string | null;
  fullName?: string | null;
  completionRate?: number | null;
  averageScore?: number | null;
  missedCount?: number | null;
  lateCount?: number | null;
  riskReason?: string | null;
}

interface RawClassAnalyticsView {
  classroomId: string;
  classroomName?: string | null;
  classCode?: string | null;
  teacherName?: string | null;
  activeStudentCount?: number | null;
  completionRate?: number | null;
  averageScore?: number | null;
  medianScore?: number | null;
  totalSubmissions?: number | null;
  lateSubmissions?: number | null;
  onTimeRate?: number | null;
  scoreDistribution?: RawScoreBucket[] | null;
  assessmentCompletion?: RawAssessmentCompletion[] | null;
  atRiskStudents?: RawAtRiskStudent[] | null;
  generatedAt?: string | null;
}

interface RawAdminAccountView {
  id: string;
  username: string;
  fullName?: string | null;
  email: string;
  role: string;
  status: string;
  suspensionReason?: string | null;
  suspensionEndsAt?: string | null;
  loginLockedUntil?: string | null;
  activeViolationCount?: number | null;
  createdAt: string;
}

interface RawClassroomView {
  id: string;
  name: string;
  description?: string | null;
  status: string;
  classCode?: string | null;
  joiningOpen?: boolean;
  joinMode?: string | null;
  ownerId?: string | null;
  createdAt: string;
  updatedAt?: string | null;
}

interface RawCourseSummary {
  id: string;
  authorName?: string | null;
  title: string;
  level?: string | null;
  topic?: string | null;
  status: string;
  unpublishPolicy?: string | null;
  lessonCount?: number | null;
  quizCount?: number | null;
  publishedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

interface RawProblemAdminSummary {
  id: string;
  title: string;
  status?: string | null;
  publicationStatus?: string | null;
  reviewStatus?: string | null;
  difficulty?: string | null;
  tags?: string[] | null;
  languages?: string[] | null;
  authorUsername?: string | null;
  submissionCount?: number | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

interface RawPaginatedPayload<T> {
  items?: T[];
  pagination?: PaginatedData<T>['pagination'] & {
    first?: boolean;
    last?: boolean;
  };
}

export interface LiveReportDatasetResult {
  columns: AdminReportColumn[];
  rows: AdminReportRow[];
  totalElements: number;
}

const vnShortDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
});

const vnMonthLabel = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  month: 'short',
  year: '2-digit',
});

function safeNumber(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function normalizeAssessmentType(
  rawKind: string | null | undefined,
): AdminClassAssessmentCompletion['type'] {
  const upper = rawKind?.trim().toUpperCase();
  if (upper === 'LESSON' || upper === 'ASSIGNMENT' || upper === 'QUIZ' || upper === 'PRACTICE') {
    return upper;
  }
  return 'ASSIGNMENT';
}

function formatBucketLabel(startsAt: string, interval: string): string {
  const date = new Date(startsAt);
  if (!Number.isFinite(date.getTime())) return startsAt.slice(0, 10);
  if (interval === 'month') {
    return vnMonthLabel.format(date);
  }
  return vnShortDate.format(date);
}

function sumField(points: readonly AdminChartPoint[], pick: (point: AdminChartPoint) => number): number {
  return points.reduce((acc, point) => acc + safeNumber(pick(point)), 0);
}

export const LIVE_REPORT_COLUMNS: Record<AdminReportTemplateKey, AdminReportColumn[]> = {
  USERS: [
    { key: 'role', label: 'Role' },
    { key: 'username', label: 'Username' },
    { key: 'fullName', label: 'Full Name' },
    { key: 'email', label: 'Email' },
    { key: 'status', label: 'Account Status' },
    { key: 'activeViolationCount', label: 'Active Violations' },
    { key: 'createdAt', label: 'Created (UTC+7)' },
  ],
  CLASSROOMS: [
    { key: 'status', label: 'Status' },
    { key: 'name', label: 'Classroom Name' },
    { key: 'classCode', label: 'Class Code' },
    { key: 'joinMode', label: 'Join Mode' },
    { key: 'joiningOpen', label: 'Joining Open' },
    { key: 'createdAt', label: 'Created (UTC+7)' },
    { key: 'updatedAt', label: 'Updated (UTC+7)' },
  ],
  CONTENT: [
    { key: 'contentType', label: 'Content Type' },
    { key: 'title', label: 'Title' },
    { key: 'author', label: 'Author' },
    { key: 'publicationStatus', label: 'Publication Status' },
    { key: 'reviewOrLevel', label: 'Review / Level' },
    { key: 'activityMetric', label: 'Lessons / Submissions' },
    { key: 'updatedAt', label: 'Updated (UTC+7)' },
  ],
  JUDGE: [
    { key: 'period', label: 'Period (UTC+7)' },
    { key: 'startsAt', label: 'Bucket Start (UTC+7)' },
    { key: 'endsAt', label: 'Bucket End (UTC+7)' },
    { key: 'officialSubmissionCount', label: 'Official Submissions' },
    { key: 'studentCreatedCount', label: 'New Students' },
    { key: 'classroomCreatedCount', label: 'New Classrooms' },
  ],
};

export function buildJudgeDatasetFromDashboard(
  dashboard: AdminDashboardResponse,
): LiveReportDatasetResult {
  const interval = dashboard.charts?.interval ?? 'week';
  const items = dashboard.charts?.items ?? [];

  const rows: AdminReportRow[] =
    items.length > 0
      ? items.map((point) => ({
          period: formatBucketLabel(point.startsAt, interval),
          startsAt: point.startsAt,
          endsAt: point.endsAt,
          officialSubmissionCount: safeNumber(point.officialSubmissionCount),
          studentCreatedCount: safeNumber(point.studentCreatedCount),
          classroomCreatedCount: safeNumber(point.classroomCreatedCount),
        }))
      : [
          {
            period: 'Total',
            startsAt: dashboard.charts?.from ?? dashboard.generatedAt,
            endsAt: dashboard.charts?.to ?? dashboard.generatedAt,
            officialSubmissionCount: safeNumber(dashboard.totals?.officialSubmissionCount),
            studentCreatedCount: safeNumber(dashboard.totals?.studentCount),
            classroomCreatedCount: safeNumber(dashboard.totals?.classroomCount),
          },
        ];

  return {
    columns: LIVE_REPORT_COLUMNS.JUDGE,
    rows,
    totalElements: rows.length,
  };
}

export function buildLiveReportTemplates(
  dashboard: AdminDashboardResponse,
  rowsByTemplate: Partial<Record<AdminReportTemplateKey, AdminReportRow[]>> = {},
): AdminReportTemplate[] {
  const totals = dashboard.totals;
  const pending = dashboard.pendingTeacherContributions;
  const moderation = dashboard.accountModeration;
  const chartItems = dashboard.charts?.items ?? [];
  const interval = dashboard.charts?.interval ?? 'week';

  const totalAccounts = safeNumber(totals.studentCount) + safeNumber(totals.teacherCount);
  const newUsersInWindow = sumField(
    chartItems,
    (pt) => safeNumber(pt.studentCreatedCount) + safeNumber(pt.teacherCreatedCount),
  );
  const classroomsInWindow = sumField(chartItems, (pt) => pt.classroomCreatedCount);
  const publishedContentTotal =
    safeNumber(totals.publicCourseCount) + safeNumber(totals.publicProblemCount);
  const pendingContentTotal = safeNumber(pending.courseCount) + safeNumber(pending.problemCount);
  const submissionsInWindow = sumField(chartItems, (pt) => pt.officialSubmissionCount);

  const userSeries: AdminReportSeriesPoint[] = chartItems.map((pt) => ({
    label: formatBucketLabel(pt.startsAt, interval),
    value: safeNumber(pt.studentCreatedCount) + safeNumber(pt.teacherCreatedCount),
    secondaryValue: safeNumber(pt.teacherCreatedCount),
    date: pt.startsAt,
  }));

  const classroomSeries: AdminReportSeriesPoint[] = chartItems.map((pt) => ({
    label: formatBucketLabel(pt.startsAt, interval),
    value: safeNumber(pt.classroomCreatedCount),
    secondaryValue: safeNumber(pt.studentCreatedCount),
    date: pt.startsAt,
  }));

  const contentSeries: AdminReportSeriesPoint[] = chartItems.map((pt) => ({
    label: formatBucketLabel(pt.startsAt, interval),
    value: safeNumber(pt.publicCourseCreatedCount) + safeNumber(pt.publicProblemCreatedCount),
    secondaryValue: safeNumber(pt.publicProblemCreatedCount),
    date: pt.startsAt,
  }));

  const judgeSeries: AdminReportSeriesPoint[] = chartItems.map((pt) => ({
    label: formatBucketLabel(pt.startsAt, interval),
    value: safeNumber(pt.officialSubmissionCount),
    secondaryValue: safeNumber(pt.studentCreatedCount),
    date: pt.startsAt,
  }));

  const judgeDataset = buildJudgeDatasetFromDashboard(dashboard);

  return [
    {
      key: 'USERS',
      title: 'Platform Accounts & Moderation',
      subtitle: 'Live Student & Teacher accounts from /admin/accounts',
      description: `Tracks new account registrations across UTC+7 buckets (${safeNumber(moderation.suspendedAccountCount)} suspended, ${safeNumber(moderation.lockedAccountCount)} locked, ${safeNumber(moderation.confirmedViolationAccountCount)} with active violations).`,
      metricLabel: 'Total Accounts',
      metricValue: totalAccounts.toLocaleString('en-US'),
      deltaLabel: `+${newUsersInWindow.toLocaleString('en-US')} in window · ${safeNumber(totals.studentCount)} S / ${safeNumber(totals.teacherCount)} T`,
      series: userSeries,
      columns: LIVE_REPORT_COLUMNS.USERS,
      rows: rowsByTemplate.USERS ?? [],
    },
    {
      key: 'CLASSROOMS',
      title: 'Classroom Roster & Access',
      subtitle: 'Live classrooms and enrollment policies from /classrooms',
      description: 'Summarizes active and archived classrooms, join modes, and classroom creation velocity across UTC+7 periods.',
      metricLabel: 'Classrooms',
      metricValue: safeNumber(totals.classroomCount).toLocaleString('en-US'),
      deltaLabel: `+${classroomsInWindow.toLocaleString('en-US')} created in window`,
      series: classroomSeries,
      columns: LIVE_REPORT_COLUMNS.CLASSROOMS,
      rows: rowsByTemplate.CLASSROOMS ?? [],
    },
    {
      key: 'CONTENT',
      title: 'Public Catalog & Moderation',
      subtitle: 'Published courses & problems from /admin/courses and /admin/problems',
      description: 'Combines public courses and practice problems with publication state, review status, and submission/lesson volume.',
      metricLabel: 'Published Items',
      metricValue: publishedContentTotal.toLocaleString('en-US'),
      deltaLabel: `${safeNumber(totals.publicCourseCount)} courses · ${safeNumber(totals.publicProblemCount)} problems · ${pendingContentTotal} pending`,
      series: contentSeries,
      columns: LIVE_REPORT_COLUMNS.CONTENT,
      rows: rowsByTemplate.CONTENT ?? [],
    },
    {
      key: 'JUDGE',
      title: 'Official Submissions & Judge Volume',
      subtitle: 'Live submission time-series from /admin/dashboard charts',
      description: 'Counts official submitted assignment attempts, quiz attempts, and practice/public code judge submissions across UTC+7 intervals.',
      metricLabel: 'Official Submissions',
      metricValue: safeNumber(totals.officialSubmissionCount).toLocaleString('en-US'),
      deltaLabel: `${submissionsInWindow.toLocaleString('en-US')} submissions in selected window`,
      series: judgeSeries,
      columns: judgeDataset.columns,
      rows: rowsByTemplate.JUDGE ?? judgeDataset.rows,
    },
  ];
}

function buildDashboardQueryParams(
  params?: AdminDashboardReportParams,
): Record<string, string | number> {
  const query: Record<string, string | number> = {};
  if (params?.from) query.from = params.from;
  if (params?.to) query.to = params.to;
  if (params?.interval) query.interval = params.interval;
  if (
    typeof params?.previewSize === 'number' &&
    Number.isFinite(params.previewSize) &&
    params.previewSize >= 1 &&
    params.previewSize <= 20
  ) {
    query.previewSize = Math.trunc(params.previewSize);
  }
  return query;
}

export const adminReportKeys = {
  all: ['admin', 'reports'] as const,
  dashboard: (params?: AdminDashboardReportParams) =>
    [...adminReportKeys.all, 'dashboard', params ?? {}] as const,
  classAnalytics: (classroomId: string) =>
    [...adminReportKeys.all, 'class-analytics', classroomId] as const,
  dataset: (templateKey: AdminReportTemplateKey) =>
    [...adminReportKeys.all, 'dataset', templateKey] as const,
};

export const adminReportsApi = {
  getAdminDashboard: async (
    params?: AdminDashboardReportParams,
    signal?: AbortSignal,
  ): Promise<AdminDashboardResponse> => {
    const response = await apiClient.get<ApiResponse<AdminDashboardResponse>>('/admin/dashboard', {
      params: buildDashboardQueryParams(params),
      signal,
    });
    return response.data.data;
  },

  getClassAnalytics: async (
    classroomId: string,
    signal?: AbortSignal,
  ): Promise<AdminClassAnalyticsSnapshot> => {
    const response = await apiClient.get<ApiResponse<RawClassAnalyticsView>>(
      `/admin/reports/classrooms/${encodeURIComponent(classroomId)}/analytics`,
      { signal },
    );
    const raw = response.data.data;

    return {
      classroomId: raw.classroomId || classroomId,
      classroomName: raw.classroomName?.trim() || 'Classroom',
      classroomCode: raw.classCode?.trim() || '—',
      teacherName: raw.teacherName?.trim() || '—',
      studentCount: safeNumber(raw.activeStudentCount),
      completionRate: safeNumber(raw.completionRate),
      averageScore: safeNumber(raw.averageScore),
      medianScore: safeNumber(raw.medianScore),
      totalSubmissions: safeNumber(raw.totalSubmissions),
      lateSubmissions: safeNumber(raw.lateSubmissions),
      onTimeRate: safeNumber(raw.onTimeRate),
      scoreDistribution: (raw.scoreDistribution ?? []).map((bucket) => ({
        label: bucket.label?.trim() || 'Band',
        range: bucket.range?.trim() || '—',
        count: safeNumber(bucket.count),
        percentage: safeNumber(bucket.percentage),
      })),
      assessmentCompletion: (raw.assessmentCompletion ?? []).map((item) => ({
        id: String(item.id),
        title: item.title?.trim() || 'Untitled item',
        type: normalizeAssessmentType(item.kind),
        completedCount: safeNumber(item.completedCount),
        totalCount: safeNumber(item.totalCount),
        completionRate: safeNumber(item.completionRate),
        averageScore:
          typeof item.averageScore === 'number' && Number.isFinite(item.averageScore)
            ? item.averageScore
            : null,
        dueAt: item.dueAt?.trim() || null,
      })),
      atRiskStudents: (raw.atRiskStudents ?? []).map((student) => ({
        studentId: String(student.studentId),
        username: student.username?.trim() || 'unknown',
        fullName: student.fullName?.trim() || student.username?.trim() || 'Student',
        completionRate: safeNumber(student.completionRate),
        averageScore: safeNumber(student.averageScore),
        lateSubmissions: safeNumber(student.lateCount),
        missedCount: safeNumber(student.missedCount),
        riskReason: student.riskReason?.trim() || 'Needs attention',
      })),
      updatedAt: raw.generatedAt?.trim() || new Date().toISOString(),
    };
  },

  fetchUsersDataset: async (signal?: AbortSignal): Promise<LiveReportDatasetResult> => {
    const response = await apiClient.get<ApiResponse<RawPaginatedPayload<RawAdminAccountView>>>(
      '/admin/accounts',
      { params: { page: 0, size: 100 }, signal },
    );
    const payload = response.data.data;
    const items = Array.isArray(payload?.items) ? payload.items : [];
    const rows: AdminReportRow[] = items.map((account) => ({
      role: account.role,
      username: account.username,
      fullName: account.fullName?.trim() || account.username,
      email: account.email,
      status: account.status,
      activeViolationCount: safeNumber(account.activeViolationCount),
      createdAt: account.createdAt,
    }));

    return {
      columns: LIVE_REPORT_COLUMNS.USERS,
      rows,
      totalElements: safeNumber(payload?.pagination?.totalElements) || rows.length,
    };
  },

  fetchClassroomsDataset: async (signal?: AbortSignal): Promise<LiveReportDatasetResult> => {
    const response = await apiClient.get<ApiResponse<RawPaginatedPayload<RawClassroomView>>>(
      '/classrooms',
      { params: { page: 0, size: 100 }, signal },
    );
    const payload = response.data.data;
    const items = Array.isArray(payload?.items) ? payload.items : [];
    const rows: AdminReportRow[] = items.map((classroom) => ({
      status: classroom.status,
      name: classroom.name,
      classCode: classroom.classCode?.trim() || '—',
      joinMode: classroom.joinMode?.trim() || '—',
      joiningOpen: Boolean(classroom.joiningOpen),
      createdAt: classroom.createdAt,
      updatedAt: classroom.updatedAt ?? classroom.createdAt,
    }));

    return {
      columns: LIVE_REPORT_COLUMNS.CLASSROOMS,
      rows,
      totalElements: safeNumber(payload?.pagination?.totalElements) || rows.length,
    };
  },

  fetchContentDataset: async (signal?: AbortSignal): Promise<LiveReportDatasetResult> => {
    const [coursesRes, problemsRes] = await Promise.all([
      apiClient.get<ApiResponse<RawPaginatedPayload<RawCourseSummary>>>('/admin/courses', {
        params: { page: 0, size: 100 },
        signal,
      }),
      apiClient.get<ApiResponse<RawPaginatedPayload<RawProblemAdminSummary>>>('/admin/problems', {
        params: { scope: 'ALL', page: 0, size: 100 },
        signal,
      }),
    ]);

    const courseItems = Array.isArray(coursesRes.data.data?.items)
      ? coursesRes.data.data.items
      : [];
    const problemItems = Array.isArray(problemsRes.data.data?.items)
      ? problemsRes.data.data.items
      : [];

    const courseRows: AdminReportRow[] = courseItems.map((course) => ({
      contentType: 'COURSE',
      title: course.title,
      author: course.authorName?.trim() || '—',
      publicationStatus: course.status,
      reviewOrLevel: course.level?.trim() || '—',
      activityMetric: `${safeNumber(course.lessonCount)} lessons · ${safeNumber(course.quizCount)} quizzes`,
      updatedAt: course.updatedAt ?? course.createdAt ?? null,
    }));

    const problemRows: AdminReportRow[] = problemItems.map((problem) => ({
      contentType: 'PROBLEM',
      title: problem.title,
      author: problem.authorUsername?.trim() || '—',
      publicationStatus: problem.publicationStatus?.trim() || problem.status?.trim() || '—',
      reviewOrLevel: [problem.reviewStatus, problem.difficulty].filter(Boolean).join(' · ') || '—',
      activityMetric: `${safeNumber(problem.submissionCount).toLocaleString('en-US')} submissions`,
      updatedAt: problem.updatedAt ?? problem.createdAt ?? null,
    }));

    const rows = [...courseRows, ...problemRows];
    const totalElements =
      (safeNumber(coursesRes.data.data?.pagination?.totalElements) || courseRows.length) +
      (safeNumber(problemsRes.data.data?.pagination?.totalElements) || problemRows.length);

    return {
      columns: LIVE_REPORT_COLUMNS.CONTENT,
      rows,
      totalElements,
    };
  },

  fetchTemplateDataset: async (
    templateKey: AdminReportTemplateKey,
    dashboard?: AdminDashboardResponse,
    signal?: AbortSignal,
  ): Promise<LiveReportDatasetResult> => {
    switch (templateKey) {
      case 'USERS':
        return adminReportsApi.fetchUsersDataset(signal);
      case 'CLASSROOMS':
        return adminReportsApi.fetchClassroomsDataset(signal);
      case 'CONTENT':
        return adminReportsApi.fetchContentDataset(signal);
      case 'JUDGE': {
        const snapshot = dashboard ?? (await adminReportsApi.getAdminDashboard(undefined, signal));
        return buildJudgeDatasetFromDashboard(snapshot);
      }
    }
  },
};
