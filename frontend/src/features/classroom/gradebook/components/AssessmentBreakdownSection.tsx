import { Link } from 'react-router-dom';
import { formatNumber, formatPercentage, gradeItemKey } from '../gradebookUtils';
import type { GradeSourceType, StudentGradeItem } from '../types';

export type GradeSheetFilter = 'ALL' | GradeSourceType;

interface AssessmentBreakdownSectionProps {
  classId: string;
  items: StudentGradeItem[];
  filteredItems: StudentGradeItem[];
  sourceFilter: GradeSheetFilter;
  onFilterChange: (nextFilter: GradeSheetFilter) => void;
}

function formatAssessmentScore(item: StudentGradeItem): { primary: string; secondary: string } {
  if (item.earnedPoints === null) {
    return { primary: '—', secondary: 'Pending' };
  }

  if (item.sourceType === 'QUIZ' && item.possiblePoints === 100) {
    return {
      primary: `${formatNumber(item.earnedPoints, 2)}%`,
      secondary: 'Percentage score',
    };
  }

  if (item.possiblePoints !== null && item.possiblePoints > 0) {
    const percentage = Math.max(0, Math.min(100, (item.earnedPoints / item.possiblePoints) * 100));
    return {
      primary: `${formatNumber(item.earnedPoints, 2)} / ${formatNumber(item.possiblePoints, 2)}`,
      secondary: formatPercentage(percentage),
    };
  }

  return {
    primary: `${formatNumber(item.earnedPoints, 2)} pts`,
    secondary: 'Earned score',
  };
}

export function AssessmentBreakdownSection({
  classId,
  items,
  filteredItems,
  sourceFilter,
  onFilterChange,
}: AssessmentBreakdownSectionProps) {
  return (
    <section className="gs-ledger" aria-labelledby="gs-assessments-title">
      <header className="gs-ledger-head">
        <div className="gs-ledger-heading">
          <h2 id="gs-assessments-title">Assessments</h2>
          <span className="gs-ledger-total gs-tabular">({items.length})</span>
        </div>

        <div className="gs-filter-tabs" role="group" aria-label="Filter assessments">
          {(['ALL', 'ASSIGNMENT', 'QUIZ'] as const).map(filterValue => (
            <button
              key={filterValue}
              type="button"
              className="gs-filter-tab"
              aria-pressed={sourceFilter === filterValue}
              onClick={() => onFilterChange(filterValue)}
            >
              {filterValue === 'ALL'
                ? 'All'
                : filterValue === 'ASSIGNMENT'
                  ? 'Assignments'
                  : 'Quizzes'}
            </button>
          ))}
        </div>
      </header>

      {items.length === 0 ? (
        <div className="gs-empty">
          <strong>No released assessments yet</strong>
          <p>
            Individually released assignments and quizzes will appear here once graded and
            published by your instructor.
          </p>
          <div className="gs-empty-actions">
            <Link to={`/student/classrooms/${encodeURIComponent(classId)}/assignments`}>
              View assignments
            </Link>
            <Link to={`/student/classrooms/${encodeURIComponent(classId)}/quizzes`}>
              View quizzes
            </Link>
          </div>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="gs-empty">
          <strong>
            No released {sourceFilter === 'QUIZ' ? 'quizzes' : 'assignments'}
          </strong>
          <p>
            No {sourceFilter === 'QUIZ' ? 'quiz' : 'assignment'} grades have been published for
            this course yet.
          </p>
          <div className="gs-empty-actions">
            <button
              type="button"
              className="gs-text-btn"
              onClick={() => onFilterChange('ALL')}
            >
              Show all assessments
            </button>
          </div>
        </div>
      ) : (
        <ul className="gs-rows">
          {filteredItems.map(item => {
            const key = gradeItemKey(item.sourceType, item.sourceId);
            const scoreDisplay = formatAssessmentScore(item);
            const itemHref =
              item.sourceType === 'QUIZ'
                ? `/student/classrooms/${encodeURIComponent(classId)}/quizzes/${encodeURIComponent(item.sourceId)}`
                : `/student/classrooms/${encodeURIComponent(classId)}/assignments/${encodeURIComponent(item.sourceId)}`;

            return (
              <li key={key} className="gs-row">
                <span className="gs-row-type">
                  {item.sourceType === 'QUIZ' ? 'Quiz' : 'Assignment'}
                </span>

                <span className="gs-row-title">{item.title}</span>

                <div className="gs-row-score gs-tabular">
                  <span className="gs-row-score-primary">{scoreDisplay.primary}</span>
                  <span className="gs-row-score-secondary">{scoreDisplay.secondary}</span>
                </div>

                <Link
                  to={itemHref}
                  className="gs-row-review"
                  aria-label={`Review ${item.title}`}
                >
                  Review
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

