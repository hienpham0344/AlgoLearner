import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  Bold,
  ChevronDown,
  Code,
  FileCode,
  Hash,
  Heading3,
  Italic,
  List,
  Sigma,
} from 'lucide-react';
import { FloatingPortalPopover } from '../studio/FloatingPortalPopover';
import { DESCRIPTION_MAX } from '../../utils/practiceValidation';

interface MarkdownStatementEditorProps {
  value: string;
  disabled?: boolean;
  error?: string;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  onChange: (next: string) => void;
}

const MATH_TEMPLATES: Array<{
  id: string;
  label: string;
  snippet: string;
  hint: string;
}> = [
  { id: 'inline', label: 'Inline expression', snippet: '$n$', hint: '$…$' },
  { id: 'range', label: 'Constraint range', snippet: '$1 \\le n \\le 10^5$', hint: '1 ≤ n ≤ 10⁵' },
  {
    id: 'block',
    label: 'Block formula',
    snippet: '\n$$\nx^2 + y^2 = z^2\n$$\n',
    hint: '$$…$$',
  },
  {
    id: 'constraints',
    label: 'Constraints section',
    snippet: '\n### Constraints\n- $1 \\le n \\le 10^5$\n- All input values fit in 64-bit signed integers.\n',
    hint: 'Section',
  },
];

/**
 * Purpose-built Markdown & KaTeX Statement Editor.
 * Combines a native soft-wrapped monospace textarea (preserving IME composition, screen-reader
 * semantics, and native Undo/Redo) with a mirrored line-height number gutter and cursor-aware
 * formatting/math toolbar.
 */
