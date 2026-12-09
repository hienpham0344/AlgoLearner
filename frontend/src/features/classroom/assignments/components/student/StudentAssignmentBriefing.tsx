import React from 'react';
import { AssignmentPendingValue } from '../shared/AssignmentPendingValue';
import { AlertCircle, Play, History } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { AssignmentDetailView, AttemptView } from '../../types';
import { formatVietnamDateTime } from '../../utils/timeUtils';
import { canStudentStartAttempt } from '../../utils/assignmentRules';
import { MarkdownRenderer } from '../shared/MarkdownRenderer';

interface StudentAssignmentBriefingProps {
  assignment?: AssignmentDetailView;
  activeAttempt?: AttemptView | null;
  onStart: () => void;
  isStarting?: boolean;
  preview?: boolean;
}

export const StudentAssignmentBriefing: React.FC<StudentAssignmentBriefingProps> = ({
  assignment,
  activeAttempt,
  onStart,
  isStarting = false,
  preview = false,
}) => {
  const { allowed, reason } = assignment ? canStudentStartAttempt(assignment) : { allowed: false, reason: '' };

  const hasActiveAttempt = Boolean(activeAttempt && activeAttempt.status === 'IN_PROGRESS');

  return (
    <div className="max-w-4xl mx-auto space-y-6" aria-busy={!assignment}>
      {!assignment && <span className="sr-only" role="status">Loading assignment details…</span>}
      {/* Header Card */}
      <div className="p-6 sm:p-8 rounded-3xl border border-slate-200 bg-white shadow-xs space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-[13px] font-normal text-slate-600">
          {assignment ? (
            <>
              <span role="status" className="inline-flex items-center gap-1.5 text-slate-700">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    assignment.status === 'PUBLISHED'
                      ? 'bg-emerald-600/80'
                      : assignment.status === 'CLOSED'
                        ? 'bg-slate-400'
                        : 'bg-amber-500'
                  }`}
                  aria-hidden="true"
                />
                {assignment.status === 'PUBLISHED' ? 'Published' : assignment.status === 'CLOSED' ? 'Closed' : assignment.status === 'SCHEDULED' ? 'Scheduled' : 'Draft'}
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>{String(assignment.type).replace(/_/g, ' ')}</span>
              {assignment.deadline ? (
                <>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>Due {formatVietnamDateTime(assignment.deadline)}</span>
                </>
              ) : (
                <>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>No deadline</span>
                </>
              )}
            </>
          ) : (
            <AssignmentPendingValue className="w-24" />
          )}
        </div>

        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight" aria-hidden={!assignment || undefined}>{assignment ? assignment.title : <AssignmentPendingValue className="w-64" />}</h1>
          {(
            <div className="mt-3 text-sm text-slate-600 leading-relaxed min-h-[1.625em]">
              {assignment ? assignment.description ? <MarkdownRenderer content={assignment.description} /> : null : <AssignmentPendingValue className="w-full" />}
            </div>
          )}
        </div>

        {/* Assessment Specs Grid */}
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-slate-200">
          <div>
            <dt className="text-xs text-slate-500 mb-1">Time limit</dt>
            <dd className="text-sm font-medium text-slate-900">
              {!assignment ? <AssignmentPendingValue className="w-16" /> : assignment.durationMinutes ? `${assignment.durationMinutes} mins` : 'No limit'}
            </dd>
          </div>

          <div>
            <dt className="text-xs text-slate-500 mb-1">Attempts</dt>
            <dd className="text-sm font-medium text-slate-900">
              {!assignment ? <AssignmentPendingValue className="w-20" /> : assignment.maxAttempts === 0
                ? 'Unlimited'
                : `${assignment.myRemainingAttempts ?? assignment.maxAttempts} remaining`}
            </dd>
          </div>

          <div>
            <dt className="text-xs text-slate-500 mb-1">Start time</dt>
            <dd className="text-sm font-medium text-slate-900">
              {!assignment ? <AssignmentPendingValue className="w-24" /> : assignment.startTime ? formatVietnamDateTime(assignment.startTime) : 'Available now'}
            </dd>
          </div>

          <div>
            <dt className="text-xs text-slate-500 mb-1">Best score</dt>
            <dd className="text-sm font-medium text-slate-900">
              {!assignment ? <AssignmentPendingValue className="w-16" /> : assignment.myBestScore !== null && assignment.myBestScore !== undefined
                ? `${assignment.myBestScore} pts`
                : '—'}
            </dd>
          </div>
        </dl>

        {/* Action Controls */}
        <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4">
          {!preview && <Link
            to="attempts"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 hover:underline"
          >
            <History size={14} /> View Submission History
          </Link>}

          <div>
            {!assignment ? (
              <button type="button" disabled className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-[#d64527] px-5 py-2.5 text-sm font-medium text-white opacity-50 cursor-not-allowed">
                <Play className="h-4 w-4" aria-hidden="true" />Start Assessment
              </button>
            ) : hasActiveAttempt ? (
              <Link
                to="workspace"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-[#d64527] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#b8381d] active:bg-[#9f2f18] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d64527] focus-visible:ring-offset-2"
              >
                <Play className="h-4 w-4" aria-hidden="true" /> Resume In-Progress Attempt
              </Link>
            ) : allowed || preview ? (
              <button
                type="button"
                onClick={onStart}
                disabled={isStarting || (preview && assignment.questions.length === 0)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-[#d64527] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#b8381d] active:bg-[#9f2f18] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d64527] focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Play className="h-4 w-4" aria-hidden="true" /> {isStarting ? 'Starting Assessment...' : 'Start Assessment'}
              </button>
            ) : (
              <div className="flex items-center gap-2 p-3 bg-slate-100 rounded-xl text-xs text-slate-600 font-medium">
                <AlertCircle size={14} className="text-slate-500 shrink-0" />
                <span>{reason}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
