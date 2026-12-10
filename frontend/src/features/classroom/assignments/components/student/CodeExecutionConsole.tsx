import React from 'react';
import { Play, Loader2, Clock, Cpu, Lock } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { StudentCodeRunResult, StudentCodeRunStatus } from './useStudentCodeRunner';
import { JudgeStatusBadge, JudgeProviderErrorAlert, sanitizeDiagnosticText } from '@/features/judge';

interface CodeExecutionConsoleProps {
  onRun: () => void;
  status: StudentCodeRunStatus;
  result: StudentCodeRunResult | null;
  lastRunUsedCustomInput: boolean;
  customInputActive: boolean;
  onCustomInputActiveChange: (active: boolean) => void;
  customInput: string;
  onCustomInputChange: (value: string) => void;
  inputError: string | null;
  errorMessage?: string | null;
  disabled?: boolean;
}

export const CodeExecutionConsole: React.FC<CodeExecutionConsoleProps> = ({
  onRun,
  status,
  result,
  lastRunUsedCustomInput,
  customInputActive,
  onCustomInputActiveChange,
  customInput,
  onCustomInputChange,
  inputError,
  errorMessage,
  disabled = false,
}) => {
  const isExecuting = status === 'RUNNING' || status === 'POLLING';

  const runLabel = customInputActive && customInput.length > 0 ? 'Run Custom Input' : 'Run Sample Code';
  const runtime = result?.executionTimeMs ?? result?.runtimeMs;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs mt-3">
      {/* Header with Run CTA */}
      <div className="flex items-center justify-between p-3 bg-slate-50 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <span className="font-bold text-xs text-slate-700">Code Execution</span>
          {result?.verdict && (
            <JudgeStatusBadge status={result.verdict === 'COMPILE_ERROR' ? 'COMPILATION_ERROR' : result.verdict} className="[&>span]:text-slate-800" />
          )}
        </div>

        <Button
          type="button"
          size="sm"
          onClick={onRun}
          aria-label={isExecuting ? "Evaluating" : runLabel}
          disabled={disabled || isExecuting}
          className="h-8 text-xs font-bold gap-1.5 px-4 bg-[#ae361d] hover:bg-[#982e19] active:bg-[#9c2f19] text-white border border-[#d64527] shadow-xs hover:shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d64527] focus-visible:ring-offset-2 disabled:bg-slate-300 disabled:border-slate-300 disabled:text-slate-700 disabled:shadow-none"
        >
          {isExecuting ? (
            <>
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              <span>Evaluating...</span>
            </>
          ) : (
            <>
              <Play size={14} className="fill-current" aria-hidden="true" />
              <span>{runLabel}</span>
            </>
          )}
        </Button>
      </div>

      <div className="space-y-3 p-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Run input mode">
          {[false, true].map(active => (
            <Button
              key={String(active)}
              type="button"
              size="sm"
              variant={customInputActive === active ? 'primary' : 'outline'}
              aria-label={active ? 'Custom input' : 'Sample testcases'}
              aria-pressed={customInputActive === active}
              onClick={() => onCustomInputActiveChange(active)}
            >
              {active ? 'Custom input' : 'Sample testcases'}
            </Button>
          ))}
        </div>
        {customInputActive && (
          <div className="space-y-1">
            <textarea
              aria-label="Custom input"
              aria-invalid={Boolean(inputError)}
              aria-describedby={inputError ? 'assignment-custom-input-error' : undefined}
              value={customInput}
              onChange={event => onCustomInputChange(event.target.value)}
              placeholder="Leave empty to run sample test cases."
              className="block w-full rounded-lg border border-slate-400 bg-white p-2 font-mono text-sm text-slate-900 placeholder:text-slate-600"
              rows={3}
            />
            {inputError && <p id="assignment-custom-input-error" role="alert" className="text-sm text-rose-800">{inputError}</p>}
          </div>
        )}
      </div>

      {/* Output / Result area */}
      <div className="p-4 bg-slate-950 text-slate-200 font-mono text-xs min-h-[120px] max-h-[300px] overflow-y-auto">
        {isExecuting && (
          <div className="flex items-center gap-2 text-slate-400 py-4 justify-center">
            <Loader2 size={16} className="animate-spin text-slate-300" aria-hidden="true" />
            <span>Running solution against test cases...</span>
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
            onRetry={disabled ? undefined : onRun}
          />
        )}

        {!isExecuting && !errorMessage && !result && (
          <p className="text-slate-400 py-2">Run your code to see the results here.</p>
        )}

        {!isExecuting && result && (
          <div className="space-y-3">
            {/* Execution stats */}
            <div className="flex items-center gap-4 text-xs text-slate-400 pb-2 border-b border-slate-800">
              {typeof runtime === 'number' && (
                <span className="flex items-center gap-1">
                  <Clock size={12} /> {runtime} ms
                </span>
              )}
              {typeof result.memoryUsedKb === 'number' && (
                <span className="flex items-center gap-1">
                  <Cpu size={12} /> {(result.memoryUsedKb / 1024).toFixed(1)} MB
                </span>
              )}
              {lastRunUsedCustomInput ? <span>Custom input trial run</span> : (
                <span>Passed: <strong className="text-white">{result.passed}/{result.total}</strong></span>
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
                  const isHidden = !lastRunUsedCustomInput && c.input == null;
                  const passed = c.passed ?? (c.verdict === 'ACCEPTED');
                  return (
                    <div
                      key={i}
                      className={`p-2.5 rounded-lg border ${
                        passed ? 'border-emerald-900/60 bg-emerald-950/20' : 'border-rose-900/60 bg-rose-950/20'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="font-bold text-[11px] text-slate-300 inline-flex items-center gap-1">
                          {isHidden ? (
                            <>
                              <Lock size={11} className="text-slate-400" aria-hidden="true" />
                              <span>Test Case #{i + 1}</span>
                              <span className="text-[10px] text-slate-400 font-normal">(Hidden)</span>
                            </>
                          ) : (
                            <span>{lastRunUsedCustomInput ? 'Custom input' : `Sample Case #${i + 1}`}</span>
                          )}
                        </span>
                        <span className={`text-[10px] font-bold ${passed ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {passed ? 'PASSED' : c.verdict || 'FAILED'}
                        </span>
                      </div>

                      {/* Only render I/O for visible sample testcases */}
                      {!isHidden && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                          {c.input && (
                            <div>
                              <span className="text-slate-400 block">Input:</span>
                              <pre className="text-slate-300 bg-slate-900/80 p-1.5 rounded whitespace-pre-wrap break-words">{c.input}</pre>
                            </div>
                          )}
                          {c.expectedOutput && (
                            <div>
                              <span className="text-slate-400 block">Expected:</span>
                              <pre className="text-slate-300 bg-slate-900/80 p-1.5 rounded whitespace-pre-wrap break-words">{c.expectedOutput}</pre>
                            </div>
                          )}
                          {c.actualOutput != null && (
                            <div className="sm:col-span-2">
                              <span className="text-slate-400 block">Actual Output:</span>
                              <pre className={`p-1.5 rounded whitespace-pre-wrap break-words ${passed ? 'text-emerald-300 bg-slate-900/80' : 'text-rose-300 bg-rose-950/40'}`}>
                                {c.actualOutput || '(empty)'}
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
