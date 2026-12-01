import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Download,
  Edit3,
  History,
  Search,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { ClassroomLayout } from '@/features/classroom/components/ClassroomLayout';
import { classroomApi, classroomKeys } from '@/features/classroom/api/classroomApi';
import { assignmentApi } from '@/features/classroom/assignments/api/assignmentApi';
import { assignmentKeys } from '@/features/classroom/assignments/api/assignmentKeys';
import { quizApi } from '@/features/classroom/quizzes/api/quizApi';
import { quizKeys } from '@/features/classroom/quizzes/api/quizKeys';
import { gradebookApi, gradebookError } from '../api/gradebookApi';
import { gradebookKeys } from '../api/gradebookKeys';
import {
  formatGrade,
  formatNumber,
  formatPercentage,
  gradeItemKey,
} from '../gradebookUtils';
import type {
  AssignmentAttemptChoice,
  GradeItemReference,
  TeacherGradeCell,
  TeacherGradebookRow,
  UnifiedOverrideTarget,
} from '../types';
import { GradeOverrideSheet } from '../components/GradeOverrideSheet';
import { GradebookGovernanceControls } from '../components/GradebookGovernanceControls';
import { GradebookHistoryDrawer } from '../components/GradebookHistoryDrawer';
import '../styles/gradebook-student-override.css';

interface ItemMeta extends GradeItemReference {
  title: string;
  possiblePoints: number | null;
}

