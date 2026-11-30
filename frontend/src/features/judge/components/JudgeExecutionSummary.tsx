import React from 'react';
import { Clock, Cpu, CheckCircle2, XCircle } from 'lucide-react';
import type { JudgeCaseResult, JudgeRunResponse, JudgeStatus } from '../types/judge';

interface JudgeExecutionSummaryProps {
  status?: JudgeStatus | string;
  result?: JudgeRunResponse | null;
  cases?: JudgeCaseResult[];
  passedCount?: number;
  totalCount?: number;
  executionTimeMs?: number;
  memoryUsedKb?: number;
  className?: string;
}

export const JudgeExecutionSummary: React.FC<JudgeExecutionSummaryProps> = ({
  result,
  cases = result?.cases || [],
  passedCount = cases.length > 0 ? cases.filter(c => c.passed).length : 0,
  totalCount = cases.length,
  executionTimeMs = result?.executionTimeMs,
  memoryUsedKb = result?.memoryUsedKb,
  className = '',
}) => {
  const isAllPassed = passedCount === totalCount && totalCount > 0;

  return (
    <div
      className={`flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-mono text-slate-300 py-1.5 px-3 rounded-lg bg-slate-900/90 border border-slate-800 ${className}`}
      aria-label="Execution performance metrics"
    >
      {/* Test Case Pass Count */}
      <div className="flex items-center gap-1.5" title="Test Cases Passed / Total">
        {isAllPassed ? (
          <CheckCircle2 size={13} className="text-emerald-400" aria-hidden="true" />
        ) : (
          <XCircle size={13} className="text-rose-400" aria-hidden="true" />
        )}
        <span className="font-semibold">
          Passed {passedCount} / {totalCount} testcases
        </span>
      </div>

      {/* Execution Time */}
      {typeof executionTimeMs === 'number' && (
        <div className="flex items-center gap-1.5 text-slate-300" title="Execution Time">
          <Clock size={13} className="text-amber-400" aria-hidden="true" />
          <span>
            <strong className="text-slate-100">{executionTimeMs} ms</strong>
          </span>
        </div>
      )}

      {/* Memory Used */}
      {typeof memoryUsedKb === 'number' && memoryUsedKb > 0 && (
        <div className="flex items-center gap-1.5 text-slate-300" title="Memory Consumed">
          <Cpu size={13} className="text-blue-400" aria-hidden="true" />
          <span>
            <strong className="text-slate-100">
              {memoryUsedKb >= 1024 ? `${(memoryUsedKb / 1024).toFixed(1)} MB` : `${memoryUsedKb} KB`}
            </strong>
          </span>
        </div>
      )}
    </div>
  );
};
