import React, { Suspense, lazy } from 'react';
import type { Monaco } from '@monaco-editor/react';
import type { PracticeLanguage } from '../types';

const MonacoEditor = lazy(() => import('@monaco-editor/react'));
let registeredAccessibleTheme = false;

function ensureAccessibleMonacoTheme(monaco: Monaco) {
  if (registeredAccessibleTheme) return;
  monaco.editor.defineTheme('algolearn-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '7bb068' },
      { token: 'comment.line', foreground: '7bb068' },
      { token: 'comment.block', foreground: '7bb068' },
    ],
    colors: {},
  });
  registeredAccessibleTheme = true;
}

interface LazyStarterEditorProps {
  language: PracticeLanguage;
  value: string;
  readOnly?: boolean;
  onChange?: (next: string) => void;
  height?: number | string;
  wordWrap?: 'on' | 'off';
  headerTitle?: string;
  headerMeta?: string;
  toolbar?: React.ReactNode;
  ariaLabel?: string;
}

/**
 * Single lazy-loaded Monaco Editor surface scoped to the teacher authoring and inspection studio.
 * Keeps route/bundle chunks lean inside vendor-monaco with accessible textarea fallback.
 */
export const LazyStarterEditor: React.FC<LazyStarterEditorProps> = ({
  language,
  value,
  readOnly = false,
  onChange,
  height = 280,
  wordWrap = 'on',
  headerTitle,
  headerMeta,
  toolbar,
  ariaLabel,
}) => {
  const monacoLanguage = language === 'JAVA' ? 'java' : 'python';
  const defaultTitle = language === 'JAVA' ? 'Main.java' : 'solution.py';
  const defaultMeta = readOnly ? 'Read-only' : 'Template';
  const fallbackHeight = typeof height === 'number' ? `${height}px` : height;

  return (
    <div className="ps-code-frame" data-readonly={readOnly ? 'true' : 'false'}>
      <div className="ps-code-chrome">
        <div className="ps-code-chrome-title">
          <span className="ps-mono">{headerTitle ?? defaultTitle}</span>
          {(headerMeta ?? defaultMeta) && (
            <span className="ps-code-chrome-meta">{headerMeta ?? defaultMeta}</span>
          )}
        </div>
        {toolbar && <div className="ps-code-chrome-actions">{toolbar}</div>}
      </div>

      <Suspense
        fallback={
          <textarea
            className="ps-code-fallback"
            style={{ height: fallbackHeight }}
            value={value}
            readOnly={readOnly}
            aria-label={ariaLabel ?? `${language} code viewer`}
            onChange={event => onChange?.(event.target.value)}
          />
        }
      >
        <MonacoEditor
          height={height}
          language={monacoLanguage}
          theme="algolearn-dark"
          loading={<div className="ps-code-loading">Loading editor…</div>}
          beforeMount={ensureAccessibleMonacoTheme}
          value={value}
          onChange={next => {
            if (!readOnly && onChange) {
              onChange(next ?? '');
            }
          }}
          options={{
            readOnly,
            minimap: { enabled: false },
            fontSize: 13,
            lineHeight: 20,
            fontFamily: "'JetBrains Mono', ui-monospace, monospace",
            scrollBeyondLastLine: false,
            automaticLayout: true,
            lineNumbers: 'on',
            tabSize: 4,
            wordWrap,
            renderLineHighlight: readOnly ? 'none' : 'line',
            scrollbar: {
              horizontal: wordWrap === 'off' ? 'auto' : 'hidden',
              verticalScrollbarSize: 8,
              horizontalScrollbarSize: 8,
            },
            padding: { top: 12, bottom: 12 },
          }}
        />
      </Suspense>
    </div>
  );
};
