import { useMemo, useState } from 'react';
import { Check, Code2, Copy, ExternalLink, HelpCircle, ImageOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { Badge } from './CourseBadge';
import type { CourseBlock, QuizOutline } from '../types';
import { isSafeHttpsUrl } from '../utils/courseFormatters';

interface LessonBlockRendererProps {
  block: CourseBlock;
  courseId: string;
  quizzes?: QuizOutline[];
  isPreviewOnly?: boolean;
}

export function LessonBlockRenderer({ block, courseId, quizzes = [], isPreviewOnly = false }: LessonBlockRendererProps) {
  const [copied, setCopied] = useState(false);
  const [imgError, setImgError] = useState(false);

  const sanitizedHtml = useMemo(() => {
    if (block.type !== 'TEXT' || !block.text) return '';
    const rawHtml = marked.parse(block.text, { async: false }) as string;
    return DOMPurify.sanitize(rawHtml, { USE_PROFILES: { html: true } });
  }, [block.type, block.text]);

  if (block.type === 'TEXT') {
    return (
      <div
        className="prose prose-slate max-w-none dark:prose-invert prose-headings:scroll-mt-20 prose-a:text-blue-600 dark:prose-a:text-blue-400"
        dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
      />
    );
  }

  if (block.type === 'CODE') {
    const codeText = block.code ?? '';
    const handleCopy = async () => {
      try {
        await navigator.clipboard.writeText(codeText);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } catch {
        // Clipboard API may be unavailable in restricted contexts
      }
    };

    return (
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-950 text-slate-100 dark:border-slate-800">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2 text-xs text-slate-400">
          <span className="font-mono uppercase">{block.language || 'code'}</span>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-slate-300 hover:bg-slate-800 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            aria-label="Copy code snippet"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
        <pre tabIndex={0} className="overflow-x-auto p-4 text-sm leading-relaxed font-mono">
          <code>{codeText}</code>
        </pre>
      </div>
    );
  }

  if (block.type === 'IMAGE') {
    const safeUrl = isSafeHttpsUrl(block.imageUrl);
    if (!safeUrl || imgError) {
      return (
        <div className="flex items-center gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
          <ImageOff className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{block.alt || 'Image unavailable or invalid HTTPS URL.'}</span>
        </div>
      );
    }
    return (
      <figure className="space-y-2">
        <img
          src={block.imageUrl!}
          alt={block.alt || 'Lesson illustration'}
          onError={() => setImgError(true)}
          className="max-h-[480px] w-auto max-w-full rounded-lg border border-slate-200 object-contain dark:border-slate-800"
          loading="lazy"
        />
        {block.alt && (
          <figcaption className="text-xs text-slate-600 dark:text-slate-300">{block.alt}</figcaption>
        )}
      </figure>
    );
  }

  if (block.type === 'QUIZ') {
    const linkedQuiz = quizzes.find((q) => q.id === block.quizId);
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-blue-200 bg-blue-50/60 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-blue-900/60 dark:bg-blue-950/30">
        <div className="flex items-start gap-3">
          <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {linkedQuiz?.title ?? 'Course Quiz'}
              </span>
              {linkedQuiz && (
                <Badge variant={linkedQuiz.mandatory ? 'warning' : 'default'}>
                  {linkedQuiz.mandatory ? 'Mandatory' : 'Optional'}
                </Badge>
              )}
              {linkedQuiz?.completed && <Badge variant="success">Completed</Badge>}
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {linkedQuiz
                ? `${linkedQuiz.questionCount} questions · ${
                    linkedQuiz.completionRule === 'PASSING_SCORE'
                      ? `Passing score: ${linkedQuiz.passingScore ?? 0}%`
                      : 'Complete by submitting'
                  }`
                : 'Complete this quiz to test your understanding.'}
            </p>
          </div>
        </div>
        {block.quizId && !isPreviewOnly ? (
          <Link
            to={`/student/courses/${courseId}/quizzes/${block.quizId}`}
            className="inline-flex shrink-0 items-center justify-center rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            Open quiz
          </Link>
        ) : (
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Enroll to take quiz
          </span>
        )}
      </div>
    );
  }

  if (block.type === 'PRACTICE_LINK') {
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex items-start gap-3">
          <Code2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-slate-900 dark:text-slate-100">
                Recommended Coding Practice
              </span>
              <Badge variant="default">Optional</Badge>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Practice this concept in the Public Coding Studio. Optional — does not block course completion.
            </p>
          </div>
        </div>
        {block.problemId && (
          <Link
            to={`/practice/problems/${block.problemId}`}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <span>Open problem</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>
    );
  }

  return null;
}
