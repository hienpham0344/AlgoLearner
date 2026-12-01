import React, { useContext, useEffect, useId, useRef, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { RefreshCw, X } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { classroomKeys, type ClassroomRecord } from '@/features/classroom/api/classroomApi';
import { classifyTeacherPracticeError, teacherPracticeApi } from '../../api/teacherPracticeApi';
import { teacherPracticeKeys } from '../../api/teacherPracticeKeys';
import type { SubmissionView } from '../../types';
import {
  formatCompactDateTimeUtc7,
  formatLanguageLabel,
  formatVerdictLabel,
} from '../../utils/practiceFormatters';
import { SourceCodeViewer } from '../SourceCodeViewer';

export interface SubmissionInspectorProps {
  submission: SubmissionView | null;
  onClose: () => void;
  classroomId?: string;
  practiceId?: string;
  classroomArchived?: boolean;
  onRejudge?: (submissionId: string) => Promise<SubmissionView | void>;
}

/**
 * Section 11 — Contextual Submission Inspector
 * Slides smoothly from the right alongside the submission table on desktop (480-560px),
 * supports Expand mode for inspecting long files, adapts to full-screen on <1024px,
 * handles Escape cleanly, and returns focus to the triggering submission row.
 */
export const SubmissionInspector: React.FC<SubmissionInspectorProps> = ({
  submission,
  onClose,
  classroomId,
  practiceId,
  classroomArchived,
  onRejudge,
}) => {
  const queryClient = useContext(QueryClientContext);
  const routeParams = useParams<{ id?: string; practiceId?: string }>();
  const [expanded, setExpanded] = useState(false);
  const [isRejudging, setIsRejudging] = useState(false);
  const [rejudgeError, setRejudgeError] = useState<string | null>(null);
  const [rejudgeNotice, setRejudgeNotice] = useState<string | null>(null);
  const [rejudgedSubmission, setRejudgedSubmission] = useState<SubmissionView | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    setExpanded(false);
    setIsRejudging(false);
    setRejudgeError(null);
    setRejudgeNotice(null);
    setRejudgedSubmission(null);
    if (!submission) return;

    const timer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 30);

    return () => window.clearTimeout(timer);
  }, [submission?.id]);

  useEffect(() => {
    if (!submission) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (expanded) {
          setExpanded(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [submission, expanded, onClose]);

  if (!submission) return null;

  const activeSubmission =
    rejudgedSubmission && rejudgedSubmission.id === submission.id
      ? rejudgedSubmission
      : submission;

  const resolvedClassroomId = classroomId ?? routeParams.id ?? '';
  const resolvedPracticeId = practiceId ?? routeParams.practiceId ?? activeSubmission.practiceId ?? '';
  const cachedClassroom =
    resolvedClassroomId && queryClient
      ? queryClient.getQueryData<ClassroomRecord>(classroomKeys.detail(resolvedClassroomId))
      : undefined;
  const isArchived = classroomArchived ?? cachedClassroom?.status === 'ARCHIVED';
  const canRejudge = !isArchived && (Boolean(onRejudge) || Boolean(resolvedClassroomId && resolvedPracticeId));

  const handleRejudge = async () => {
    if (isRejudging || !canRejudge) return;
    setIsRejudging(true);
    setRejudgeError(null);
    setRejudgeNotice(null);
    try {
      const updated = onRejudge
        ? await onRejudge(activeSubmission.id)
        : await teacherPracticeApi.rejudgeSubmission(
            resolvedClassroomId,
            resolvedPracticeId,
            activeSubmission.id,
          );
      if (updated) {
        setRejudgedSubmission(updated);
      }
      setRejudgeNotice('Submission rejudged against current testcases.');
      if (queryClient && resolvedClassroomId && resolvedPracticeId) {
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: [...teacherPracticeKeys.all, 'submissions', resolvedClassroomId, resolvedPracticeId],
          }),
          queryClient.invalidateQueries({
            queryKey: [...teacherPracticeKeys.all, 'progress', resolvedClassroomId, resolvedPracticeId],
          }),
          queryClient.invalidateQueries({
            queryKey: teacherPracticeKeys.submissionDetail(
              resolvedClassroomId,
              resolvedPracticeId,
              activeSubmission.id,
            ),
          }),
        ]);
      }
    } catch (error: unknown) {
      setRejudgeError(classifyTeacherPracticeError(error).message);
    } finally {
      setIsRejudging(false);
    }
  };

  return (
    <>
      {expanded && (
        <div
          className="ps-inspector-backdrop"
          aria-hidden="true"
          onClick={() => setExpanded(false)}
        />
      )}

      <aside
        className="ps-submission-inspector"
        data-expanded={expanded ? 'true' : 'false'}
        role="dialog"
        aria-modal={expanded ? 'true' : undefined}
        aria-labelledby={titleId}
      >
        <div className="ps-inspector-top">
          <div className="ps-inspector-heading-row">
            <span className="ps-inspector-kicker">Submission details</span>
            <button
              ref={closeBtnRef}
              type="button"
              className="ps-icon-btn"
              aria-label="Close submission inspector"
              onClick={onClose}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="ps-inspector-identity">
            <h3 id={titleId} className="ps-inspector-student">
              {activeSubmission.studentUsername}
            </h3>

            <div className="ps-inspector-verdict-row">
              <span className="ps-verdict-indicator" data-verdict={activeSubmission.verdict}>
                <span className="ps-verdict-dot" aria-hidden="true" />
                <span>{formatVerdictLabel(activeSubmission.verdict)}</span>
              </span>

              {activeSubmission.rejudgeStatus === 'PENDING_REJUDGE' && (
                <span className="ps-rejudge-note">
                  <RefreshCw size={11} aria-hidden="true" />
                  <span>Pending rejudge</span>
                </span>
              )}

              {canRejudge && (
                <button
                  type="button"
                  className="ps-btn-secondary ps-btn-sm ml-auto"
                  disabled={isRejudging}
                  aria-busy={isRejudging}
                  onClick={() => void handleRejudge()}
                >
                  <RefreshCw
                    size={13}
                    className={isRejudging ? 'animate-spin' : undefined}
                    aria-hidden="true"
                  />
                  <span>{isRejudging ? 'Rejudging…' : 'Rejudge submission'}</span>
                </button>
              )}
            </div>

            {rejudgeNotice && (
              <p role="status" className="mt-2 text-xs font-medium text-emerald-800">
                {rejudgeNotice}
              </p>
            )}

            {rejudgeError && (
              <p role="alert" className="mt-2 text-xs font-medium text-rose-700">
                {rejudgeError}
              </p>
            )}

            <p className="ps-inspector-meta">
              {formatLanguageLabel(activeSubmission.language)} · Testcases v{activeSubmission.testcaseVersion} ·{' '}
              <time dateTime={activeSubmission.submittedAt}>
                {formatCompactDateTimeUtc7(activeSubmission.submittedAt)}
              </time>
            </p>
          </div>

          {/* Compact horizontal execution metrics strip (not card grid) */}
          <dl className="ps-inspector-metrics">
            <div>
              <dt>Cases</dt>
              <dd className="ps-mono-val">
                {activeSubmission.testsPassed}/{activeSubmission.totalTests}
              </dd>
            </div>
            <div>
              <dt>Runtime</dt>
              <dd className="ps-mono-val">
                {activeSubmission.runtimeMs !== null ? `${activeSubmission.runtimeMs} ms` : '—'}
              </dd>
            </div>
            <div>
              <dt>Memory</dt>
              <dd className="ps-mono-val">
                {activeSubmission.memoryKb !== null
                  ? `${activeSubmission.memoryKb.toLocaleString()} KB`
                  : '—'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="ps-inspector-code-wrap" role="region" aria-label="Submitted source code">
          <SourceCodeViewer
            code={activeSubmission.code}
            language={activeSubmission.language}
            height={expanded ? 'calc(100vh - 280px)' : 420}
            expanded={expanded}
            onToggleExpand={() => setExpanded(prev => !prev)}
          />
        </div>
      </aside>
    </>
  );
};

