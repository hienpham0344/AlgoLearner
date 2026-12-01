import React from 'react';
import { Lock, Clock, Cpu } from 'lucide-react';
import type { JudgeCaseResult } from '../types/judge';
import { sanitizeTestCaseForViewer } from '../utils/judgeUtils';

interface JudgeCaseResultCardProps {
  caseResult: JudgeCaseResult;
  index: number;
}

export const JudgeCaseResultCard: React.FC<JudgeCaseResultCardProps> = ({
  caseResult: rawResult,
  index,
}) => {
  // CRITICAL SECURITY ENFORCEMENT: Never expose hidden testcase inputs/outputs
  const c = sanitizeTestCaseForViewer(rawResult);
  const isHidden = !c.isSample || c.input === null || c.input === undefined;

  return (
    <div
      className={`p-3 rounded-xl border transition-all bg-transparent ${
        c.passed
          ? 'border-emerald-500/40'
          : 'border-rose-500/40'
      }`}
    >
      {/* Card Header */}
      <div className="flex items-center justify-between mb-2">
        <span className="font-bold text-xs text-slate-900 inline-flex items-center gap-1.5 font-sans">
          {isHidden ? (
            <>
              <Lock size={12} className="text-slate-600" aria-hidden="true" />
              <span className="text-slate-900">Test Case #{c.ordinalNumber || index + 1}</span>
              <span className="text-[10px] text-slate-500 font-normal">(Hidden)</span>
            </>
          ) : (
            <span className="text-slate-900">Sample Case #{c.ordinalNumber || index + 1}</span>
          )}
        </span>

        <div className="flex items-center gap-2">
          {typeof c.executionTimeMs === 'number' && (
            <span className="text-[10px] text-slate-600 font-mono inline-flex items-center gap-0.5">
              <Clock size={10} aria-hidden="true" />
              {c.executionTimeMs}ms
            </span>
          )}
          {typeof c.memoryUsedKb === 'number' && c.memoryUsedKb > 0 && (
            <span className="text-[10px] text-slate-600 font-mono inline-flex items-center gap-0.5">
              <Cpu size={10} aria-hidden="true" />
              {c.memoryUsedKb}KB
            </span>
          )}
          <span
            className={`text-[10px] font-medium px-2 py-0.5 rounded-md font-mono uppercase tracking-wider border bg-transparent ${
              c.passed
                ? 'text-emerald-600 dark:text-emerald-400 border-emerald-500/50'
                : 'text-rose-600 dark:text-rose-400 border-rose-500/50'
            }`}
          >
            {c.passed ? 'PASSED' : c.status || 'FAILED'}
          </span>
        </div>
      </div>

      {/* Case Details for Visible Sample Cases ONLY */}
      {!isHidden && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
          {c.input !== undefined && c.input !== null && (
            <div>
              <span className="text-slate-500 dark:text-slate-400 block mb-0.5 text-[10px] font-sans uppercase font-bold tracking-wider">
                Input:
              </span>
              <pre className="text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-900/80 p-2 rounded-lg border border-slate-200 dark:border-slate-800/80 max-h-24 overflow-y-auto whitespace-pre-wrap">
                {c.input || '(empty)'}
              </pre>
            </div>
          )}

          {c.expectedOutput !== undefined && c.expectedOutput !== null && (
            <div>
              <span className="text-slate-500 dark:text-slate-400 block mb-0.5 text-[10px] font-sans uppercase font-bold tracking-wider">
                Expected Output:
              </span>
              <pre className="text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-900/80 p-2 rounded-lg border border-slate-200 dark:border-slate-800/80 max-h-24 overflow-y-auto whitespace-pre-wrap">
                {c.expectedOutput || '(empty)'}
              </pre>
            </div>
          )}

          {c.actualOutput !== undefined && c.actualOutput !== null && (
            <div className="sm:col-span-2">
              <span className="text-slate-500 dark:text-slate-400 block mb-0.5 text-[10px] font-sans uppercase font-bold tracking-wider">
                Actual Output:
              </span>
              <pre
                className={`p-2 rounded-lg border max-h-28 overflow-y-auto whitespace-pre-wrap ${
                  c.passed
                    ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50/30 dark:bg-slate-900/80 border-emerald-500/30 dark:border-emerald-900/40'
                    : 'text-rose-700 dark:text-rose-300 bg-rose-50/30 dark:bg-rose-950/40 border-rose-500/30 dark:border-rose-900/60'
                }`}
              >
                {c.actualOutput || '(no output)'}
              </pre>
            </div>
          )}

          {c.errorMessage && (
            <div className="sm:col-span-2 text-rose-600 dark:text-rose-400 text-xs mt-1">
              <span className="font-bold font-sans uppercase tracking-wider text-[10px] block">Error:</span>
              <pre className="p-2 rounded-lg bg-rose-50/50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-900/40 whitespace-pre-wrap text-rose-800 dark:text-rose-300">
                {c.errorMessage}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
