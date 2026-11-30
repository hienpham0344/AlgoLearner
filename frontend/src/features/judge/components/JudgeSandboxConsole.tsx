import React, { useState } from 'react';
import { Play, Loader2, Code2, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type {
  JudgeRunResponse,
  JudgeStatus,
  RunInputMode,
  SampleTestCase,
} from '../types/judge';
import { isExecutingStatus } from '../utils/judgeUtils';
import { JudgeExecutionSummary } from './JudgeExecutionSummary';
import { JudgeProviderErrorAlert } from './JudgeProviderErrorAlert';
import { JudgeCaseResultCard } from './JudgeCaseResultCard';

interface JudgeSandboxConsoleProps {
  status?: JudgeStatus | null;
  result?: JudgeRunResponse | null;
  error?: any | null;
  sampleTestCases?: SampleTestCase[];
  onRun: (mode: RunInputMode, customInput?: string) => void;
  disabled?: boolean;
  className?: string;
}

export const JudgeSandboxConsole: React.FC<JudgeSandboxConsoleProps> = ({
  status,
  result,
  error,
  sampleTestCases = [],
  onRun,
  disabled = false,
  className = '',
}) => {
  const [activeTab, setActiveTab] = useState<RunInputMode>('SAMPLE');
  const [customInput, setCustomInput] = useState<string>('');
  const [selectedSampleIndex, setSelectedSampleIndex] = useState<number>(0);

  const isExecuting = isExecutingStatus(status || '');
  const sampleCount = sampleTestCases.length;
  const currentSample = sampleTestCases[selectedSampleIndex] || sampleTestCases[0];

  const handleRunClick = () => {
    if (disabled || isExecuting) return;
    onRun(activeTab, activeTab === 'CUSTOM' ? customInput : undefined);
  };

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs ${className}`}
      data-testid="judge-sandbox-console"
    >
      {/* 1. Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-50 border-b border-slate-200">
        <div className="flex items-center gap-2">
          {/* Input Selector Tabs */}
          <div
            className="flex items-center p-0.5 rounded-xl bg-slate-200/80 text-xs font-semibold"
            role="tablist"
            aria-label="Execution Input Mode"
          >
            <button
              type="button"
              role="tab"
              id="tab-sample"
              aria-selected={activeTab === 'SAMPLE'}
              aria-controls="panel-sample"
              onClick={() => setActiveTab('SAMPLE')}
              className={`relative px-3.5 py-1.5 rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                activeTab === 'SAMPLE'
                  ? 'bg-white text-slate-900 font-bold shadow-xs border-b-2 border-slate-900'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={13} className={activeTab === 'SAMPLE' ? 'text-slate-900' : 'text-slate-500'} aria-hidden="true" />
                <span>Sample Cases</span>
                {sampleCount > 0 && (
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                      activeTab === 'SAMPLE'
                        ? 'bg-slate-100 text-slate-900'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {sampleCount}
                  </span>
                )}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              id="tab-custom"
              aria-selected={activeTab === 'CUSTOM'}
              aria-controls="panel-custom"
              onClick={() => setActiveTab('CUSTOM')}
              className={`relative px-3.5 py-1.5 rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                activeTab === 'CUSTOM'
                  ? 'bg-white text-slate-900 font-bold shadow-xs border-b-2 border-slate-900'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <Code2 size={13} className={activeTab === 'CUSTOM' ? 'text-slate-900' : 'text-slate-500'} aria-hidden="true" />
                <span>Custom Input</span>
              </span>
            </button>
          </div>

          <span
            className="text-[11px] font-mono text-slate-500 bg-slate-100 px-2 py-1 rounded-md border border-slate-200"
            title="Fair use execution policy"
          >
            Max 5 runs/min
          </span>
        </div>

        {/* Primary Action Button (Enhanced CTA with Accent #d64527) */}
        <Button
          type="button"
          size="sm"
          onClick={handleRunClick}
          disabled={disabled || isExecuting}
          className="h-8 text-xs font-bold gap-1.5 px-4 bg-[#d64527] hover:bg-[#b8381e] active:bg-[#9c2f19] text-white border border-[#d64527] shadow-xs hover:shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d64527] focus-visible:ring-offset-2 disabled:bg-slate-300 disabled:border-slate-300 disabled:text-slate-500 disabled:shadow-none"
          aria-label={isExecuting ? 'Running code in sandbox...' : 'Run Code'}
        >
          {isExecuting ? (
            <>
              <Loader2 size={14} className="animate-spin text-white" aria-hidden="true" />
              <span>Evaluating...</span>
            </>
          ) : (
            <>
              <Play size={14} className="fill-current text-white" aria-hidden="true" />
              <span>{activeTab === 'CUSTOM' ? 'Run Custom Input' : 'Run Sample Code'}</span>
            </>
          )}
        </Button>
      </div>

      {/* 2. Input Configuration Area */}
      <div className="bg-slate-50/50 border-b border-slate-200 p-3 text-xs">
        {activeTab === 'SAMPLE' ? (
          <div id="panel-sample" role="tabpanel" aria-labelledby="tab-sample">
            {sampleCount === 0 ? (
              <p className="text-slate-500 italic py-1">
                No predefined sample test cases for this problem. You can provide custom input to test.
              </p>
            ) : (
              <div className="space-y-2">
                {/* Sample Case Selector Tabs (if multiple) with dark theme */}
                {sampleCount > 1 && (
                  <div className="flex items-center gap-1.5 pb-1 overflow-x-auto">
                    {sampleTestCases.map((sCase, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setSelectedSampleIndex(i)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                          selectedSampleIndex === i
                            ? 'bg-slate-900 text-white border-slate-900 shadow-2xs font-bold'
                            : 'bg-slate-100/80 text-slate-600 border-slate-200/60 hover:bg-slate-200/80 hover:text-slate-900'
                        }`}
                      >
                        Case #{sCase.ordinalNumber || i + 1}
                      </button>
                    ))}
                  </div>
                )}

                {/* Sample Case Preview */}
                {currentSample && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono text-[11px]">
                    <div>
                      <span className="text-slate-500 block mb-0.5 font-sans text-[10px] uppercase font-bold tracking-wider">
                        Sample Input:
                      </span>
                      <pre className="p-2 rounded-lg bg-white border border-slate-200 text-slate-800 whitespace-pre-wrap max-h-24 overflow-y-auto">
                        {currentSample.input || '(empty)'}
                      </pre>
                    </div>
                    <div>
                      <span className="text-slate-500 block mb-0.5 font-sans text-[10px] uppercase font-bold tracking-wider">
                        Expected Output:
                      </span>
                      <pre className="p-2 rounded-lg bg-white border border-slate-200 text-slate-800 whitespace-pre-wrap max-h-24 overflow-y-auto">
                        {currentSample.expectedOutput || '(empty)'}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div id="panel-custom" role="tabpanel" aria-labelledby="tab-custom">
            <label
              htmlFor="custom-input-textarea"
              className="text-slate-600 block mb-1 font-semibold text-[11px]"
            >
              Standard Input (stdin):
            </label>
            <textarea
              id="custom-input-textarea"
              rows={3}
              value={customInput}
              onChange={e => setCustomInput(e.target.value)}
              placeholder="Enter custom input values to feed into standard input..."
              disabled={disabled || isExecuting}
              className="w-full font-mono text-xs p-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900 resize-y max-h-48 transition-all"
            />
          </div>
        )}
      </div>

      {/* 3. Execution Console Output Window */}
      <div
        className="p-4 bg-slate-950 text-slate-200 font-mono text-xs min-h-[140px] max-h-[380px] overflow-y-auto"
        aria-live="polite"
      >
        {/* State A: Running in progress */}
        {isExecuting && (
          <div className="flex flex-col items-center justify-center py-6 text-slate-400 gap-2">
            <Loader2 size={20} className="animate-spin text-[#d64527]" aria-hidden="true" />
            <span className="font-sans text-xs">
              {status === 'QUEUED' || status === 'PENDING'
                ? 'Queued for execution in isolated sandbox...'
                : 'Executing solution against testcases in secure sandbox...'}
            </span>
          </div>
        )}

        {/* State B: Provider error or execution fault */}
        {!isExecuting && error && (
          <JudgeProviderErrorAlert error={error} onRetry={handleRunClick} />
        )}

        {/* State C: Normal Execution Result */}
        {!isExecuting && !error && result && (
          <div className="space-y-3">
            {/* Header with Performance Summary */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <span className="font-bold text-xs font-sans text-slate-300 uppercase tracking-wider">
                Execution Output
              </span>
              <JudgeExecutionSummary result={result} />
            </div>

            {/* Compilation Error Output */}
            {result.compilerOutput && (
              <div>
                <span className="text-purple-400 font-bold block mb-1 font-sans text-[11px] uppercase tracking-wider">
                  Compiler Output:
                </span>
                <pre className="p-2.5 rounded-lg bg-purple-950/30 border border-purple-900/50 text-purple-200 whitespace-pre-wrap max-h-48 overflow-y-auto">
                  {result.compilerOutput}
                </pre>
              </div>
            )}

            {/* Standard Output (stdout) */}
            {result.stdout && (
              <div>
                <span className="text-slate-400 block mb-1 font-sans text-[11px] uppercase tracking-wider">
                  Standard Output:
                </span>
                <pre className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 whitespace-pre-wrap max-h-36 overflow-y-auto">
                  {result.stdout}
                </pre>
              </div>
            )}

            {/* Test Case Results Grid */}
            {result.cases && result.cases.length > 0 && (
              <div className="space-y-2 pt-1">
                <span className="text-slate-400 block font-sans text-[11px] uppercase tracking-wider">
                  Test Case Results:
                </span>
                <div className="space-y-2">
                  {result.cases.map((c, i) => (
                    <JudgeCaseResultCard key={i} caseResult={c} index={i} />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* State D: Idle initial state */}
        {!isExecuting && !error && !result && (
          <div className="flex flex-col items-center justify-center py-8 text-slate-500 font-sans text-xs gap-1.5">
            <Code2 size={24} className="text-slate-600" aria-hidden="true" />
            <p>Ready to run. Click &ldquo;Run Sample Code&rdquo; to test your solution.</p>
          </div>
        )}
      </div>
    </div>
  );
};
