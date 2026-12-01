import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  Flag,
  Globe,
  Image as ImageIcon,
  RefreshCw,
  Search,
  Settings,
} from 'lucide-react';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import type { PaginatedData } from '@/types/api';
import {
  AdminKpiStrip,
  AdminPageHeader,
  AdminPrototypeBanner,
  AdminStatusPill,
  type AdminKpiItem,
} from '../components/AdminEditorialPrimitives';
import { CourseReviewDrawer } from '../components/CourseReviewDrawer';
import { ProblemReviewDrawer } from '../components/ProblemReviewDrawer';
import { ProblemReportDrawer } from '../components/ProblemReportDrawer';
import {
  adminModerationApi,
  adminModerationKeys,
  formatBackendReportReason,
  getModerationApiErrorMessage,
  mapUnpublishPolicyFromBackend,
  resolvePaginationBounds,
  type BackendCourseContributionSummary,
  type BackendCourseReviewStatus,
  type BackendCourseSummary,
  type BackendProblemAdminSummary,
  type BackendProblemReport,
  type BackendProblemReviewStatus,
} from '../api/adminModerationApi';
import { resetAdminMockStore, useAdminMockStore } from '../store/adminMockStore';
import type {
  AdminCourseItem,
  AdminProblemDifficulty,
  AdminProblemItem,
  ProblemReportItem,
  ProblemReportStatus,
  PublicationStatus,
  ReviewStatus,
} from '../types/admin';
import { formatUtcToVn } from '../utils/adminFormatters';
import '../styles/admin-editorial.css';
import '@/features/dashboard/styles/role-dashboard.css';
import '@/features/classroom/styles/classroom.css';

type ModerationTab = 'courses' | 'problems' | 'reports';
type CourseReviewFilter = 'ALL' | ReviewStatus;
type ProblemReviewFilter = 'ALL' | BackendProblemReviewStatus;
type PublicationStatusFilter = 'ALL' | PublicationStatus;
type ReportStatusFilter = 'ALL' | ProblemReportStatus;
type PillTone = 'sage' | 'amber' | 'crimson' | 'neutral' | 'ink';

const PAGE_SIZE = 20;

interface LiveCourseRow {
  id: string;
  title: string;
  authorLabel: string;
  revisionNumber: number | null;
  lessonCount: number | null;
  quizCount: number | null;
  level: string | null;
  topic: string | null;
  reviewStatus: BackendCourseReviewStatus;
  publicationStatus: PublicationStatus;
  updatedAt: string;
  drawerCourse: AdminCourseItem;
}

interface LiveProblemRow {
  id: string;
  title: string;
  authorUsername: string;
  difficulty: AdminProblemDifficulty;
  tags: string[];
  languages: string[];
  submissionCount: number;
  reviewStatus: BackendProblemReviewStatus;
  publicationStatus: PublicationStatus;
  updatedAt: string;
  drawerProblem: AdminProblemItem;
}

interface LiveReportRow {
  id: string;
  hasImage: boolean;
  drawerReport: ProblemReportItem;
}

function parseModerationTab(raw: string | null): ModerationTab {
  if (raw === 'problems' || raw === 'reports') return raw;
  return 'courses';
}

function getReviewTone(status: BackendCourseReviewStatus | BackendProblemReviewStatus): PillTone {
  switch (status) {
    case 'APPROVED':
      return 'sage';
    case 'PENDING_REVIEW':
    case 'CHANGES_REQUESTED':
      return 'amber';
    case 'REJECTED':
      return 'crimson';
    case 'DRAFT':
      return 'neutral';
  }
}

function getReviewLabel(status: BackendCourseReviewStatus | BackendProblemReviewStatus): string {
  switch (status) {
    case 'PENDING_REVIEW':
      return 'Pending Review';
    case 'APPROVED':
      return 'Approved';
    case 'CHANGES_REQUESTED':
      return 'Changes Requested';
    case 'REJECTED':
      return 'Rejected';
    case 'DRAFT':
      return 'Draft';
  }
}

function getPublicationTone(status: PublicationStatus): PillTone {
  switch (status) {
    case 'PUBLISHED':
      return 'sage';
    case 'DRAFT':
      return 'neutral';
    case 'UNPUBLISHED':
      return 'amber';
    case 'ARCHIVED':
      return 'ink';
  }
}

function getPublicationLabel(status: PublicationStatus): string {
  switch (status) {
    case 'DRAFT':
      return 'Draft';
    case 'PUBLISHED':
      return 'Published';
    case 'UNPUBLISHED':
      return 'Unpublished';
    case 'ARCHIVED':
      return 'Archived';
  }
}

function getDifficultyTone(difficulty: AdminProblemDifficulty): PillTone {
  switch (difficulty) {
    case 'EASY':
      return 'sage';
    case 'MEDIUM':
      return 'amber';
    case 'HARD':
      return 'crimson';
  }
}

function getReportTone(status: ProblemReportStatus): PillTone {
  switch (status) {
    case 'OPEN':
      return 'amber';
    case 'IN_REVIEW':
      return 'ink';
    case 'RESOLVED':
      return 'sage';
    case 'REJECTED':
      return 'crimson';
  }
}

function getReportLabel(status: ProblemReportStatus): string {
  switch (status) {
    case 'OPEN':
      return 'Open';
    case 'IN_REVIEW':
      return 'In Review';
    case 'RESOLVED':
      return 'Resolved';
    case 'REJECTED':
      return 'Rejected';
  }
}

function toReviewStatusFallback(status: BackendCourseReviewStatus | BackendProblemReviewStatus): ReviewStatus {
  return status === 'DRAFT' ? 'PENDING_REVIEW' : status;
}

function mapCourseSummaryToLiveRow(
  summary: BackendCourseSummary,
  pendingContribution?: BackendCourseContributionSummary,
): LiveCourseRow {
  const reviewStatus: BackendCourseReviewStatus = pendingContribution
    ? pendingContribution.status
    : summary.status === 'PUBLISHED'
      ? 'APPROVED'
      : 'DRAFT';
  const mappedPolicy = mapUnpublishPolicyFromBackend(summary.unpublishPolicy);

  return {
    id: summary.id,
    title: summary.title,
    authorLabel: summary.authorName || 'Unknown author',
    revisionNumber: pendingContribution?.revisionNo ?? null,
    lessonCount: summary.lessonCount,
    quizCount: summary.quizCount,
    level: summary.level,
    topic: summary.topic,
    reviewStatus,
    publicationStatus: summary.status,
    updatedAt: summary.updatedAt,
    drawerCourse: {
      id: summary.id,
      title: summary.title,
      slug: summary.id,
      authorUsername: summary.authorName || 'author',
      revisionNumber: pendingContribution?.revisionNo ?? 1,
      lessonCount: summary.lessonCount,
      linkedProblemCount: 0,
      enrolledCount: 0,
      summary: summary.description ?? '',
      changeSummary: pendingContribution?.reason ?? '',
      reviewStatus: toReviewStatusFallback(reviewStatus),
      publicationStatus: summary.status,
      unpublishPolicy: mappedPolicy,
      updatedAt: summary.updatedAt,
      reviewReason: pendingContribution?.reason ?? null,
    },
  };
}

