import { useCallback, useId, useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  CheckCircle2,
  Code2,
  Flag,
  Globe,
  Image as ImageIcon,
  Search,
  Settings,
} from 'lucide-react';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import {
  AdminKpiStrip,
  AdminPageHeader,
  AdminPrototypeBanner,
  AdminStatusPill,
  type AdminKpiItem,
} from '../components/AdminEditorialPrimitives';
import { CourseReviewDrawer } from '../components/CourseReviewDrawer';
import {
  ProblemReviewDrawer,
  clearProblemJudgeOverrides,
  readProblemJudgeOverrides,
  type ProblemJudgeConstraintOverride,
} from '../components/ProblemReviewDrawer';
import { ProblemReportDrawer } from '../components/ProblemReportDrawer';
import { resetAdminMockStore, useAdminMockStore } from '../store/adminMockStore';
import type {
  AdminProblemDifficulty,
  ProblemReportStatus,
  PublicationStatus,
  ReviewStatus,
} from '../types/admin';
import { formatUtcToVn } from '../utils/adminFormatters';
import '../styles/admin-editorial.css';
import '@/features/dashboard/styles/role-dashboard.css';
import '@/features/classroom/styles/classroom.css';

type ModerationTab = 'courses' | 'problems' | 'reports';
type ReviewStatusFilter = 'ALL' | ReviewStatus;
type PublicationStatusFilter = 'ALL' | PublicationStatus;
type ReportStatusFilter = 'ALL' | ProblemReportStatus;
type PillTone = 'sage' | 'amber' | 'crimson' | 'neutral' | 'ink';

function parseModerationTab(raw: string | null): ModerationTab {
  if (raw === 'problems' || raw === 'reports') return raw;
  return 'courses';
}

function getReviewTone(status: ReviewStatus): PillTone {
  switch (status) {
    case 'APPROVED':
      return 'sage';
    case 'PENDING_REVIEW':
    case 'CHANGES_REQUESTED':
      return 'amber';
    case 'REJECTED':
      return 'crimson';
  }
}

