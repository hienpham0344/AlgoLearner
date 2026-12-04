import { Flame } from 'lucide-react';
import type { PublicPracticeStatistics } from '../types';

interface PublicPracticeOverviewProps {
  statistics: PublicPracticeStatistics;
}

export function PublicPracticeOverview({ statistics }: PublicPracticeOverviewProps) {
  const totalSubmissions = statistics.totalSubmissions ?? 0;
  const rateLabel = Number.isFinite(statistics.acceptanceRate)
    ? `${statistics.acceptanceRate.toFixed(1)}%`
    : '—';

  return (
    <div className="public-practice-overview">
      <div className="public-practice-metric public-practice-solved">
        <div className="public-practice-metric-line">
          <strong className="public-practice-value">{statistics.solved}</strong>
          <span>problems solved</span>
        </div>
        <ul className="public-practice-difficulty" aria-label="Solved by difficulty">
          <li>Easy <strong>{statistics.solvedByDifficulty?.EASY ?? 0}</strong></li>
          <li>Medium <strong>{statistics.solvedByDifficulty?.MEDIUM ?? 0}</strong></li>
          <li>Hard <strong>{statistics.solvedByDifficulty?.HARD ?? 0}</strong></li>
        </ul>
      </div>

      <div className="public-practice-metric public-practice-streak">
        <div className="public-practice-metric-line">
          <Flame size={15} aria-hidden="true" />
          <strong className="public-practice-value">{statistics.currentStreak} {statistics.currentStreak === 1 ? 'day' : 'days'}</strong>
          <span>current streak</span>
        </div>
        <p>Best streak: <strong>{statistics.highestStreak} {statistics.highestStreak === 1 ? 'day' : 'days'}</strong></p>
        {statistics.currentStreak === 0 && <p className="public-practice-empty">Your first accepted solution starts a streak.</p>}
      </div>

      <div className="public-practice-metric public-practice-acceptance">
        <div className="public-practice-metric-line">
          <strong className="public-practice-value">{rateLabel}</strong>
          <span>acceptance rate</span>
        </div>
        <p><strong>{totalSubmissions}</strong> official submissions</p>
      </div>
    </div>
  );
}
