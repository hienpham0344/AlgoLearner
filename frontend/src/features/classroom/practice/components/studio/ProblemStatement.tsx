import React, { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { PracticeDetail, PracticeLanguage, TeacherTestcase } from '../../types';
import { formatLanguageLabel } from '../../utils/practiceFormatters';
import { SourceCodeViewer } from '../SourceCodeViewer';
import { extractStatementHeadings, StatementMarkdown } from '../StatementMarkdown';
import { PracticeConfiguration } from './PracticeConfiguration';

interface ProblemStatementProps {
  detail: PracticeDetail;
  lessonTitle?: string | null;
  testcases: TeacherTestcase[];
}

function isShortExample(input: string, output: string): boolean {
  const lines = [...input.split(/\r?\n/), ...output.split(/\r?\n/)];
  if (lines.length > 14) return false;
  return lines.every(line => line.length <= 44);
}

/**
 * Screen C — Editorial Overview & Problem Statement
 * Flexible ~72% / ~28% asymmetric document layout prioritizing problem readability,
 * KaTeX rendering, adaptive sample presentation, and clean starter inspection.
 */
export const ProblemStatement: React.FC<ProblemStatementProps> = ({
  detail,
  lessonTitle,
  testcases,
}) => {
  const [starterLang, setStarterLang] = useState<PracticeLanguage>(
    detail.allowedLanguages[0] ?? 'JAVA',
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const headings = useMemo(() => extractStatementHeadings(detail.description), [detail.description]);
  const sampleCases = useMemo(() => {
    const teacherSamples = testcases.filter(tc => tc.sample);
    if (teacherSamples.length > 0) return teacherSamples;
    return detail.sampleTestcases.map(s => ({ ...s, version: detail.testcaseVersion, sample: true }));
  }, [testcases, detail.sampleTestcases, detail.testcaseVersion]);

  const allowedLangs = detail.allowedLanguages.length > 0 ? detail.allowedLanguages : (['JAVA'] as PracticeLanguage[]);
  const activeLang = allowedLangs.includes(starterLang) ? starterLang : allowedLangs[0];
  const starterCode = detail.starterCode?.[activeLang] ?? '';

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  return (
    <div className="ps-overview-grid">
      <div className="ps-editorial-main">
        {headings.length >= 2 && (
          <nav className="ps-statement-outline" aria-label="Problem statement sections">
            {headings.map(heading => (
              <a
                key={heading.id}
                href={`#${heading.id}`}
                className="ps-outline-link"
                onClick={event => {
                  const target = document.getElementById(heading.id);
                  if (target) {
                    event.preventDefault();
                    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }
                }}
              >
                {heading.text}
              </a>
            ))}
          </nav>
        )}

        <section className="ps-statement-section" aria-label="Problem statement">
          <h2 className="ps-editorial-heading">Problem statement</h2>
          <div className="ps-reading-measure">
            <StatementMarkdown content={detail.description} />
          </div>
        </section>

        {sampleCases.length > 0 && (
          <section className="ps-statement-section" aria-label="Examples">
            <h2 className="ps-editorial-heading">Examples</h2>
            <div className="ps-examples-stack">
              {sampleCases.map((sample, idx) => {
                const stacked = !isShortExample(sample.input, sample.expectedOutput);
                return (
                  <div
                    key={sample.id}
                    className="ps-example-block"
                    data-layout={stacked ? 'stacked' : 'split'}
                  >
                    <div className="ps-example-label">Example {idx + 1}</div>
                    <div className="ps-example-pair">
                      <div className="ps-io-column">
                        <div className="ps-io-head">
                          <span>Input</span>
                          {sample.input && (
                            <button
                              type="button"
                              className="ps-inline-copy"
                              onClick={() => void copyText(`${sample.id}-in`, sample.input)}
                            >
                              {copiedId === `${sample.id}-in` ? (
                                <>
                                  <Check size={12} aria-hidden="true" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy size={12} aria-hidden="true" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                        <pre className="ps-io-pre">{sample.input || '(empty)'}</pre>
                      </div>

                      <div className="ps-io-column">
                        <div className="ps-io-head">
                          <span>Output</span>
                          {sample.expectedOutput && (
                            <button
                              type="button"
                              className="ps-inline-copy"
                              onClick={() => void copyText(`${sample.id}-out`, sample.expectedOutput)}
                            >
                              {copiedId === `${sample.id}-out` ? (
                                <>
                                  <Check size={12} aria-hidden="true" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy size={12} aria-hidden="true" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                        <pre className="ps-io-pre">{sample.expectedOutput || '(empty)'}</pre>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <section className="ps-statement-section" aria-label="Starter code templates">
          <div className="ps-starter-header">
            <h2 className="ps-editorial-heading">Starter template</h2>
            {allowedLangs.length > 1 && (
              <div className="ps-inline-lang-tabs" role="tablist" aria-label="Starter language">
                {allowedLangs.map(lang => (
                  <button
                    key={lang}
                    type="button"
                    role="tab"
                    aria-selected={activeLang === lang}
                    className="ps-lang-link"
                    data-active={activeLang === lang ? 'true' : 'false'}
                    onClick={() => setStarterLang(lang)}
                  >
                    {formatLanguageLabel(lang)}
                  </button>
                ))}
              </div>
            )}
          </div>

          {starterCode.trim() ? (
            <SourceCodeViewer code={starterCode} language={activeLang} height={240} />
          ) : (
            <p className="ps-muted-empty">No starter boilerplate configured for {formatLanguageLabel(activeLang)}.</p>
          )}
        </section>
      </div>

      <PracticeConfiguration detail={detail} lessonTitle={lessonTitle} testcases={testcases} />
    </div>
  );
};

