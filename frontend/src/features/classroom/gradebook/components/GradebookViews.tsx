import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronDown } from 'lucide-react';
import { formatGrade, formatPercentage, gradeItemKey } from '../gradebookUtils';
import { cellFor, gradePresentation, matrixColors, matrixScore, progressFor, type ColumnVisibility, type GradebookSelection } from '../workspaceModel';
import type { GradeItemOption, TeacherGradeCell, TeacherGradebookRow } from '../types';

interface GradebookViewsProps {
  rows: TeacherGradebookRow[];
  items: GradeItemOption[];
  columns: ColumnVisibility;
  selection: GradebookSelection | null;
  onSelect: (selection: GradebookSelection) => void;
}

const optionalColumns = [
  { key: 'current', label: 'Current grade' }, { key: 'final', label: 'Final grade' },
  { key: 'submissions', label: 'Submissions' }, { key: 'late', label: 'Late' },
] as const;

function CellStatus({ cell }: { cell: TeacherGradeCell | null }) {
  if (!cell) return <><strong>—</strong><small className="gb-assessment-status">Not available</small></>;
  const label = cell.status === 'NOT_SUBMITTED' ? 'Not submitted' : cell.status === 'UNGRADED' ? 'Ungraded'
    : cell.status === 'PENDING' ? 'Pending' : 'Graded';
  return <><strong>{formatGrade(cell.earnedPoints, cell.possiblePoints)}</strong>
    <small className="gb-assessment-status" data-status={cell.status}>{label}{cell.rejudgePending ? ' · Rejudge pending' : ''}</small></>;
}

function StudentButton({ row, onSelect }: { row: TeacherGradebookRow; onSelect: GradebookViewsProps['onSelect'] }) {
  return <button type="button" className="gb-student-button" onClick={() => onSelect({ kind: 'student', student: row.student })}
    aria-label={`Inspect ${row.student.username}`} title={row.student.username}>
    <strong>{row.student.username}</strong>
  </button>;
}

function GradeValue({ row }: { row: TeacherGradebookRow }) {
  const grade = gradePresentation(row);
  return <div className="gb-grade-value"><strong>{formatPercentage(grade.primary)}</strong>
    <small>{grade.primary === null ? 'Not calculated' : grade.kind}</small>
    {grade.final !== null && grade.current !== null && Math.abs(grade.final - grade.current) > 0.005
      && <small>Current {formatPercentage(grade.current)}</small>}
  </div>;
}

function ProgressValue({ row }: { row: TeacherGradebookRow }) {
  const progress = progressFor(row);
  return <div className="gb-progress-value"><strong>{progress.completed} / {progress.total}</strong>
    <span className="gb-progress-track" role="progressbar" aria-label={`Completed assessments for ${row.student.username}`}
      aria-valuemin={0} aria-valuemax={progress.total || 1} aria-valuenow={progress.completed}>
      <span style={{ width: `${progress.percentage}%` }} />
    </span>
  </div>;
}

function useGridScroll() {
  const ref = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ left: false, right: false });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => setScroll({ left: element.scrollLeft > 2,
      right: element.scrollLeft + element.clientWidth < element.scrollWidth - 2 });
    update();
    element.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => { element.removeEventListener('scroll', update); observer.disconnect(); };
  }, []);
  const move = (direction: -1 | 1) => ref.current?.scrollBy({ left: direction * 320, behavior: 'smooth' });
  return { ref, scroll, move };
}

function GridFooter({ scroll, move }: { scroll: { left: boolean; right: boolean }; move: (direction: -1 | 1) => void }) {
  if (!scroll.left && !scroll.right) return null;
  return <div className="gb-grid-footer"><span>Scroll to view more assessments</span><div>
    <button type="button" aria-label="Scroll gradebook left" disabled={!scroll.left} onClick={() => move(-1)}><ArrowLeft size={14} /></button>
    <button type="button" aria-label="Scroll gradebook right" disabled={!scroll.right} onClick={() => move(1)}><ArrowRight size={14} /></button>
  </div></div>;
}

