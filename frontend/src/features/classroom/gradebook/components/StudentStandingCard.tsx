import { RefreshCw, ShieldCheck, Clock, EyeOff } from 'lucide-react';
import { formatGrade, formatPercentage } from '../gradebookUtils';
import type { OverallGrade, OverallStatus } from '../types';
import { AnimatedNumber } from './AnimatedNumber';

interface StudentStandingCardProps {
  classNameValue: string;
  overall: OverallGrade | null;
  overallStatus?: OverallStatus;
  publishedItemCount: number;
  isFetching: boolean;
  onRefresh: () => void;
}

export function StudentStandingCard({
  classNameValue,
  overall,
  overallStatus = null,
  publishedItemCount,
  isFetching,
  onRefresh,
}: StudentStandingCardProps) {
  const isUpdating = overallStatus === 'UPDATING';
  const finalTotals = overall?.finalGrade ?? null;
  const currentTotals = overall?.current ?? null;
  const primaryTotals = finalTotals ?? currentTotals;
  const isFinalized = finalTotals !== null;

  let statusLabel = 'OVERALL WITHHELD';
  let statusDescription =
    'Your instructor has not released an overall course grade yet. Published items appear beside and below.';
  let statusTone: 'final' | 'current' | 'updating' | 'hidden' = 'hidden';

  if (isUpdating) {
    statusLabel = 'RECALCULATING STANDING';
    statusDescription =
      'A recent grade or scheme update is recalculating your published standing. This refreshes automatically.';
    statusTone = 'updating';
  } else if (isFinalized) {
    statusLabel = 'FINALIZED COURSE STANDING';
    statusDescription = 'All required classroom assessments are graded and finalized.';
    statusTone = 'final';
  } else if (currentTotals) {
    statusLabel = 'CURRENT STANDING';
    statusDescription =
      'Calculated from released assessments so far. Unsubmitted or pending required items are excluded.';
    statusTone = 'current';
  }

  const showSecondaryCurrent =
    isFinalized &&
    currentTotals !== null &&
    finalTotals !== null &&
    finalTotals.percentage !== null &&
    currentTotals.percentage !== null &&
    Math.abs(finalTotals.percentage - currentTotals.percentage) > 0.01;

  return (
    <section
      className="gb-standing-anchor"
      aria-label="Published course standing"
      data-tone={statusTone}
    >
      {isUpdating && (
        <div className="gb-updating-sweep" aria-hidden="true">
          <span />
        </div>
      )}

      <div className="gb-standing-top">
        <span className="gb-standing-eyebrow">
          {statusTone === 'final' && <ShieldCheck size={13} aria-hidden="true" />}
          {statusTone === 'updating' && <RefreshCw size={13} className="gb-spin-slow" aria-hidden="true" />}
          {statusTone === 'current' && <Clock size={13} aria-hidden="true" />}
          {statusTone === 'hidden' && <EyeOff size={13} aria-hidden="true" />}
          <span>{statusLabel}</span>
        </span>

        {isUpdating && (
          <button
            type="button"
            className="gb-standing-refresh"
            onClick={onRefresh}
            disabled={isFetching}
            aria-label="Check updated grade now"
          >
            <RefreshCw size={12} className={isFetching ? 'gb-spin-slow' : ''} aria-hidden="true" />
            <span>{isFetching ? 'Syncing…' : 'Sync'}</span>
          </button>
        )}
      </div>

      <div className="gb-standing-readout">
        {primaryTotals ? (
          <>
            <strong className="gb-standing-score">
              <AnimatedNumber value={primaryTotals.percentage} suffix="%" decimals={2} />
            </strong>
            <div className="gb-standing-points">
              <span className="gb-tabular">
                {formatGrade(primaryTotals.earnedPoints, primaryTotals.possiblePoints)} pts
              </span>
              {showSecondaryCurrent && (
                <span className="gb-standing-secondary-pill">
                  Current {formatPercentage(currentTotals?.percentage ?? null)}
                </span>
              )}
            </div>
          </>
        ) : (
          <div className="gb-standing-withheld">
            <strong>{isUpdating ? 'Updating…' : 'Not released'}</strong>
            <span>{publishedItemCount} published {publishedItemCount === 1 ? 'item' : 'items'} available</span>
          </div>
        )}
      </div>

      <p className="gb-standing-note">{statusDescription}</p>

      <footer className="gb-standing-foot">
        <span>{classNameValue}</span>
        <span className="gb-standing-count">
          {publishedItemCount} {publishedItemCount === 1 ? 'assessment' : 'assessments'} released
        </span>
      </footer>
    </section>
  );
}

