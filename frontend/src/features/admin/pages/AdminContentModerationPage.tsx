import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { Select } from '@/components/ui/Select';
import type { PaginatedData } from '@/types/api';
import {
  AdminPageHeader,
  AdminPrototypeBanner,
  AdminStatusPill,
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
import '../styles/admin-content-reviews.css';
import '@/features/dashboard/styles/role-dashboard.css';
import '@/features/classroom/styles/classroom.css';

type ModerationTab = 'courses' | 'problems' | 'reports';
type CourseReviewFilter = 'ALL' | ReviewStatus;
type ProblemReviewFilter = 'ALL' | BackendProblemReviewStatus;
type PublicationStatusFilter = 'ALL' | PublicationStatus;
type ReportStatusFilter = 'ALL' | ProblemReportStatus;
type PillTone = 'sage' | 'amber' | 'crimson' | 'neutral' | 'ink';

const PAGE_SIZE = 20;

type ContentStatus = {
  reviewStatus: BackendCourseReviewStatus | BackendProblemReviewStatus;
  publicationStatus: PublicationStatus;
};

interface LiveCourseRow {
  id: string;
  title: string;
  authorLabel: string;
  revisionNumber: number | null;
  lessonCount: number | null;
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
  reviewStatus: BackendProblemReviewStatus;
  publicationStatus: PublicationStatus;
  updatedAt: string;
  drawerProblem: AdminProblemItem;
}

interface LiveReportRow {
  id: string;
  code: string;
  hasImage: boolean;
  drawerReport: ProblemReportItem;
}

function parseModerationTab(raw: string | null): ModerationTab {
  if (raw === 'problems' || raw === 'reports') return raw;
  return 'courses';
}

function getReviewTone(status: ContentStatus['reviewStatus']): PillTone {
  switch (status) {
    case 'PENDING_REVIEW':
      return 'amber';
    case 'REJECTED':
      return 'crimson';
    case 'APPROVED':
    case 'CHANGES_REQUESTED':
    case 'DRAFT':
      return 'neutral';
  }
}

function getReviewLabel(status: ContentStatus['reviewStatus']): string {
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

function getEditorialStatusDisplay(
  reviewStatus: BackendCourseReviewStatus | BackendProblemReviewStatus,
  publicationStatus: PublicationStatus,
): { tone: PillTone; primary: string; secondary: string | null } {
  if (publicationStatus === 'ARCHIVED') {
    return reviewStatus === 'PENDING_REVIEW'
      ? { tone: 'amber', primary: 'Pending Review', secondary: 'Archived' }
      : { tone: 'ink', primary: 'Archived', secondary: null };
  }
  if (reviewStatus === 'APPROVED' && publicationStatus === 'PUBLISHED') {
    return { tone: 'sage', primary: 'Published', secondary: null };
  }
  if (reviewStatus === 'APPROVED' && publicationStatus === 'UNPUBLISHED') {
    return { tone: 'neutral', primary: 'Unpublished', secondary: 'Approved' };
  }
  if (reviewStatus === 'APPROVED') {
    return { tone: 'neutral', primary: 'Approved', secondary: getPublicationLabel(publicationStatus) };
  }
  return {
    tone: getReviewTone(reviewStatus),
    primary: getReviewLabel(reviewStatus),
    secondary: reviewStatus === 'DRAFT' && publicationStatus === 'DRAFT'
      ? null
      : publicationStatus === 'PUBLISHED' ? 'Live' : getPublicationLabel(publicationStatus),
  };
}

function getContentPriority({ reviewStatus, publicationStatus }: ContentStatus): number {
  if (reviewStatus === 'PENDING_REVIEW') return 0;
  if (reviewStatus === 'REJECTED' || publicationStatus === 'PUBLISHED' || publicationStatus === 'ARCHIVED') {
    return 2;
  }
  return 1;
}

function compareContentRows(
  a: ContentStatus & { updatedAt: string },
  b: ContentStatus & { updatedAt: string },
): number {
  return getContentPriority(a) - getContentPriority(b) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
}

function getReportPriority(status: ProblemReportStatus): number {
  if (status === 'OPEN') return 0;
  if (status === 'IN_REVIEW') return 1;
  return 2;
}

function compareReports(a: ProblemReportItem, b: ProblemReportItem): number {
  return getReportPriority(a.status) - getReportPriority(b.status)
    || Date.parse(b.createdAt) - Date.parse(a.createdAt);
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
  revisionLessonCount?: number,
): LiveCourseRow {
  const reviewStatus: BackendCourseReviewStatus = pendingContribution
    ? pendingContribution.status
    : summary.status === 'PUBLISHED'
      ? 'APPROVED'
      : 'DRAFT';
  const mappedPolicy = mapUnpublishPolicyFromBackend(summary.unpublishPolicy);
  const resolvedLessonCount =
    revisionLessonCount ?? pendingContribution?.lessonCount ?? summary.lessonCount;

  return {
    id: summary.id,
    title: summary.title,
    authorLabel: summary.authorName || 'Unknown author',
    revisionNumber: pendingContribution?.revisionNo ?? null,
    lessonCount: resolvedLessonCount,
    reviewStatus,
    publicationStatus: summary.status,
    updatedAt: summary.updatedAt,
    drawerCourse: {
      id: summary.id,
      title: summary.title,
      slug: summary.id,
      authorUsername: summary.authorName || 'author',
      revisionNumber: pendingContribution?.revisionNo ?? 1,
      lessonCount: resolvedLessonCount,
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

function mapCourseReviewToLiveRow(
  contribution: BackendCourseContributionSummary,
  revisionLessonCount?: number,
): LiveCourseRow {
  const resolvedLessonCount = revisionLessonCount ?? contribution.lessonCount ?? null;
  return {
    id: contribution.courseId,
    title: contribution.title,
    authorLabel: contribution.authorName || 'Unknown author',
    revisionNumber: contribution.revisionNo,
    lessonCount: resolvedLessonCount,
    reviewStatus: contribution.status,
    publicationStatus: contribution.publicationStatus,
    updatedAt: contribution.updatedAt,
    drawerCourse: {
      id: contribution.courseId,
      title: contribution.title,
      slug: contribution.courseId,
      authorUsername: contribution.authorName || 'author',
      revisionNumber: contribution.revisionNo,
      lessonCount: resolvedLessonCount ?? 0,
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
  const codeSuffix = report.id.slice(0, 8).toUpperCase();
  return {
    id: report.id,
    code: `PR-${codeSuffix}`,
    hasImage: report.hasImage,
    drawerReport: {
      id: report.id,
      code: `RPT-${codeSuffix}`,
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

function ModerationQueueHeader({
  itemLabel,
  timeLabel = 'Updated',
}: {
  itemLabel: string;
  timeLabel?: string;
}) {
  return (
    <div className="admin-mod-head-bar" aria-hidden="true">
      <span>{itemLabel}</span>
      <span>Status</span>
      <span className="admin-mod-head-time" title="UTC+7 (Asia/Ho_Chi_Minh)">{timeLabel}</span>
      <span />
    </div>
  );
}

function ModerationStatusCell({
  reviewStatus,
  publicationStatus,
}: ContentStatus) {
  const { tone, primary, secondary } = getEditorialStatusDisplay(reviewStatus, publicationStatus);
  return (
    <div className="admin-mod-status">
      <span className="admin-mod-status-primary">
        <span className={`admin-mod-dot admin-mod-dot--${tone}`} aria-hidden="true" />
        <span>{primary}</span>
      </span>
      {secondary && <span className="admin-mod-status-sub">{secondary}</span>}
    </div>
  );
}

function ReportStatusCell({ status }: { status: ProblemReportStatus }) {
  const tone = getReportTone(status);
  return (
    <div className="admin-mod-status">
      <span className="admin-mod-status-primary">
        <span className={`admin-mod-dot admin-mod-dot--${tone}`} aria-hidden="true" />
        <span>{getReportLabel(status)}</span>
      </span>
    </div>
  );
}

function ModerationRowAction() {
  return (
    <span className="admin-mod-action" aria-hidden="true">
      <span className="admin-mod-review-label">Review</span>
      <span className="admin-mod-inspect-label">Inspect</span>
      <ChevronRight size={15} className="admin-mod-chevron" />
    </span>
  );
}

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

  const visibleRevisionIds = useMemo(() => {
    if (isDemoMode || activeTab !== 'courses') return [];
    const ids = new Set<string>();
    if (courseReviewFilter === 'ALL') {
      for (const item of liveCoursesListQuery.data?.items ?? []) {
        const pending = pendingCourseReviewByCourseId.get(item.id);
        if (pending?.revisionId) ids.add(pending.revisionId);
      }
    } else {
      for (const item of liveCourseReviewsTabQuery.data?.items ?? []) {
        if (item.revisionId) ids.add(item.revisionId);
      }
    }
    return Array.from(ids);
  }, [
    isDemoMode,
    activeTab,
    courseReviewFilter,
    liveCoursesListQuery.data,
    liveCourseReviewsTabQuery.data,
    pendingCourseReviewByCourseId,
  ]);

  const liveCourseRevisionQueries = useQueries({
    queries: visibleRevisionIds.map((revisionId) => ({
      queryKey: adminModerationKeys.courseRevision(revisionId),
      queryFn: () => adminModerationApi.getCourseRevision(revisionId),
      staleTime: 30_000,
    })),
  });

  const revisionLessonCountById = useMemo(() => {
    const map = new Map<string, number>();
    visibleRevisionIds.forEach((revisionId, index) => {
      const lessons = liveCourseRevisionQueries[index]?.data?.content?.lessons;
      if (Array.isArray(lessons)) {
        map.set(revisionId, lessons.length);
      }
    });
    return map;
  }, [visibleRevisionIds, liveCourseRevisionQueries]);

  const liveCourseRows = useMemo<LiveCourseRow[]>(() => {
    if (isDemoMode) return [];
    if (courseReviewFilter === 'ALL') {
      return (liveCoursesListQuery.data?.items ?? [])
        .map((item) => {
          const pending = pendingCourseReviewByCourseId.get(item.id);
          const revCount = pending?.revisionId
            ? revisionLessonCountById.get(pending.revisionId)
            : undefined;
          return mapCourseSummaryToLiveRow(item, pending, revCount);
        })
        .sort(compareContentRows);
    }
    const needle = courseQuery.trim().toLowerCase();
    return (liveCourseReviewsTabQuery.data?.items ?? [])
      .map((item) =>
        mapCourseReviewToLiveRow(item, revisionLessonCountById.get(item.revisionId)),
      )
      .filter((row) => {
        if (coursePubFilter !== 'ALL' && row.publicationStatus !== coursePubFilter) return false;
        if (!needle) return true;
        return (
          row.title.toLowerCase().includes(needle) ||
          row.authorLabel.toLowerCase().includes(needle) ||
          row.id.toLowerCase().includes(needle)
        );
      })
      .sort(compareContentRows);
  }, [
    isDemoMode,
    courseReviewFilter,
    coursePubFilter,
    courseQuery,
    liveCoursesListQuery.data,
    liveCourseReviewsTabQuery.data,
    pendingCourseReviewByCourseId,
    revisionLessonCountById,
  ]);

  const liveProblemRows = useMemo<LiveProblemRow[]>(() => {
    if (isDemoMode) return [];
    return (liveProblemsListQuery.data?.items ?? [])
      .map(mapProblemSummaryToLiveRow)
      .sort(compareContentRows);
  }, [isDemoMode, liveProblemsListQuery.data]);

  const liveAllReportRows = useMemo<LiveReportRow[]>(() => {
    if (isDemoMode) return [];
    return (liveReportsListQuery.data?.items ?? []).map(mapBackendReportToLiveRow);
  }, [isDemoMode, liveReportsListQuery.data]);

  const liveFilteredReportRows = useMemo<LiveReportRow[]>(() => {
    const needle = reportQuery.trim().toLowerCase();
    return liveAllReportRows.filter(({ code, drawerReport }) => {
      if (reportStatusFilter !== 'ALL' && drawerReport.status !== reportStatusFilter) return false;
      if (!needle) return true;
      const reasonLabel = formatBackendReportReason(drawerReport.reason).toLowerCase();
      return (
        code.toLowerCase().includes(needle) ||
        drawerReport.code.toLowerCase().includes(needle) ||
        drawerReport.problemTitle.toLowerCase().includes(needle) ||
        drawerReport.problemId.toLowerCase().includes(needle) ||
        drawerReport.reporterUsername.toLowerCase().includes(needle) ||
        drawerReport.reason.toLowerCase().includes(needle) ||
        reasonLabel.includes(needle) ||
        drawerReport.description.toLowerCase().includes(needle)
      );
    }).sort((a, b) => compareReports(a.drawerReport, b.drawerReport));
  }, [liveAllReportRows, reportStatusFilter, reportQuery]);

  // ---- Queue counts (Demo vs Live) ----

  const metrics = useMemo(() => {
    if (isDemoMode) {
      const pendingCourses = courses.filter((item) => item.reviewStatus === 'PENDING_REVIEW').length;
      const pendingProblems = problems.filter((item) => item.reviewStatus === 'PENDING_REVIEW').length;
      const activeReports = problemReports.filter((item) => getReportPriority(item.status) < 2).length;

      return {
        pendingCourses,
        pendingProblems,
        activeReports,
      };
    }

    const pendingCourses = livePendingCourseReviewsQuery.data?.pagination.totalElements ?? 0;
    const pendingProblems = livePendingProblemsCountQuery.data?.pagination.totalElements ?? 0;
    const loadedReports = liveReportsListQuery.data?.items ?? [];
    const activeReports = loadedReports.filter((item) => getReportPriority(item.status) < 2).length;

    return {
      pendingCourses,
      pendingProblems,
      activeReports,
    };
  }, [
    isDemoMode,
    courses,
    problems,
    problemReports,
    livePendingCourseReviewsQuery.data,
    livePendingProblemsCountQuery.data,
    liveReportsListQuery.data,
  ]);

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
    }).sort(compareContentRows);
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
    }).sort(compareContentRows);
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
    }).sort(compareReports);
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
      mainClassName="dashboard-content admin-page admin-content-reviews-page"
    >
      {isDemoMode && <AdminPrototypeBanner onReset={handleResetDemo} />}

      <AdminPageHeader
        eyebrow="PUBLIC CONTENT / MODERATION"
        title="Content & Reviews"
        subtitle="Review course revisions, problem proposals, and reported problems."
        actions={(
          <Link className="admin-btn admin-btn-secondary" to="/admin/courses">
            Manage public courses
          </Link>
        )}
      />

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

      <section aria-label="Content moderation queues" className="admin-content-reviews-workspace">
        <div className="admin-content-reviews-nav">
          <div className="classroom-tabs admin-content-reviews-tabs" role="tablist" aria-label="Moderation categories">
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
            className="admin-card admin-content-reviews-panel"
          >
            <div className="admin-card-header">
              <h2 className="admin-card-title">Public courses</h2>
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
              <Select
                id={`${baseId}-course-review-filter`}
                size="sm"
                className="form-select-trigger--inline"
                value={courseReviewFilter}
                onValueChange={(value) => setCourseReviewFilter(value as CourseReviewFilter)}
              >
                <option value="ALL">All Review Statuses</option>
                <option value="PENDING_REVIEW">Pending Review</option>
                <option value="APPROVED">Approved</option>
                <option value="CHANGES_REQUESTED">Changes Requested</option>
                <option value="REJECTED">Rejected</option>
              </Select>

              <label htmlFor={`${baseId}-course-pub-filter`} className="sr-only">
                Filter courses by publication status
              </label>
              <Select
                id={`${baseId}-course-pub-filter`}
                size="sm"
                className="form-select-trigger--inline"
                value={coursePubFilter}
                onValueChange={(value) => setCoursePubFilter(value as PublicationStatusFilter)}
              >
                <option value="ALL">All Publication States</option>
                <option value="DRAFT">Draft</option>
                <option value="PUBLISHED">Published</option>
                <option value="UNPUBLISHED">Unpublished</option>
                <option value="ARCHIVED">Archived</option>
              </Select>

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
                <div className="admin-mod-queue">
                  <ModerationQueueHeader itemLabel="Course" />
                  <ul style={ledgerListStyle}>
                    {filteredDemoCourses.map((course) => (
                      <li key={course.id}>
                        <button
                          type="button"
                          className="admin-mod-row"
                          data-priority={getContentPriority(course)}
                          onClick={() => setSelectedCourseId(course.id)}
                        >
                          <div className="admin-mod-main">
                            <div className="admin-mod-title-line">
                              <strong className="admin-mod-title">{course.title}</strong>
                              <span className="role-ledger-tag" data-emphasis="true">
                                Rev #{course.revisionNumber}
                              </span>
                            </div>
                            <div className="admin-mod-meta">
                              @{course.authorUsername} · {course.lessonCount} lessons
                              {course.enrolledCount > 0 && ` · ${course.enrolledCount.toLocaleString('en-US')} enrolled`}
                            </div>
                          </div>

                          <ModerationStatusCell
                            reviewStatus={course.reviewStatus}
                            publicationStatus={course.publicationStatus}
                          />

                          <time
                            className="admin-mod-time"
                            dateTime={course.updatedAt}
                            title={course.updatedAt}
                          >
                            {formatUtcToVn(course.updatedAt)}
                          </time>

                          <ModerationRowAction />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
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
                <div className="admin-mod-queue">
                  <ModerationQueueHeader itemLabel="Course" />
                  <ul style={ledgerListStyle}>
                    {liveCourseRows.map((row) => (
                      <li key={`${row.id}-${row.revisionNumber ?? 'course'}`}>
                        <button
                          type="button"
                          className="admin-mod-row"
                          data-priority={getContentPriority(row)}
                          onClick={() => {
                            setSelectedCourseId(row.id);
                            setSelectedLiveCourseSnapshot(row.drawerCourse);
                          }}
                        >
                          <div className="admin-mod-main">
                            <div className="admin-mod-title-line">
                              <strong className="admin-mod-title">{row.title}</strong>
                              {row.revisionNumber !== null && (
                                <span className="role-ledger-tag" data-emphasis="true">
                                  Rev #{row.revisionNumber}
                                </span>
                              )}
                            </div>
                            <div className="admin-mod-meta">
                              {row.authorLabel}
                              {row.lessonCount !== null && ` · ${row.lessonCount} lessons`}
                            </div>
                          </div>

                          <ModerationStatusCell
                            reviewStatus={row.reviewStatus}
                            publicationStatus={row.publicationStatus}
                          />

                          <time
                            className="admin-mod-time"
                            dateTime={row.updatedAt}
                            title={row.updatedAt}
                          >
                            {formatUtcToVn(row.updatedAt)}
                          </time>

                          <ModerationRowAction />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>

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
            className="admin-card admin-content-reviews-panel"
          >
            <div className="admin-card-header">
              <h2 className="admin-card-title">Public problems</h2>
              <span className="role-ledger-tag">{problemsCountTag}</span>
              {!isDemoMode && <Link className="practice-btn-secondary" to="/admin/problems/new">Create problem</Link>}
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
              <Select
                id={`${baseId}-problem-review-filter`}
                size="sm"
                className="form-select-trigger--inline"
                value={problemReviewFilter}
                onValueChange={(value) => setProblemReviewFilter(value as ProblemReviewFilter)}
              >
                <option value="ALL">All Review Statuses</option>
                {!isDemoMode && <option value="DRAFT">Draft</option>}
                <option value="PENDING_REVIEW">Pending Review</option>
                <option value="APPROVED">Approved</option>
                <option value="CHANGES_REQUESTED">Changes Requested</option>
                <option value="REJECTED">Rejected</option>
              </Select>

              <label htmlFor={`${baseId}-problem-pub-filter`} className="sr-only">
                Filter problems by publication status
              </label>
              <Select
                id={`${baseId}-problem-pub-filter`}
                size="sm"
                className="form-select-trigger--inline"
                value={problemPubFilter}
                onValueChange={(value) => setProblemPubFilter(value as PublicationStatusFilter)}
              >
                <option value="ALL">All Publication States</option>
                <option value="DRAFT">Draft</option>
                <option value="PUBLISHED">Published</option>
                <option value="UNPUBLISHED">Unpublished</option>
                <option value="ARCHIVED">Archived</option>
              </Select>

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
                <div className="admin-mod-queue">
                  <ModerationQueueHeader itemLabel="Problem" />
                  <ul style={ledgerListStyle}>
                    {filteredDemoProblems.map((problem) => (
                      <li key={problem.id}>
                        <button
                          type="button"
                          className="admin-mod-row"
                          data-priority={getContentPriority(problem)}
                          onClick={() => setSelectedProblemId(problem.id)}
                        >
                          <div className="admin-mod-main">
                            <div className="admin-mod-title-line">
                              <strong className="admin-mod-title">{problem.title}</strong>
                              <span className={`admin-mod-diff admin-mod-diff--${getDifficultyTone(problem.difficulty)}`}>
                                {problem.difficulty}
                              </span>
                            </div>
                            <div className="admin-mod-meta">
                              @{problem.authorUsername}
                              {problem.tags.length > 0 && ` · ${problem.tags.join(', ')}`}
                            </div>
                          </div>

                          <ModerationStatusCell
                            reviewStatus={problem.reviewStatus}
                            publicationStatus={problem.publicationStatus}
                          />

                          <time
                            className="admin-mod-time"
                            dateTime={problem.updatedAt}
                            title={problem.updatedAt}
                          >
                            {formatUtcToVn(problem.updatedAt)}
                          </time>

                          <ModerationRowAction />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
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
                <div className="admin-mod-queue">
                  <ModerationQueueHeader itemLabel="Problem" />
                  <ul style={ledgerListStyle}>
                    {liveProblemRows.map((row) => (
                      <li key={row.id}>
                        <button
                          type="button"
                          className="admin-mod-row"
                          data-priority={getContentPriority(row)}
                          onClick={() => {
                            setSelectedProblemId(row.id);
                            setSelectedLiveProblemSnapshot({
                              item: row.drawerProblem,
                              reviewStatus: row.reviewStatus,
                            });
                          }}
                        >
                          <div className="admin-mod-main">
                            <div className="admin-mod-title-line">
                              <strong className="admin-mod-title">{row.title}</strong>
                              <span className={`admin-mod-diff admin-mod-diff--${getDifficultyTone(row.difficulty)}`}>
                                {row.difficulty}
                              </span>
                            </div>
                            <div className="admin-mod-meta">
                              @{row.authorUsername}
                              {row.tags.length > 0 && ` · ${row.tags.join(', ')}`}
                            </div>
                          </div>

                          <ModerationStatusCell
                            reviewStatus={row.reviewStatus}
                            publicationStatus={row.publicationStatus}
                          />

                          <time
                            className="admin-mod-time"
                            dateTime={row.updatedAt}
                            title={row.updatedAt}
                          >
                            {formatUtcToVn(row.updatedAt)}
                          </time>

                          <ModerationRowAction />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>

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
            className="admin-card admin-content-reviews-panel"
          >
            <div className="admin-card-header">
              <h2 className="admin-card-title">Problem reports</h2>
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
              <Select
                id={`${baseId}-report-status-filter`}
                size="sm"
                className="form-select-trigger--inline"
                value={reportStatusFilter}
                onValueChange={(value) => setReportStatusFilter(value as ReportStatusFilter)}
              >
                <option value="ALL">All Report Statuses</option>
                <option value="OPEN">Open</option>
                <option value="IN_REVIEW">In Review</option>
                <option value="RESOLVED">Resolved</option>
                <option value="REJECTED">Rejected</option>
              </Select>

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
                <div className="admin-mod-queue">
                  <ModerationQueueHeader itemLabel="Report" timeLabel="Reported" />
                  <ul style={ledgerListStyle}>
                    {filteredDemoReports.map((report) => (
                      <li key={report.id}>
                        <button
                          type="button"
                          className="admin-mod-row admin-mod-row--report"
                          data-priority={getReportPriority(report.status)}
                          onClick={() => setSelectedReportId(report.id)}
                        >
                          <div className="admin-mod-main">
                            <div className="admin-mod-title-line">
                              <span className="role-ledger-tag" data-emphasis="true">
                                {report.code}
                              </span>
                              <strong className="admin-mod-title">{report.problemTitle}</strong>
                              <span className="role-ledger-tag">{report.reason}</span>
                            </div>
                            <div className="admin-mod-meta">
                              <span>
                                @{report.reporterUsername} ({report.reporterRole})
                              </span>
                              {report.imageUrl && (
                                <span className="admin-mod-attachment">
                                  <ImageIcon size={11} aria-hidden="true" />
                                  Screenshot attached
                                </span>
                              )}
                            </div>
                          </div>

                          <ReportStatusCell status={report.status} />

                          <time
                            className="admin-mod-time"
                            dateTime={report.createdAt}
                            title={report.createdAt}
                          >
                            {formatUtcToVn(report.createdAt)}
                          </time>

                          <ModerationRowAction />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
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
                <div className="admin-mod-queue">
                  <ModerationQueueHeader itemLabel="Report" timeLabel="Reported" />
                  <ul style={ledgerListStyle}>
                    {liveFilteredReportRows.map((row) => {
                      const report = row.drawerReport;
                      return (
                        <li key={report.id}>
                          <button
                            type="button"
                            className="admin-mod-row admin-mod-row--report"
                            data-priority={getReportPriority(report.status)}
                            onClick={() => {
                              setSelectedReportId(report.id);
                              setSelectedLiveReportSnapshot(row);
                            }}
                          >
                            <div className="admin-mod-main">
                              <div className="admin-mod-title-line">
                                <span className="role-ledger-tag" data-emphasis="true">
                                  {row.code}
                                </span>
                                <strong className="admin-mod-title">{report.problemTitle}</strong>
                                <span className="role-ledger-tag">
                                  {formatBackendReportReason(report.reason)}
                                </span>
                              </div>
                              <div className="admin-mod-meta">
                                <span>@{report.reporterUsername}</span>
                                {row.hasImage && (
                                  <span className="admin-mod-attachment">
                                    <ImageIcon size={11} aria-hidden="true" />
                                    Screenshot attached
                                  </span>
                                )}
                              </div>
                            </div>

                            <ReportStatusCell status={report.status} />

                            <time
                              className="admin-mod-time"
                              dateTime={report.createdAt}
                              title={report.createdAt}
                            >
                              {formatUtcToVn(report.createdAt)}
                            </time>

                            <ModerationRowAction />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>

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
