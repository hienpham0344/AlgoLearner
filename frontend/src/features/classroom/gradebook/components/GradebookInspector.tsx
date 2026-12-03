import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowUpRight, ChevronLeft, ChevronRight, Edit3, X } from 'lucide-react';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { assignmentApi } from '@/features/classroom/assignments/api/assignmentApi';
import { quizApi } from '@/features/classroom/quizzes/api/quizApi';
import { gradebookApi, gradebookError } from '../api/gradebookApi';
import { gradebookKeys } from '../api/gradebookKeys';
import { formatGrade, formatPercentage, formatVietnamTime, gradeItemKey } from '../gradebookUtils';
import {
  cellFor,
  formatAttemptStatusLabel,
  formatGradeStatusLabel,
  formatWeightPercent,
  progressFor,
  splitFormattedGrade,
  type GradebookSelection,
} from '../workspaceModel';
import type {
  AssignmentAttemptChoice,
  GradeItemOption,
  GradeScheme,
  TeacherGradeCell,
  UnifiedOverrideTarget,
} from '../types';
import { useGradebookDialog } from './useGradebookDialog';

interface InspectorProps {
  classId: string;
  selection: GradebookSelection;
  options: GradeItemOption[];
  scheme: GradeScheme | null;
  isArchived?: boolean;
  overrideOpen?: boolean;
  onOverride?: (target: UnifiedOverrideTarget) => void;
  onClose: () => void;
  onSelect: (selection: GradebookSelection) => void;
}

type TransitionDirection = 'none' | 'forward' | 'backward';

