import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowUpRight, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { assignmentApi } from '@/features/classroom/assignments/api/assignmentApi';
import { quizApi } from '@/features/classroom/quizzes/api/quizApi';
import { gradebookApi, gradebookError } from '../api/gradebookApi';
import { gradebookKeys } from '../api/gradebookKeys';
import { formatGrade, formatPercentage, formatVietnamTime, gradeItemKey } from '../gradebookUtils';
import { cellFor, progressFor, type GradebookSelection } from '../workspaceModel';
import type { GradeItemOption, GradeScheme, TeacherGradeCell } from '../types';
import { useGradebookDialog } from './useGradebookDialog';

interface InspectorProps {
  classId: string;
  selection: GradebookSelection;
  options: GradeItemOption[];
  scheme: GradeScheme | null;
  onClose: () => void;
  onSelect: (selection: GradebookSelection) => void;
}

function optionIds(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

function AssessmentInspector({ classId, student, item, cell, onClose, onSelect }: {
  classId: string; student: GradebookSelection['student']; item: GradeItemOption;
  cell: TeacherGradeCell | null; onClose: () => void; onSelect: InspectorProps['onSelect'];
}) {
  const { panelRef, closeRef } = useGradebookDialog(onClose);
  const [page, setPage] = useState(0);
  const submissions = useQuery({
    queryKey: gradebookKeys.submissions(classId, item.sourceType, item.sourceId, student.studentId, page),
    queryFn: ({ signal }) => gradebookApi.submissions(classId, item.sourceType, item.sourceId, student.studentId, page, signal),
    retry: false,
  });
  const assignment = useQuery({
    queryKey: ['assignments', classId, item.sourceId, 'detail'],
    queryFn: ({ signal }) => assignmentApi.get(classId, item.sourceId, signal),
    enabled: item.sourceType === 'ASSIGNMENT', retry: false,
  });
  const quiz = useQuery({
    queryKey: ['quizzes', classId, item.sourceId, 'detail'],
    queryFn: ({ signal }) => quizApi.get(classId, item.sourceId, signal),
    enabled: item.sourceType === 'QUIZ', retry: false,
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

  return <div className="gb-overlay" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <aside ref={panelRef} className="gb-inspector" role="dialog" aria-modal="true" aria-labelledby="gb-inspector-title">
      <header className="gb-panel-header">
        <div>
          <span className="gb-eyebrow">SUBMISSION RECORD</span>
          <h2 id="gb-inspector-title">{student.username}</h2>
          <p>{item.title} <span aria-hidden="true">·</span> {item.sourceType === 'QUIZ' ? 'Quiz' : 'Assignment'}</p>
        </div>
        <button ref={closeRef} className="gb-icon-button" type="button" aria-label="Close submission details" onClick={onClose}><X size={18} /></button>
      </header>
      <div className="gb-panel-body">
        <div className="gb-inspector-score">
          <div><span>Grade</span><strong>{cell ? formatGrade(cell.earnedPoints, cell.possiblePoints) : '—'}</strong></div>
          <div><span>Status</span><strong>{cell?.status.replace(/_/g, ' ') || 'Not available'}</strong></div>
          <div><span>Attempts</span><strong>{cell?.progress.submissionCount ?? 0}</strong></div>
        </div>
        {cell?.rejudgePending && <p className="gb-note">Rejudge is in progress. The current official score remains visible until it completes.</p>}
        <div className="gb-inspector-links"><button type="button" onClick={() => onSelect({ kind: 'student', student })}>Student overview</button>
          <Link className="gb-source-link" to={sourceLink}>Open {item.sourceType === 'QUIZ' ? 'quiz results' : 'assignment submissions'} <ArrowUpRight size={15} /></Link></div>

        <div className="gb-section-heading"><h3>Submitted attempts</h3><span>{submissions.data?.pagination.totalElements ?? '—'}</span></div>
        {submissions.isPending && <p className="gb-panel-state">Loading submissions…</p>}
        {submissions.isError && <div className="gb-panel-state" role="alert">{gradebookError(submissions.error)} <button type="button" onClick={() => void submissions.refetch()}>Retry</button></div>}
        {submissions.data?.items.length === 0 && <p className="gb-panel-state">No official submissions for this item yet.</p>}
        {submissions.data?.items.map((attempt, index) => <section className="gb-attempt" key={attempt.attemptId}>
          <div className="gb-attempt-head"><strong>Attempt {submissions.data.pagination.totalElements - page * 20 - index}</strong><span>{formatVietnamTime(attempt.submittedAt)} ICT</span></div>
          <div className="gb-attempt-tags"><span>{attempt.status.replace(/_/g, ' ')}</span>{attempt.late && <span className="gb-late">Late submission</span>}</div>
          {attempt.answers.length === 0 && <p className="gb-answer-empty">No answer content stored for this attempt.</p>}
          {attempt.answers.map(answer => {
            const choices = selectedOptionLabels(answer.questionId, optionIds(answer.selectedOptionIds));
            return <div className="gb-answer" key={answer.questionId}>
              <h4>{questionLabel(answer.questionId)}</h4>
              {answer.code !== null && <pre><code>{answer.code}</code></pre>}
              {answer.essay !== null && <p className="gb-answer-text">{answer.essay}</p>}
              {choices.length > 0 && <ul>{choices.map((choice, choiceIndex) => <li key={`${choiceIndex}-${choice}`}>{choice}</li>)}</ul>}
              {answer.fileUrl && <p className="gb-answer-file">File attached in source submission</p>}
            </div>;
          })}
        </section>)}
        {submissions.data && submissions.data.pagination.totalPages > 1 && <div className="gb-pagination">
          <button type="button" disabled={page === 0} onClick={() => setPage(value => value - 1)} aria-label="Previous submission page"><ChevronLeft size={17} /></button>
          <span>{page + 1} / {submissions.data.pagination.totalPages}</span>
          <button type="button" disabled={submissions.data.pagination.isLast} onClick={() => setPage(value => value + 1)} aria-label="Next submission page"><ChevronRight size={17} /></button>
        </div>}
      </div>
    </aside>
  </div>;
}

function StudentInspector({ classId, student, options, scheme, onClose, onSelect }: {
  classId: string; student: GradebookSelection['student']; options: GradeItemOption[];
  scheme: GradeScheme | null; onClose: () => void; onSelect: InspectorProps['onSelect'];
}) {
  const { panelRef, closeRef } = useGradebookDialog(onClose);
  const studentRow = useQuery({ queryKey: gradebookKeys.student(classId, student.studentId),
    queryFn: ({ signal }) => gradebookApi.student(classId, student.studentId, signal), retry: false });
  const row = studentRow.data;
  const progress = row ? progressFor(row) : null;
  const submissions = row?.grades.reduce((sum, cell) => sum + cell.progress.submissionCount, 0) ?? 0;
  const late = row?.grades.reduce((sum, cell) => sum + cell.progress.lateSubmissionCount, 0) ?? 0;
  const weights = new Map(scheme?.items.map(item => [gradeItemKey(item.sourceType, item.sourceId), item.weight]) ?? []);

  return <div className="gb-overlay" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <aside ref={panelRef} className="gb-inspector" role="dialog" aria-modal="true" aria-labelledby="gb-student-inspector-title">
      <header className="gb-panel-header"><div><span className="gb-eyebrow">STUDENT RECORD</span>
        <h2 id="gb-student-inspector-title">{student.username}</h2><p>Class grade breakdown and assessment progress</p></div>
        <button ref={closeRef} className="gb-icon-button" type="button" aria-label="Close student details" onClick={onClose}><X size={18} /></button>
      </header>
      <div className="gb-panel-body">
        {studentRow.isPending && <p className="gb-panel-state" role="status">Loading student record…</p>}
        {studentRow.isError && <div className="gb-panel-state" role="alert">{gradebookError(studentRow.error)}
          <button type="button" onClick={() => void studentRow.refetch()}>Retry</button></div>}
        {row && <>
          <div className="gb-student-overall"><div><span>Current grade</span><strong>{formatPercentage(row.overall?.current?.percentage ?? null)}</strong>
            <small>{row.overall?.current ? formatGrade(row.overall.current.earnedPoints, row.overall.current.possiblePoints) : 'Not calculated'}</small></div>
            <div><span>Final grade</span><strong>{formatPercentage(row.overall?.finalGrade?.percentage ?? null)}</strong>
              <small>{row.overall?.finalGrade ? 'Finalized' : 'Not final'}</small></div></div>
          <div className="gb-student-facts"><span>{progress?.completed ?? 0} / {progress?.total ?? 0} completed</span>
            <span>{submissions} official submissions</span><span>{late} late</span></div>
          <div className="gb-section-heading"><h3>Assessment results</h3><span>{options.length}</span></div>
          {options.length === 0 && <p className="gb-panel-state">No assessments in this class yet.</p>}
          <div className="gb-student-assessments">{options.map(item => {
            const cell = cellFor(row, item);
            const weight = weights.get(gradeItemKey(item.sourceType, item.sourceId));
            return <button type="button" key={gradeItemKey(item.sourceType, item.sourceId)}
              onClick={() => onSelect({ kind: 'assessment', student, item, cell })}>
              <span><strong>{item.title}</strong><small>{item.sourceType === 'QUIZ' ? 'Quiz' : 'Assignment'}{weight !== undefined && weight !== null && scheme?.mode === 'WEIGHTED' ? ` · Weight ${weight}%` : ''}</small></span>
              <span><strong>{cell ? formatGrade(cell.earnedPoints, cell.possiblePoints) : '—'}</strong>
                <small>{cell?.rejudgePending ? 'Rejudge pending' : cell?.status.replace(/_/g, ' ') || 'Not available'}</small></span>
            </button>;
          })}</div>
          <p className="gb-inspector-footnote">Overall grades are calculated by the class scheme. Open an assessment for its submitted attempts.</p>
        </>}
      </div>
    </aside>
  </div>;
}

export function GradebookInspector({ classId, selection, options, scheme, onClose, onSelect }: InspectorProps) {
  return selection.kind === 'student'
    ? <StudentInspector classId={classId} student={selection.student} options={options} scheme={scheme} onClose={onClose} onSelect={onSelect} />
    : <AssessmentInspector classId={classId} student={selection.student} item={selection.item} cell={selection.cell} onClose={onClose} onSelect={onSelect} />;
}