export function AcademicLedgerTable({ rows, items, columns, selection, onSelect }: GradebookViewsProps) {
  const { ref, scroll, move } = useGridScroll();
  const extras = optionalColumns.filter(column => columns[column.key]);
  return <>
    <div ref={ref} className="gb-grid-scroll" role="region" aria-label="Gradebook table" tabIndex={0} data-scrolled={scroll.left}>
      <table className="gb-data-table"><thead><tr>
        <th scope="col" className="gb-pin-student">Student</th>
        <th scope="col" className="gb-pin-grade">Grade</th>
        <th scope="col" className="gb-col-progress">Progress</th>
        {extras.map(column => <th scope="col" key={column.key} className="gb-col-extra">{column.label}</th>)}
        {items.map(item => <th scope="col" className="gb-col-assessment" key={gradeItemKey(item.sourceType, item.sourceId)} title={item.title}>
          <small>{item.sourceType === 'QUIZ' ? 'Quiz' : 'Assignment'}</small><span>{item.title}</span>
        </th>)}
      </tr></thead><tbody>
        {rows.map(row => {
          const submitted = row.grades.reduce((sum, cell) => sum + cell.progress.submissionCount, 0);
          const late = row.grades.reduce((sum, cell) => sum + cell.progress.lateSubmissionCount, 0);
          return <tr key={row.student.studentId} data-selected={selection?.kind === 'student' && selection.student.studentId === row.student.studentId}>
            <th scope="row" className="gb-pin-student"><StudentButton row={row} onSelect={onSelect} /></th>
            <td className="gb-pin-grade"><GradeValue row={row} /></td>
            <td className="gb-col-progress"><ProgressValue row={row} /></td>
            {extras.map(column => <td key={column.key} className="gb-col-extra"><strong>{column.key === 'current'
              ? formatPercentage(row.overall?.current?.percentage ?? null) : column.key === 'final'
                ? formatPercentage(row.overall?.finalGrade?.percentage ?? null) : column.key === 'submissions' ? submitted : late}</strong></td>)}
            {items.map(item => {
              const cell = cellFor(row, item);
              const selected = selection?.kind === 'assessment' && selection.student.studentId === row.student.studentId
                && gradeItemKey(selection.item.sourceType, selection.item.sourceId) === gradeItemKey(item.sourceType, item.sourceId);
              return <td key={gradeItemKey(item.sourceType, item.sourceId)} className="gb-col-assessment" data-selected={selected}>
                <button type="button" className="gb-assessment-button" aria-label={`View ${item.title} submissions for ${row.student.username}`}
                  onClick={() => onSelect({ kind: 'assessment', student: row.student, item, cell })}>
                  <CellStatus cell={cell} /><ArrowUpRight size={14} aria-hidden="true" />
                </button>
              </td>;
            })}
          </tr>;
        })}
      </tbody></table>
    </div>
    <GridFooter scroll={scroll} move={move} />
  </>;
}

