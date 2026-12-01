import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, RefreshCw, X } from 'lucide-react';
import type { PaginatedData } from '@/types/api';
import type { PracticeLanguage, PracticeVerdict, ProgressView, SubmissionView } from '../../types';
import {
  formatCompactDateTimeUtc7,
  formatCompactTimeUtc7,
  formatLanguageLabel,
  formatVerdictLabel,
  formatVietnamDateTime,
} from '../../utils/practiceFormatters';
import { PracticeEmptyState } from './PracticeEmptyState';
import { FloatingPortalPopover } from './FloatingPortalPopover';
import { SubmissionInspector } from './SubmissionInspector';

type VerdictFilter = 'ALL' | PracticeVerdict;
type LanguageFilter = 'ALL' | PracticeLanguage;
type SubmissionSort = 'newest' | 'oldest';

interface CustomSelectPopoverProps<T extends string> {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (next: T) => void;
}

function CustomSelectPopover<T extends string>({
  label,
  value,
  options,
  onChange,
}: CustomSelectPopoverProps<T>) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      const idx = Math.max(
        0,
        options.findIndex(o => o.value === value),
      );
      optionRefs.current[idx]?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, options, value]);

  const currentLabel = options.find(o => o.value === value)?.label ?? label;

  return (
    <div className="ps-popover-anchor">
      <button
        ref={triggerRef}
        type="button"
        className="ps-btn-secondary ps-sort-trigger"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => setOpen(prev => !prev)}
      >
        <span>{currentLabel}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>

      <FloatingPortalPopover
        id={listboxId}
        role="listbox"
        ariaLabel={label}
        open={open}
        anchorEl={triggerRef.current}
        align="end"
        onClose={() => setOpen(false)}
      >
        {options.map((option, idx) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              ref={el => {
                optionRefs.current[idx] = el;
              }}
              type="button"
              role="option"
              aria-selected={selected}
              className="ps-portal-menu-item"
              onClick={() => {
                onChange(option.value);
                setOpen(false);
                triggerRef.current?.focus();
              }}
              onKeyDown={event => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  optionRefs.current[(idx + 1) % options.length]?.focus();
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  optionRefs.current[(idx - 1 + options.length) % options.length]?.focus();
                }
              }}
            >
              <span>{option.label}</span>
              {selected && <Check size={14} aria-hidden="true" />}
            </button>
          );
        })}
      </FloatingPortalPopover>
    </div>
  );
}

interface SubmissionTableProps {
  submissionsData?: PaginatedData<SubmissionView>;
  isPending: boolean;
  error: unknown;
  onRetry: () => void;
  submissionsPage: number;
  onSubmissionsPageChange: (page: number) => void;
  rosterStudents: ProgressView[];
  allowedLanguages: PracticeLanguage[];
  selectedStudentId: string | null;
  onChangeStudentFilter: (studentId: string | null) => void;
  inspectedSubmissionId: string | null;
  onInspectSubmission: (submissionId: string | null) => void;
}

/**
 * Screen F — Dedicated Submissions Table & Split Contextual Inspector host.
 * Preserves studentId backend filtering and client-refinable Verdict / Language / Sort filters.
 */