function optionIds(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

function StudentRecordContent({
  classId,
  student,
  options,
  scheme,
  closeRef,
  onRequestClose,
  onSelectAssessment,
  registerRowRef,
}: {
  classId: string;
  student: GradebookSelection['student'];
  options: GradeItemOption[];
  scheme: GradeScheme | null;
  closeRef: React.RefObject<HTMLButtonElement | null>;
  onRequestClose: () => void;
  onSelectAssessment: (item: GradeItemOption, cell: TeacherGradeCell | null) => void;
  registerRowRef: (key: string, element: HTMLButtonElement | null) => void;
}) {
  const studentRow = useQuery({
    queryKey: gradebookKeys.student(classId, student.studentId),
    queryFn: ({ signal }) => gradebookApi.student(classId, student.studentId, signal),
    retry: false,
  });

  const row = studentRow.data;
  const progress = row ? progressFor(row) : null;
  const submissions = row?.grades.reduce((sum, cell) => sum + cell.progress.submissionCount, 0) ?? 0;
  const late = row?.grades.reduce((sum, cell) => sum + cell.progress.lateSubmissionCount, 0) ?? 0;
  const weights = new Map(scheme?.items.map(item => [gradeItemKey(item.sourceType, item.sourceId), item.weight]) ?? []);

  const currentPercentage = row?.overall?.current?.percentage ?? null;
  const finalPercentage = row?.overall?.finalGrade?.percentage ?? null;
  const finalStateLabel = finalPercentage !== null
    ? 'Finalized'
    : currentPercentage !== null
      ? 'Pending'
      : 'Unavailable';

  return (
    <>
      <header className="gb-inspector-header">
        <div className="gb-inspector-header-bar">
          <span className="gb-inspector-eyebrow">Student record</span>
          <button
            ref={closeRef}
            className="gb-inspector-close"
            type="button"
            aria-label="Close student details"
            onClick={onRequestClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <h2 id="gb-inspector-title" className="gb-inspector-title">{student.username}</h2>
      </header>

      <div className="gb-inspector-body">
        {studentRow.isPending && (
          <div className="gb-inspector-loading">
            <LoadingScreen variant="inline" message="Loading student record…" />
          </div>
        )}

        {studentRow.isError && (
          <div className="gb-inspector-alert" role="alert">
            <p>{gradebookError(studentRow.error)}</p>
            <button type="button" className="gb-inspector-retry" onClick={() => void studentRow.refetch()}>
              Retry
            </button>
          </div>
        )}

        {row && (
          <>
            <section className="gb-inspector-overview" aria-label="Grade overview">
              <div className="gb-inspector-metric">
                <span className="gb-inspector-metric-label">Current grade</span>
                <strong className="gb-inspector-grade-value">{formatPercentage(currentPercentage)}</strong>
                {currentPercentage === null && (
                  <span className="gb-inspector-metric-state">{scheme?.mode ? 'Not calculated' : 'Unavailable'}</span>
                )}
              </div>
              <div className="gb-inspector-metric">
                <span className="gb-inspector-metric-label">Final grade</span>
                <strong className="gb-inspector-grade-value">{formatPercentage(finalPercentage)}</strong>
                <span className={`gb-inspector-metric-state${finalPercentage !== null ? ' is-finalized' : ''}`}>
                  {finalStateLabel}
                </span>
              </div>
            </section>

            <section className="gb-inspector-progress" aria-label="Assessment progress">
              <div className="gb-inspector-progress-head">
                <span className="gb-inspector-section-label">Assessment progress</span>
                <span className="gb-inspector-progress-fraction">
                  {progress?.completed ?? 0}/{progress?.total ?? 0}
                </span>
              </div>
              <div
                className="gb-inspector-progress-track"
                role="progressbar"
                aria-label="Completed assessments"
                aria-valuemin={0}
                aria-valuemax={progress?.total || 1}
                aria-valuenow={progress?.completed ?? 0}
              >
                <span style={{ width: `${progress?.percentage ?? 0}%` }} />
              </div>
              <div className="gb-inspector-progress-stats">
                <div className="gb-inspector-progress-stat">
                  <strong className="gb-inspector-stat-value">{submissions}</strong>
                  <span className="gb-inspector-stat-label">Submissions</span>
                </div>
                <div className="gb-inspector-progress-stat" data-late={late > 0 ? 'true' : 'false'}>
                  <strong className="gb-inspector-stat-value">{late}</strong>
                  <span className="gb-inspector-stat-label">Late submission</span>
                </div>
              </div>
            </section>

            <div className="gb-inspector-divider" role="separator" />

            <section className="gb-inspector-results" aria-labelledby="gb-assessment-results-heading">
              <div className="gb-inspector-section-head">
                <h3 id="gb-assessment-results-heading" className="gb-inspector-section-title">Assessment results</h3>
                <span className="gb-inspector-section-count">{options.length}</span>
              </div>

              {options.length === 0 ? (
                <p className="gb-inspector-empty">No assessments in this class yet.</p>
              ) : (
                <div className="gb-inspector-assessment-list">
                  {options.map(item => {
                    const key = gradeItemKey(item.sourceType, item.sourceId);
                    const cell = cellFor(row, item);
                    const weight = weights.get(key);
                    const formattedWeight = scheme?.mode === 'WEIGHTED' && weight && weight > 0
                      ? formatWeightPercent(weight)
                      : null;

                    const metaParts: string[] = [item.sourceType === 'QUIZ' ? 'Quiz' : 'Assignment'];
                    if (cell?.status === 'UNGRADED') {
                      metaParts.push('Ungraded');
                    } else if (formattedWeight) {
                      metaParts.push(formattedWeight);
                    }

                    if (!cell) {
                      metaParts.push('Not available');
                    } else if (cell.status === 'PENDING' || cell.status === 'NOT_SUBMITTED') {
                      metaParts.push(formatGradeStatusLabel(cell.status));
                    } else if (cell.status === 'GRADED') {
                      if (cell.earnedPoints === null) metaParts.push('Graded');
                      if (cell.rejudgePending) metaParts.push('Rejudge pending');
                      if (cell.provenance?.quizOverrideId !== null && cell.provenance?.quizOverrideId !== undefined) {
                        metaParts.push('Overridden');
                      }
                    }

                    const scoreDisplay = cell ? formatGrade(cell.earnedPoints, cell.possiblePoints) : '—';

                    return (
                      <button
                        key={key}
                        ref={element => registerRowRef(key, element)}
                        type="button"
                        className="gb-inspector-assessment-row"
                        onClick={() => onSelectAssessment(item, cell)}
                      >
                        <div className="gb-inspector-row-main">
                          <span className="gb-inspector-row-title">{item.title}</span>
                          <span className="gb-inspector-row-meta">{metaParts.join(' · ')}</span>
                        </div>
                        <div className="gb-inspector-row-side">
                          <span className="gb-inspector-row-score">{scoreDisplay}</span>
                          <ChevronRight size={16} className="gb-inspector-row-chevron" aria-hidden="true" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </>
  );
}

function SubmissionRecordContent({
  classId,
  student,
  item,
  cell,
  isArchived = false,
  fromStudentRecord,
  closeRef,
  backRef,
  onOverride,
  onRequestClose,
  onBackToStudent,
  onOpenStudent,
}: {
  classId: string;
  student: GradebookSelection['student'];
  item: GradeItemOption;
  cell: TeacherGradeCell | null;
  isArchived?: boolean;
  fromStudentRecord: boolean;
  closeRef: React.RefObject<HTMLButtonElement | null>;
  backRef: React.RefObject<HTMLButtonElement | null>;
  onOverride?: (target: UnifiedOverrideTarget) => void;
  onRequestClose: () => void;
  onBackToStudent: () => void;
  onOpenStudent: () => void;
}) {
  const [page, setPage] = useState(0);

  useEffect(() => {
    setPage(0);
  }, [student.studentId, item.sourceType, item.sourceId]);

  const submissions = useQuery({
    queryKey: gradebookKeys.submissions(classId, item.sourceType, item.sourceId, student.studentId, page),
    queryFn: ({ signal }) => gradebookApi.submissions(classId, item.sourceType, item.sourceId, student.studentId, page, signal),
    retry: false,
  });
  const assignment = useQuery({
    queryKey: ['assignments', classId, item.sourceId, 'detail'],
    queryFn: ({ signal }) => assignmentApi.get(classId, item.sourceId, signal),
    enabled: item.sourceType === 'ASSIGNMENT',
    retry: false,
  });
  const quiz = useQuery({
    queryKey: ['quizzes', classId, item.sourceId, 'detail'],
    queryFn: ({ signal }) => quizApi.get(classId, item.sourceId, signal),
    enabled: item.sourceType === 'QUIZ',
    retry: false,
  });

  const sourceLink = item.sourceType === 'ASSIGNMENT'
    ? `/teacher/classrooms/${encodeURIComponent(classId)}/assignments/${encodeURIComponent(item.sourceId)}/submissions`
    : `/teacher/classrooms/${encodeURIComponent(classId)}/quizzes/${encodeURIComponent(item.sourceId)}/results`;

  const questionLabel = (questionId: string): string => {
    if (item.sourceType === 'ASSIGNMENT') {
      return assignment.data?.questions?.find(question => question.id === questionId)?.title || `Question ${questionId.slice(0, 8)}`;
    }
    return quiz.data?.questions?.find(question => question.id === questionId)?.text || `Question ${questionId.slice(0, 8)}`;
  };

  const selectedOptionLabels = (questionId: string, ids: string[]): string[] => {
    const question = quiz.data?.questions?.find(entry => entry.id === questionId);
    return ids.map(id => question?.options.find(option => option.id === id)?.text || `Option ${id.slice(0, 8)}`);
  };

  const gradeParts = cell
    ? splitFormattedGrade(cell.earnedPoints, cell.possiblePoints)
    : { earned: '—', possible: null };
  const statusText = formatGradeStatusLabel(cell?.status);
  const hasOverride = cell?.provenance?.quizOverrideId !== null && cell?.provenance?.quizOverrideId !== undefined;
  const attemptCount = cell?.progress.submissionCount ?? submissions.data?.pagination.totalElements ?? 0;

  return (
    <>
      <header className="gb-inspector-header">
        <div className="gb-inspector-header-bar">
          {fromStudentRecord ? (
            <button
              ref={backRef}
              type="button"
              className="gb-inspector-back"
              onClick={onBackToStudent}
            >
              <ChevronLeft size={15} aria-hidden="true" />
              <span>Student record</span>
            </button>
          ) : (
            <span className="gb-inspector-eyebrow">Submission record</span>
          )}
          <button
            ref={closeRef}
            className="gb-inspector-close"
            type="button"
            aria-label="Close submission details"
            onClick={onRequestClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <h2 id="gb-inspector-title" className="gb-inspector-title">{item.title}</h2>
        <p className="gb-inspector-subtitle">
          {student.username} <span aria-hidden="true">·</span> {item.sourceType === 'QUIZ' ? 'Quiz' : 'Assignment'}
        </p>
      </header>

      <div className="gb-inspector-body">
        <section className="gb-inspector-official" aria-label="Official grade">
          <div className="gb-inspector-official-grade">
            <span className="gb-inspector-metric-label">Official grade</span>
            <div className="gb-inspector-official-value">
              <strong className="gb-inspector-grade-value">{gradeParts.earned}</strong>
              {gradeParts.possible !== null && (
                <span className="gb-inspector-grade-max">/ {gradeParts.possible}</span>
              )}
            </div>
          </div>
          <div className="gb-inspector-official-meta">
            <span className="gb-inspector-status-text">
              {statusText}{hasOverride ? ' · Overridden' : ''}
            </span>
            <span className="gb-inspector-attempts-meta">
              {attemptCount} {attemptCount === 1 ? 'attempt' : 'attempts'}
            </span>
          </div>
          {onOverride && !isArchived && (
            <div className="gb-inspector-override-bar">
              <button
                type="button"
                className="gb-inspector-override-btn"
                aria-label={`Override ${item.title} grade for ${student.username}`}
                onClick={() => {
                  if (item.sourceType === 'QUIZ') {
                    const hasSubmitted =
                      attemptCount > 0 ||
                      (cell?.status !== undefined &&
                        cell.status !== 'NOT_SUBMITTED' &&
                        cell.earnedPoints !== null);
                    const currentPct =
                      cell?.earnedPoints !== null && cell?.earnedPoints !== undefined
                        ? cell.possiblePoints && cell.possiblePoints > 0
                          ? Number(((cell.earnedPoints / cell.possiblePoints) * 100).toFixed(2))
                          : cell.earnedPoints
                        : null;
                    onOverride({
                      sourceType: 'QUIZ',
                      classId,
                      sourceId: item.sourceId,
                      title: item.title,
                      studentId: student.studentId,
                      studentName: student.username,
                      attemptId: cell?.provenance?.attemptId ?? null,
                      hasSubmittedAttempt: hasSubmitted,
                      currentEarned: currentPct,
                      possiblePoints: 100,
                      published: cell?.published,
                    });
                    return;
                  }
                  const attemptItems = submissions.data?.items ?? [];
                  const total = submissions.data?.pagination.totalElements ?? attemptItems.length;
                  const attemptChoices: AssignmentAttemptChoice[] = attemptItems.map((att, idx) => ({
                    attemptId: att.attemptId,
                    attemptNumber: total - page * 20 - idx,
                    submittedAt: att.submittedAt,
                    late: att.late,
                    status: att.status,
                    finalScore: null,
                    overriddenScore: null,
                  }));
                  const primaryAttemptId =
                    cell?.provenance?.attemptId ?? attemptItems[0]?.attemptId ?? null;
                  onOverride({
                    sourceType: 'ASSIGNMENT',
                    classId,
                    sourceId: item.sourceId,
                    title: item.title,
                    studentId: student.studentId,
                    studentName: student.username,
                    attemptId: primaryAttemptId,
                    attempts: attemptChoices,
                    currentEarned: cell?.earnedPoints ?? null,
                    possiblePoints: cell?.possiblePoints ?? null,
                    published: cell?.published,
                    rejudgePending: cell?.rejudgePending,
                  });
                }}
              >
                <Edit3 size={13} aria-hidden="true" />
                <span>Override score</span>
              </button>
            </div>
          )}
        </section>

        {cell?.rejudgePending && (
          <div className="gb-inspector-notice" role="status">
            <strong>Rejudge in progress</strong>
            <p>Official grade remains unchanged until completion.</p>
          </div>
        )}

        <div className="gb-inspector-divider" role="separator" />

        <section className="gb-inspector-attempts" aria-labelledby="gb-submitted-attempts-heading">
          <div className="gb-inspector-section-head">
            <h3 id="gb-submitted-attempts-heading" className="gb-inspector-section-title">Submitted attempts</h3>
            <span className="gb-inspector-section-count">
              {submissions.data?.pagination.totalElements ?? '—'}
            </span>
          </div>

          {submissions.isPending && (
            <div className="gb-inspector-loading">
              <LoadingScreen variant="inline" message="Loading submissions…" />
            </div>
          )}

          {submissions.isError && (
            <div className="gb-inspector-alert" role="alert">
              <p>{gradebookError(submissions.error)}</p>
              <button type="button" className="gb-inspector-retry" onClick={() => void submissions.refetch()}>
                Retry
              </button>
            </div>
          )}

          {submissions.data?.items.length === 0 && (
            <p className="gb-inspector-empty">No official submissions for this item yet.</p>
          )}

          {submissions.data && submissions.data.items.length > 0 && (
            <div className="gb-inspector-attempt-list">
              {submissions.data.items.map((attempt, index) => {
                const attemptNumber = submissions.data.pagination.totalElements - page * 20 - index;
                return (
                  <section className="gb-inspector-attempt" key={attempt.attemptId}>
                    <div className="gb-inspector-attempt-head">
                      <strong className="gb-inspector-attempt-title">Attempt {attemptNumber}</strong>
                      <div className="gb-inspector-attempt-flags">
                        <span className="gb-inspector-attempt-status">{formatAttemptStatusLabel(attempt.status)}</span>
                        {attempt.late && <span className="gb-inspector-attempt-late">Late</span>}
                      </div>
                    </div>
                    <time dateTime={attempt.submittedAt} className="gb-inspector-attempt-time">
                      {formatVietnamTime(attempt.submittedAt)} ICT
                    </time>

                    {attempt.answers.length === 0 && (
                      <p className="gb-inspector-answer-empty">No answer content stored for this attempt.</p>
                    )}

                    <div className="gb-inspector-answers">
                      {attempt.answers.map(answer => {
                        const choices = selectedOptionLabels(answer.questionId, optionIds(answer.selectedOptionIds));
                        return (
                          <div className="gb-inspector-answer" key={answer.questionId}>
                            <h4 className="gb-inspector-question-title">{questionLabel(answer.questionId)}</h4>
                            {answer.code !== null && (
                              answer.code.length > 0 ? (
                                <pre className="gb-inspector-code" tabIndex={0}>
                                  <code>{answer.code}</code>
                                </pre>
                              ) : (
                                <p className="gb-inspector-answer-empty">Empty code submission.</p>
                              )
                            )}
                            {answer.essay !== null && answer.essay !== '' && (
                              <p className="gb-inspector-essay">{answer.essay}</p>
                            )}
                            {choices.length > 0 && (
                              <ul className="gb-inspector-choices">
                                {choices.map((choice, choiceIndex) => (
                                  <li key={`${choiceIndex}-${choice}`}>{choice}</li>
                                ))}
                              </ul>
                            )}
                            {answer.fileUrl && (
                              <p className="gb-inspector-file">File attached in source submission</p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {submissions.data && submissions.data.pagination.totalPages > 1 && (
            <div className="gb-inspector-pagination">
              <button
                type="button"
                className="gb-inspector-page-btn"
                disabled={page === 0}
                onClick={() => setPage(value => value - 1)}
                aria-label="Previous submission page"
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <span className="gb-inspector-page-status">
                {page + 1} / {submissions.data.pagination.totalPages}
              </span>
              <button
                type="button"
                className="gb-inspector-page-btn"
                disabled={submissions.data.pagination.isLast}
                onClick={() => setPage(value => value + 1)}
                aria-label="Next submission page"
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          )}
        </section>
      </div>

      <footer className="gb-inspector-footer">
        {!fromStudentRecord && (
          <button type="button" className="gb-inspector-footer-secondary" onClick={onOpenStudent}>
            Student record
          </button>
        )}
        <Link className="gb-inspector-footer-link" to={sourceLink}>
          <span>Open {item.sourceType === 'QUIZ' ? 'quiz results' : 'assignment submissions'}</span>
          <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </footer>
    </>
  );
}

export function GradebookInspector({
  classId,
  selection,
  options,
  scheme,
  isArchived = false,
  overrideOpen = false,
  onOverride,
  onClose,
  onSelect,
}: InspectorProps) {
  const [closing, setClosing] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const closeTimerRef = useRef<number | null>(null);

  const requestClose = useCallback(() => {
    if (closing) return;
    const prefersReducedMotion = typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      onCloseRef.current();
      return;
    }
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      onCloseRef.current();
    }, 190);
  }, [closing]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const { panelRef, closeRef } = useGradebookDialog(requestClose, true, !overrideOpen);
  const backRef = useRef<HTMLButtonElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const assessmentRowRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const lastAssessmentKeyRef = useRef<string | null>(null);
  const studentScrollTopRef = useRef(0);

  const prevKindRef = useRef<GradebookSelection['kind']>(selection.kind);
  const prevViewKeyRef = useRef<string>(
    selection.kind === 'student'
      ? `student:${selection.student.studentId}`
      : `assessment:${selection.student.studentId}:${gradeItemKey(selection.item.sourceType, selection.item.sourceId)}`,
  );

  const viewKey = selection.kind === 'student'
    ? `student:${selection.student.studentId}`
    : `assessment:${selection.student.studentId}:${gradeItemKey(selection.item.sourceType, selection.item.sourceId)}`;

  const [transitionDir, setTransitionDir] = useState<TransitionDirection>('none');

  useLayoutEffect(() => {
    if (prevViewKeyRef.current === viewKey) return;
    const prevKind = prevKindRef.current;
    prevKindRef.current = selection.kind;
    prevViewKeyRef.current = viewKey;

    if (prevKind === 'student' && selection.kind === 'assessment') {
      setTransitionDir('forward');
      requestAnimationFrame(() => {
        const body = panelRef.current?.querySelector<HTMLElement>('.gb-inspector-body');
        if (body) body.scrollTop = 0;
        if (selection.origin === 'student' && backRef.current) {
          backRef.current.focus();
        } else {
          closeRef.current?.focus();
        }
      });
    } else if (prevKind === 'assessment' && selection.kind === 'student') {
      setTransitionDir('backward');
      requestAnimationFrame(() => {
        const body = panelRef.current?.querySelector<HTMLElement>('.gb-inspector-body');
        if (body) body.scrollTop = studentScrollTopRef.current;
        const target = lastAssessmentKeyRef.current
          ? assessmentRowRefs.current.get(lastAssessmentKeyRef.current)
          : null;
        if (target && target.isConnected) {
          target.focus();
        } else {
          closeRef.current?.focus();
        }
      });
    } else {
      setTransitionDir('none');
      requestAnimationFrame(() => {
        const body = panelRef.current?.querySelector<HTMLElement>('.gb-inspector-body');
        if (body) body.scrollTop = 0;
      });
    }
  }, [viewKey, selection, panelRef, closeRef]);

  const registerRowRef = useCallback((key: string, element: HTMLButtonElement | null) => {
    if (element) {
      assessmentRowRefs.current.set(key, element);
    } else {
      assessmentRowRefs.current.delete(key);
    }
  }, []);

  const handleSelectAssessment = useCallback(
    (item: GradeItemOption, cell: TeacherGradeCell | null) => {
      const body = panelRef.current?.querySelector<HTMLElement>('.gb-inspector-body');
      studentScrollTopRef.current = body?.scrollTop ?? 0;
      lastAssessmentKeyRef.current = gradeItemKey(item.sourceType, item.sourceId);
      onSelect({
        kind: 'assessment',
        student: selection.student,
        item,
        cell,
        origin: 'student',
      });
    },
    [onSelect, panelRef, selection.student],
  );

  const handleBackToStudent = useCallback(() => {
    onSelect({ kind: 'student', student: selection.student });
  }, [onSelect, selection.student]);

  const handleOpenStudent = useCallback(() => {
    lastAssessmentKeyRef.current = null;
    studentScrollTopRef.current = 0;
    onSelect({ kind: 'student', student: selection.student });
  }, [onSelect, selection.student]);

  return (
    <div
      className="gb-overlay gb-inspector-overlay"
      data-closing={closing ? 'true' : 'false'}
      onMouseDown={event => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <aside
        ref={panelRef}
        className="gb-inspector"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gb-inspector-title"
        data-closing={closing ? 'true' : 'false'}
      >
        <div
          key={viewKey}
          ref={shellRef}
          className="gb-inspector-stage"
          data-transition={transitionDir}
        >
          {selection.kind === 'student' ? (
            <StudentRecordContent
              classId={classId}
              student={selection.student}
              options={options}
              scheme={scheme}
              closeRef={closeRef}
              onRequestClose={requestClose}
              onSelectAssessment={handleSelectAssessment}
              registerRowRef={registerRowRef}
            />
          ) : (
            <SubmissionRecordContent
              classId={classId}
              student={selection.student}
              item={selection.item}
              cell={selection.cell}
              isArchived={isArchived}
              fromStudentRecord={selection.origin === 'student'}
              closeRef={closeRef}
              backRef={backRef}
              onOverride={onOverride}
              onRequestClose={requestClose}
              onBackToStudent={handleBackToStudent}
              onOpenStudent={handleOpenStudent}
            />
          )}
        </div>
      </aside>
    </div>
  );
}
