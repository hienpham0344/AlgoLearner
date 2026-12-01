import React, { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Bookmark, BookmarkCheck, BookOpen, Check, CheckCircle2, Copy, Flag } from 'lucide-react';
import type { ApiErrorResponse } from '@/types/api';
import { classifyPracticeError, practiceKeys, publicPracticeApi } from '../../api/practiceApi';
import type { PracticeLanguage, PracticeProblemType, PracticeScope } from '../../types';
import { formatLanguageLabel } from '../../utils/practiceFormatters';
import type { ConsoleSampleCase } from '../execution/ExecutionConsole';
import { PracticeMarkdown } from '../shared/PracticeMarkdown';
import { SubmissionHistoryPanel } from '../submissions/SubmissionHistoryPanel';

export type ReadingTab = 'description' | 'editorial' | 'history';

interface ProblemReadingPaneProps {
  scope: PracticeScope;
  classroomId: string;
  problemId: string;
  title: string;
  titleHeadingLevel?: 1 | 2;
  problemType: PracticeProblemType;
  timeLimitMs: number;
  memoryLimitMb: number | null;
  allowedLanguages: PracticeLanguage[];
  statement: string;
  samples: ConsoleSampleCase[];
  isCompleted: boolean;
  isDraftModified: boolean;
  activeTab: ReadingTab;
  onTabChange: (tab: ReadingTab) => void;
  selectedSubmissionId: string | null;
  onSelectSubmission: (id: string | null) => void;
  onRestoreCode: (language: PracticeLanguage, code: string) => void;
  onUseCustomInput: (input: string) => void;
  isSaved?: boolean;
  isSavingBookmark?: boolean;
  bookmarkError?: string | null;
  onToggleSave?: () => void;
  onOpenReport?: () => void;
}

