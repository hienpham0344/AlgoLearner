import React from 'react';
import { Play, Loader2, Clock, Cpu, Lock } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { CodeRunStatus } from '../../hooks/useCodeRunner';
import type { EvaluationResult } from '../../types';
import { JudgeStatusBadge, JudgeProviderErrorAlert, sanitizeDiagnosticText } from '@/features/judge';
import type { JudgeStatus } from '@/features/judge';

interface CodeExecutionConsoleProps {
  onRunSample: () => void;
  status: CodeRunStatus;
  result: EvaluationResult | null;
  errorMessage?: string | null;
  disabled?: boolean;
}

export const CodeExecutionConsole: React.FC<CodeExecutionConsoleProps> = ({
  onRunSample,
  status,
  result,
  errorMessage,
  disabled = false,
}) => {
  const isExecuting = status === 'RUNNING' || status === 'POLLING';

  const mappedStatus = (result?.verdict as JudgeStatus) || (isExecuting ? 'RUNNING' : 'PENDING');

  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs mt-3">
      {/* Header with Run CTA */}
      <div className="flex items-center justify-between p-3 bg-slate-50 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <span className="font-bold text-xs text-slate-700">Code Execution</span>
          {result?.verdict && (
            <JudgeStatusBadge status={mappedStatus} />
          )}
        </div>

        <Button
          type="button"
          size="sm"
          onClick={onRunSample}
          disabled={disabled || isExecuting}
          className="h-8 text-xs font-bold gap-1.5 px-4 bg-[#d64527] hover:bg-[#b8381e] active:bg-[#9c2f19] text-white border border-[#d64527] shadow-xs hover:shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d64527] focus-visible:ring-offset-2 disabled:bg-slate-300 disabled:border-slate-300 disabled:text-slate-500 disabled:shadow-none"
        >
          {isExecuting ? (
            <>
              <Loader2 size={14} className="animate-spin text-white" aria-hidden="true" />
              <span>Evaluating...</span>
            </>
          ) : (
            <>
              <Play size={14} className="fill-current text-white" aria-hidden="true" />
              <span>Run Sample Code</span>
            </>
          )}
        </Button>
      </div>

      {/* Output / Result area */}
      <div className="p-4 bg-slate-950 text-slate-200 font-mono text-xs min-h-[120px] max-h-[300px] overflow-y-auto">
        {isExecuting && (
          <div className="flex items-center gap-2 text-slate-400 py-4 justify-center">
            <Loader2 size={16} className="animate-spin text-slate-300" aria-hidden="true" />
            <span>Running solution against sample testcases in secure sandbox...</span>
          </div>
        )}

        {errorMessage && (
          <JudgeProviderErrorAlert
            error={{
              isProviderError: false,
              isTimeout: false,
              isRateLimit: false,
              isSandboxUnavailable: false,
              errorCode: 'EXECUTION_ERROR',
              userMessage: sanitizeDiagnosticText(errorMessage),
            }}
            onRetry={onRunSample}
          />
        )}

        {!isExecuting && !errorMessage && !result && (
          <p className="text-slate-500 py-2">Click &ldquo;Run Sample Code&rdquo; to test your solution against sample test cases.</p>
        )}

        {!isExecuting && result && (
          <div className="space-y-3">
            {/* Execution stats */}
            <div className="flex items-center gap-4 text-xs text-slate-400 pb-2 border-b border-slate-800">
              {typeof result.executionTimeMs === 'number' && (
                <span className="flex items-center gap-1">
                  <Clock size={12} /> {result.executionTimeMs} ms
                </span>
              )}
              {typeof result.memoryUsedKb === 'number' && (
                <span className="flex items-center gap-1">
                  <Cpu size={12} /> {(result.memoryUsedKb / 1024).toFixed(1)} MB
                </span>
              )}
              {result.cases && (
                <span>
                  Passed: <strong className="text-white">{result.cases.filter(c => c.passed).length}/{result.cases.length}</strong>
                </span>
              )}
            </div>

            {/* Compiler Output */}
            {result.compilerOutput && (
              <div>
                <span className="text-slate-400 block mb-1">Compiler Output:</span>
                <pre className="text-rose-300 bg-rose-950/40 p-2 rounded whitespace-pre-wrap">{sanitizeDiagnosticText(result.compilerOutput)}</pre>
              </div>
            )}

            {/* Test Case Breakdown */}
            {result.cases && result.cases.length > 0 && (
              <div className="space-y-2">
                <span className="text-slate-400 block">Test Cases:</span>
                {result.cases.map((c, i) => {
                  const isHidden = !c.input;
                  return (
                    <div
                      key={i}
                      className={`p-2.5 rounded-lg border ${
                        c.passed ? 'border-emerald-900/60 bg-emerald-950/20' : 'border-rose-900/60 bg-rose-950/20'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="font-bold text-[11px] text-slate-300 inline-flex items-center gap-1">
                          {isHidden ? (
                            <>
                              <Lock size={11} className="text-slate-400" aria-hidden="true" />
                              <span>Test Case #{i + 1}</span>
                              <span className="text-[10px] text-slate-500 font-normal">(Hidden)</span>
                            </>
                          ) : (
                            <span>Sample Case #{i + 1}</span>
                          )}
                        </span>
                        <span className={`text-[10px] font-bold ${c.passed ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {c.passed ? 'PASSED' : c.verdict || 'FAILED'}
                        </span>
                      </div>

                      {/* Only render I/O for visible sample testcases */}
                      {!isHidden && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                          {c.input && (
                            <div>
                              <span className="text-slate-500 block">Input:</span>
                              <pre className="text-slate-300 bg-slate-900/80 p-1.5 rounded">{c.input}</pre>
                            </div>
                          )}
                          {c.expectedOutput && (
                            <div>
                              <span className="text-slate-500 block">Expected:</span>
                              <pre className="text-slate-300 bg-slate-900/80 p-1.5 rounded">{c.expectedOutput}</pre>
                            </div>
                          )}
                          {c.actualOutput && (
                            <div className="sm:col-span-2">
                              <span className="text-slate-500 block">Actual Output:</span>
                              <pre className={`p-1.5 rounded ${c.passed ? 'text-emerald-300 bg-slate-900/80' : 'text-rose-300 bg-rose-950/40'}`}>
                                {c.actualOutput}
                              </pre>
                            </div>
                          )}
                          {c.errorMessage && (
                            <div className="sm:col-span-2 text-rose-400 text-[11px]">
                              Error: {sanitizeDiagnosticText(c.errorMessage)}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
