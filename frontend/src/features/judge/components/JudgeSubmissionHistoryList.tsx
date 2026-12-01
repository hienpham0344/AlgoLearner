import React from 'react';
import { ChevronRight, RotateCw, History } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { JudgeSubmissionResponse } from '../types/judge';
import { formatUtcToVnTime } from '../utils/judgeUtils';
import { JudgeStatusBadge } from './JudgeStatusBadge';

interface JudgeSubmissionHistoryListProps {
  submissions: JudgeSubmissionResponse[];
  isLoading?: boolean;
  selectedSubmissionId?: string | null;
  onSelectSubmission?: (submission: JudgeSubmissionResponse) => void;
  canRejudge?: boolean;
  onRejudge?: (submissionId: string) => Promise<void> | void;
  isRejudging?: boolean;
  className?: string;
}

export const JudgeSubmissionHistoryList: React.FC<JudgeSubmissionHistoryListProps> = ({
  submissions,
  isLoading = false,
  selectedSubmissionId,
  onSelectSubmission,
  canRejudge = false,
  onRejudge,
  isRejudging = false,
  className = '',
}) => {
  if (isLoading) {
    return (
      <div className={`space-y-3 p-4 bg-white rounded-2xl border border-slate-200 ${className}`}>
        <div className="h-6 w-36 bg-slate-200 animate-pulse rounded-md" />
        <div className="space-y-2">
          {[1, 2, 3].map(i => (
            <div key={i} className="h-14 bg-slate-100 animate-pulse rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (!submissions || submissions.length === 0) {
    return (
      <div
        className={`p-8 text-center bg-white rounded-2xl border border-slate-200 ${className}`}
        data-testid="judge-history-empty"
      >
        <div className="inline-flex p-3 rounded-full bg-slate-100 text-slate-400 mb-2">
          <History size={24} aria-hidden="true" />
        </div>
        <h4 className="text-sm font-bold text-slate-800">No Submissions Yet</h4>
        <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
          When you submit your official source code, your attempt history, verdict, and runtime metrics will appear here.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs ${className}`}
      data-testid="judge-submission-history-list"
    >
      <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <History size={15} className="text-slate-600" aria-hidden="true" />
          <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
            Submission History
          </span>
          <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-bold">
            {submissions.length}
          </span>
        </div>
      </div>

      <div className="divide-y divide-slate-100 overflow-x-auto">
        <table className="w-full text-left text-xs" role="table">
          <thead className="bg-slate-50/50 text-[11px] text-slate-500 font-mono uppercase border-b border-slate-100">
            <tr>
              <th className="py-2.5 px-4 font-semibold">Status / Verdict</th>
              <th className="py-2.5 px-4 font-semibold">Language</th>
              <th className="py-2.5 px-4 font-semibold">Submitted At</th>
              <th className="py-2.5 px-4 font-semibold">Runtime</th>
              <th className="py-2.5 px-4 font-semibold">Memory</th>
              <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {submissions.map(sub => {
              const isSelected = selectedSubmissionId === sub.id;
              const formattedTime = formatUtcToVnTime(sub.completedAt || sub.createdAt);

              return (
                <tr
                  key={sub.id}
                  onClick={() => onSelectSubmission?.(sub)}
                  className={`cursor-pointer transition-colors ${
                    isSelected ? 'bg-slate-100/90 font-medium' : 'hover:bg-slate-50'
                  }`}
                  role="row"
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectSubmission?.(sub);
                    }
                  }}
                  aria-selected={isSelected}
                >
                  <td className="py-3 px-4">
                    <JudgeStatusBadge status={sub.status} />
                  </td>

                  <td className="py-3 px-4 font-mono font-bold text-slate-700">
                    {sub.language}
                  </td>

                  <td className="py-3 px-4 text-slate-600 font-mono whitespace-nowrap">
                    {formattedTime}
                  </td>

                  <td className="py-3 px-4 font-mono text-slate-600">
                    {sub.executionTimeMs != null ? `${sub.executionTimeMs} ms` : '—'}
                  </td>

                  <td className="py-3 px-4 font-mono text-slate-600">
                    {sub.memoryUsedKb != null ? `${Math.round(sub.memoryUsedKb)} KB` : '—'}
                  </td>

                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5 justify-end">
                      {canRejudge && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={e => {
                            e.stopPropagation();
                            onRejudge?.(sub.id);
                          }}
                          disabled={isRejudging || sub.status === 'QUEUED' || sub.status === 'JUDGING'}
                          className="h-7 px-2 text-[11px] gap-1 border-slate-200 text-slate-600 hover:bg-slate-200/80"
                          title="Rejudge this submission"
                        >
                          <RotateCw size={11} className={isRejudging ? 'animate-spin' : ''} aria-hidden="true" />
                          <span>Rejudge</span>
                        </Button>
                      )}

                      <span className="text-slate-400 group-hover:text-slate-600">
                        <ChevronRight size={15} aria-hidden="true" />
                      </span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