export const ProblemReadingPane: React.FC<ProblemReadingPaneProps> = ({
  scope,
  classroomId,
  problemId,
  title,
  titleHeadingLevel = 1,
  problemType,
  timeLimitMs,
  memoryLimitMb,
  allowedLanguages,
  statement,
  samples,
  isCompleted,
  isDraftModified,
  activeTab,
  onTabChange,
  selectedSubmissionId,
  onSelectSubmission,
  onRestoreCode,
  onUseCustomInput,
  isSaved = false,
  isSavingBookmark = false,
  bookmarkError = null,
  onToggleSave,
  onOpenReport,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const editorialQuery = useQuery({
    queryKey: practiceKeys.publicEditorial(problemId),
    queryFn: () => publicPracticeApi.editorial(problemId),
    enabled: scope === 'public' && activeTab === 'editorial' && Boolean(problemId),
    staleTime: 60_000,
    retry: false,
  });

  const isEditorialNotFound =
    editorialQuery.isError &&
    isAxiosError<ApiErrorResponse>(editorialQuery.error) &&
    (editorialQuery.error.response?.status === 404 ||
      editorialQuery.error.response?.data?.errorCode === 'EDITORIAL_NOT_FOUND');

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [activeTab, problemId]);

  const copySampleInput = async (sampleId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(sampleId);
      window.setTimeout(() => setCopiedId(prev => (prev === sampleId ? null : prev)), 1500);
    } catch {
      // Ignore clipboard restrictions
    }
  };

  const HeadingTag = titleHeadingLevel === 1 ? 'h1' : 'h2';
  const isFunctionStyle = problemType === 'FUNCTION_METHOD';

  return (
    <>
      <div className="practice-panel-tabs">
        <div className="practice-tab-list" role="tablist" aria-label="Problem tabs">
          <button
            type="button"
            role="tab"
            className="practice-tab-btn"
            aria-selected={activeTab === 'description'}
            onClick={() => {
              onTabChange('description');
              onSelectSubmission(null);
            }}
          >
            Problem
          </button>
          {scope === 'public' && (
            <button
              type="button"
              role="tab"
              className="practice-tab-btn"
              aria-selected={activeTab === 'editorial'}
              onClick={() => {
                onTabChange('editorial');
                onSelectSubmission(null);
              }}
            >
              Editorial
            </button>
          )}
          <button
            type="button"
            role="tab"
            className="practice-tab-btn"
            aria-selected={activeTab === 'history'}
            onClick={() => onTabChange('history')}
          >
            Submissions
          </button>
        </div>
      </div>

      {activeTab === 'history' ? (
        <SubmissionHistoryPanel
          scope={scope}
          classroomId={classroomId}
          problemId={problemId}
          selectedSubmissionId={selectedSubmissionId}
          onSelectSubmission={onSelectSubmission}
          hasUnsavedDraftChanges={isDraftModified}
          onRestoreCode={onRestoreCode}
        />
      ) : activeTab === 'editorial' && scope === 'public' ? (
        <div ref={scrollRef} className="practice-statement-scroll light-scroll">
          <div className="practice-editorial-header">
            <div className="practice-editorial-status-row">
              <span className="practice-editorial-status" data-state="unsolved">
                <BookOpen size={12} aria-hidden="true" />
                <span>Official editorial</span>
              </span>

              {(onToggleSave || onOpenReport) && (
                <div className="practice-public-header-actions">
                  {onToggleSave && (
                    <button
                      type="button"
                      className="practice-header-action-btn"
                      aria-pressed={isSaved}
                      aria-label={isSaved ? 'Remove problem from saved list' : 'Save problem'}
                      disabled={isSavingBookmark}
                      onClick={onToggleSave}
                    >
                      {isSaved ? (
                        <BookmarkCheck size={13} aria-hidden="true" />
                      ) : (
                        <Bookmark size={13} aria-hidden="true" />
                      )}
                      <span>{isSaved ? 'Saved' : 'Save'}</span>
                    </button>
                  )}
                  {onOpenReport && (
                    <button
                      type="button"
                      className="practice-header-action-btn"
                      aria-label="Report problem"
                      onClick={onOpenReport}
                    >
                      <Flag size={13} aria-hidden="true" />
                      <span>Report</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <HeadingTag className="practice-problem-title">{title}</HeadingTag>
          </div>

          {editorialQuery.isPending ? (
            <div role="status" className="space-y-3 py-2" aria-label="Loading official editorial">
              <div className="h-5 w-2/5 rounded bg-slate-200 animate-pulse" />
              <div className="h-4 w-full rounded bg-slate-200/80 animate-pulse" />
              <div className="h-4 w-11/12 rounded bg-slate-200/80 animate-pulse" />
              <div className="h-24 w-full rounded bg-slate-200/70 animate-pulse" />
              <span className="sr-only">Loading official editorial…</span>
            </div>
          ) : isEditorialNotFound ? (
            <div className="practice-editorial-empty" role="status">
              <BookOpen size={20} className="text-slate-500 shrink-0" aria-hidden="true" />
              <div className="space-y-1.5">
                <h3 className="text-sm font-bold text-slate-900 m-0">
                  No official editorial available yet
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed m-0">
                  An official walkthrough has not been published for this challenge. Review the
                  problem statement and sample cases, or test your ideas in the sandbox.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    className="practice-btn-secondary"
                    onClick={() => onTabChange('description')}
                  >
                    Back to problem statement
                  </button>
                </div>
              </div>
            </div>
          ) : editorialQuery.isError ? (
            <div role="alert" className="practice-alert-box space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900 m-0">
                {classifyPracticeError(editorialQuery.error).heading}
              </h3>
              <p className="text-xs text-slate-700 m-0">
                {classifyPracticeError(editorialQuery.error).message}
              </p>
              <button
                type="button"
                className="practice-btn-secondary"
                onClick={() => void editorialQuery.refetch()}
              >
                Retry
              </button>
            </div>
          ) : (
            <div className="practice-prose">
              <PracticeMarkdown content={editorialQuery.data ?? ''} />
            </div>
          )}
        </div>
      ) : (
        <div ref={scrollRef} className="practice-statement-scroll light-scroll">
          <div className="practice-editorial-header">
            <div className="practice-editorial-status-row">
              {isCompleted ? (
                <span className="practice-editorial-status" data-state="completed">
                  <CheckCircle2 size={13} aria-hidden="true" />
                  <span>Completed</span>
                </span>
              ) : isDraftModified ? (
                <span className="practice-editorial-status" data-state="progress">
                  <span aria-hidden="true">◐</span>
                  <span>In progress</span>
                </span>
              ) : (
                <span className="practice-editorial-status" data-state="unsolved">
                  <span aria-hidden="true">○</span>
                  <span>Practice</span>
                </span>
              )}

              {scope === 'public' && (onToggleSave || onOpenReport) && (
                <div className="practice-public-header-actions">
                  {onToggleSave && (
                    <button
                      type="button"
                      className="practice-header-action-btn"
                      aria-pressed={isSaved}
                      aria-label={isSaved ? 'Remove problem from saved list' : 'Save problem'}
                      disabled={isSavingBookmark}
                      onClick={onToggleSave}
                    >
                      {isSaved ? (
                        <BookmarkCheck size={13} aria-hidden="true" />
                      ) : (
                        <Bookmark size={13} aria-hidden="true" />
                      )}
                      <span>{isSaved ? 'Saved' : 'Save'}</span>
                    </button>
                  )}
                  {onOpenReport && (
                    <button
                      type="button"
                      className="practice-header-action-btn"
                      aria-label="Report problem"
                      onClick={onOpenReport}
                    >
                      <Flag size={13} aria-hidden="true" />
                      <span>Report</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {bookmarkError && (
              <p role="alert" className="text-xs text-rose-700 font-medium mt-0 mb-2">
                {bookmarkError}
              </p>
            )}

            <HeadingTag className="practice-problem-title">{title}</HeadingTag>

            <dl className="practice-meta-strip">
              <div>
                <dt>Format</dt>
                <dd>{isFunctionStyle ? 'Function / Method' : 'Standard I/O'}</dd>
              </div>
              <div>
                <dt>Time limit</dt>
                <dd>{timeLimitMs} ms</dd>
              </div>
              {memoryLimitMb !== null && (
                <div>
                  <dt>Memory</dt>
                  <dd>{memoryLimitMb} MB</dd>
                </div>
              )}
            </dl>
          </div>

          <div className="practice-prose">
            <PracticeMarkdown content={statement} />
          </div>

          {samples.length > 0 && (
            <section className="practice-samples-section" aria-label="Sample cases">
              <div className="practice-samples-heading-row">
                <h2>{samples.length === 1 ? 'Example 1' : 'Sample cases'}</h2>
                <span className="practice-samples-secondary-meta">
                  {allowedLanguages.map(formatLanguageLabel).join(' · ')}
                  {scope === 'classroom' ? ' · Unlimited attempts' : ''}
                </span>
              </div>

              {samples.map((sample, index) => (
                <div key={sample.id} className="practice-sample-surface">
                  <div className="practice-sample-surface-head">
                    <span>Example {index + 1}</span>
                    <div className="practice-sample-surface-actions">
                      <button
                        type="button"
                        className="practice-sample-action-btn"
                        aria-label={`Copy Example ${index + 1} input`}
                        onClick={() => void copySampleInput(sample.id, sample.input)}
                      >
                        {copiedId === sample.id ? (
                          <Check size={12} aria-hidden="true" />
                        ) : (
                          <Copy size={12} aria-hidden="true" />
                        )}
                        <span>{copiedId === sample.id ? 'Copied' : 'Copy'}</span>
                      </button>

                      {scope === 'classroom' && (
                        <button
                          type="button"
                          className="practice-sample-action-btn"
                          aria-label={`Use test case for example ${index + 1}`}
                          onClick={() => onUseCustomInput(sample.input)}
                        >
                          Use test case
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="practice-sample-grid">
                    <div className="practice-sample-cell">
                      <span>{isFunctionStyle ? 'Arguments / Input' : 'Input'}</span>
                      <pre className="light-scroll">{sample.input || '(empty)'}</pre>
                    </div>
                    <div className="practice-sample-cell">
                      <span>{isFunctionStyle ? 'Expected return' : 'Expected output'}</span>
                      <pre className="light-scroll">{sample.expectedOutput || '(empty)'}</pre>
                    </div>
                  </div>
                </div>
              ))}
            </section>
          )}
        </div>
      )}
    </>
  );
};

