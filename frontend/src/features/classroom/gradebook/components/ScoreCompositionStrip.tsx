import { useMemo } from 'react';
import { formatGrade, formatPercentage, gradeItemKey } from '../gradebookUtils';
import type { StudentGradeItem } from '../types';

interface ScoreCompositionStripProps {
  items: StudentGradeItem[];
  highlightedKey: string | null;
  onHighlight: (key: string | null) => void;
}

const SEGMENT_TONES = ['tone-ink', 'tone-brass', 'tone-sage', 'tone-slate'] as const;

export function ScoreCompositionStrip({
  items,
  highlightedKey,
  onHighlight,
}: ScoreCompositionStripProps) {
  const breakdown = useMemo(() => {
    const scored = items.map((item, idx) => {
      const denom = item.possiblePoints && item.possiblePoints > 0 ? item.possiblePoints : 100;
      const pct =
        item.earnedPoints !== null && item.possiblePoints && item.possiblePoints > 0
          ? Math.max(0, Math.min(100, (item.earnedPoints / item.possiblePoints) * 100))
          : null;
      return {
        key: gradeItemKey(item.sourceType, item.sourceId),
        item,
        weightBase: denom,
        percentage: pct,
        tone: SEGMENT_TONES[idx % SEGMENT_TONES.length],
      };
    });

    const totalBase = scored.reduce((sum, entry) => sum + entry.weightBase, 0) || 1;
    const validPcts = scored
      .map(entry => entry.percentage)
      .filter((val): val is number => val !== null);
    const highest = validPcts.length > 0 ? Math.max(...validPcts) : null;
    const assignmentsCount = items.filter(i => i.sourceType === 'ASSIGNMENT').length;
    const quizzesCount = items.filter(i => i.sourceType === 'QUIZ').length;

    return { scored, totalBase, highest, assignmentsCount, quizzesCount };
  }, [items]);

  const activeEntry =
    breakdown.scored.find(entry => entry.key === highlightedKey) ?? breakdown.scored[0] ?? null;

  return (
    <section className="gb-composition-folio" aria-label="Published score composition">
      <header className="gb-composition-head">
        <div>
          <span className="gb-eyebrow">PUBLISHED RECORD BREAKDOWN</span>
          <h2>Assessment composition</h2>
        </div>
        <div className="gb-composition-meta">
          <span>
            {breakdown.assignmentsCount} {breakdown.assignmentsCount === 1 ? 'Assignment' : 'Assignments'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {breakdown.quizzesCount} {breakdown.quizzesCount === 1 ? 'Quiz' : 'Quizzes'}
          </span>
          {breakdown.highest !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span>Peak {formatPercentage(breakdown.highest)}</span>
            </>
          )}
        </div>
      </header>

      {breakdown.scored.length === 0 ? (
        <div className="gb-composition-empty">
          <p>
            No graded assignment or quiz results have been published to your account in this
            classroom yet.
          </p>
        </div>
      ) : (
        <>
          <div
            className="gb-strip-track"
            role="group"
            aria-label="Proportional published assessment strip"
          >
            {breakdown.scored.map(entry => {
              const widthPct = Math.max(8, (entry.weightBase / breakdown.totalBase) * 100);
              const isHighlighted = highlightedKey === entry.key;
              return (
                <button
                  key={entry.key}
                  type="button"
                  className={`gb-strip-segment ${entry.tone}`}
                  style={{ flexGrow: widthPct }}
                  data-highlighted={isHighlighted}
                  aria-label={`${entry.item.title}: ${formatGrade(entry.item.earnedPoints, entry.item.possiblePoints)}`}
                  onMouseEnter={() => onHighlight(entry.key)}
                  onMouseLeave={() => onHighlight(null)}
                  onFocus={() => onHighlight(entry.key)}
                  onBlur={() => onHighlight(null)}
                >
                  <span
                    className="gb-strip-fill"
                    style={{
                      transform: `scaleX(${entry.percentage !== null ? Math.max(0.06, entry.percentage / 100) : 0})`,
                    }}
                  />
                </button>
              );
            })}
          </div>

          {activeEntry && (
            <div className="gb-strip-readout" aria-live="polite">
              <div className="gb-strip-readout-title">
                <span className="gb-type-tag">
                  {activeEntry.item.sourceType === 'QUIZ' ? 'QUIZ' : 'ASGN'}
                </span>
                <strong>{activeEntry.item.title}</strong>
              </div>
              <div className="gb-strip-readout-score gb-tabular">
                <span>
                  {formatGrade(activeEntry.item.earnedPoints, activeEntry.item.possiblePoints)}
                </span>
                <strong>{formatPercentage(activeEntry.percentage)}</strong>
              </div>
            </div>
          )}

          <p className="gb-composition-caption">
            Hover or focus any segment to inspect its contribution in the ledger below.
          </p>
        </>
      )}
    </section>
  );
}

