import React, { useState } from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';
import type { PracticeLanguage, PracticeProblemType, TestcaseInput } from '../types';
import { formatLanguageLabel, formatProblemTypeLabel } from '../utils/practiceFormatters';
import type { FocusPreviewMode } from './focus/focusWorkspaceTypes';
import { SourceCodeViewer } from './SourceCodeViewer';
import { StatementMarkdown } from './StatementMarkdown';

interface AuthoringLivePreviewProps {
  title: string;
  description: string;
  problemType: PracticeProblemType;
  allowedLanguages: PracticeLanguage[];
  starterCode: Partial<Record<PracticeLanguage, string>>;
  timeLimitMs: number;
  memoryLimitMb: number;
  lessonTitle?: string | null;
  testcases: TestcaseInput[];
  mode?: FocusPreviewMode;
  splitSupported?: boolean;
  onModeChange?: (next: FocusPreviewMode) => void;
}

/**
 * Independent Live Student Preview Region (#ECEDEB outer canvas, charcoal #181818 command header,
 * crisp #FFFFFF document surface). Renders actual Markdown/KaTeX statements, selected metadata,
 * starter templates, and strictly public sample cases from live authoring state.
 */
export const AuthoringLivePreview: React.FC<AuthoringLivePreviewProps> = ({
  title,
  description,
  problemType,
  allowedLanguages,
  starterCode,
  timeLimitMs,
  memoryLimitMb,
  lessonTitle,
  testcases,
  mode = 'split',
  splitSupported = true,
  onModeChange,
}) => {
  const [previewTab, setPreviewTab] = useState<'statement' | 'starter'>('statement');
  const [previewLang, setPreviewLang] = useState<PracticeLanguage>(allowedLanguages[0] ?? 'JAVA');

  const activeLang = allowedLanguages.includes(previewLang)
    ? previewLang
    : (allowedLanguages[0] ?? 'JAVA');
  const samples = testcases.filter(tc => tc.sample);
  const isExpanded = mode === 'preview';

  return (
    <aside className="ps-focus-preview-pane" aria-label="Live student view preview">
      <div className="ps-focus-preview-header">
        <div className="ps-focus-preview-heading-group">
          <span className="ps-focus-preview-label">Student preview</span>
          <span className="ps-focus-preview-sync">Synced with editor</span>
        </div>

        <div className="ps-focus-preview-controls">
          <div className="ps-focus-preview-tabs" role="tablist" aria-label="Preview view">
            <button
              type="button"
              role="tab"
              aria-selected={previewTab === 'statement'}
              className="ps-focus-preview-tab"
              data-active={previewTab === 'statement' ? 'true' : 'false'}
              onClick={() => setPreviewTab('statement')}
            >
              Statement
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={previewTab === 'starter'}
              className="ps-focus-preview-tab"
              data-active={previewTab === 'starter' ? 'true' : 'false'}
              onClick={() => setPreviewTab('starter')}
            >
              Starter code
            </button>
          </div>

          {onModeChange && (
            <div className="ps-focus-preview-win-btns">
              <button
                type="button"
                className="ps-focus-preview-icon-btn"
                aria-label={isExpanded ? 'Exit expanded preview' : 'Expand student preview'}
                title={isExpanded ? 'Return to editor' : 'Expand preview focus'}
                onClick={() =>
                  onModeChange(isExpanded ? (splitSupported ? 'split' : 'editor') : 'preview')
                }
              >
                {isExpanded ? (
                  <Minimize2 size={14} aria-hidden="true" />
                ) : (
                  <Maximize2 size={14} aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                className="ps-focus-preview-icon-btn"
                aria-label="Collapse student preview"
                title="Collapse preview (Editor focus)"
                onClick={() => onModeChange('editor')}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="ps-focus-preview-scroll">
        <div className="ps-focus-preview-sheet">
          {previewTab === 'statement' ? (
            <article className="ps-preview-article">
              <div className="ps-preview-eyebrow">
                <span>{lessonTitle ? `Lesson · ${lessonTitle}` : 'Independent exercise'}</span>
                <span aria-hidden="true">·</span>
                <span>Ungraded · Unlimited attempts</span>
              </div>

              <h2 className="ps-preview-title">{title.trim() || 'Untitled exercise'}</h2>

              <dl className="ps-preview-spec-line">
                <div>
                  <dt>Format</dt>
                  <dd>{formatProblemTypeLabel(problemType)}</dd>
                </div>
                <div>
                  <dt>Time</dt>
                  <dd className="ps-mono-val">{timeLimitMs} ms</dd>
                </div>
                <div>
                  <dt>Memory</dt>
                  <dd className="ps-mono-val">{memoryLimitMb} MB</dd>
                </div>
                <div>
                  <dt>Languages</dt>
                  <dd>
                    {allowedLanguages.length > 0
                      ? allowedLanguages.map(formatLanguageLabel).join(', ')
                      : 'None selected'}
                  </dd>
                </div>
              </dl>

              <div className="ps-preview-markdown">
                <StatementMarkdown
                  content={description}
                  emptyPlaceholder="No problem statement written yet."
                />
              </div>

              {samples.length > 0 && (
                <div className="ps-preview-examples">
                  <h3>Sample test cases ({samples.length})</h3>
                  {samples.map((sample, index) => (
                    <div key={index} className="ps-example-block">
                      <div className="ps-example-label">Sample {index + 1}</div>
                      <div className="ps-example-pair">
                        <div className="ps-io-column">
                          <div className="ps-io-head">
                            <span>Input</span>
                          </div>
                          <pre className="ps-io-pre">{sample.input || '(empty)'}</pre>
                        </div>
                        <div className="ps-io-column">
                          <div className="ps-io-head">
                            <span>Output</span>
                          </div>
                          <pre className="ps-io-pre">{sample.expectedOutput || '(empty)'}</pre>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>
          ) : (
            <div className="ps-preview-starter">
              {allowedLanguages.length > 1 && (
                <div className="ps-inline-lang-tabs" role="tablist" aria-label="Starter preview language">
                  {allowedLanguages.map(lang => (
                    <button
                      key={lang}
                      type="button"
                      role="tab"
                      aria-selected={activeLang === lang}
                      className="ps-lang-link"
                      data-active={activeLang === lang ? 'true' : 'false'}
                      onClick={() => setPreviewLang(lang)}
                    >
                      {formatLanguageLabel(lang)}
                    </button>
                  ))}
                </div>
              )}
              <SourceCodeViewer
                code={starterCode[activeLang] ?? ''}
                language={activeLang}
                height={380}
              />
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
