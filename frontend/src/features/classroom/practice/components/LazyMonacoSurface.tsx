import React from 'react';
import Editor, { loader, type EditorProps, type Monaco } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/editor/editor.api.js';
import 'monaco-editor/editor/browser/coreCommands.js';
import 'monaco-editor/editor/contrib/bracketMatching/browser/bracketMatching.js';
import 'monaco-editor/editor/contrib/clipboard/browser/clipboard.js';
import 'monaco-editor/editor/contrib/comment/browser/comment.js';
import 'monaco-editor/editor/contrib/contextmenu/browser/contextmenu.js';
import 'monaco-editor/editor/contrib/cursorUndo/browser/cursorUndo.js';
import 'monaco-editor/editor/contrib/find/browser/findController.js';
import 'monaco-editor/editor/contrib/folding/browser/folding.js';
import 'monaco-editor/editor/contrib/indentation/browser/indentation.js';
import 'monaco-editor/editor/contrib/linesOperations/browser/linesOperations.js';
import 'monaco-editor/editor/contrib/multicursor/browser/multicursor.js';
import 'monaco-editor/editor/contrib/smartSelect/browser/smartSelect.js';
import 'monaco-editor/editor/contrib/wordOperations/browser/wordOperations.js';
import 'monaco-editor/editor/contrib/wordPartOperations/browser/wordPartOperations.js';
import 'monaco-editor/languages/definitions/java/register.js';
import 'monaco-editor/languages/definitions/python/register.js';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';

type MonacoGlobal = typeof globalThis & { MonacoEnvironment?: { getWorker(): Worker } };
if (typeof globalThis !== 'undefined' && !(globalThis as MonacoGlobal).MonacoEnvironment) {
  (globalThis as MonacoGlobal).MonacoEnvironment = { getWorker: () => new EditorWorker() };
}
loader.config({ monaco });

let registeredAccessibleTheme = false;

function ensureAccessibleMonacoTheme(monacoInstance: Monaco): void {
  if (registeredAccessibleTheme) return;
  monacoInstance.editor.defineTheme('algolearn-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '7bb068' },
      { token: 'comment.line', foreground: '7bb068' },
      { token: 'comment.block', foreground: '7bb068' },
    ],
    colors: {
      'editor.background': '#1e1e1e',
      'editorGutter.background': '#1e1e1e',
      'editorLineNumber.foreground': '#9499a3',
      'editorLineNumber.activeForeground': '#e4e4e7',
      'editorLineNumber.dimmedForeground': '#8f949e',
    },
  });
  registeredAccessibleTheme = true;
}

/**
 * Lazy-loaded Monaco surface bound to local bundled monaco-editor assets
 * so editor views never depend on external CDN fetches in offline or CI runs.
 */
const LazyMonacoSurface: React.FC<EditorProps> = ({ beforeMount, theme, ...props }) => {
  const handleBeforeMount = (monacoInstance: Monaco) => {
    ensureAccessibleMonacoTheme(monacoInstance);
    beforeMount?.(monacoInstance);
  };

  return <Editor {...props} theme={theme ?? 'algolearn-dark'} beforeMount={handleBeforeMount} />;
};

export default LazyMonacoSurface;