function mapCourseReviewToLiveRow(contribution: BackendCourseContributionSummary): LiveCourseRow {
  return {
    id: contribution.courseId,
    title: contribution.title,
    authorLabel: contribution.authorName || 'Unknown author',
    revisionNumber: contribution.revisionNo,
    lessonCount: null,
    quizCount: null,
    level: null,
    topic: null,
    reviewStatus: contribution.status,
    publicationStatus: contribution.publicationStatus,
    updatedAt: contribution.updatedAt,
    drawerCourse: {
      id: contribution.courseId,
      title: contribution.title,
      slug: contribution.courseId,
      authorUsername: contribution.authorName || 'author',
      revisionNumber: contribution.revisionNo,
      lessonCount: 0,
      linkedProblemCount: 0,
      enrolledCount: 0,
      summary: '',
      changeSummary: contribution.reason ?? '',
      reviewStatus: toReviewStatusFallback(contribution.status),
      publicationStatus: contribution.publicationStatus,
      unpublishPolicy: null,
      updatedAt: contribution.updatedAt,
      reviewReason: contribution.reason,
    },
  };
}

function mapProblemSummaryToLiveRow(summary: BackendProblemAdminSummary): LiveProblemRow {
  const authorUsername = summary.authorUsername || 'unknown';
  return {
    id: summary.id,
    title: summary.title,
    authorUsername,
    difficulty: summary.difficulty,
    tags: summary.tags ?? [],
    languages: summary.languages ?? [],
    submissionCount: summary.submissionCount,
    reviewStatus: summary.reviewStatus,
    publicationStatus: summary.publicationStatus,
    updatedAt: summary.updatedAt,
    drawerProblem: {
      id: summary.id,
      title: summary.title,
      slug: summary.id,
      authorUsername,
      difficulty: summary.difficulty,
      tags: summary.tags ?? [],
      languages: summary.languages ?? [],
      timeLimitMs: 2000,
      memoryLimitMb: 256,
      sampleCaseCount: 0,
      hiddenCaseCount: 0,
      submissionCount: summary.submissionCount,
      statementPreview: '',
      sampleInput: '',
      sampleOutput: '',
      reviewStatus: toReviewStatusFallback(summary.reviewStatus),
      publicationStatus: summary.publicationStatus,
      unpublishPolicy: null,
      updatedAt: summary.updatedAt,
      reviewReason: summary.reviewReason,
    },
  };
}

function mapBackendReportToLiveRow(report: BackendProblemReport): LiveReportRow {
  const code = `RPT-${report.id.slice(0, 8).toUpperCase()}`;
  return {
    id: report.id,
    hasImage: report.hasImage,
    drawerReport: {
      id: report.id,
      code,
      problemId: report.problemId,
      problemTitle: report.problemTitle || `Problem ${report.problemId.slice(0, 8)}`,
      reporterUsername: report.reporterUsername || report.reporterId.slice(0, 8),
      reporterRole: 'STUDENT',
      reason: report.reason,
      description: report.description,
      status: report.status,
      resolutionNote: null,
      createdAt: report.createdAt,
      updatedAt: report.updatedAt,
    },
  };
}

function useDebouncedValue(value: string, delayMs: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

const MODERATION_TABS: readonly ModerationTab[] = ['courses', 'problems', 'reports'];

const ledgerListStyle = {
  listStyle: 'none' as const,
  margin: 0,
  padding: 0,
};

const ledgerButtonStyle = {
  width: '100%',
  textAlign: 'left' as const,
  cursor: 'pointer',
};

function ModerationListSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} style={{ display: 'grid', gap: 10, padding: '8px 0' }}>
      {[0, 1, 2, 3].map((row) => (
        <div
          key={row}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            padding: '14px 16px',
            borderRadius: 9,
            border: '1px solid var(--dash-line)',
            background: 'var(--admin-paper)',
          }}
        >
          <div style={{ display: 'grid', gap: 8, flex: 1 }}>
            <div
              style={{
                height: 14,
                width: `${52 + (row % 3) * 14}%`,
                borderRadius: 4,
                background: 'var(--dash-line)',
              }}
            />
            <div
              style={{
                height: 11,
                width: `${34 + (row % 2) * 16}%`,
                borderRadius: 4,
                background: 'var(--dash-hover)',
              }}
            />
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <div style={{ height: 22, width: 78, borderRadius: 999, background: 'var(--dash-line)' }} />
            <div style={{ height: 22, width: 64, borderRadius: 999, background: 'var(--dash-hover)' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function ModerationErrorAlert({
  error,
  fallback,
  onRetry,
}: {
  error: unknown;
  fallback: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
        padding: '14px 16px',
        borderRadius: 9,
        border: '1px solid #eed2d8',
        background: 'var(--admin-crimson-surface)',
        color: 'var(--admin-crimson)',
        fontSize: 13,
      }}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        <AlertTriangle size={16} aria-hidden="true" />
        {getModerationApiErrorMessage(error, fallback)}
      </span>
      <button type="button" className="admin-btn admin-btn-secondary" onClick={onRetry}>
        <RefreshCw size={14} aria-hidden="true" />
        Retry
      </button>
    </div>
  );
}

function ModerationPaginationBar({
  pagination,
  isFetching,
  onPageChange,
}: {
  pagination: PaginatedData<unknown>['pagination'] | undefined;
  isFetching: boolean;
  onPageChange: (nextPage: number) => void;
}) {
  if (!pagination || pagination.totalElements === 0) return null;
  const { isFirst, isLast } = resolvePaginationBounds(pagination);
  const totalPages = Math.max(1, pagination.totalPages);

  return (
    <nav
      aria-label="Pagination"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 10,
        marginTop: 14,
        paddingTop: 12,
        borderTop: '1px solid var(--dash-line)',
      }}
    >
      <span style={{ fontSize: 12, color: 'var(--admin-secondary-ink)', fontFamily: 'var(--admin-mono)' }}>
        Page {pagination.page + 1} of {totalPages} · {pagination.totalElements.toLocaleString('en-US')}{' '}
        total{isFetching ? ' · Updating...' : ''}
      </span>
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          type="button"
          className="admin-btn admin-btn-secondary"
          disabled={isFirst || isFetching}
          onClick={() => onPageChange(Math.max(0, pagination.page - 1))}
        >
          <ChevronLeft size={14} aria-hidden="true" />
          Previous
        </button>
        <button
          type="button"
          className="admin-btn admin-btn-secondary"
          disabled={isLast || isFetching}
          onClick={() => onPageChange(pagination.page + 1)}
        >
          Next
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}

