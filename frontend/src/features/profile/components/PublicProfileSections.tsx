import { BookOpen, CalendarDays, Flame } from 'lucide-react';
import type { PublicProfile } from '../api/profileApi';
import { LoadingValue } from '@/components/ui/LoadingScreen';

interface PublicProfileSectionsProps {
  profile?: PublicProfile;
}

export function PublicProfileSections({ profile }: PublicProfileSectionsProps) {
  const currentStreak = profile?.streak?.currentStreak;
  const highestStreak = profile?.streak?.highestStreak;
  const solvedMilestone = profile && [1000, 500, 250, 100, 50, 10, 1].find(value => profile.solved >= value);
  const streakMilestone = [365, 100, 30, 7, 3].find(value => (highestStreak ?? 0) >= value);

  return (
    <div className="folio-sections">
      <section className="folio-section" aria-labelledby="folio-overview-title">
        <h2 id="folio-overview-title" className="folio-section-title">Learning overview</h2>
        <dl className="folio-overview-stats">
          <div className="folio-overview-stat">
            <dt>Problems solved</dt>
            <dd>{profile ? profile.solved.toLocaleString('en-US') : <LoadingValue width="3ch" />}</dd>
          </div>
          <div className="folio-overview-stat">
            <dt>Current streak</dt>
            <dd>
              <Flame size={22} className="folio-streak-icon" aria-hidden="true" />
              {profile ? currentStreak ?? '—' : <LoadingValue width="3ch" />}
              {currentStreak != null && <span className="folio-stat-unit">{currentStreak === 1 ? 'day' : 'days'}</span>}
            </dd>
          </div>
          <div className="folio-overview-stat">
            <dt>Best streak</dt>
            <dd>
              {profile ? highestStreak ?? '—' : <LoadingValue width="3ch" />}
              {highestStreak != null && <span className="folio-stat-unit">{highestStreak === 1 ? 'day' : 'days'}</span>}
            </dd>
          </div>
        </dl>
      </section>

      <section className="folio-section" aria-labelledby="folio-activity-title">
        <h2 id="folio-activity-title" className="folio-section-title">Activity</h2>
        <div className="folio-unshared-content">
          <CalendarDays size={22} strokeWidth={1.5} aria-hidden="true" />
          <div>
            <p className="folio-unshared-title">A little progress, every day.</p>
            <p>Daily activity is not shared publicly.</p>
          </div>
        </div>
      </section>

      <section className="folio-section" aria-labelledby="folio-learning-title">
        <h2 id="folio-learning-title" className="folio-section-title">Currently learning</h2>
        <div className="folio-unshared-content">
          <BookOpen size={22} strokeWidth={1.5} aria-hidden="true" />
          <div>
            <p className="folio-unshared-title">There is always more to explore.</p>
            <p>Course progress is not shared publicly.</p>
          </div>
        </div>
      </section>

      <section className="folio-section" aria-labelledby="folio-milestones-title">
        <h2 id="folio-milestones-title" className="folio-section-title">Milestones</h2>
        {!profile ? (
          <ul className="folio-milestones" aria-hidden="true">
            {[0, 1].map(row => <li key={row}>
              <span className="folio-milestone-dot" />
              <div><h3><LoadingValue width="20ch" /></h3><p><LoadingValue width="28ch" /></p></div>
              <span className="folio-milestone-label"><LoadingValue width="10ch" /></span>
            </li>)}
          </ul>
        ) : solvedMilestone || streakMilestone ? (
          <>
            <ul className="folio-milestones">
              {solvedMilestone && (
                <li>
                  <span className="folio-milestone-dot" aria-hidden="true" />
                  <div>
                    <h3>{solvedMilestone.toLocaleString('en-US')} {solvedMilestone === 1 ? 'problem' : 'problems'} solved</h3>
                    <p>Building confidence, one solution at a time.</p>
                  </div>
                  <span className="folio-milestone-label">Problem solving</span>
                </li>
              )}
              {streakMilestone && (
                <li>
                  <span className="folio-milestone-dot" aria-hidden="true" />
                  <div>
                    <h3>{streakMilestone}-day streak reached</h3>
                    <p>Showing up and making learning a habit.</p>
                  </div>
                  <span className="folio-milestone-label">Consistency</span>
                </li>
              )}
            </ul>
            <p className="folio-section-note">Based on shared totals, not a dated activity log.</p>
          </>
        ) : (
          <div className="folio-new-journey">
            <p className="folio-unshared-title">Your next chapter starts here.</p>
            <p>Every solved problem and every day of practice is a step forward.</p>
          </div>
        )}
      </section>
    </div>
  );
}