export const TeacherGradeOverrideHostPage: React.FC = () => {
  const { id: classId = '' } = useParams<{ id: string }>();
  const { user } = useAuth();

  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [pageNumber, setPageNumber] = useState(0);

  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [overrideTarget, setOverrideTarget] = useState<UnifiedOverrideTarget | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyStudentFilter, setHistoryStudentFilter] = useState<{
    studentId: string;
    studentName: string;
  } | null>(null);

  const classroomQuery = useQuery({
    queryKey: classroomKeys.detail(classId),
    queryFn: () => classroomApi.get(classId),
    enabled: Boolean(classId),
    retry: false,
  });

  const rosterQuery = useQuery({
    queryKey: gradebookKeys.roster(classId, pageNumber, searchQuery),
    queryFn: ({ signal }) => gradebookApi.roster(classId, pageNumber, searchQuery, signal),
    enabled: Boolean(classId),
    retry: false,
  });

  const summaryQuery = useQuery({
    queryKey: gradebookKeys.summary(classId),
    queryFn: ({ signal }) => gradebookApi.summary(classId, signal),
    enabled: Boolean(classId),
    retry: false,
  });

  const schemeQuery = useQuery({
    queryKey: gradebookKeys.scheme(classId),
    queryFn: ({ signal }) => gradebookApi.scheme(classId, signal),
    enabled: Boolean(classId),
    retry: false,
  });

  const assignmentsQuery = useQuery({
    queryKey: assignmentKeys.list(classId),
    queryFn: ({ signal }) => assignmentApi.list(classId, signal),
    enabled: Boolean(classId),
    retry: false,
  });

  const quizzesQuery = useQuery({
    queryKey: quizKeys.list(classId, 0, 100),
    queryFn: ({ signal }) => quizApi.list(classId, 0, 100, signal),
    enabled: Boolean(classId),
    retry: false,
  });

  const titleLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const assignment of assignmentsQuery.data ?? []) {
      map.set(gradeItemKey('ASSIGNMENT', assignment.id), assignment.title);
    }
    for (const quiz of quizzesQuery.data?.items ?? []) {
      map.set(gradeItemKey('QUIZ', quiz.id), quiz.title);
    }
    return map;
  }, [assignmentsQuery.data, quizzesQuery.data?.items]);

  const rows = rosterQuery.data?.items ?? [];

  const columns: ItemMeta[] = useMemo(() => {
    const seen = new Map<string, ItemMeta>();
    for (const schemeItem of schemeQuery.data?.items ?? []) {
      const key = gradeItemKey(schemeItem.sourceType, schemeItem.sourceId);
      seen.set(key, {
        sourceType: schemeItem.sourceType,
        sourceId: schemeItem.sourceId,
        title:
          titleLookup.get(key) ||
          `${schemeItem.sourceType === 'QUIZ' ? 'Quiz' : 'Assignment'} · ${schemeItem.sourceId.slice(0, 8)}`,
        possiblePoints: null,
      });
    }
    for (const row of rows) {
      for (const cell of row.grades) {
        const key = gradeItemKey(cell.sourceType, cell.sourceId);
        const existing = seen.get(key);
        seen.set(key, {
          sourceType: cell.sourceType,
          sourceId: cell.sourceId,
          title:
            existing?.title ||
            titleLookup.get(key) ||
            `${cell.sourceType === 'QUIZ' ? 'Quiz' : 'Assignment'} · ${cell.sourceId.slice(0, 8)}`,
          possiblePoints: existing?.possiblePoints ?? cell.possiblePoints,
        });
      }
    }
    return [...seen.values()];
  }, [rows, schemeQuery.data?.items, titleLookup]);

  const studentOptions = useMemo(
    () =>
      rows.map(row => ({
        studentId: row.student.studentId,
        studentName: row.student.username,
      })),
    [rows],
  );

  const handleOpenCellOverride = async (
    row: TeacherGradebookRow,
    cell: TeacherGradeCell,
    columnTitle: string,
  ) => {
    setActionError(null);
    if (cell.sourceType === 'QUIZ') {
      const percentageScore =
        cell.earnedPoints !== null && cell.possiblePoints && cell.possiblePoints > 0
          ? Number(((cell.earnedPoints / cell.possiblePoints) * 100).toFixed(2))
          : null;
      const hasAttempt =
        cell.progress.submissionCount > 0 ||
        cell.status === 'GRADED' ||
        cell.earnedPoints !== null;

      setOverrideTarget({
        sourceType: 'QUIZ',
        classId,
        sourceId: cell.sourceId,
        title: columnTitle,
        studentId: row.student.studentId,
        studentName: row.student.username,
        attemptId: cell.provenance?.attemptId ?? null,
        hasSubmittedAttempt: hasAttempt,
        currentEarned: percentageScore,
        possiblePoints: 100,
        published: cell.published,
      });
      return;
    }

    let resolvedAttemptId =
      cell.provenance?.snapshotKind === 'ASSIGNMENT_ATTEMPT' ? cell.provenance.attemptId : null;
    let attemptChoices: AssignmentAttemptChoice[] | undefined;

    if (cell.progress.submissionCount > 0 || resolvedAttemptId) {
      try {
        const submissions = await gradebookApi.submissions(
          classId,
          'ASSIGNMENT',
          cell.sourceId,
          row.student.studentId,
        );
        if (submissions.items.length > 0) {
          attemptChoices = submissions.items.map((sub, idx) => ({
            attemptId: sub.attemptId,
            attemptNumber: idx + 1,
            submittedAt: sub.submittedAt,
            late: sub.late,
            status: sub.status,
          }));
          if (!resolvedAttemptId) {
            resolvedAttemptId = submissions.items[0].attemptId;
          }
        }
      } catch {
        // Fallback to provenance attemptId when submissions fetch is unavailable.
      }
    }

    setOverrideTarget({
      sourceType: 'ASSIGNMENT',
      classId,
      sourceId: cell.sourceId,
      title: columnTitle,
      studentId: row.student.studentId,
      studentName: row.student.username,
      attemptId: resolvedAttemptId,
      attempts: attemptChoices,
      currentEarned: cell.earnedPoints,
      possiblePoints: cell.possiblePoints,
      published: cell.published,
      rejudgePending: cell.rejudgePending,
    });
  };

  const handleExportCsv = async () => {
    setExporting(true);
    setActionError(null);
    try {
      const blob = await gradebookApi.exportFile(classId, 'csv');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `gradebook-${classId.slice(0, 8)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice('Gradebook CSV exported.');
    } catch (error) {
      setActionError(gradebookError(error));
    } finally {
      setExporting(false);
    }
  };

  const persona = {
    id: user?.id || '',
    username: user?.username || '',
    email: user?.email || '',
    fullName: user?.fullName || user?.username || 'Teacher',
    role: 'TEACHER' as const,
  };

  const summary = summaryQuery.data;
  const scheme = schemeQuery.data;

  return (
    <ClassroomLayout
      role="TEACHER"
      persona={persona}
      breadcrumbChild="Gradebook"
      className="gb-workspace"
    >
      <div className="gb-student-page">
        <div className="gb-student-navrow">
          <Link className="gb-back" to={`/teacher/classrooms/${encodeURIComponent(classId)}`}>
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to classroom</span>
          </Link>
          <span className="gb-student-scope-tag">TEACHER GRADEBOOK &amp; OVERRIDE · MODULE 4.10</span>
        </div>

        <header className="gb-student-header">
          <div>
            <p className="gb-class-context">{classroomQuery.data?.name || 'Classroom'}</p>
            <h1>Gradebook</h1>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <GradebookGovernanceControls
              classId={classId}
              schemeVersion={scheme?.version ?? 0}
              studentOptions={studentOptions}
              onOpenHistory={() => {
                setHistoryStudentFilter(null);
                setHistoryOpen(true);
              }}
              onNotice={msg => {
                setActionError(null);
                setNotice(msg);
              }}
              onError={msg => {
                setNotice(null);
                setActionError(msg);
              }}
            />

            <button
              type="button"
              className="gb-action-secondary"
              disabled={exporting}
              onClick={() => void handleExportCsv()}
            >
              <Download size={14} aria-hidden="true" />
              <span>{exporting ? 'Exporting…' : 'Export CSV'}</span>
            </button>
          </div>
        </header>

        {notice && (
          <div className="gb-status-toast" role="status" aria-live="polite" style={{ marginTop: 16, marginBottom: 0 }}>
            <svg className="gb-check-svg" width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M5 13l4 4L19 7"
                stroke="#1f5b3f"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>{notice}</span>
          </div>
        )}

        {actionError && (
          <div className="gb-error" role="alert">
            {actionError}
          </div>
        )}

        {/* Archival Editorial Ledger Summary */}
        <section className="gb-teacher-folio-strip" aria-label="Classroom gradebook overview">
          <div className="gb-teacher-folio-cell">
            <span className="gb-eyebrow">Active Roster</span>
            <strong className="gb-tabular">{summary ? summary.students : rows.length}</strong>
            <span>Enrolled students</span>
          </div>
          <div className="gb-teacher-folio-cell">
            <span className="gb-eyebrow">Tracked Work</span>
            <strong className="gb-tabular">{summary ? summary.items : columns.length}</strong>
            <span>{scheme?.mode ? `${scheme.mode} scheme · v${scheme.version}` : `Version ${scheme?.version ?? 0}`}</span>
          </div>
          <div className="gb-teacher-folio-cell">
            <span className="gb-eyebrow">Graded / Complete</span>
            <strong className="gb-tabular">
              {summary ? `${summary.gradedCells} / ${summary.completedCells}` : '—'}
            </strong>
            <span>{summary ? `${summary.lateSubmissions} late submissions` : 'Cell status'}</span>
          </div>
          <div className="gb-teacher-folio-cell">
            <span className="gb-eyebrow">Class Current Avg</span>
            <strong className="gb-tabular">
              {summary ? formatPercentage(summary.averageCurrentPercentage) : '—'}
            </strong>
            <span>Published when released</span>
          </div>
        </section>

        <div className="gb-teacher-toolbar">
          <form
            className="gb-search-box"
            onSubmit={event => {
              event.preventDefault();
              setPageNumber(0);
              setSearchQuery(searchInput.trim());
            }}
          >
            <Search size={15} color="#5c5e62" aria-hidden="true" />
            <input
              type="search"
              aria-label="Filter students by username"
              placeholder="Search student username..."
              value={searchInput}
              onChange={event => {
                setSearchInput(event.target.value);
                if (!event.target.value.trim()) {
                  setSearchQuery('');
                  setPageNumber(0);
                }
              }}
            />
          </form>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 12, fontWeight: 700 }}>
            <Link to={`/teacher/classrooms/${encodeURIComponent(classId)}/assignments`}>
              Manage assignments
            </Link>
            <Link to={`/teacher/classrooms/${encodeURIComponent(classId)}/quizzes`}>
              Manage quizzes
            </Link>
          </div>
        </div>

        {rosterQuery.isLoading ? (
          <div className="gb-skeleton-ledger" role="status" aria-label="Loading gradebook roster">
            <i />
            <i />
            <i />
          </div>
        ) : rosterQuery.isError ? (
          <div className="gb-error" role="alert">
            {gradebookError(rosterQuery.error)}{' '}
            <button type="button" onClick={() => void rosterQuery.refetch()}>
              Retry
            </button>
          </div>
        ) : rows.length === 0 ? (
          <div className="gb-student-empty" style={{ background: '#ffffff', borderRadius: 10, border: '1px solid var(--gb-line)' }}>
            <strong>No students in this roster view</strong>
            <p>
              {searchQuery
                ? `No students matched "${searchQuery}". Clear your filter to inspect the full class.`
                : 'Enrolled students and graded coursework will appear here automatically.'}
            </p>
          </div>
        ) : (
          <div className="gb-matrix-frame">
            <table className="gb-matrix-table">
              <thead>
                <tr>
                  <th scope="col" className="gb-col-sticky">
                    <span className="gb-eyebrow">Student</span>
                    <span className="gb-col-head-title">Member</span>
                  </th>
                  {columns.map(col => (
                    <th key={gradeItemKey(col.sourceType, col.sourceId)} scope="col">
                      <span className="gb-type-tag">{col.sourceType}</span>
                      <span className="gb-col-head-title">{col.title}</span>
                    </th>
                  ))}
                  <th scope="col">
                    <span className="gb-eyebrow">Running</span>
                    <span className="gb-col-head-title">Current</span>
                  </th>
                  <th scope="col">
                    <span className="gb-eyebrow">Snapshot</span>
                    <span className="gb-col-head-title">Final</span>
                  </th>
                </tr>
              </thead>

              <tbody>
                {rows.map(row => (
                  <tr key={row.student.studentId}>
                    <th scope="row" className="gb-col-sticky">
                      <div className="gb-student-cell-wrap">
                        <span style={{ fontWeight: 750, fontSize: 13 }}>{row.student.username}</span>
                        <button
                          type="button"
                          className="gb-icon-button"
                          aria-label={`View gradebook history for ${row.student.username}`}
                          title="Student gradebook history"
                          onClick={() => {
                            setHistoryStudentFilter({
                              studentId: row.student.studentId,
                              studentName: row.student.username,
                            });
                            setHistoryOpen(true);
                          }}
                        >
                          <History size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </th>

                    {columns.map(col => {
                      const key = gradeItemKey(col.sourceType, col.sourceId);
                      const cell = row.grades.find(
                        item =>
                          item.sourceType === col.sourceType && item.sourceId === col.sourceId,
                      );

                      if (!cell) {
                        return (
                          <td key={key} className="gb-tabular" style={{ color: '#8a8c91' }}>
                            —
                          </td>
                        );
                      }

                      const scoreText =
                        cell.sourceType === 'QUIZ' &&
                        cell.earnedPoints !== null &&
                        cell.possiblePoints
                          ? formatPercentage((cell.earnedPoints / cell.possiblePoints) * 100)
                          : formatGrade(cell.earnedPoints, cell.possiblePoints);

                      return (
                        <td key={key}>
                          <button
                            type="button"
                            className="gb-cell-btn gb-tabular"
                            aria-label={`Override ${col.title} grade for ${row.student.username}`}
                            onClick={() => void handleOpenCellOverride(row, cell, col.title)}
                          >
                            <span>{scoreText}</span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                              <span className="gb-cell-pill" data-pub={cell.published}>
                                {cell.rejudgePending
                                  ? 'REJUDGE'
                                  : cell.published
                                    ? 'PUB'
                                    : cell.status === 'GRADED'
                                      ? 'DRAFT'
                                      : cell.status}
                              </span>
                              <Edit3 size={12} color="#796744" aria-hidden="true" />
                            </span>
                          </button>
                        </td>
                      );
                    })}

                    <td className="gb-tabular" style={{ fontWeight: 750 }}>
                      {row.overall?.current
                        ? formatPercentage(row.overall.current.percentage)
                        : '—'}
                    </td>

                    <td className="gb-tabular" style={{ fontWeight: 750 }}>
                      {row.overall?.finalGrade
                        ? formatPercentage(row.overall.finalGrade.percentage)
                        : 'Pending'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {rosterQuery.data && rosterQuery.data.pagination.totalPages > 1 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 10,
              marginTop: 14,
            }}
          >
            <button
              type="button"
              className="gb-action-secondary"
              disabled={rosterQuery.data.pagination.isFirst}
              onClick={() => setPageNumber(prev => Math.max(0, prev - 1))}
            >
              Previous
            </button>
            <span className="gb-tabular" style={{ fontSize: 12, color: 'var(--gb-muted)' }}>
              Page {rosterQuery.data.pagination.page + 1} of{' '}
              {formatNumber(rosterQuery.data.pagination.totalPages, 0)}
            </span>
            <button
              type="button"
              className="gb-action-secondary"
              disabled={rosterQuery.data.pagination.isLast}
              onClick={() => setPageNumber(prev => prev + 1)}
            >
              Next
            </button>
          </div>
        )}
      </div>

      <GradeOverrideSheet
        target={overrideTarget}
        onClose={() => setOverrideTarget(null)}
        onSuccess={message => {
          setActionError(null);
          setNotice(message);
        }}
      />

      <GradebookHistoryDrawer
        classId={classId}
        open={historyOpen}
        studentFilter={historyStudentFilter}
        onClearStudentFilter={() => setHistoryStudentFilter(null)}
        onClose={() => setHistoryOpen(false)}
      />
    </ClassroomLayout>
  );
};

