import { BarChart3, Flame, SquareCheck, Target } from 'lucide-react';
import type { PublicPracticeStatistics } from '../types';

interface PublicPracticeOverviewProps {
  statistics: PublicPracticeStatistics;
}

export function PublicPracticeOverview({ statistics }: PublicPracticeOverviewProps) {
  const totalSubmissions = statistics.totalSubmissions ?? 0;
  const rateLabel = Number.isFinite(statistics.acceptanceRate)
    ? `${statistics.acceptanceRate.toFixed(1)}%`
    : '—';
  const streakUnit = statistics.currentStreak === 1 ? 'day' : 'days';
  const bestUnit = statistics.highestStreak === 1 ? 'day' : 'days';

  return (
    <div className="public-practice-overview">
      <div className="public-practice-streak-panel" role="group" aria-label="Current streak">
        <Flame className="public-practice-flame" size={34} strokeWidth={1.7} aria-hidden="true" />
        <div className="public-practice-streak-copy">
          <span className="public-practice-panel-label">Current streak</span>
          <div className="public-practice-streak-value">
            <strong>{statistics.currentStreak}</strong>{' '}<span>{streakUnit}</span>
          </div>
          <p>Best streak: <strong>{statistics.highestStreak} {bestUnit}</strong></p>
          {statistics.currentStreak === 0 && <p className="public-practice-empty">Your first accepted solution starts a streak.</p>}
        </div>
        <div className="public-practice-week" role="group" aria-label="Weekly activity unavailable">
          <div className="public-practice-week-days" aria-hidden="true">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <span key={day}>{day}</span>)}
          </div>
          <div className="public-practice-week-cells" aria-hidden="true">
            {Array.from({ length: 7 }, (_, index) => <span key={index} />)}
          </div>
          <p>Daily history unavailable</p>
        </div>
      </div>

      <div className="public-practice-progress-panel" role="group" aria-label="Practice progress">
        <div className="public-practice-progress-stat">
          <div className="public-practice-progress-value">
            <SquareCheck size={17} strokeWidth={1.8} aria-hidden="true" />
            <strong>{statistics.solved}</strong>
          </div>
          <span>Problems solved</span>
        </div>
        <div className="public-practice-progress-stat">
          <div className="public-practice-progress-value">
            <Target size={17} strokeWidth={1.8} aria-hidden="true" />
            <strong>{rateLabel}</strong>
          </div>
          <span>Acceptance rate</span>
          <small>{totalSubmissions} official submissions</small>
        </div>
        <div className="public-practice-progress-stat public-practice-breakdown">
          <BarChart3 size={17} strokeWidth={1.8} aria-hidden="true" />
          <dl aria-label="Solved by difficulty">
            <div data-difficulty="easy"><dt>Easy</dt><dd>{statistics.solvedByDifficulty?.EASY ?? 0}</dd></div>
            <div data-difficulty="medium"><dt>Medium</dt><dd>{statistics.solvedByDifficulty?.MEDIUM ?? 0}</dd></div>
            <div data-difficulty="hard"><dt>Hard</dt><dd>{statistics.solvedByDifficulty?.HARD ?? 0}</dd></div>
          </dl>
        </div>
      </div>
    </div>
  );
}
