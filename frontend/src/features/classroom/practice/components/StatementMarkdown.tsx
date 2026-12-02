import React, { useMemo } from 'react';
import DOMPurify from 'dompurify';
import katex from 'katex';
import { Marked } from 'marked';

export interface StatementHeading {
  id: string;
  text: string;
  level: number;
}

function slugifyHeading(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^a-z0-9\u00c0-\u024f\u1e00-\u1eff\s-]/gi, '')
    .trim()
    .replace(/\s+/g, '-');
  return base || 'section';
}

function stripInlineMarkdown(raw: string): string {
  return raw
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
}

/** Extract ordered ATX markdown headings for compact long-statement outline navigation. */
export function extractStatementHeadings(content?: string | null): StatementHeading[] {
  const text = (content ?? '').trim();
  if (!text) return [];

  const counts = new Map<string, number>();
  const headings: StatementHeading[] = [];
  let inFence = false;

  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = /^(#{1,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!match) continue;
    const label = stripInlineMarkdown(match[2]);
    if (!label) continue;
    const base = slugifyHeading(label);
    const seen = (counts.get(base) ?? 0) + 1;
    counts.set(base, seen);
    headings.push({
      id: seen === 1 ? `stmt-${base}` : `stmt-${base}-${seen}`,
      text: label,
      level: match[1].length,
    });
  }

  return headings;
}

function createStatementMarked(headingIds: string[]) {
  let headingCursor = 0;
  const instance = new Marked({ breaks: true });

  instance.use({
    extensions: [
      {
        name: 'blockMath',
        level: 'block',
        start: source => source.indexOf('$$'),
        tokenizer(source) {
          const match = /^\$\$[ \t]*\n?([\s\S]+?)\n?[ \t]*\$\$(?:\n|$)/.exec(source);
          return match ? { type: 'blockMath', raw: match[0], text: match[1] } : undefined;
        },
        renderer(token) {
          return katex.renderToString(String(token.text ?? ''), {
            displayMode: true,
            throwOnError: false,
            trust: false,
          });
        },
      },
      {
        name: 'inlineMath',
        level: 'inline',
        start: source => source.indexOf('$'),
        tokenizer(source) {
          const match = /^\$(?!\$)((?:\\.|[^$\\\n])+?)\$(?!\$)/.exec(source);
          return match ? { type: 'inlineMath', raw: match[0], text: match[1] } : undefined;
        },
        renderer(token) {
          return katex.renderToString(String(token.text ?? ''), {
            throwOnError: false,
            trust: false,
          });
        },
      },
    ],
    renderer: {
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        const mappedId = depth <= 3 ? headingIds[headingCursor++] : undefined;
        const safeId = mappedId ? ` id="${mappedId}"` : '';
        return `<h${depth}${safeId}>${inner}</h${depth}>\n`;
      },
      table({ header, rows }) {
        const headerHtml = header
          .map(cell => `<th align="${cell.align || 'left'}">${this.parser.parseInline(cell.tokens)}</th>`)
          .join('');
        const bodyHtml = rows
          .map(
            row =>
              `<tr>${row
                .map(cell => `<td align="${cell.align || 'left'}">${this.parser.parseInline(cell.tokens)}</td>`)
                .join('')}</tr>`,
          )
          .join('');
        return `<div class="ps-table-scroll"><table><thead><tr>${headerHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>\n`;
      },
    },
  });

  return instance;
}

interface StatementMarkdownProps {
  content?: string | null;
  emptyPlaceholder?: string;
}

/** Sanitized Markdown + KaTeX problem statement renderer preserving Student math fidelity. */
export const StatementMarkdown: React.FC<StatementMarkdownProps> = ({
  content,
  emptyPlaceholder = 'No problem statement written yet.',
}) => {
  const html = useMemo(() => {
    const text = (content ?? '').trim();
    if (!text) return '';
    try {
      const headings = extractStatementHeadings(text);
      const parser = createStatementMarked(headings.map(h => h.id));
      const rendered = parser.parse(text, { async: false }) as string;
      return DOMPurify.sanitize(rendered, { ADD_ATTR: ['id'] });
    } catch {
      return null;
    }
  }, [content]);

  if (!(content ?? '').trim()) {
    return <p className="ps-muted-empty">{emptyPlaceholder}</p>;
  }

  if (html === null) {
    return <div className="ps-markdown-fallback">{content}</div>;
  }

  return <div className="ps-markdown" dangerouslySetInnerHTML={{ __html: html }} />;
};