function getReviewLabel(status: ReviewStatus): string {
  switch (status) {
    case 'PENDING_REVIEW':
      return 'Pending Review';
    case 'APPROVED':
      return 'Approved';
    case 'CHANGES_REQUESTED':
      return 'Changes Requested';
    case 'REJECTED':
      return 'Rejected';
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

export function AdminContentModerationPage() {
  const { courses, problems, problemReports } = useAdminMockStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const baseId = useId();

  const activeTab = parseModerationTab(searchParams.get('tab'));

  const [courseReviewFilter, setCourseReviewFilter] = useState<ReviewStatusFilter>('ALL');
  const [coursePubFilter, setCoursePubFilter] = useState<PublicationStatusFilter>('ALL');
  const [courseQuery, setCourseQuery] = useState('');

  const [problemReviewFilter, setProblemReviewFilter] = useState<ReviewStatusFilter>('ALL');
  const [problemPubFilter, setProblemPubFilter] = useState<PublicationStatusFilter>('ALL');
  const [problemQuery, setProblemQuery] = useState('');

  const [reportStatusFilter, setReportStatusFilter] = useState<ReportStatusFilter>('ALL');
  const [reportQuery, setReportQuery] = useState('');

  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [selectedProblemId, setSelectedProblemId] = useState<string | null>(null);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);

  const [judgeOverrides, setJudgeOverrides] = useState<Record<string, ProblemJudgeConstraintOverride>>(
    () => readProblemJudgeOverrides(),
  );
  const [pageNotice, setPageNotice] = useState<string | null>(null);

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
    clearProblemJudgeOverrides();
    setJudgeOverrides({});
    setSelectedCourseId(null);
    setSelectedProblemId(null);
    setSelectedReportId(null);
    setPageNotice('Demo moderation data and judge constraint overrides reset to initial seed.');
  }, []);

  const handleConstraintsSaved = useCallback(
    (problemId: string, override: ProblemJudgeConstraintOverride) => {
      setJudgeOverrides((prev) => ({ ...prev, [problemId]: override }));
    },
    [],
  );

  const metrics = useMemo(() => {
    const pendingCourses = courses.filter((item) => item.reviewStatus === 'PENDING_REVIEW').length;
    const pendingProblems = problems.filter((item) => item.reviewStatus === 'PENDING_REVIEW').length;
    const openOnlyReports = problemReports.filter((item) => item.status === 'OPEN').length;
    const inReviewReports = problemReports.filter((item) => item.status === 'IN_REVIEW').length;
    const activeReports = openOnlyReports + inReviewReports;
    const publishedCourses = courses.filter((item) => item.publicationStatus === 'PUBLISHED').length;
    const publishedProblems = problems.filter((item) => item.publicationStatus === 'PUBLISHED').length;

    return {
      pendingCourses,
      pendingProblems,
      openOnlyReports,
      inReviewReports,
      activeReports,
      publishedCourses,
      publishedProblems,
      publishedTotal: publishedCourses + publishedProblems,
    };
  }, [courses, problems, problemReports]);

  const kpiItems = useMemo<AdminKpiItem[]>(
    () => [
      {
        id: 'pending-courses',
        label: 'Pending Course Reviews',
        value: metrics.pendingCourses,
        detail: `${courses.length} public courses tracked`,
        icon: <BookOpen size={15} />,
      },
      {
        id: 'pending-problems',
        label: 'Pending Problem Reviews',
        value: metrics.pendingProblems,
        detail: `${problems.length} public problems tracked`,
        icon: <Code2 size={15} />,
      },
      {
        id: 'open-reports',
        label: 'Open Problem Reports',
        value: metrics.activeReports,
        detail: `${metrics.openOnlyReports} open · ${metrics.inReviewReports} in review`,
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
    [metrics, courses.length, problems.length],
  );

  const filteredCourses = useMemo(() => {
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
  }, [courses, courseReviewFilter, coursePubFilter, courseQuery]);

  const filteredProblems = useMemo(() => {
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
  }, [problems, problemReviewFilter, problemPubFilter, problemQuery]);

  const filteredReports = useMemo(() => {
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
  }, [problemReports, reportStatusFilter, reportQuery]);

  const selectedCourse = useMemo(
    () => (selectedCourseId ? courses.find((item) => item.id === selectedCourseId) ?? null : null),
    [courses, selectedCourseId],
  );
  const selectedProblem = useMemo(
    () => (selectedProblemId ? problems.find((item) => item.id === selectedProblemId) ?? null : null),
    [problems, selectedProblemId],
  );
  const selectedReport = useMemo(
    () => (selectedReportId ? problemReports.find((item) => item.id === selectedReportId) ?? null : null),
    [problemReports, selectedReportId],
  );

  return (
    <WorkspaceLayout
      role="ADMIN"
      breadcrumb="Content & Reviews"
      mainClassName="dashboard-content admin-page"
    >
      <AdminPrototypeBanner onReset={handleResetDemo} />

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
              <span className="role-ledger-tag">
                Showing {filteredCourses.length} of {courses.length}
              </span>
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
                onChange={(event) => setCourseReviewFilter(event.target.value as ReviewStatusFilter)}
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
                  }}
                >
                  Clear Filters
                </button>
              )}
            </div>

            {filteredCourses.length === 0 ? (
              <div className="admin-empty-state">
                <h3>No matching public courses</h3>
                <p>Adjust your search query or status filters to inspect other course revisions.</p>
              </div>
            ) : (
              <ul className="role-ledger-list" style={ledgerListStyle}>
                {filteredCourses.map((course) => (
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
              <span className="role-ledger-tag">
                Showing {filteredProblems.length} of {problems.length}
              </span>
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
                onChange={(event) => setProblemReviewFilter(event.target.value as ReviewStatusFilter)}
              >
                <option value="ALL">All Review Statuses</option>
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
                onChange={(event) => setProblemPubFilter(event.target.value as PublicationStatusFilter)}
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
                  }}
                >
                  Clear Filters
                </button>
              )}
            </div>

            {filteredProblems.length === 0 ? (
              <div className="admin-empty-state">
                <h3>No matching public problems</h3>
                <p>Adjust your search query or status filters to inspect other problems.</p>
              </div>
            ) : (
              <ul className="role-ledger-list" style={ledgerListStyle}>
                {filteredProblems.map((problem) => {
                  const override = judgeOverrides[problem.id];
                  const effectiveTimeMs = override?.timeLimitMs ?? problem.timeLimitMs;
                  const effectiveMemMb = override?.memoryLimitMb ?? problem.memoryLimitMb;

                  return (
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
                              {effectiveTimeMs} ms / {effectiveMemMb} MB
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
                  );
                })}
              </ul>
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
              <span className="role-ledger-tag">
                Showing {filteredReports.length} of {problemReports.length}
              </span>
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

            {filteredReports.length === 0 ? (
              <div className="admin-empty-state">
                <h3>No matching problem reports</h3>
                <p>Adjust your search query or report status filter to inspect other submissions.</p>
              </div>
            ) : (
              <ul className="role-ledger-list" style={ledgerListStyle}>
                {filteredReports.map((report) => (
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
            )}
          </div>
        )}
      </section>

      <CourseReviewDrawer
        course={selectedCourse}
        open={selectedCourse !== null}
        onClose={() => setSelectedCourseId(null)}
        onDeleted={(courseTitle) => {
          setSelectedCourseId(null);
          setPageNotice(`Course "${courseTitle}" deleted and logged in Security Audit Log.`);
        }}
      />

      <ProblemReviewDrawer
        problem={selectedProblem}
        open={selectedProblem !== null}
        onClose={() => setSelectedProblemId(null)}
        judgeOverride={selectedProblem ? judgeOverrides[selectedProblem.id] ?? null : null}
        onConstraintsSaved={handleConstraintsSaved}
        onDeleted={(problemTitle) => {
          setSelectedProblemId(null);
          setPageNotice(`Problem "${problemTitle}" deleted and logged in Security Audit Log.`);
        }}
      />

      <ProblemReportDrawer
        report={selectedReport}
        open={selectedReport !== null}
        onClose={() => setSelectedReportId(null)}
      />
    </WorkspaceLayout>
  );
}
