import React, { useState } from 'react';
import type { PracticeLanguage, PracticeProblemType, TestcaseInput } from '../types';
import { formatLanguageLabel, formatProblemTypeLabel } from '../utils/practiceFormatters';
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
}

/**
 * Sticky editorial student reading preview displayed alongside the Create/Edit form
 * so teachers verify KaTeX formulas, sample cases, and starter boilerplate in real time.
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
}) => {
  const [previewTab, setPreviewTab] = useState<'statement' | 'starter'>('statement');
  const [previewLang, setPreviewLang] = useState<PracticeLanguage>(allowedLanguages[0] ?? 'JAVA');

  const activeLang = allowedLanguages.includes(previewLang)
    ? previewLang
    : (allowedLanguages[0] ?? 'JAVA');
  const samples = testcases.filter(tc => tc.sample);

  return (
    <aside className="ps-live-preview" aria-label="Live student view preview">
      <div className="ps-preview-head">
        <div>
          <span className="ps-preview-label">Student view preview</span>
          <span className="ps-preview-sub">Live Markdown & KaTeX</span>
        </div>

        <div className="ps-tab-strip ps-preview-tabs" role="tablist" aria-label="Preview view">
          <button
            type="button"
            role="tab"
            aria-selected={previewTab === 'statement'}
            className="ps-tab-item"
            data-active={previewTab === 'statement' ? 'true' : 'false'}
            onClick={() => setPreviewTab('statement')}
          >
            Statement
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={previewTab === 'starter'}
            className="ps-tab-item"
            data-active={previewTab === 'starter' ? 'true' : 'false'}
            onClick={() => setPreviewTab('starter')}
          >
            Starter code
          </button>
        </div>
      </div>

      <div className="ps-preview-body">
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
                emptyPlaceholder="Start typing your Markdown statement and KaTeX expressions ($1 \le n \le 10^5$) on the left…"
              />
            </div>

            {samples.length > 0 && (
              <div className="ps-preview-examples">
                <h3>Visible Examples ({samples.length})</h3>
                {samples.map((sample, index) => (
                  <div key={index} className="ps-example-block">
                    <div className="ps-example-label">Example {index + 1}</div>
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
              height={320}
            />
          </div>
        )}
      </div>
    </aside>
  );
};