export function PerformanceMatrix({ rows, items, columns, selection, onSelect }: GradebookViewsProps) {
  const { ref, scroll, move } = useGridScroll();
  const [tooltip, setTooltip] = useState<{ key: string; text: string; left: number; top: number } | null>(null);
  useEffect(() => {
    if (!tooltip) return;
    const dismiss = () => setTooltip(null);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => { window.removeEventListener('scroll', dismiss, true); window.removeEventListener('resize', dismiss); };
  }, [tooltip]);
  const showTooltip = (target: HTMLButtonElement, key: string, text: string) => {
    const rect = target.getBoundingClientRect();
    const halfWidth = Math.min(70, Math.max(32, text.length * 3.5 + 9));
    setTooltip({ key, text,
      left: Math.min(window.innerWidth - halfWidth - 8, Math.max(halfWidth + 8, rect.left + rect.width / 2)),
      top: rect.top >= 42 ? rect.top - 36 : rect.bottom + 7 });
  };
  return <>
    <div className="gb-matrix-intro"><p>Compare results across assessments. Shading uses each assessment’s own maximum score.</p>
      <div className="gb-matrix-legend" aria-label="Matrix scale"><span>0%</span><i /><i /><i /><i /><span>100%</span></div>
    </div>
    <div ref={ref} className="gb-grid-scroll gb-matrix-scroll" role="region" aria-label="Performance matrix" tabIndex={0} data-scrolled={scroll.left}>
      <table className="gb-data-table gb-matrix-table"><thead><tr>
        <th scope="col" className="gb-pin-student">Student</th><th scope="col" className="gb-pin-grade">Grade</th>
        {items.map(item => <th scope="col" className="gb-col-assessment" key={gradeItemKey(item.sourceType, item.sourceId)} title={item.title}>
          <small>{item.sourceType === 'QUIZ' ? 'Quiz' : 'Assignment'}</small><span>{item.title}</span>
        </th>)}
      </tr></thead><tbody>{rows.map(row => <tr key={row.student.studentId} data-selected={selection?.kind === 'student' && selection.student.studentId === row.student.studentId}>
        <th scope="row" className="gb-pin-student"><StudentButton row={row} onSelect={onSelect} /></th>
        <td className="gb-pin-grade"><GradeValue row={row} /></td>
        {items.map(item => {
          const cell = cellFor(row, item);
          const score = matrixScore(cell);
          const value = score === null ? cell?.status === 'PENDING' ? 'Pending' : cell?.status === 'UNGRADED' ? 'Ungraded'
            : cell?.status === 'NOT_SUBMITTED' ? 'Not submitted' : cell?.status === 'GRADED' ? formatGrade(cell.earnedPoints, cell.possiblePoints) : '—'
            : formatPercentage(score);
          const selected = selection?.kind === 'assessment' && selection.student.studentId === row.student.studentId
            && gradeItemKey(selection.item.sourceType, selection.item.sourceId) === gradeItemKey(item.sourceType, item.sourceId);
          const tooltipKey = `${row.student.studentId}:${gradeItemKey(item.sourceType, item.sourceId)}`;
          const rawScore = score === null ? null : formatGrade(cell?.earnedPoints ?? null, cell?.possiblePoints ?? null);
          return <td key={gradeItemKey(item.sourceType, item.sourceId)} className="gb-col-assessment" data-selected={selected}>
            <button type="button" className="gb-matrix-button" data-state={cell?.status ?? 'MISSING'}
              style={score === null ? undefined : matrixColors(score)}
              aria-label={`${row.student.username}, ${item.title}: ${value}${cell?.rejudgePending ? ', rejudge pending' : ''}`}
              aria-describedby={tooltip?.key === tooltipKey ? 'gb-matrix-tooltip' : undefined}
              onPointerEnter={event => { if (rawScore !== null) showTooltip(event.currentTarget, tooltipKey, rawScore); }}
              onPointerLeave={event => { if (document.activeElement !== event.currentTarget) setTooltip(null); }}
              onFocus={event => { if (rawScore !== null) showTooltip(event.currentTarget, tooltipKey, rawScore); }}
              onBlur={() => setTooltip(null)}
              onClick={() => { setTooltip(null); onSelect({ kind: 'assessment', student: row.student, item, cell }); }}>
              <strong>{value}</strong>{cell?.rejudgePending && <small>Rejudge pending</small>}
            </button>
          </td>;
        })}
      </tr>)}</tbody></table>
    </div>
    <GridFooter scroll={scroll} move={move} />
    {columns.current || columns.final || columns.submissions || columns.late ? <p className="gb-matrix-note">Optional detail columns appear in Table view.</p> : null}
    {tooltip && createPortal(<div id="gb-matrix-tooltip" role="tooltip" className="gb-matrix-tooltip"
      style={{ left: tooltip.left, top: tooltip.top }}>{tooltip.text}</div>, document.body)}
  </>;
}

export function GradebookMobileList({ rows, items, onSelect }: Pick<GradebookViewsProps, 'rows' | 'items' | 'onSelect'>) {
  return <div className="gb-mobile-list">{rows.map(row => {
    const grade = gradePresentation(row);
    const progress = progressFor(row);
    const submissions = row.grades.reduce((sum, cell) => sum + cell.progress.submissionCount, 0);
    const late = row.grades.reduce((sum, cell) => sum + cell.progress.lateSubmissionCount, 0);
    return <article className="gb-mobile-card" key={row.student.studentId}>
      <button type="button" className="gb-mobile-student" onClick={() => onSelect({ kind: 'student', student: row.student })}>
        <span><strong>{row.student.username}</strong><small>Student details</small></span>
        <span><strong>{formatPercentage(grade.primary)}</strong><small>{grade.kind}</small></span>
      </button>
      <div className="gb-mobile-progress"><span>{progress.completed} / {progress.total} completed</span>
        <span className="gb-progress-track"><span style={{ width: `${progress.percentage}%` }} /></span></div>
      <details><summary>Assessment results <ChevronDown size={15} /></summary>
        <div className="gb-mobile-detail"><p>Current {formatPercentage(grade.current)} · Final {formatPercentage(grade.final)}</p>
          <p>{submissions} official submissions · {late} late</p>
          {items.map(item => <button type="button" key={gradeItemKey(item.sourceType, item.sourceId)}
            onClick={() => onSelect({ kind: 'assessment', student: row.student, item, cell: cellFor(row, item) })}>
            <span><strong>{item.title}</strong><small>{item.sourceType === 'QUIZ' ? 'Quiz' : 'Assignment'}</small></span>
            <span className="gb-mobile-result"><CellStatus cell={cellFor(row, item)} /></span>
          </button>)}
          {items.length === 0 && <p>No matching assessments.</p>}
        </div>
      </details>
    </article>;
  })}</div>;
}
