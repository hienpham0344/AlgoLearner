import React, { useState } from 'react';
import { Check, Copy, Maximize2, Minimize2, WrapText } from 'lucide-react';
import type { PracticeLanguage } from '../types';
import { formatLanguageLabel } from '../utils/practiceFormatters';
import { LazyStarterEditor } from './LazyStarterEditor';

interface SourceCodeViewerProps {
  code: string;
  language: PracticeLanguage;
  height?: number | string;
  headerTitle?: string;
  expanded?: boolean;
  onToggleExpand?: () => void;
}

/**
 * GitHub-inspired read-only source inspection surface wrapping LazyStarterEditor.
 * Provides Copy, Line Wrap toggle (enabling clean horizontal scrolling when disabled),
 * and an Expand toggle for reviewing hundreds of lines comfortably.
 */
export const SourceCodeViewer: React.FC<SourceCodeViewerProps> = ({
  code,
  language,
  height = 380,
  headerTitle,
  expanded = false,
  onToggleExpand,
}) => {
  const [copied, setCopied] = useState(false);
  const [wrapLines, setWrapLines] = useState(false);

  const lineCount = code ? code.split('\n').length : 0;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback silently ignored in restricted browser contexts
    }
  };

  return (
    <LazyStarterEditor
      language={language}
      value={code}
      readOnly
      height={height}
      wordWrap={wrapLines ? 'on' : 'off'}
      headerTitle={headerTitle ?? (language === 'JAVA' ? 'Main.java' : 'solution.py')}
      headerMeta={`${formatLanguageLabel(language)} · ${lineCount} lines`}
      ariaLabel={`${formatLanguageLabel(language)} source code`}
      toolbar={
        <>
          <button
            type="button"
            className="ps-code-tool-btn"
            aria-pressed={wrapLines}
            onClick={() => setWrapLines(prev => !prev)}
            title={wrapLines ? 'Disable line wrapping' : 'Enable line wrapping'}
          >
            <WrapText size={13} aria-hidden="true" />
            <span>{wrapLines ? 'Wrapped' : 'Wrap'}</span>
          </button>

          <button
            type="button"
            className="ps-code-tool-btn"
            onClick={() => void handleCopy()}
            title="Copy source code"
          >
            {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          {onToggleExpand && (
            <button
              type="button"
              className="ps-code-tool-btn"
              aria-expanded={expanded}
              onClick={onToggleExpand}
              title={expanded ? 'Exit expanded code view' : 'Expand code view'}
            >
              {expanded ? (
                <Minimize2 size={13} aria-hidden="true" />
              ) : (
                <Maximize2 size={13} aria-hidden="true" />
              )}
              <span>{expanded ? 'Collapse' : 'Expand'}</span>
            </button>
          )}
        </>
      }
    />
  );
};