export const MarkdownStatementEditor: React.FC<MarkdownStatementEditorProps> = ({
  value,
  disabled = false,
  error,
  textareaRef: externalRef,
  onChange,
}) => {
  const internalRef = useRef<HTMLTextAreaElement | null>(null);
  const taRef = externalRef ?? internalRef;
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const mirrorRef = useRef<HTMLDivElement | null>(null);
  const mathTriggerRef = useRef<HTMLButtonElement | null>(null);
  const mathOptionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const mathMenuId = useId();

  const [showLines, setShowLines] = useState(true);
  const [mathOpen, setMathOpen] = useState(false);
  const [lineHeights, setLineHeights] = useState<number[]>([23]);

  const lines = value.split('\n');

  useLayoutEffect(() => {
    if (!showLines) return;
    const mirror = mirrorRef.current;
    const textarea = taRef.current;
    if (!mirror || !textarea) return;

    const measure = () => {
      const style = window.getComputedStyle(textarea);
      const innerWidth =
        textarea.clientWidth -
        parseFloat(style.paddingLeft || '0') -
        parseFloat(style.paddingRight || '0');
      if (innerWidth <= 0) return;

      mirror.style.width = `${innerWidth}px`;
      const children = mirror.children;
      const heights: number[] = [];
      for (let i = 0; i < children.length; i++) {
        const h = (children[i] as HTMLElement).getBoundingClientRect().height;
        heights.push(Math.max(23, h));
      }
      if (heights.length > 0) {
        setLineHeights(heights);
      }
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(textarea);
    return () => ro.disconnect();
  }, [value, showLines, taRef]);

  useEffect(() => {
    if (!mathOpen) return;
    const raf = window.requestAnimationFrame(() => {
      mathOptionRefs.current[0]?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [mathOpen]);

  const syncScroll = () => {
    if (gutterRef.current && taRef.current) {
      gutterRef.current.scrollTop = taRef.current.scrollTop;
    }
  };

  /** Insert/wrap text cleanly at the current selection while preserving browser Undo when supported. */
  const applyEditAtSelection = (
    transform: (selected: string, before: string) => {
      text: string;
      selStartOffset: number;
      selEndOffset: number;
    },
  ) => {
    if (disabled) return;
    const ta = taRef.current;
    if (!ta) {
      const res = transform('', value);
      onChange(`${value}${res.text}`);
      return;
    }

    const start = ta.selectionStart ?? value.length;
    const end = ta.selectionEnd ?? value.length;
    const selected = value.slice(start, end);
    const before = value.slice(0, start);
    const { text, selStartOffset, selEndOffset } = transform(selected, before);

    ta.focus();
    let handledByExec = false;
    try {
      ta.setSelectionRange(start, end);
      handledByExec =
        typeof document.execCommand === 'function' &&
        document.execCommand('insertText', false, text);
    } catch {
      handledByExec = false;
    }

    if (!handledByExec) {
      const next = value.slice(0, start) + text + value.slice(end);
      onChange(next);
    }

    window.requestAnimationFrame(() => {
      if (!taRef.current) return;
      taRef.current.focus();
      taRef.current.setSelectionRange(start + selStartOffset, start + selEndOffset);
    });
  };

  const wrapInline = (prefix: string, suffix: string, placeholder: string) => {
    applyEditAtSelection(selected => {
      const content = selected || placeholder;
      const inserted = `${prefix}${content}${suffix}`;
      return {
        text: inserted,
        selStartOffset: prefix.length,
        selEndOffset: prefix.length + content.length,
      };
    });
  };

  const prefixLine = (linePrefix: string, fallback: string) => {
    applyEditAtSelection((selected, before) => {
      const needsNewline = before.length > 0 && !before.endsWith('\n') && selected.length === 0;
      const content = selected || fallback;
      const lead = needsNewline ? `\n${linePrefix}` : linePrefix;
      return {
        text: `${lead}${content}`,
        selStartOffset: lead.length,
        selEndOffset: lead.length + content.length,
      };
    });
  };

  const insertBlockCode = () => {
    applyEditAtSelection((selected, before) => {
      const lead = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
      const body = selected || 'code';
      const open = `${lead}\`\`\`\n`;
      const close = '\n```\n';
      return {
        text: `${open}${body}${close}`,
        selStartOffset: open.length,
        selEndOffset: open.length + body.length,
      };
    });
  };

  const insertSnippet = (snippet: string) => {
    applyEditAtSelection(selected => {
      const text = selected && snippet === '$n$' ? `$${selected}$` : snippet;
      return {
        text,
        selStartOffset: text.length,
        selEndOffset: text.length,
      };
    });
    setMathOpen(false);
  };

  return (
    <div className="ps-md-editor-shell" data-error={error ? 'true' : 'false'}>
      <div className="ps-md-toolbar" role="toolbar" aria-label="Markdown formatting tools">
        <div className="ps-md-tool-group">
          <button
            type="button"
            className="ps-md-tool-btn"
            disabled={disabled}
            title="Bold (**text**)"
            aria-label="Bold"
            onClick={() => wrapInline('**', '**', 'bold text')}
          >
            <Bold size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ps-md-tool-btn"
            disabled={disabled}
            title="Italic (*text*)"
            aria-label="Italic"
            onClick={() => wrapInline('*', '*', 'italic text')}
          >
            <Italic size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ps-md-tool-btn"
            disabled={disabled}
            title="Heading (### Title)"
            aria-label="Heading"
            onClick={() => prefixLine('### ', 'Section heading')}
          >
            <Heading3 size={14} aria-hidden="true" />
          </button>
          <span className="ps-md-tool-sep" aria-hidden="true" />
          <button
            type="button"
            className="ps-md-tool-btn"
            disabled={disabled}
            title="Inline code (`expr`)"
            aria-label="Inline code"
            onClick={() => wrapInline('`', '`', 'expression')}
          >
            <Code size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ps-md-tool-btn"
            disabled={disabled}
            title="Fenced code block"
            aria-label="Code block"
            onClick={insertBlockCode}
          >
            <FileCode size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ps-md-tool-btn"
            disabled={disabled}
            title="Bullet list"
            aria-label="Bullet list"
            onClick={() => prefixLine('- ', 'List item')}
          >
            <List size={14} aria-hidden="true" />
          </button>
          <span className="ps-md-tool-sep" aria-hidden="true" />

          <button
            ref={mathTriggerRef}
            type="button"
            className="ps-md-tool-btn ps-md-tool-math"
            disabled={disabled}
            title="Insert KaTeX math expression or constraints"
            aria-label="Insert math expression"
            aria-haspopup="menu"
            aria-expanded={mathOpen}
            aria-controls={mathOpen ? mathMenuId : undefined}
            onClick={() => setMathOpen(prev => !prev)}
          >
            <Sigma size={14} aria-hidden="true" />
            <span>Math</span>
            <ChevronDown size={12} aria-hidden="true" />
          </button>

          <FloatingPortalPopover
            id={mathMenuId}
            role="menu"
            ariaLabel="Insert mathematical notation"
            open={mathOpen}
            anchorEl={mathTriggerRef.current}
            align="start"
            minWidth={236}
            onClose={() => setMathOpen(false)}
          >
            {MATH_TEMPLATES.map((tpl, idx) => (
              <button
                key={tpl.id}
                ref={el => {
                  mathOptionRefs.current[idx] = el;
                }}
                type="button"
                role="menuitem"
                className="ps-portal-menu-item"
                onClick={() => insertSnippet(tpl.snippet)}
                onKeyDown={event => {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    mathOptionRefs.current[(idx + 1) % MATH_TEMPLATES.length]?.focus();
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    mathOptionRefs.current[
                      (idx - 1 + MATH_TEMPLATES.length) % MATH_TEMPLATES.length
                    ]?.focus();
                  }
                }}
              >
                <span>{tpl.label}</span>
                <span className="ps-md-math-hint">{tpl.hint}</span>
              </button>
            ))}
          </FloatingPortalPopover>
        </div>

        <div className="ps-md-tool-right">
          <button
            type="button"
            className="ps-md-tool-btn ps-md-lines-toggle"
            aria-pressed={showLines}
            title={showLines ? 'Hide line numbers' : 'Show line numbers'}
            onClick={() => setShowLines(prev => !prev)}
          >
            <Hash size={13} aria-hidden="true" />
            <span>Lines</span>
          </button>
          <span className="ps-md-char-count ps-mono-val">
            {value.length.toLocaleString()} / {DESCRIPTION_MAX.toLocaleString()}
          </span>
        </div>
      </div>

      <div className="ps-md-surface">
        {showLines && (
          <div ref={gutterRef} className="ps-md-gutter" aria-hidden="true">
            {lines.map((_, idx) => (
              <div
                key={idx}
                className="ps-md-gutter-line"
                style={{ height: `${lineHeights[idx] ?? 23}px` }}
              >
                {idx + 1}
              </div>
            ))}
          </div>
        )}

        <div className="ps-md-textarea-wrap">
          {showLines && (
            <div ref={mirrorRef} className="ps-md-mirror" aria-hidden="true">
              {lines.map((line, idx) => (
                <div key={idx} className="ps-md-mirror-line">
                  {line || ' '}
                </div>
              ))}
            </div>
          )}

          <textarea
            ref={taRef}
            id="ps-focus-statement-textarea"
            className="ps-md-textarea"
            aria-label="Problem statement Markdown"
            disabled={disabled}
            maxLength={DESCRIPTION_MAX}
            value={value}
            spellCheck={false}
            onScroll={syncScroll}
            onChange={event => onChange(event.target.value)}
            placeholder="Write the problem statement in Markdown. Use $1 \le n \le 10^5$ for inline math or $$...$$ for equations."
          />
        </div>
      </div>

      {error && <small className="ps-field-error">{error}</small>}
    </div>
  );
};

