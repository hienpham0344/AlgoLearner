import type { GradeItemOption, TeacherGradeCell, TeacherGradebookRow } from './types';
import { gradeItemKey } from './gradebookUtils';

export type OptionalColumn = 'current' | 'final' | 'submissions' | 'late';
export type ColumnVisibility = Record<OptionalColumn, boolean>;
export type GradebookView = 'table' | 'matrix';
export type GradebookSelection =
  | { kind: 'student'; student: TeacherGradebookRow['student'] }
  | {
      kind: 'assessment';
      student: TeacherGradebookRow['student'];
      item: GradeItemOption;
      cell: TeacherGradeCell | null;
      origin?: 'student' | 'direct';
    };

export function splitFormattedGrade(earned: number | null, possible: number | null): { earned: string; possible: string | null } {
  if (earned === null) return { earned: '—', possible: null };
  const formatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
  return {
    earned: formatter.format(earned),
    possible: possible === null ? '—' : formatter.format(possible),
  };
}

export function formatWeightPercent(weight: number | null | undefined): string | null {
  if (weight === null || weight === undefined) return null;
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 }).format(weight)}%`;
}

export function formatGradeStatusLabel(status: TeacherGradeCell['status'] | null | undefined): string {
  switch (status) {
    case 'GRADED':
      return 'Graded';
    case 'PENDING':
      return 'Pending';
    case 'NOT_SUBMITTED':
      return 'Not submitted';
    case 'UNGRADED':
      return 'Ungraded';
    default:
      return 'Not available';
  }
}

export function formatAttemptStatusLabel(status: string): string {
  const normalized = status.trim().replace(/_/g, ' ').toLowerCase();
  if (!normalized) return 'Submitted';
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

export const DEFAULT_COLUMNS: ColumnVisibility = { current: false, final: false, submissions: false, late: false };

export function progressFor(row: TeacherGradebookRow) {
  const total = row.grades.length;
  const completed = row.grades.filter(cell => cell.progress.completed).length;
  return { completed, total, percentage: total === 0 ? 0 : Math.round(completed / total * 100) };
}

export function cellFor(row: TeacherGradebookRow, item: GradeItemOption): TeacherGradeCell | null {
  return row.grades.find(cell => gradeItemKey(cell.sourceType, cell.sourceId) === gradeItemKey(item.sourceType, item.sourceId)) ?? null;
}

export function gradePresentation(row: TeacherGradebookRow) {
  const current = row.overall?.current?.percentage ?? null;
  const final = row.overall?.finalGrade?.percentage ?? null;
  return { primary: final ?? current, kind: final !== null ? 'Final grade' : 'Current grade', current, final };
}

export function matrixScore(cell: TeacherGradeCell | null): number | null {
  if (!cell || cell.earnedPoints === null || cell.possiblePoints === null || cell.possiblePoints <= 0) return null;
  return Math.max(0, Math.min(100, cell.earnedPoints / cell.possiblePoints * 100));
}

export function matrixColors(percentage: number) {
  const gray = Math.round(237 - Math.max(0, Math.min(100, percentage)) * 1.56);
  return { backgroundColor: `rgb(${gray}, ${gray}, ${gray})`, color: gray <= 118 ? '#fff' : '#000' };
}

export function readColumnVisibility(key: string): ColumnVisibility {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_COLUMNS };
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) || 'null');
    if (typeof saved !== 'object' || saved === null) return { ...DEFAULT_COLUMNS };
    const values = saved as Record<string, unknown>;
    return {
      current: values.current === true, final: values.final === true,
      submissions: values.submissions === true, late: values.late === true,
    };
  } catch { return { ...DEFAULT_COLUMNS }; }
}
