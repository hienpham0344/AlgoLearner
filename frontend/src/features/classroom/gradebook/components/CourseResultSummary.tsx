import { RefreshCw } from 'lucide-react';
import { formatNumber, formatPercentage } from '../gradebookUtils';
import type { OverallGrade, OverallStatus, StudentGradeItem } from '../types';
import { AnimatedNumber } from './AnimatedNumber';

interface CourseResultSummaryProps {
  overall: OverallGrade | null;
  overallStatus?: OverallStatus;
  items: StudentGradeItem[];
  isFetching: boolean;
  onRefresh: () => void;
}

export function CourseResultSummary({
  overall,
  overallStatus = null,
  items,
  isFetching,
  onRefresh,
}: CourseResultSummaryProps) {
  const isUpdating = overallStatus === 'UPDATING';
  const finalTotals = overall?.finalGrade ?? null;
  const currentTotals = overall?.current ?? null;
  const primaryTotals = isUpdating ? null : (finalTotals ?? currentTotals);
  const isFinalized = finalTotals !== null;
  const isCurrentOnly = !isFinalized && currentTotals !== null;

  const assignmentsCount = items.filter(item => item.sourceType === 'ASSIGNMENT').length;
  const quizzesCount = items.filter(item => item.sourceType === 'QUIZ').length;

  let resultLabel = 'Course result';
  let statusValue = 'Not released';

  if (isUpdating) {
    statusValue = 'Updating';
  } else if (isFinalized) {
    statusValue = 'Published';
  } else if (isCurrentOnly) {
    resultLabel = 'Current course result';
    statusValue = 'In progress';
  }

  const showSeparateCurrent =
    isFinalized &&
    currentTotals !== null &&
    finalTotals !== null &&
    finalTotals.percentage !== null &&
    currentTotals.percentage !== null &&
    Math.abs(finalTotals.percentage - currentTotals.percentage) > 0.01;

  const pointsText =
    primaryTotals &&
    primaryTotals.earnedPoints !== null &&
    primaryTotals.possiblePoints !== null
      ? `${formatNumber(primaryTotals.earnedPoints, 2)} / ${formatNumber(primaryTotals.possiblePoints, 2)} points`
      : primaryTotals && primaryTotals.earnedPoints !== null
        ? `${formatNumber(primaryTotals.earnedPoints, 2)} points`
        : null;

  return (
    <section className="gs-result-band" aria-label="Course result">
      <div className="gs-result-primary">
        <p className="gs-result-label">{resultLabel}</p>

        {isUpdating ? (
          <>
            <p className="gs-result-figure gs-result-figure--empty gs-tabular" aria-hidden="true">
              —
            </p>
            <p className="gs-result-state-title">Updating</p>
            <p className="gs-result-state-copy">
              Your published grade is being recalculated from recent coursework updates.
            </p>
            <button
              type="button"
              className="gs-sync-link"
              onClick={onRefresh}
              disabled={isFetching}
            >
              <RefreshCw
                size={13}
                className={isFetching ? 'gs-spin' : ''}
                aria-hidden="true"
              />
              <span>{isFetching ? 'Syncing…' : 'Check now'}</span>
            </button>
          </>
        ) : primaryTotals && primaryTotals.percentage !== null ? (
          <>
            <p className="gs-result-figure gs-tabular">
              <AnimatedNumber value={primaryTotals.percentage} decimals={2} durationMs={200} />
              <span className="gs-result-percent">%</span>
            </p>
            {pointsText && <p className="gs-result-points gs-tabular">{pointsText}</p>}
          </>
        ) : (
          <>
            <p className="gs-result-figure gs-result-figure--empty gs-tabular" aria-hidden="true">
              —
            </p>
            <p className="gs-result-state-title">Not released</p>
            <p className="gs-result-state-copy">
              Your instructor has not published the final grade yet.
            </p>
          </>
        )}
      </div>

      <div className="gs-result-meta">
        <dl className="gs-meta-list">
          {primaryTotals && primaryTotals.percentage !== null && (
            <div className="gs-meta-row">
              <dt>Publication status</dt>
              <dd>{statusValue}</dd>
            </div>
          )}
          <div className="gs-meta-row">
            <dt>Released assessments</dt>
            <dd className="gs-tabular">{items.length}</dd>
          </div>
          {items.length > 0 && (
            <>
              <div className="gs-meta-row">
                <dt>Assignments</dt>
                <dd className="gs-tabular">{assignmentsCount}</dd>
              </div>
              <div className="gs-meta-row">
                <dt>Quizzes</dt>
                <dd className="gs-tabular">{quizzesCount}</dd>
              </div>
            </>
          )}
          {showSeparateCurrent && (
            <div className="gs-meta-row">
              <dt>Current standing</dt>
              <dd className="gs-tabular">{formatPercentage(currentTotals?.percentage ?? null)}</dd>
            </div>
          )}
        </dl>

        {isCurrentOnly && (
          <p className="gs-meta-note">
            Final grade will be determined once required assessments are graded.
          </p>
        )}
      </div>
    </section>
  );
}

