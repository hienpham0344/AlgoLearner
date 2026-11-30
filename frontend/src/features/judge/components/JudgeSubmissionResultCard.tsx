import React, { useState } from 'react';
import {
  Clock,
  Cpu,
  RotateCw,
  AlertCircle,
  FileText,
  Calendar,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { JudgeSubmissionResponse } from '../types/judge';
import {
  formatUtcToVnTime,
  sanitizeDiagnosticText,
  sanitizeTestCaseForViewer,
} from '../utils/judgeUtils';
import { JudgeStatusBadge } from './JudgeStatusBadge';
import { JudgeCaseResultCard } from './JudgeCaseResultCard';

interface JudgeSubmissionResultCardProps {
  submission: JudgeSubmissionResponse;
  canRejudge?: boolean;
  onRejudge?: (submissionId: string, reason?: string) => Promise<void> | void;
  isRejudging?: boolean;
  className?: string;
}

export const JudgeSubmissionResultCard: React.FC<JudgeSubmissionResultCardProps> = ({
  submission,
  canRejudge = false,
  onRejudge,
  isRejudging = false,
  className = '',
}) => {
  const [showRejudgeConfirm, setShowRejudgeConfirm] = useState<boolean>(false);
  const [rejudgeReason, setRejudgeReason] = useState<string>('Testcase version update / manual review');

  const formattedTime = formatUtcToVnTime(submission.completedAt || submission.createdAt);

  const handleConfirmRejudge = async () => {
    if (!onRejudge) return;
    await onRejudge(submission.id, rejudgeReason);
    setShowRejudgeConfirm(false);
  };

  const cases = (submission.cases || []).map(c => sanitizeTestCaseForViewer(c));

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs ${className}`}
      data-testid="judge-submission-result-card"
    >
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-slate-50 border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-3">
          <JudgeStatusBadge status={submission.status} />

          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-mono">
            <Calendar size={13} aria-hidden="true" />
            <span>{formattedTime}</span>
          </div>

          <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-700 font-bold">
            {submission.language}
          </span>
        </div>

        {/* Rejudge CTA (Teacher/Admin only) */}
        {canRejudge && (
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowRejudgeConfirm(true)}
              disabled={isRejudging || submission.status === 'QUEUED' || submission.status === 'JUDGING'}
              className="h-8 text-xs font-semibold gap-1.5 border-slate-300 text-slate-700 hover:bg-slate-100"
              aria-label="Rejudge submission"
            >
              <RotateCw size={13} className={isRejudging ? 'animate-spin' : ''} aria-hidden="true" />
              <span>{isRejudging ? 'Rejudging...' : 'Rejudge'}</span>
            </Button>
          </div>
        )}
      </div>

      {/* Confirmation Dialog / Banner for Rejudge */}
      {showRejudgeConfirm && (
        <div
          role="alertdialog"
          aria-labelledby="rejudge-dialog-title"
          className="p-4 bg-amber-50 border-b border-amber-200 text-amber-900 text-xs"
        >
          <div className="flex items-start gap-2 mb-2">
            <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p id="rejudge-dialog-title" className="font-bold">
                Confirm Rejudging Submission
              </p>
              <p className="text-amber-800 mt-0.5">
                Rejudging will re-evaluate this submission in the execution environment.
              </p>
            </div>
          </div>

          <div className="my-2">
            <label htmlFor="rejudge-reason-input" className="block text-[11px] font-semibold text-amber-900 mb-1">
              Reason (optional):
            </label>
            <input
              id="rejudge-reason-input"
              type="text"
              value={rejudgeReason}
              onChange={e => setRejudgeReason(e.target.value)}
              className="w-full text-xs p-2 rounded-lg border border-amber-300 bg-white text-slate-900 focus:outline-hidden focus:ring-1 focus:ring-amber-500"
              placeholder="Reason for rejudging..."
            />
          </div>

          <div className="flex items-center gap-2 mt-3 justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowRejudgeConfirm(false)}
              className="h-7 text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleConfirmRejudge}
              disabled={isRejudging}
              className="h-7 text-xs bg-amber-700 hover:bg-amber-800 text-white font-bold"
            >
              {isRejudging ? 'Queueing...' : 'Confirm Rejudge'}
            </Button>
          </div>
        </div>
      )}

      {/* Performance metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 bg-slate-900 text-slate-100 text-xs border-b border-slate-800">
        <div className="min-w-0">
          <span className="text-[10px] text-slate-400 font-mono uppercase block mb-0.5">Verdict</span>
          <span className="font-bold text-sm text-white block truncate" title={submission.status}>
            {submission.status === 'TIME_LIMIT_EXCEEDED' ? (
              <>
                <span className="hidden xl:inline">TIME_LIMIT_EXCEEDED</span>
                <span className="inline xl:hidden">TLE</span>
              </>
            ) : submission.status === 'MEMORY_LIMIT_EXCEEDED' ? (
              <>
                <span className="hidden xl:inline">MEMORY_LIMIT_EXCEEDED</span>
                <span className="inline xl:hidden">MLE</span>
              </>
            ) : submission.status === 'WRONG_ANSWER' ? (
              <>
                <span className="hidden xl:inline">WRONG_ANSWER</span>
                <span className="inline xl:hidden">WA</span>
              </>
            ) : submission.status === 'COMPILATION_ERROR' ? (
              <>
                <span className="hidden xl:inline">COMPILATION_ERROR</span>
                <span className="inline xl:hidden">CE</span>
              </>
            ) : submission.status === 'RUNTIME_ERROR' ? (
              <>
                <span className="hidden xl:inline">RUNTIME_ERROR</span>
                <span className="inline xl:hidden">RE</span>
              </>
            ) : submission.status === 'ACCEPTED' ? (
              <>
                <span className="hidden xl:inline">ACCEPTED</span>
                <span className="inline xl:hidden">AC</span>
              </>
            ) : (
              submission.status
            )}
          </span>
        </div>

        <div className="min-w-0">
          <span className="text-[10px] text-slate-400 font-mono uppercase block mb-0.5">Execution Time</span>
          <span className="font-mono text-sm inline-flex items-center gap-1.5 whitespace-nowrap">
            <Clock size={13} className="text-slate-400 shrink-0" aria-hidden="true" />
            <span>{submission.executionTimeMs != null ? `${submission.executionTimeMs} ms` : '—'}</span>
          </span>
        </div>

        <div className="min-w-0">
          <span className="text-[10px] text-slate-400 font-mono uppercase block mb-0.5">Memory Used</span>
          <span className="font-mono text-sm inline-flex items-center gap-1.5 whitespace-nowrap">
            <Cpu size={13} className="text-slate-400 shrink-0" aria-hidden="true" />
            <span>{submission.memoryUsedKb != null ? `${Math.round(submission.memoryUsedKb)} KB` : '—'}</span>
          </span>
        </div>

        <div className="min-w-0">
          <span className="text-[10px] text-slate-400 font-mono uppercase block mb-0.5">Testcases</span>
          <span className="font-mono text-sm font-bold whitespace-nowrap">
            {cases.length > 0
              ? `${cases.filter(c => c.passed).length} / ${cases.length}`
              : '—'}
          </span>
        </div>
      </div>

      {/* Body content */}
      <div className="p-4 space-y-4">
        {/* Compiler error diagnostic */}
        {submission.compilerOutput && (
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-purple-800 uppercase tracking-wider mb-1.5">
              <FileText size={14} aria-hidden="true" />
              <span>Compiler Diagnostics:</span>
            </div>
            <pre className="p-3 rounded-xl bg-purple-50 border border-purple-200 text-purple-900 font-mono text-xs whitespace-pre-wrap max-h-48 overflow-y-auto">
              {submission.compilerOutput}
            </pre>
          </div>
        )}

        {/* Runtime or Judge Error message */}
        {submission.errorMessage && (
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-rose-800 uppercase tracking-wider mb-1.5">
              <AlertCircle size={14} aria-hidden="true" />
              <span>Runtime / Execution Error:</span>
            </div>
            <pre className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 font-mono text-xs whitespace-pre-wrap max-h-36 overflow-y-auto">
              {sanitizeDiagnosticText(submission.errorMessage)}
            </pre>
          </div>
        )}

        {/* Test Case Breakdown */}
        {cases.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Detailed Test Case Breakdown
              </span>
              <span className="text-[11px] text-slate-500 font-mono">
                {cases.filter(c => c.passed).length} passed, {cases.filter(c => !c.passed).length} failed
              </span>
            </div>

            <div className="space-y-2">
              {cases.map((c, i) => (
                <JudgeCaseResultCard key={i} caseResult={c} index={i} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
