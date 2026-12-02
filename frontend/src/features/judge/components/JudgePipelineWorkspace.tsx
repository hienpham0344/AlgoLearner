import React, { useState } from 'react';
import {
  Play,
  Send,
  Loader2,
  Code2,
  CheckCircle2,
  History,
  FileCode,
  Clock,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/hooks/useAuth';
import type {
  JudgeLanguage,
  JudgeRunRequest,
  JudgeRunResponse,
  JudgeSubmissionResponse,
  JudgeSubmitRequest,
  RunInputMode,
  SampleTestCase,
} from '../types/judge';
import { useJudgeRun } from '../hooks/useJudgeRun';
import { useJudgeSubmit } from '../hooks/useJudgeSubmit';
import { useJudgeRejudge } from '../hooks/useJudgeRejudge';
import { JudgeSandboxConsole } from './JudgeSandboxConsole';
import { JudgeSubmissionResultCard } from './JudgeSubmissionResultCard';
import { JudgeSubmissionHistoryList } from './JudgeSubmissionHistoryList';
import { JudgeProviderErrorAlert } from './JudgeProviderErrorAlert';

type WorkspaceTab = 'CONSOLE' | 'VERDICT' | 'HISTORY';

interface JudgePipelineWorkspaceProps {
  problemId: string;
  sourceCode: string;
  language: JudgeLanguage;
  onLanguageChange?: (lang: JudgeLanguage) => void;
  sampleTestCases?: SampleTestCase[];
  submissionHistory?: JudgeSubmissionResponse[];
  isHistoryLoading?: boolean;
  onSubmissionSuccess?: (submission: JudgeSubmissionResponse) => void;
  onRunSuccess?: (runResponse: JudgeRunResponse) => void;
  disabled?: boolean;
  className?: string;
}

export const JudgePipelineWorkspace: React.FC<JudgePipelineWorkspaceProps> = ({
  problemId,
  sourceCode,
  language,
  onLanguageChange,
  sampleTestCases = [],
  submissionHistory = [],
  isHistoryLoading = false,
  onSubmissionSuccess,
  onRunSuccess,
  disabled = false,
  className = '',
}) => {
  const { user } = useAuth();
  const canRejudge = user?.role === 'TEACHER' || user?.role === 'ADMIN';

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('CONSOLE');
  const [selectedSubmission, setSelectedSubmission] = useState<JudgeSubmissionResponse | null>(null);

  // 1. RUN hook
  const {
    result: runResult,
    error: runError,
    isExecuting: isRunExecuting,
    runCode,
  } = useJudgeRun({
    onSuccess: resp => {
      onRunSuccess?.(resp);
      setActiveTab('CONSOLE');
    },
  });

  // 2. SUBMIT hook
  const {
    submission: currentSubmission,
    error: submitError,
    isSubmitting,
    submitCode,
  } = useJudgeSubmit({
    onSuccess: sub => {
      setSelectedSubmission(sub);
      setActiveTab('VERDICT');
    },
    onTerminal: sub => {
      setSelectedSubmission(sub);
      onSubmissionSuccess?.(sub);
    },
  });

  // 3. REJUDGE hook
  const { rejudge, isRejudging } = useJudgeRejudge({
    onSuccess: resp => {
      // If the currently inspected submission is the rejudged one, update state
      if (selectedSubmission && selectedSubmission.id === resp.submissionId) {
        setSelectedSubmission(prev => (prev ? { ...prev, status: resp.previousStatus } : null));
      }
    },
  });

  // Handlers
  const handleRun = (mode: RunInputMode, customInput?: string) => {
    if (disabled || isRunExecuting || isSubmitting) return;

    const req: JudgeRunRequest = {
      problemId,
      language,
      sourceCode,
      code: sourceCode,
      customInput: mode === 'CUSTOM' ? customInput : undefined,
      mode,
      sampleTestCases,
    };
    runCode(req);
  };

  const handleSubmit = () => {
    if (disabled || isSubmitting || isRunExecuting) return;

    const req: JudgeSubmitRequest = {
      problemId,
      language,
      sourceCode,
    };
    submitCode(req);
  };

  const handleRejudgeSubmission = async (submissionId: string, reason?: string) => {
    rejudge({ submissionId, request: { reason } });
  };

  const activeSubmissionToDisplay = selectedSubmission || currentSubmission;

  return (
    <div
      className={`flex flex-col rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs ${className}`}
      data-testid="judge-pipeline-workspace"
    >
      {/* Top Workspace Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-slate-50 border-b border-slate-200">
        <div className="flex items-center gap-3">
          {/* Language selector */}
          <div className="flex items-center gap-1.5 text-xs">
            <span className="font-semibold text-slate-600">Language:</span>
            <select
              value={language}
              onChange={e => onLanguageChange?.(e.target.value as JudgeLanguage)}
              disabled={disabled || isRunExecuting || isSubmitting}
              className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-mono font-bold focus:outline-hidden focus:ring-2 focus:ring-slate-900/20"
              aria-label="Programming Language"
            >
              <option value="JAVA">Java 21</option>
              <option value="PYTHON">Python 3.11</option>
            </select>
          </div>

          <span
            className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200"
          >
            <Clock size={11} aria-hidden="true" /> Max 5 runs/min
          </span>
        </div>

        {/* Action Buttons: RUN and SUBMIT */}
        <div className="flex items-center gap-2">
          {/* Primary CTA: RUN */}
          <Button
            type="button"
            size="sm"
            onClick={() => handleRun('SAMPLE')}
            disabled={disabled || isRunExecuting || isSubmitting}
            className="h-8.5 px-3.5 text-xs font-bold gap-1.5 bg-[#d64527] hover:bg-[#b8381e] active:bg-[#9c2f19] text-white border border-[#d64527] shadow-xs hover:shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d64527] disabled:bg-slate-300 disabled:border-slate-300 disabled:text-slate-500"
            aria-label="Run sample code"
          >
            {isRunExecuting ? (
              <>
                <Loader2 size={13} className="animate-spin text-white" aria-hidden="true" />
                <span>Running...</span>
              </>
            ) : (
              <>
                <Play size={13} className="fill-current text-white" aria-hidden="true" />
                <span>Run Code</span>
              </>
            )}
          </Button>

          {/* Secondary CTA: SUBMIT */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleSubmit}
            disabled={disabled || isSubmitting || isRunExecuting}
            className="h-8.5 px-4 text-xs font-bold gap-1.5 bg-slate-900 hover:bg-slate-800 text-white border-slate-900 shadow-xs hover:shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 disabled:bg-slate-200 disabled:border-slate-200 disabled:text-slate-400"
            aria-label="Submit official code"
          >
            {isSubmitting ? (
              <>
                <Loader2 size={13} className="animate-spin text-white" aria-hidden="true" />
                <span>Submitting...</span>
              </>
            ) : (
              <>
                <Send size={13} aria-hidden="true" />
                <span>Submit Solution</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Pipeline Navigation Tabs */}
      <div
        className="flex items-center px-3 pt-2 bg-slate-100/70 border-b border-slate-200 gap-1 text-xs font-semibold"
        role="tablist"
        aria-label="Judge Pipeline Tabs"
      >
        <button
          type="button"
          role="tab"
          id="tab-console"
          aria-selected={activeTab === 'CONSOLE'}
          aria-controls="panel-console"
          onClick={() => setActiveTab('CONSOLE')}
          className={`px-3.5 py-2 rounded-t-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
            activeTab === 'CONSOLE'
              ? 'bg-white text-slate-900 font-bold border-t-2 border-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <Code2 size={13} aria-hidden="true" />
            <span>Sample Cases & Console</span>
          </span>
        </button>

        <button
          type="button"
          role="tab"
          id="tab-verdict"
          aria-selected={activeTab === 'VERDICT'}
          aria-controls="panel-verdict"
          onClick={() => setActiveTab('VERDICT')}
          className={`px-3.5 py-2 rounded-t-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
            activeTab === 'VERDICT'
              ? 'bg-white text-slate-900 font-bold border-t-2 border-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 size={13} aria-hidden="true" />
            <span>Official Verdict</span>
            {isSubmitting && (
              <Loader2 size={11} className="animate-spin text-slate-700" aria-hidden="true" />
            )}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          id="tab-history"
          aria-selected={activeTab === 'HISTORY'}
          aria-controls="panel-history"
          onClick={() => setActiveTab('HISTORY')}
          className={`px-3.5 py-2 rounded-t-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
            activeTab === 'HISTORY'
              ? 'bg-white text-slate-900 font-bold border-t-2 border-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <History size={13} aria-hidden="true" />
            <span>Submissions</span>
            {submissionHistory.length > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full font-mono bg-slate-200 text-slate-700 font-bold">
                {submissionHistory.length}
              </span>
            )}
          </span>
        </button>
      </div>

      {/* Global Error Banner (for submission failures) */}
      {submitError && (
        <div className="p-3 bg-rose-50 border-b border-rose-200">
          <JudgeProviderErrorAlert error={submitError} onRetry={handleSubmit} />
        </div>
      )}

      {/* Main Tab Panels */}
      <div className="p-4 bg-slate-50/50 flex-1">
        {/* Tab 1: Sandbox Console */}
        {activeTab === 'CONSOLE' && (
          <div id="panel-console" role="tabpanel" aria-labelledby="tab-console">
            <JudgeSandboxConsole
              status={runResult?.status || (isRunExecuting ? 'RUNNING' : null)}
              result={runResult}
              error={runError}
              sampleTestCases={sampleTestCases}
              onRun={handleRun}
              disabled={disabled || isRunExecuting || isSubmitting}
            />
          </div>
        )}

        {/* Tab 2: Official Verdict */}
        {activeTab === 'VERDICT' && (
          <div id="panel-verdict" role="tabpanel" aria-labelledby="tab-verdict">
            {isSubmitting && !activeSubmissionToDisplay && (
              <div
                className="flex flex-col items-center justify-center p-8 bg-white rounded-2xl border border-slate-200 gap-2 text-slate-600"
                aria-live="polite"
              >
                <Loader2 size={24} className="animate-spin text-[#d64527]" aria-hidden="true" />
                <p className="font-semibold text-sm">Evaluating official submission...</p>
                <p className="text-xs text-slate-400 font-mono">Evaluating test cases...</p>
              </div>
            )}

            {!isSubmitting && !activeSubmissionToDisplay && (
              <div className="p-8 text-center bg-white rounded-2xl border border-slate-200">
                <FileCode size={24} className="text-slate-400 mx-auto mb-2" aria-hidden="true" />
                <h4 className="text-sm font-bold text-slate-800">No Official Submission Yet</h4>
                <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
                  Click &ldquo;Submit Solution&rdquo; to send your official source code to the Judge Engine.
                </p>
              </div>
            )}

            {activeSubmissionToDisplay && (
              <JudgeSubmissionResultCard
                submission={activeSubmissionToDisplay}
                canRejudge={canRejudge}
                onRejudge={handleRejudgeSubmission}
                isRejudging={isRejudging}
              />
            )}
          </div>
        )}

        {/* Tab 3: History */}
        {activeTab === 'HISTORY' && (
          <div id="panel-history" role="tabpanel" aria-labelledby="tab-history">
            <JudgeSubmissionHistoryList
              submissions={submissionHistory}
              isLoading={isHistoryLoading}
              selectedSubmissionId={selectedSubmission?.id}
              onSelectSubmission={sub => {
                setSelectedSubmission(sub);
                setActiveTab('VERDICT');
              }}
              canRejudge={canRejudge}
              onRejudge={handleRejudgeSubmission}
              isRejudging={isRejudging}
            />
          </div>
        )}
      </div>
    </div>
  );
};