export function AdminContentModerationPage() {
  const isDemoMode = useIsDemoMode();
  const { courses, problems, problemReports } = useAdminMockStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const baseId = useId();

  const activeTab = parseModerationTab(searchParams.get('tab'));

  const [courseReviewFilter, setCourseReviewFilter] = useState<CourseReviewFilter>('ALL');
  const [coursePubFilter, setCoursePubFilter] = useState<PublicationStatusFilter>('ALL');
  const [courseQuery, setCourseQuery] = useState('');
  const [coursePage, setCoursePage] = useState(0);

  const [problemReviewFilter, setProblemReviewFilter] = useState<ProblemReviewFilter>('ALL');
  const [problemPubFilter, setProblemPubFilter] = useState<PublicationStatusFilter>('ALL');
  const [problemQuery, setProblemQuery] = useState('');
  const [problemPage, setProblemPage] = useState(0);

  const [reportStatusFilter, setReportStatusFilter] = useState<ReportStatusFilter>('ALL');
  const [reportQuery, setReportQuery] = useState('');
  const [reportPage, setReportPage] = useState(0);

  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [selectedProblemId, setSelectedProblemId] = useState<string | null>(null);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);

  const [selectedLiveCourseSnapshot, setSelectedLiveCourseSnapshot] =
    useState<AdminCourseItem | null>(null);
  const [selectedLiveProblemSnapshot, setSelectedLiveProblemSnapshot] = useState<{
    item: AdminProblemItem;
    reviewStatus: BackendProblemReviewStatus;
  } | null>(null);
  const [selectedLiveReportSnapshot, setSelectedLiveReportSnapshot] =
    useState<LiveReportRow | null>(null);

  const [pageNotice, setPageNotice] = useState<string | null>(null);

  const debouncedCourseQuery = useDebouncedValue(courseQuery.trim(), 250);
  const debouncedProblemQuery = useDebouncedValue(problemQuery.trim(), 250);

  useEffect(() => {
    setCoursePage(0);
  }, [debouncedCourseQuery, courseReviewFilter, coursePubFilter]);

  useEffect(() => {
    setProblemPage(0);
  }, [debouncedProblemQuery, problemReviewFilter, problemPubFilter]);

  // ---- Live Backend Queries (TanStack Query v5) ----

  const livePendingCourseReviewsQuery = useQuery({
    queryKey: adminModerationKeys.courseReviews({ status: 'PENDING_REVIEW', page: 0, size: 100 }),
    queryFn: () =>
      adminModerationApi.listCourseReviews({ status: 'PENDING_REVIEW', page: 0, size: 100 }),
    enabled: !isDemoMode,
  });

  const liveCoursesTotalQuery = useQuery({
    queryKey: adminModerationKeys.courses({ page: 0, size: 1 }),
    queryFn: () => adminModerationApi.listCourses({ page: 0, size: 1 }),
    enabled: !isDemoMode,
  });

  const livePublishedCoursesCountQuery = useQuery({
    queryKey: adminModerationKeys.courses({ status: 'PUBLISHED', page: 0, size: 1 }),
    queryFn: () => adminModerationApi.listCourses({ status: 'PUBLISHED', page: 0, size: 1 }),
    enabled: !isDemoMode,
  });

  const liveCoursesListQuery = useQuery({
    queryKey: adminModerationKeys.courses({
      status: coursePubFilter === 'ALL' ? undefined : coursePubFilter,
      q: debouncedCourseQuery || undefined,
      page: coursePage,
      size: PAGE_SIZE,
    }),
    queryFn: () =>
      adminModerationApi.listCourses({
        status: coursePubFilter === 'ALL' ? undefined : coursePubFilter,
        q: debouncedCourseQuery || undefined,
        page: coursePage,
        size: PAGE_SIZE,
      }),
    enabled: !isDemoMode && activeTab === 'courses' && courseReviewFilter === 'ALL',
  });

  const liveCourseReviewsTabQuery = useQuery({
    queryKey: adminModerationKeys.courseReviews({
      status: courseReviewFilter === 'ALL' ? 'PENDING_REVIEW' : courseReviewFilter,
      page: coursePage,
      size: PAGE_SIZE,
    }),
    queryFn: () =>
      adminModerationApi.listCourseReviews({
        status: courseReviewFilter === 'ALL' ? 'PENDING_REVIEW' : courseReviewFilter,
        page: coursePage,
        size: PAGE_SIZE,
      }),
    enabled: !isDemoMode && activeTab === 'courses' && courseReviewFilter !== 'ALL',
  });

  const livePendingProblemsCountQuery = useQuery({
    queryKey: adminModerationKeys.problems({ scope: 'PENDING_REVIEW', page: 0, size: 1 }),
    queryFn: () =>
      adminModerationApi.listProblems({ scope: 'PENDING_REVIEW', page: 0, size: 1 }),
    enabled: !isDemoMode,
  });

  const liveProblemsTotalQuery = useQuery({
    queryKey: adminModerationKeys.problems({ scope: 'ALL', page: 0, size: 1 }),
    queryFn: () => adminModerationApi.listProblems({ scope: 'ALL', page: 0, size: 1 }),
    enabled: !isDemoMode,
  });

  const livePublishedProblemsCountQuery = useQuery({
    queryKey: adminModerationKeys.problems({
      scope: 'ALL',
      status: 'PUBLISHED',
      page: 0,
      size: 1,
    }),
    queryFn: () =>
      adminModerationApi.listProblems({
        scope: 'ALL',
        status: 'PUBLISHED',
        page: 0,
        size: 1,
      }),
    enabled: !isDemoMode,
  });

  const liveProblemsListQuery = useQuery({
    queryKey: adminModerationKeys.problems({
      scope: 'ALL',
      status: problemPubFilter === 'ALL' ? undefined : problemPubFilter,
      reviewStatus: problemReviewFilter === 'ALL' ? undefined : problemReviewFilter,
      q: debouncedProblemQuery || undefined,
      page: problemPage,
      size: PAGE_SIZE,
    }),
    queryFn: () =>
      adminModerationApi.listProblems({
        scope: 'ALL',
        status: problemPubFilter === 'ALL' ? undefined : problemPubFilter,
        reviewStatus: problemReviewFilter === 'ALL' ? undefined : problemReviewFilter,
        q: debouncedProblemQuery || undefined,
        page: problemPage,
        size: PAGE_SIZE,
      }),
    enabled: !isDemoMode && activeTab === 'problems',
  });

  const liveReportsListQuery = useQuery({
    queryKey: adminModerationKeys.reports({ page: reportPage, size: PAGE_SIZE }),
    queryFn: () => adminModerationApi.listReports({ page: reportPage, size: PAGE_SIZE }),
    enabled: !isDemoMode,
  });

  // ---- Tab & Demo Handlers ----

  const handleSelectTab = useCallback(
    (tab: ModerationTab) => {
      const next = new URLSearchParams(searchParams);
      next.set('tab', tab);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const handleTabKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
      let nextIndex: number | null = null;
      if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % MODERATION_TABS.length;
      else if (event.key === 'ArrowLeft') {
        nextIndex = (currentIndex - 1 + MODERATION_TABS.length) % MODERATION_TABS.length;
      } else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = MODERATION_TABS.length - 1;

      if (nextIndex === null) return;
      event.preventDefault();
      const targetTab = MODERATION_TABS[nextIndex];
      handleSelectTab(targetTab);
      const nextEl = document.getElementById(`${baseId}-tab-${targetTab}`);
      nextEl?.focus();
    },
    [baseId, handleSelectTab],
  );

  const handleResetDemo = useCallback(() => {
    resetAdminMockStore();
    setSelectedCourseId(null);
    setSelectedProblemId(null);
    setSelectedReportId(null);
    setPageNotice('Demo moderation data and judge constraints reset to initial seed.');
  }, []);

  // ---- Derived Live Rows ----

  const pendingCourseReviewByCourseId = useMemo(() => {
    const map = new Map<string, BackendCourseContributionSummary>();
    for (const item of livePendingCourseReviewsQuery.data?.items ?? []) {
      map.set(item.courseId, item);
    }
    return map;
  }, [livePendingCourseReviewsQuery.data]);

  const liveCourseRows = useMemo<LiveCourseRow[]>(() => {
    if (isDemoMode) return [];
    if (courseReviewFilter === 'ALL') {
      return (liveCoursesListQuery.data?.items ?? []).map((item) =>
        mapCourseSummaryToLiveRow(item, pendingCourseReviewByCourseId.get(item.id)),
      );
    }
    const needle = courseQuery.trim().toLowerCase();
    return (liveCourseReviewsTabQuery.data?.items ?? [])
      .map(mapCourseReviewToLiveRow)
      .filter((row) => {
        if (coursePubFilter !== 'ALL' && row.publicationStatus !== coursePubFilter) return false;
        if (!needle) return true;
        return (
          row.title.toLowerCase().includes(needle) ||
          row.authorLabel.toLowerCase().includes(needle) ||
          row.id.toLowerCase().includes(needle)
        );
      });
  }, [
    isDemoMode,
    courseReviewFilter,
    coursePubFilter,
    courseQuery,
    liveCoursesListQuery.data,
    liveCourseReviewsTabQuery.data,
    pendingCourseReviewByCourseId,
  ]);

  const liveProblemRows = useMemo<LiveProblemRow[]>(() => {
    if (isDemoMode) return [];
    return (liveProblemsListQuery.data?.items ?? []).map(mapProblemSummaryToLiveRow);
  }, [isDemoMode, liveProblemsListQuery.data]);

  const liveAllReportRows = useMemo<LiveReportRow[]>(() => {
    if (isDemoMode) return [];
    return (liveReportsListQuery.data?.items ?? []).map(mapBackendReportToLiveRow);
  }, [isDemoMode, liveReportsListQuery.data]);

  const liveFilteredReportRows = useMemo<LiveReportRow[]>(() => {
    const needle = reportQuery.trim().toLowerCase();
    return liveAllReportRows.filter(({ drawerReport }) => {
      if (reportStatusFilter !== 'ALL' && drawerReport.status !== reportStatusFilter) return false;
      if (!needle) return true;
      const reasonLabel = formatBackendReportReason(drawerReport.reason).toLowerCase();
      return (
        drawerReport.code.toLowerCase().includes(needle) ||
        drawerReport.problemTitle.toLowerCase().includes(needle) ||
        drawerReport.problemId.toLowerCase().includes(needle) ||
        drawerReport.reporterUsername.toLowerCase().includes(needle) ||
        drawerReport.reason.toLowerCase().includes(needle) ||
        reasonLabel.includes(needle) ||
        drawerReport.description.toLowerCase().includes(needle)
      );
    });
  }, [liveAllReportRows, reportStatusFilter, reportQuery]);

  // ---- KPI Metrics (Demo vs Live) ----

  const metrics = useMemo(() => {
    if (isDemoMode) {
      const pendingCourses = courses.filter((item) => item.reviewStatus === 'PENDING_REVIEW').length;
      const pendingProblems = problems.filter((item) => item.reviewStatus === 'PENDING_REVIEW').length;
      const openOnlyReports = problemReports.filter((item) => item.status === 'OPEN').length;
      const inReviewReports = problemReports.filter((item) => item.status === 'IN_REVIEW').length;
      const activeReports = openOnlyReports + inReviewReports;
      const publishedCourses = courses.filter((item) => item.publicationStatus === 'PUBLISHED').length;
      const publishedProblems = problems.filter((item) => item.publicationStatus === 'PUBLISHED').length;

      return {
        pendingCourses,
        totalCourses: courses.length,
        pendingProblems,
        totalProblems: problems.length,
        openOnlyReports,
        inReviewReports,
        activeReports,
        totalReports: problemReports.length,
        publishedCourses,
        publishedProblems,
        publishedTotal: publishedCourses + publishedProblems,
      };
    }

    const pendingCourses = livePendingCourseReviewsQuery.data?.pagination.totalElements ?? 0;
    const totalCourses = liveCoursesTotalQuery.data?.pagination.totalElements ?? 0;
    const publishedCourses = livePublishedCoursesCountQuery.data?.pagination.totalElements ?? 0;

    const pendingProblems = livePendingProblemsCountQuery.data?.pagination.totalElements ?? 0;
    const totalProblems = liveProblemsTotalQuery.data?.pagination.totalElements ?? 0;
    const publishedProblems = livePublishedProblemsCountQuery.data?.pagination.totalElements ?? 0;

    const loadedReports = liveReportsListQuery.data?.items ?? [];
    const openOnlyReports = loadedReports.filter((item) => item.status === 'OPEN').length;
    const inReviewReports = loadedReports.filter((item) => item.status === 'IN_REVIEW').length;
    const activeReports = openOnlyReports + inReviewReports;
    const totalReports = liveReportsListQuery.data?.pagination.totalElements ?? 0;

    return {
      pendingCourses,
      totalCourses,
      pendingProblems,
      totalProblems,
      openOnlyReports,
      inReviewReports,
      activeReports,
      totalReports,
      publishedCourses,
      publishedProblems,
      publishedTotal: publishedCourses + publishedProblems,
    };
  }, [
    isDemoMode,
    courses,
    problems,
    problemReports,
    livePendingCourseReviewsQuery.data,
    liveCoursesTotalQuery.data,
    livePublishedCoursesCountQuery.data,
    livePendingProblemsCountQuery.data,
    liveProblemsTotalQuery.data,
    livePublishedProblemsCountQuery.data,
    liveReportsListQuery.data,
  ]);

  const kpiItems = useMemo<AdminKpiItem[]>(
    () => [
      {
        id: 'pending-courses',
        label: 'Pending Course Reviews',
        value: metrics.pendingCourses,
        detail: `${metrics.totalCourses} public courses tracked`,
        icon: <BookOpen size={15} />,
      },
      {
        id: 'pending-problems',
        label: 'Pending Problem Reviews',
        value: metrics.pendingProblems,
        detail: `${metrics.totalProblems} public problems tracked`,
        icon: <Code2 size={15} />,
      },
      {
        id: 'open-reports',
        label: 'Open Problem Reports',
        value: metrics.activeReports,
        detail: isDemoMode
          ? `${metrics.openOnlyReports} open · ${metrics.inReviewReports} in review`
          : `${metrics.openOnlyReports} open · ${metrics.inReviewReports} in review (${metrics.totalReports} total)`,
        icon: <Flag size={15} />,
      },
      {
        id: 'published-content',
        label: 'Published Public Content',
        value: metrics.publishedTotal,
        detail: `${metrics.publishedCourses} courses · ${metrics.publishedProblems} problems`,
        icon: <Globe size={15} />,
      },
    ],
    [metrics, isDemoMode],
  );

  // ---- Demo Filtered Lists ----

  const filteredDemoCourses = useMemo(() => {
    if (!isDemoMode) return [];
    const needle = courseQuery.trim().toLowerCase();
    return courses.filter((course) => {
      if (courseReviewFilter !== 'ALL' && course.reviewStatus !== courseReviewFilter) return false;
      if (coursePubFilter !== 'ALL' && course.publicationStatus !== coursePubFilter) return false;
      if (!needle) return true;
      return (
        course.title.toLowerCase().includes(needle) ||
        course.slug.toLowerCase().includes(needle) ||
        course.authorUsername.toLowerCase().includes(needle) ||
        course.summary.toLowerCase().includes(needle)
      );
    });
  }, [isDemoMode, courses, courseReviewFilter, coursePubFilter, courseQuery]);

  const filteredDemoProblems = useMemo(() => {
    if (!isDemoMode) return [];
    const needle = problemQuery.trim().toLowerCase();
    return problems.filter((problem) => {
      if (problemReviewFilter !== 'ALL' && problem.reviewStatus !== problemReviewFilter) return false;
      if (problemPubFilter !== 'ALL' && problem.publicationStatus !== problemPubFilter) return false;
      if (!needle) return true;
      return (
        problem.title.toLowerCase().includes(needle) ||
        problem.slug.toLowerCase().includes(needle) ||
        problem.authorUsername.toLowerCase().includes(needle) ||
        problem.difficulty.toLowerCase().includes(needle) ||
        problem.tags.some((tag) => tag.toLowerCase().includes(needle)) ||
        problem.languages.some((lang) => lang.toLowerCase().includes(needle))
      );
    });
  }, [isDemoMode, problems, problemReviewFilter, problemPubFilter, problemQuery]);

  const filteredDemoReports = useMemo(() => {
    if (!isDemoMode) return [];
    const needle = reportQuery.trim().toLowerCase();
    return problemReports.filter((report) => {
      if (reportStatusFilter !== 'ALL' && report.status !== reportStatusFilter) return false;
      if (!needle) return true;
      return (
        report.code.toLowerCase().includes(needle) ||
        report.problemTitle.toLowerCase().includes(needle) ||
        report.problemId.toLowerCase().includes(needle) ||
        report.reporterUsername.toLowerCase().includes(needle) ||
        report.reason.toLowerCase().includes(needle) ||
        report.description.toLowerCase().includes(needle)
      );
    });
  }, [isDemoMode, problemReports, reportStatusFilter, reportQuery]);

  // ---- Selected Items for Drawers (Demo vs Live) ----

  const selectedCourse = useMemo(() => {
    if (!selectedCourseId) return null;
    if (isDemoMode) {
      return courses.find((item) => item.id === selectedCourseId) ?? null;
    }
    const fresh = liveCourseRows.find((row) => row.id === selectedCourseId)?.drawerCourse;
    return fresh ?? selectedLiveCourseSnapshot;
  }, [isDemoMode, selectedCourseId, courses, liveCourseRows, selectedLiveCourseSnapshot]);

  const selectedProblemEntry = useMemo<{
    item: AdminProblemItem;
    reviewStatus?: BackendProblemReviewStatus;
  } | null>(() => {
    if (!selectedProblemId) return null;
    if (isDemoMode) {
      const found = problems.find((item) => item.id === selectedProblemId);
      return found ? { item: found } : null;
    }
    const fresh = liveProblemRows.find((row) => row.id === selectedProblemId);
    if (fresh) return { item: fresh.drawerProblem, reviewStatus: fresh.reviewStatus };
    return selectedLiveProblemSnapshot;
  }, [isDemoMode, selectedProblemId, problems, liveProblemRows, selectedLiveProblemSnapshot]);

  const selectedReportEntry = useMemo<{
    item: ProblemReportItem;
    hasImage: boolean;
  } | null>(() => {
    if (!selectedReportId) return null;
    if (isDemoMode) {
      const found = problemReports.find((item) => item.id === selectedReportId);
      return found ? { item: found, hasImage: Boolean(found.imageUrl) } : null;
    }
    const fresh = liveAllReportRows.find((row) => row.id === selectedReportId);
    if (fresh) return { item: fresh.drawerReport, hasImage: fresh.hasImage };
    if (selectedLiveReportSnapshot) {
      return {
        item: selectedLiveReportSnapshot.drawerReport,
        hasImage: selectedLiveReportSnapshot.hasImage,
      };
    }
    return null;
  }, [isDemoMode, selectedReportId, problemReports, liveAllReportRows, selectedLiveReportSnapshot]);

  const activeLiveCoursesQuery =
    courseReviewFilter === 'ALL' ? liveCoursesListQuery : liveCourseReviewsTabQuery;

  const coursesCountTag = isDemoMode
    ? `Showing ${filteredDemoCourses.length} of ${courses.length}`
    : `Showing ${liveCourseRows.length} of ${activeLiveCoursesQuery.data?.pagination.totalElements ?? 0}`;

  const problemsCountTag = isDemoMode
    ? `Showing ${filteredDemoProblems.length} of ${problems.length}`
    : `Showing ${liveProblemRows.length} of ${liveProblemsListQuery.data?.pagination.totalElements ?? 0}`;

  const reportsCountTag = isDemoMode
    ? `Showing ${filteredDemoReports.length} of ${problemReports.length}`
    : `Showing ${liveFilteredReportRows.length} of ${liveReportsListQuery.data?.pagination.totalElements ?? 0}`;

  return (
    <WorkspaceLayout
      role="ADMIN"
      breadcrumb="Content & Reviews"
      mainClassName="dashboard-content admin-page"
    >
      {isDemoMode && <AdminPrototypeBanner onReset={handleResetDemo} />}

      <AdminPageHeader
        eyebrow="SRS 4.14 · Moderation & Publishing"
        title="Content & Reviews"
        subtitle="Editorial review queue, decoupled publication lifecycle, and learner problem reports · Displayed in UTC+7 (Asia/Ho_Chi_Minh)"
        actions={
          <Link to="/admin/settings" className="admin-btn admin-btn-secondary">
            <Settings size={14} aria-hidden="true" />
            System Config
          </Link>
        }
      />

      <AdminKpiStrip items={kpiItems} columns={4} />

      {pageNotice && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '10px 14px',
            borderRadius: 9,
            border: '1px solid #d6e2d1',
            background: 'var(--admin-sage-surface)',
            color: 'var(--admin-sage)',
            fontSize: 12.5,
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <CheckCircle2 size={15} aria-hidden="true" />
            {pageNotice}
          </span>
          <button
            type="button"
            className="admin-btn admin-btn-ghost"
            onClick={() => setPageNotice(null)}
            style={{ minHeight: 28, padding: '2px 8px' }}
          >
            Dismiss
          </button>
        </div>
      )}

      <section aria-label="Content moderation queues" style={{ display: 'grid', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div className="classroom-tabs" role="tablist" aria-label="Moderation categories">
            <button
              type="button"
              role="tab"
              id={`${baseId}-tab-courses`}
              tabIndex={activeTab === 'courses' ? 0 : -1}
              aria-selected={activeTab === 'courses'}
              aria-controls={`${baseId}-panel-courses`}
              className="classroom-tab-btn"
              data-active={activeTab === 'courses' ? 'true' : undefined}
              onClick={() => handleSelectTab('courses')}
              onKeyDown={(event) => handleTabKeyDown(event, 0)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}
            >
              <span>Public Courses</span>
              <AdminStatusPill tone={metrics.pendingCourses > 0 ? 'amber' : 'neutral'} mono>
                {metrics.pendingCourses}
              </AdminStatusPill>
            </button>

            <button
              type="button"
              role="tab"
              id={`${baseId}-tab-problems`}
              tabIndex={activeTab === 'problems' ? 0 : -1}
              aria-selected={activeTab === 'problems'}
              aria-controls={`${baseId}-panel-problems`}
              className="classroom-tab-btn"
              data-active={activeTab === 'problems' ? 'true' : undefined}
              onClick={() => handleSelectTab('problems')}
              onKeyDown={(event) => handleTabKeyDown(event, 1)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}
            >
              <span>Public Problems</span>
              <AdminStatusPill tone={metrics.pendingProblems > 0 ? 'amber' : 'neutral'} mono>
                {metrics.pendingProblems}
              </AdminStatusPill>
            </button>

            <button
              type="button"
              role="tab"
              id={`${baseId}-tab-reports`}
              tabIndex={activeTab === 'reports' ? 0 : -1}
              aria-selected={activeTab === 'reports'}
              aria-controls={`${baseId}-panel-reports`}
              className="classroom-tab-btn"
              data-active={activeTab === 'reports' ? 'true' : undefined}
              onClick={() => handleSelectTab('reports')}
              onKeyDown={(event) => handleTabKeyDown(event, 2)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}
            >
              <span>Problem Reports</span>
              <AdminStatusPill tone={metrics.activeReports > 0 ? 'amber' : 'neutral'} mono>
                {metrics.activeReports}
              </AdminStatusPill>
            </button>
          </div>
        </div>

        {activeTab === 'courses' && (
          <div
            role="tabpanel"
            id={`${baseId}-panel-courses`}
            aria-labelledby={`${baseId}-tab-courses`}
            className="admin-card"
          >
            <div className="admin-card-header">
              <div>
                <h2 className="admin-card-title">Public Courses Queue</h2>
                <p className="admin-page-subtitle" style={{ marginTop: 4 }}>
                  Click any course revision to review content, manage Draft vs Published state, or configure Unpublish policy.
                </p>
              </div>
              <span className="role-ledger-tag">{coursesCountTag}</span>
            </div>

            <div className="admin-toolbar">
              <div className="classroom-search-box admin-toolbar-search">
                <Search size={14} className="classroom-search-icon" aria-hidden="true" />
                <label htmlFor={`${baseId}-course-search`} className="sr-only">
                  Search public courses
                </label>
                <input
                  id={`${baseId}-course-search`}
                  type="search"
                  className="classroom-search-input"
                  placeholder="Search course title, slug, or author..."
                  value={courseQuery}
                  onChange={(event) => setCourseQuery(event.target.value)}
                />
              </div>

              <label htmlFor={`${baseId}-course-review-filter`} className="sr-only">
                Filter courses by review status
              </label>
              <select
                id={`${baseId}-course-review-filter`}
                className="admin-select"
                value={courseReviewFilter}
                onChange={(event) => setCourseReviewFilter(event.target.value as CourseReviewFilter)}
              >
                <option value="ALL">All Review Statuses</option>
                <option value="PENDING_REVIEW">Pending Review</option>
                <option value="APPROVED">Approved</option>
                <option value="CHANGES_REQUESTED">Changes Requested</option>
                <option value="REJECTED">Rejected</option>
              </select>

              <label htmlFor={`${baseId}-course-pub-filter`} className="sr-only">
                Filter courses by publication status
              </label>
              <select
                id={`${baseId}-course-pub-filter`}
                className="admin-select"
                value={coursePubFilter}
                onChange={(event) => setCoursePubFilter(event.target.value as PublicationStatusFilter)}
              >
                <option value="ALL">All Publication States</option>
                <option value="DRAFT">Draft</option>
                <option value="PUBLISHED">Published</option>
                <option value="UNPUBLISHED">Unpublished</option>
                <option value="ARCHIVED">Archived</option>
              </select>

              {(courseQuery || courseReviewFilter !== 'ALL' || coursePubFilter !== 'ALL') && (
                <button
                  type="button"
                  className="admin-btn admin-btn-ghost"
                  onClick={() => {
                    setCourseQuery('');
                    setCourseReviewFilter('ALL');
                    setCoursePubFilter('ALL');
                    setCoursePage(0);
                  }}
                >
                  Clear Filters
                </button>
              )}
            </div>

            {isDemoMode ? (
              filteredDemoCourses.length === 0 ? (
                <div className="admin-empty-state">
                  <h3>No matching public courses</h3>
                  <p>Adjust your search query or status filters to inspect other course revisions.</p>
                </div>
              ) : (
                <ul className="role-ledger-list" style={ledgerListStyle}>
                  {filteredDemoCourses.map((course) => (
                    <li key={course.id}>
                      <button
                        type="button"
                        className="role-ledger-row"
                        style={ledgerButtonStyle}
                        onClick={() => setSelectedCourseId(course.id)}
                        aria-label={`Review course ${course.title}, Revision ${course.revisionNumber}`}
                      >
                        <div className="role-ledger-main">
                          <div className="role-ledger-head">
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <strong>{course.title}</strong>
                              <span className="role-ledger-tag" data-emphasis="true">
                                Rev #{course.revisionNumber}
                              </span>
                            </span>
                            <time dateTime={course.updatedAt} title={course.updatedAt}>
                              {formatUtcToVn(course.updatedAt)}
                            </time>
                          </div>
                          <div className="role-ledger-meta">
                            <span>@{course.authorUsername}</span>
                            <span>{course.lessonCount} lessons</span>
                            <span>{course.linkedProblemCount} linked problems</span>
                            <span>{course.enrolledCount.toLocaleString('en-US')} enrolled</span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6, flexShrink: 0 }}>
                          <AdminStatusPill tone={getReviewTone(course.reviewStatus)} dot>
                            {getReviewLabel(course.reviewStatus)}
                          </AdminStatusPill>
                          <AdminStatusPill tone={getPublicationTone(course.publicationStatus)}>
                            {getPublicationLabel(course.publicationStatus)}
                          </AdminStatusPill>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )
            ) : activeLiveCoursesQuery.isLoading ? (
              <ModerationListSkeleton label="Loading public courses" />
            ) : activeLiveCoursesQuery.isError ? (
              <ModerationErrorAlert
                error={activeLiveCoursesQuery.error}
                fallback="Failed to load public courses from backend."
                onRetry={() => void activeLiveCoursesQuery.refetch()}
              />
            ) : liveCourseRows.length === 0 ? (
              <div className="admin-empty-state">
                <h3>No matching public courses</h3>
                <p>Adjust your search query or status filters to inspect other course revisions.</p>
              </div>
            ) : (
              <>
                <ul className="role-ledger-list" style={ledgerListStyle}>
                  {liveCourseRows.map((row) => (
                    <li key={`${row.id}-${row.revisionNumber ?? 'course'}`}>
                      <button
                        type="button"
                        className="role-ledger-row"
                        style={ledgerButtonStyle}
                        onClick={() => {
                          setSelectedCourseId(row.id);
                          setSelectedLiveCourseSnapshot(row.drawerCourse);
                        }}
                        aria-label={`Review course ${row.title}`}
                      >
                        <div className="role-ledger-main">
                          <div className="role-ledger-head">
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <strong>{row.title}</strong>
                              {row.revisionNumber !== null && (
                                <span className="role-ledger-tag" data-emphasis="true">
                                  Rev #{row.revisionNumber}
                                </span>
                              )}
                            </span>
                            <time dateTime={row.updatedAt} title={row.updatedAt}>
                              {formatUtcToVn(row.updatedAt)}
                            </time>
                          </div>
                          <div className="role-ledger-meta">
                            <span>{row.authorLabel}</span>
                            {row.lessonCount !== null && <span>{row.lessonCount} lessons</span>}
                            {row.quizCount !== null && <span>{row.quizCount} quizzes</span>}
                            {row.level && <span>{row.level}</span>}
                            {row.topic && <span>{row.topic}</span>}
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6, flexShrink: 0 }}>
                          <AdminStatusPill tone={getReviewTone(row.reviewStatus)} dot>
                            {getReviewLabel(row.reviewStatus)}
                          </AdminStatusPill>
                          <AdminStatusPill tone={getPublicationTone(row.publicationStatus)}>
                            {getPublicationLabel(row.publicationStatus)}
                          </AdminStatusPill>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>

                <ModerationPaginationBar
                  pagination={activeLiveCoursesQuery.data?.pagination}
                  isFetching={activeLiveCoursesQuery.isFetching}
                  onPageChange={setCoursePage}
                />
              </>
            )}
          </div>
        )}

        {activeTab === 'problems' && (
          <div
            role="tabpanel"
            id={`${baseId}-panel-problems`}
            aria-labelledby={`${baseId}-tab-problems`}
            className="admin-card"
          >
            <div className="admin-card-header">
              <div>
                <h2 className="admin-card-title">Public Problems Queue</h2>
                <p className="admin-page-subtitle" style={{ marginTop: 4 }}>
                  Click any coding problem to verify testcases, tune Judge Constraints, and run editorial or publication actions.
                </p>
              </div>
              <span className="role-ledger-tag">{problemsCountTag}</span>
            </div>

            <div className="admin-toolbar">
              <div className="classroom-search-box admin-toolbar-search">
                <Search size={14} className="classroom-search-icon" aria-hidden="true" />
                <label htmlFor={`${baseId}-problem-search`} className="sr-only">
                  Search public problems
                </label>
                <input
                  id={`${baseId}-problem-search`}
                  type="search"
                  className="classroom-search-input"
                  placeholder="Search problem title, tag, difficulty, language, or author..."
                  value={problemQuery}
                  onChange={(event) => setProblemQuery(event.target.value)}
                />
              </div>

              <label htmlFor={`${baseId}-problem-review-filter`} className="sr-only">
                Filter problems by review status
              </label>
              <select
                id={`${baseId}-problem-review-filter`}
                className="admin-select"
                value={problemReviewFilter}
                onChange={(event) =>
                  setProblemReviewFilter(event.target.value as ProblemReviewFilter)
                }
              >
                <option value="ALL">All Review Statuses</option>
                {!isDemoMode && <option value="DRAFT">Draft</option>}
                <option value="PENDING_REVIEW">Pending Review</option>
                <option value="APPROVED">Approved</option>
                <option value="CHANGES_REQUESTED">Changes Requested</option>
                <option value="REJECTED">Rejected</option>
              </select>

              <label htmlFor={`${baseId}-problem-pub-filter`} className="sr-only">
                Filter problems by publication status
              </label>
              <select
                id={`${baseId}-problem-pub-filter`}
                className="admin-select"
                value={problemPubFilter}
                onChange={(event) =>
                  setProblemPubFilter(event.target.value as PublicationStatusFilter)
                }
              >
                <option value="ALL">All Publication States</option>
                <option value="DRAFT">Draft</option>
                <option value="PUBLISHED">Published</option>
                <option value="UNPUBLISHED">Unpublished</option>
                <option value="ARCHIVED">Archived</option>
              </select>

              {(problemQuery || problemReviewFilter !== 'ALL' || problemPubFilter !== 'ALL') && (
                <button
                  type="button"
                  className="admin-btn admin-btn-ghost"
                  onClick={() => {
                    setProblemQuery('');
                    setProblemReviewFilter('ALL');
                    setProblemPubFilter('ALL');
                    setProblemPage(0);
                  }}
                >
                  Clear Filters
                </button>
              )}
            </div>

            {isDemoMode ? (
              filteredDemoProblems.length === 0 ? (
                <div className="admin-empty-state">
                  <h3>No matching public problems</h3>
                  <p>Adjust your search query or status filters to inspect other problems.</p>
                </div>
              ) : (
                <ul className="role-ledger-list" style={ledgerListStyle}>
                  {filteredDemoProblems.map((problem) => (
                    <li key={problem.id}>
                      <button
                        type="button"
                        className="role-ledger-row"
                        style={ledgerButtonStyle}
                        onClick={() => setSelectedProblemId(problem.id)}
                        aria-label={`Review problem ${problem.title}, difficulty ${problem.difficulty}`}
                      >
                        <div className="role-ledger-main">
                          <div className="role-ledger-head">
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <strong>{problem.title}</strong>
                              <AdminStatusPill tone={getDifficultyTone(problem.difficulty)} mono>
                                {problem.difficulty}
                              </AdminStatusPill>
                            </span>
                            <time dateTime={problem.updatedAt} title={problem.updatedAt}>
                              {formatUtcToVn(problem.updatedAt)}
                            </time>
                          </div>
                          <div className="role-ledger-meta">
                            <span>@{problem.authorUsername}</span>
                            <span>{problem.tags.join(', ')}</span>
                            <span>
                              {problem.timeLimitMs} ms / {problem.memoryLimitMb} MB
                            </span>
                            <span>
                              {problem.sampleCaseCount} sample · {problem.hiddenCaseCount} hidden
                            </span>
                            <span>{problem.submissionCount.toLocaleString('en-US')} submissions</span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6, flexShrink: 0 }}>
                          <AdminStatusPill tone={getReviewTone(problem.reviewStatus)} dot>
                            {getReviewLabel(problem.reviewStatus)}
                          </AdminStatusPill>
                          <AdminStatusPill tone={getPublicationTone(problem.publicationStatus)}>
                            {getPublicationLabel(problem.publicationStatus)}
                          </AdminStatusPill>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )
            ) : liveProblemsListQuery.isLoading ? (
              <ModerationListSkeleton label="Loading public problems" />
            ) : liveProblemsListQuery.isError ? (
              <ModerationErrorAlert
                error={liveProblemsListQuery.error}
                fallback="Failed to load public problems from backend."
                onRetry={() => void liveProblemsListQuery.refetch()}
              />
            ) : liveProblemRows.length === 0 ? (
              <div className="admin-empty-state">
                <h3>No matching public problems</h3>
                <p>Adjust your search query or status filters to inspect other problems.</p>
              </div>
            ) : (
              <>
                <ul className="role-ledger-list" style={ledgerListStyle}>
                  {liveProblemRows.map((row) => (
                    <li key={row.id}>
                      <button
                        type="button"
                        className="role-ledger-row"
                        style={ledgerButtonStyle}
                        onClick={() => {
                          setSelectedProblemId(row.id);
                          setSelectedLiveProblemSnapshot({
                            item: row.drawerProblem,
                            reviewStatus: row.reviewStatus,
                          });
                        }}
                        aria-label={`Review problem ${row.title}, difficulty ${row.difficulty}`}
                      >
                        <div className="role-ledger-main">
                          <div className="role-ledger-head">
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <strong>{row.title}</strong>
                              <AdminStatusPill tone={getDifficultyTone(row.difficulty)} mono>
                                {row.difficulty}
                              </AdminStatusPill>
                            </span>
                            <time dateTime={row.updatedAt} title={row.updatedAt}>
                              {formatUtcToVn(row.updatedAt)}
                            </time>
                          </div>
                          <div className="role-ledger-meta">
                            <span>@{row.authorUsername}</span>
                            {row.tags.length > 0 && <span>{row.tags.join(', ')}</span>}
                            {row.languages.length > 0 && <span>{row.languages.join(' · ')}</span>}
                            <span>{row.submissionCount.toLocaleString('en-US')} submissions</span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6, flexShrink: 0 }}>
                          <AdminStatusPill tone={getReviewTone(row.reviewStatus)} dot>
                            {getReviewLabel(row.reviewStatus)}
                          </AdminStatusPill>
                          <AdminStatusPill tone={getPublicationTone(row.publicationStatus)}>
                            {getPublicationLabel(row.publicationStatus)}
                          </AdminStatusPill>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>

                <ModerationPaginationBar
                  pagination={liveProblemsListQuery.data?.pagination}
                  isFetching={liveProblemsListQuery.isFetching}
                  onPageChange={setProblemPage}
                />
              </>
            )}
          </div>
        )}

        {activeTab === 'reports' && (
          <div
            role="tabpanel"
            id={`${baseId}-panel-reports`}
            aria-labelledby={`${baseId}-tab-reports`}
            className="admin-card"
          >
            <div className="admin-card-header">
              <div>
                <h2 className="admin-card-title">Problem Reports Queue (FR-ADM-005)</h2>
                <p className="admin-page-subtitle" style={{ marginTop: 4 }}>
                  Click any user report to inspect attached screenshot evidence and update triage status.
                </p>
              </div>
              <span className="role-ledger-tag">{reportsCountTag}</span>
            </div>

            <div className="admin-toolbar">
              <div className="classroom-search-box admin-toolbar-search">
                <Search size={14} className="classroom-search-icon" aria-hidden="true" />
                <label htmlFor={`${baseId}-report-search`} className="sr-only">
                  Search problem reports
                </label>
                <input
                  id={`${baseId}-report-search`}
                  type="search"
                  className="classroom-search-input"
                  placeholder="Search report code, problem title, reporter, or reason..."
                  value={reportQuery}
                  onChange={(event) => setReportQuery(event.target.value)}
                />
              </div>

              <label htmlFor={`${baseId}-report-status-filter`} className="sr-only">
                Filter problem reports by status
              </label>
              <select
                id={`${baseId}-report-status-filter`}
                className="admin-select"
                value={reportStatusFilter}
                onChange={(event) => setReportStatusFilter(event.target.value as ReportStatusFilter)}
              >
                <option value="ALL">All Report Statuses</option>
                <option value="OPEN">Open</option>
                <option value="IN_REVIEW">In Review</option>
                <option value="RESOLVED">Resolved</option>
                <option value="REJECTED">Rejected</option>
              </select>

              {(reportQuery || reportStatusFilter !== 'ALL') && (
                <button
                  type="button"
                  className="admin-btn admin-btn-ghost"
                  onClick={() => {
                    setReportQuery('');
                    setReportStatusFilter('ALL');
                  }}
                >
                  Clear Filters
                </button>
              )}
            </div>

            {isDemoMode ? (
              filteredDemoReports.length === 0 ? (
                <div className="admin-empty-state">
                  <h3>No matching problem reports</h3>
                  <p>Adjust your search query or report status filter to inspect other submissions.</p>
                </div>
              ) : (
                <ul className="role-ledger-list" style={ledgerListStyle}>
                  {filteredDemoReports.map((report) => (
                    <li key={report.id}>
                      <button
                        type="button"
                        className="role-ledger-row"
                        style={ledgerButtonStyle}
                        onClick={() => setSelectedReportId(report.id)}
                        aria-label={`Inspect report ${report.code} for ${report.problemTitle}`}
                      >
                        <div className="role-ledger-main">
                          <div className="role-ledger-head">
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span className="role-ledger-tag" data-emphasis="true">
                                {report.code}
                              </span>
                              <strong>{report.problemTitle}</strong>
                              <span className="role-ledger-tag">{report.reason}</span>
                            </span>
                            <time dateTime={report.createdAt} title={report.createdAt}>
                              {formatUtcToVn(report.createdAt)}
                            </time>
                          </div>
                          <div className="role-ledger-meta">
                            <span>
                              @{report.reporterUsername} ({report.reporterRole})
                            </span>
                            <span>{report.problemId}</span>
                            {report.imageUrl && (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <ImageIcon size={11} aria-hidden="true" />
                                Screenshot attached
                              </span>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6, flexShrink: 0 }}>
                          <AdminStatusPill tone={getReportTone(report.status)} dot>
                            {getReportLabel(report.status)}
                          </AdminStatusPill>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )
            ) : liveReportsListQuery.isLoading ? (
              <ModerationListSkeleton label="Loading problem reports" />
            ) : liveReportsListQuery.isError ? (
              <ModerationErrorAlert
                error={liveReportsListQuery.error}
                fallback="Failed to load problem reports from backend."
                onRetry={() => void liveReportsListQuery.refetch()}
              />
            ) : liveFilteredReportRows.length === 0 ? (
              <div className="admin-empty-state">
                <h3>No matching problem reports</h3>
                <p>Adjust your search query or report status filter to inspect other submissions.</p>
              </div>
            ) : (
              <>
                <ul className="role-ledger-list" style={ledgerListStyle}>
                  {liveFilteredReportRows.map((row) => {
                    const report = row.drawerReport;
                    return (
                      <li key={report.id}>
                        <button
                          type="button"
                          className="role-ledger-row"
                          style={ledgerButtonStyle}
                          onClick={() => {
                            setSelectedReportId(report.id);
                            setSelectedLiveReportSnapshot(row);
                          }}
                          aria-label={`Inspect report ${report.code} for ${report.problemTitle}`}
                        >
                          <div className="role-ledger-main">
                            <div className="role-ledger-head">
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <span className="role-ledger-tag" data-emphasis="true">
                                  {report.code}
                                </span>
                                <strong>{report.problemTitle}</strong>
                                <span className="role-ledger-tag">
                                  {formatBackendReportReason(report.reason)}
                                </span>
                              </span>
                              <time dateTime={report.createdAt} title={report.createdAt}>
                                {formatUtcToVn(report.createdAt)}
                              </time>
                            </div>
                            <div className="role-ledger-meta">
                              <span>@{report.reporterUsername}</span>
                              <span>{report.problemId}</span>
                              {row.hasImage && (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                  <ImageIcon size={11} aria-hidden="true" />
                                  Screenshot attached
                                </span>
                              )}
                            </div>
                          </div>

                          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6, flexShrink: 0 }}>
                            <AdminStatusPill tone={getReportTone(report.status)} dot>
                              {getReportLabel(report.status)}
                            </AdminStatusPill>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>

                <ModerationPaginationBar
                  pagination={liveReportsListQuery.data?.pagination}
                  isFetching={liveReportsListQuery.isFetching}
                  onPageChange={setReportPage}
                />
              </>
            )}
          </div>
        )}
      </section>

      <CourseReviewDrawer
        course={selectedCourse}
        open={selectedCourse !== null}
        isDemoMode={isDemoMode}
        onClose={() => {
          setSelectedCourseId(null);
          setSelectedLiveCourseSnapshot(null);
        }}
        onDeleted={(courseTitle) => {
          setSelectedCourseId(null);
          setSelectedLiveCourseSnapshot(null);
          setPageNotice(`Course "${courseTitle}" deleted and logged in Security Audit Log.`);
        }}
      />

      <ProblemReviewDrawer
        problem={selectedProblemEntry?.item ?? null}
        liveReviewStatus={selectedProblemEntry?.reviewStatus}
        open={selectedProblemEntry !== null}
        isDemoMode={isDemoMode}
        onClose={() => {
          setSelectedProblemId(null);
          setSelectedLiveProblemSnapshot(null);
        }}
        onDeleted={(problemTitle) => {
          setSelectedProblemId(null);
          setSelectedLiveProblemSnapshot(null);
          setPageNotice(`Problem "${problemTitle}" deleted and logged in Security Audit Log.`);
        }}
      />

      <ProblemReportDrawer
        report={selectedReportEntry?.item ?? null}
        hasImage={selectedReportEntry?.hasImage ?? false}
        open={selectedReportEntry !== null}
        isDemoMode={isDemoMode}
        onClose={() => {
          setSelectedReportId(null);
          setSelectedLiveReportSnapshot(null);
        }}
        onStatusUpdated={(reportId, nextStatus) => {
          setSelectedLiveReportSnapshot((prev) =>
            prev && prev.id === reportId
              ? {
                  ...prev,
                  drawerReport: {
                    ...prev.drawerReport,
                    status: nextStatus,
                    updatedAt: new Date().toISOString(),
                  },
                }
              : prev,
          );
        }}
      />
    </WorkspaceLayout>
  );
}
