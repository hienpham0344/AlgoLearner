import React from 'react';
import { ChevronRight } from 'lucide-react';
import type { ProgressView, SubmissionView } from '../../types';
import {
  formatCompactDateTimeUtc7,
  formatVerdictLabel,
} from '../../utils/practiceFormatters';

interface StudentProgressTableProps {
  students: ProgressView[];
  latestSubmissionByStudent: Map<string, SubmissionView>;
  attemptCountByStudent: Map<string, number>;
  submissionsHasMorePages: boolean;
  onInspectStudentSubmissions: (studentId: string) => void;
}

function getInitials(username: string): string {
  const parts = username
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return username.slice(0, 2).toUpperCase() || 'ST';
}

/**
 * Responsive student completion table clearly separating completion status
 * (ProgressView.status) from judge submission verdicts (SubmissionView.verdict).
 */
export const StudentProgressTable: React.FC<StudentProgressTableProps> = ({
  students,
  latestSubmissionByStudent,
  attemptCountByStudent,
  submissionsHasMorePages,
  onInspectStudentSubmissions,
}) => (
  <div className="ps-table-wrap">
    <table className="ps-data-table ps-progress-table">
      <thead>
        <tr>
          <th scope="col">Student</th>
          <th scope="col">Status</th>
          <th scope="col" className="ps-col-last-sub">
            Last submission
          </th>
          <th scope="col">Result</th>
          <th scope="col" className="ps-col-actions">
            <span className="sr-only">History</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {students.map(row => {
          const latest = latestSubmissionByStudent.get(row.studentId);
          const attempts = attemptCountByStudent.get(row.studentId) ?? 0;
          const completed = row.status === 'COMPLETED';
          const lastTimestamp = latest?.submittedAt ?? row.completedAt;

          return (
            <tr
              key={row.studentId}
              className="ps-clickable-row"
              onClick={event => {
                if ((event.target as HTMLElement).closest('button')) return;
                onInspectStudentSubmissions(row.studentId);
              }}
            >
              <td>
                <div className="ps-student-cell">
                  <span className="ps-avatar-badge" aria-hidden="true">
                    {getInitials(row.username)}
                  </span>
                  <div className="ps-student-cell-text">
                    <button
                      type="button"
                      className="ps-row-title-btn"
                      onClick={() => onInspectStudentSubmissions(row.studentId)}
                    >
                      {row.username}
                    </button>
                    {attempts > 0 && (
                      <small className="ps-row-submeta-inline">
                        {attempts} {attempts === 1 ? 'submission' : 'submissions'}
                        {submissionsHasMorePages ? ' loaded' : ''}
                      </small>
                    )}
                  </div>
                </div>
              </td>

              <td>
                <span className="ps-completion-label" data-completed={completed ? 'true' : 'false'}>
                  <span className="ps-status-dot" aria-hidden="true" />
                  <span>{completed ? 'Completed' : 'In progress'}</span>
                </span>
              </td>

              <td className="ps-col-last-sub">
                {lastTimestamp ? (
                  <time dateTime={lastTimestamp}>{formatCompactDateTimeUtc7(lastTimestamp)}</time>
                ) : (
                  <span className="ps-muted-dash">—</span>
                )}
              </td>

              <td>
                {latest ? (
                  <span className="ps-verdict-indicator" data-verdict={latest.verdict}>
                    <span className="ps-verdict-dot" aria-hidden="true" />
                    <span>{formatVerdictLabel(latest.verdict)}</span>
                  </span>
                ) : completed ? (
                  <span className="ps-verdict-indicator" data-verdict="ACCEPTED">
                    <span className="ps-verdict-dot" aria-hidden="true" />
                    <span>Accepted</span>
                  </span>
                ) : (
                  <span className="ps-muted-dash">No submissions yet</span>
                )}
              </td>

              <td className="ps-col-actions">
                <button
                  type="button"
                  className="ps-icon-btn ps-row-chevron-btn"
                  aria-label={`Inspect submissions for ${row.username}`}
                  onClick={() => onInspectStudentSubmissions(row.studentId)}
                >
                  <ChevronRight size={15} className="ps-row-chevron-icon" aria-hidden="true" />
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