export const SubmissionTable: React.FC<SubmissionTableProps> = ({
  submissionsData,
  isPending,
  error,
  onRetry,
  submissionsPage,
  onSubmissionsPageChange,
  rosterStudents,
  allowedLanguages,
  selectedStudentId,
  onChangeStudentFilter,
  inspectedSubmissionId,
  onInspectSubmission,
}) => {
  const [verdictFilter, setVerdictFilter] = useState<VerdictFilter>('ALL');
  const [languageFilter, setLanguageFilter] = useState<LanguageFilter>('ALL');
  const [sortOrder, setSortOrder] = useState<SubmissionSort>('newest');
  const rowTriggerRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const lastOpenedIdRef = useRef<string | null>(null);

  const rawItems = submissionsData?.items ?? [];

  const studentOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of rosterStudents) map.set(s.studentId, s.username);
    for (const sub of rawItems) {
      if (!map.has(sub.studentId)) map.set(sub.studentId, sub.studentUsername);
    }
    return [
      { value: 'ALL', label: 'All students' },
      ...Array.from(map.entries())
        .sort((a, b) => a[1].localeCompare(b[1]))
        .map(([id, name]) => ({ value: id, label: name })),
    ];
  }, [rosterStudents, rawItems]);

  const verdictOptions: Array<{ value: VerdictFilter; label: string }> = [
    { value: 'ALL', label: 'All verdicts' },
    { value: 'ACCEPTED', label: 'Accepted' },
    { value: 'WRONG_ANSWER', label: 'Wrong Answer' },
    { value: 'COMPILATION_ERROR', label: 'Compile Error' },
    { value: 'RUNTIME_ERROR', label: 'Runtime Error' },
    { value: 'TIME_LIMIT_EXCEEDED', label: 'Time Limit' },
    { value: 'MEMORY_LIMIT_EXCEEDED', label: 'Memory Limit' },
  ];

  const languageOptions: Array<{ value: LanguageFilter; label: string }> = [
    { value: 'ALL', label: 'All languages' },
    ...allowedLanguages.map(lang => ({ value: lang, label: formatLanguageLabel(lang) })),
  ];

  const sortOptions: Array<{ value: SubmissionSort; label: string }> = [
    { value: 'newest', label: 'Newest first' },
    { value: 'oldest', label: 'Oldest first' },
  ];

  const filteredItems = useMemo(() => {
    const filtered = rawItems.filter(sub => {
      if (verdictFilter !== 'ALL' && sub.verdict !== verdictFilter) return false;
      if (languageFilter !== 'ALL' && sub.language !== languageFilter) return false;
      return true;
    });
    const sorted = [...filtered];
    sorted.sort((a, b) =>
      sortOrder === 'oldest'
        ? Date.parse(a.submittedAt) - Date.parse(b.submittedAt)
        : Date.parse(b.submittedAt) - Date.parse(a.submittedAt),
    );
    return sorted;
  }, [rawItems, verdictFilter, languageFilter, sortOrder]);

  const inspectedSubmission =
    filteredItems.find(item => item.id === inspectedSubmissionId) ??
    rawItems.find(item => item.id === inspectedSubmissionId) ??
    null;

  const selectedStudentName =
    studentOptions.find(opt => opt.value === selectedStudentId)?.label ?? null;

  const hasActiveLocalFilters = verdictFilter !== 'ALL' || languageFilter !== 'ALL';
  const totalElements = submissionsData?.pagination.totalElements ?? rawItems.length;
  const totalPages = submissionsData?.pagination.totalPages ?? 1;

  const openInspector = (id: string) => {
    lastOpenedIdRef.current = id;
    onInspectSubmission(inspectedSubmissionId === id ? null : id);
  };

  const closeInspector = () => {
    const returnId = lastOpenedIdRef.current ?? inspectedSubmissionId;
    onInspectSubmission(null);
    if (returnId) {
      window.setTimeout(() => {
        rowTriggerRefs.current.get(returnId)?.focus();
      }, 20);
    }
  };

  return (
    <section
      className="ps-submissions-workspace"
      aria-label="Classroom submission history"
    >
      <div className="ps-section-header">
        <div>
          <h2 className="ps-section-title">
            {selectedStudentName ? `Submissions · ${selectedStudentName}` : 'Submissions'}
          </h2>
          <p className="ps-section-subtitle">
            Official judge results ({totalElements} {totalElements === 1 ? 'record' : 'records'})
          </p>
        </div>

        <div className="ps-submission-filters">
          <CustomSelectPopover
            label="Filter by student"
            value={selectedStudentId ?? 'ALL'}
            options={studentOptions}
            onChange={val => onChangeStudentFilter(val === 'ALL' ? null : val)}
          />
          <CustomSelectPopover
            label="Filter by verdict"
            value={verdictFilter}
            options={verdictOptions}
            onChange={setVerdictFilter}
          />
          {languageOptions.length > 2 && (
            <CustomSelectPopover
              label="Filter by language"
              value={languageFilter}
              options={languageOptions}
              onChange={setLanguageFilter}
            />
          )}
          <CustomSelectPopover
            label="Sort submissions"
            value={sortOrder}
            options={sortOptions}
            onChange={setSortOrder}
          />
        </div>
      </div>

      {selectedStudentId && (
        <div className="ps-active-filter-bar">
          <span>
            Showing submissions for <strong>{selectedStudentName || 'selected student'}</strong>
          </span>
          <button
            type="button"
            className="ps-btn-secondary ps-btn-xs"
            onClick={() => onChangeStudentFilter(null)}
          >
            <X size={12} aria-hidden="true" />
            <span>Show all students</span>
          </button>
        </div>
      )}

      {isPending ? (
        <div className="ps-skeleton-list" role="status">
          <div className="ps-skeleton-row" />
          <div className="ps-skeleton-row" />
          <div className="ps-skeleton-row" />
          <span className="sr-only">Loading submissions…</span>
        </div>
      ) : error ? (
        <PracticeEmptyState
          role="alert"
          title="Unable to load submissions"
          description="Judge submission history could not be loaded right now."
          action={
            <button type="button" className="ps-btn-secondary" onClick={onRetry}>
              Retry
            </button>
          }
        />
      ) : rawItems.length === 0 ? (
        <PracticeEmptyState
          compact
          title={selectedStudentId ? 'No submissions from this student' : 'No submissions yet'}
          description={
            selectedStudentId
              ? `${selectedStudentName || 'This student'} has not submitted official code for evaluation yet.`
              : 'Official student submissions will appear here after the first submission.'
          }
          action={
            selectedStudentId ? (
              <button
                type="button"
                className="ps-btn-secondary"
                onClick={() => onChangeStudentFilter(null)}
              >
                Show all students
              </button>
            ) : undefined
          }
        />
      ) : filteredItems.length === 0 && hasActiveLocalFilters ? (
        <PracticeEmptyState
          compact
          title="No submissions match filters"
          description="Try clearing the verdict or language filter to inspect loaded submissions."
          action={
            <button
              type="button"
              className="ps-btn-secondary"
              onClick={() => {
                setVerdictFilter('ALL');
                setLanguageFilter('ALL');
              }}
            >
              Reset filters
            </button>
          }
        />
      ) : (
        <div
          className="ps-submissions-split"
          data-inspector-open={inspectedSubmission ? 'true' : 'false'}
        >
          <div className="ps-submissions-table-pane">
            <div className="ps-table-wrap">
              <table className="ps-data-table ps-submissions-table">
                <thead>
                  <tr>
                    <th scope="col">Student</th>
                    <th scope="col">Verdict</th>
                    <th scope="col" className="ps-col-lang">
                      Language
                    </th>
                    <th scope="col">Cases</th>
                    <th scope="col" className="ps-col-runtime">
                      Runtime
                    </th>
                    <th scope="col" className="ps-col-submitted">
                      Submitted
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map(sub => {
                    const isSelected = inspectedSubmission?.id === sub.id;
                    return (
                      <tr
                        key={sub.id}
                        className="ps-clickable-row"
                        data-selected={isSelected ? 'true' : 'false'}
                        onClick={event => {
                          if ((event.target as HTMLElement).closest('button')) return;
                          openInspector(sub.id);
                        }}
                      >
                        <td>
                          <button
                            ref={el => {
                              rowTriggerRefs.current.set(sub.id, el);
                            }}
                            type="button"
                            className="ps-row-title-btn"
                            aria-expanded={isSelected}
                            onClick={() => openInspector(sub.id)}
                          >
                            {sub.studentUsername}
                          </button>
                        </td>

                        <td>
                          <div className="ps-verdict-cell">
                            <span className="ps-verdict-indicator" data-verdict={sub.verdict}>
                              <span className="ps-verdict-dot" aria-hidden="true" />
                              <span>{formatVerdictLabel(sub.verdict)}</span>
                            </span>
                            {sub.rejudgeStatus === 'PENDING_REJUDGE' && (
                              <span className="ps-rejudge-note">
                                <RefreshCw size={11} aria-hidden="true" />
                                <span>Pending rejudge</span>
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="ps-col-lang">{formatLanguageLabel(sub.language)}</td>

                        <td className="ps-mono-val">
                          {sub.testsPassed}/{sub.totalTests}
                        </td>

                        <td className="ps-col-runtime ps-mono-val">
                          {sub.runtimeMs !== null ? `${sub.runtimeMs} ms` : '—'}
                        </td>

                        <td className="ps-col-submitted">
                          <time dateTime={sub.submittedAt} title={formatVietnamDateTime(sub.submittedAt)}>
                            {inspectedSubmission
                              ? formatCompactTimeUtc7(sub.submittedAt)
                              : formatCompactDateTimeUtc7(sub.submittedAt)}
                          </time>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="ps-pager-bar">
                <span>
                  Page {submissionsPage + 1} of {totalPages}
                </span>
                <div className="ps-pager-actions">
                  <button
                    type="button"
                    className="ps-btn-secondary ps-btn-sm"
                    disabled={submissionsPage === 0}
                    onClick={() => onSubmissionsPageChange(submissionsPage - 1)}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="ps-btn-secondary ps-btn-sm"
                    disabled={submissionsPage + 1 >= totalPages}
                    onClick={() => onSubmissionsPageChange(submissionsPage + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>

          <SubmissionInspector submission={inspectedSubmission} onClose={closeInspector} />
        </div>
      )}
    </section>
  );
};

