import React, { useMemo, useState } from 'react';
import { Check, Copy, Plus } from 'lucide-react';
import { ConfirmationModal } from '@/features/classroom/components/ConfirmationModal';
import type { PracticeProblemType, TeacherTestcase, TestcaseInput } from '../../types';
import { formatProblemTypeLabel } from '../../utils/practiceFormatters';
import { TESTCASE_IO_MAX, validateTestcaseInput } from '../../utils/practiceValidation';
import { ActionMenu, type ActionMenuItem } from './ActionMenu';
import { PracticeEmptyState } from './PracticeEmptyState';

type VisibilityFilter = 'ALL' | 'VISIBLE' | 'HIDDEN';

interface EditorDraft {
  mode: 'create' | 'edit';
  editingId?: string;
  label: string;
  input: string;
  expectedOutput: string;
  sample: boolean;
}

interface TestcaseWorkspaceProps {
  testcaseVersion: number;
  problemType: PracticeProblemType;
  testcases: TeacherTestcase[];
  hasExistingSubmissions: boolean;
  editable: boolean;
  isBusy: boolean;
  errorMessage: string | null;
  onAdd: (input: TestcaseInput, rejudge: boolean) => Promise<void>;
  onUpdate: (testcaseId: string, input: TestcaseInput, rejudge: boolean) => Promise<void>;
  onDelete: (testcaseId: string, rejudge: boolean) => Promise<void>;
}

function summarizeSnippet(value: string): string {
  const single = value.replace(/\s+/g, ' ').trim();
  if (!single) return '(empty)';
  return single.length > 56 ? `${single.slice(0, 56)}…` : single;
}

/**
 * Screen D — Technical Testcase Management Workspace
 * Compact data table with visibility filter tabs, expandable I/O detail inspection,
 * generous editing surface, and preserved vN snapshot + ?rejudge=true workflow.
 */
export const TestcaseWorkspace: React.FC<TestcaseWorkspaceProps> = ({
  testcaseVersion,
  problemType,
  testcases,
  hasExistingSubmissions,
  editable,
  isBusy,
  errorMessage,
  onAdd,
  onUpdate,
  onDelete,
}) => {
  const [filter, setFilter] = useState<VisibilityFilter>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditorDraft | null>(null);
  const [rejudgeOlder, setRejudgeOlder] = useState(false);
  const [confirmDeleteTc, setConfirmDeleteTc] = useState<{ id: string; label: string } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ input?: string; expectedOutput?: string }>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const sampleCases = useMemo(() => testcases.filter(tc => tc.sample), [testcases]);
  const hiddenCases = useMemo(() => testcases.filter(tc => !tc.sample), [testcases]);

  const indexedRows = useMemo(() => {
    let visibleIdx = 0;
    let hiddenIdx = 0;
    return testcases.map(tc => {
      const label = tc.sample
        ? `Sample ${++visibleIdx}`
        : `Hidden ${++hiddenIdx}`;
      return { tc, label };
    });
  }, [testcases]);

  const filteredRows = useMemo(() => {
    if (filter === 'VISIBLE') return indexedRows.filter(r => r.tc.sample);
    if (filter === 'HIDDEN') return indexedRows.filter(r => !r.tc.sample);
    return indexedRows;
  }, [indexedRows, filter]);

  const activeExpandedId =
    selectedId && filteredRows.some(r => r.tc.id === selectedId)
      ? selectedId
      : (filteredRows[0]?.tc.id ?? null);

  const expandedRow = filteredRows.find(r => r.tc.id === activeExpandedId) ?? null;

  const openCreate = () => {
    setFieldErrors({});
    setDraft({
      mode: 'create',
      label: filter === 'HIDDEN' ? 'New hidden testcase' : 'New testcase',
      input: '',
      expectedOutput: '',
      sample: filter !== 'HIDDEN',
    });
  };

  const openEdit = (tc: TeacherTestcase, label: string) => {
    setFieldErrors({});
    setDraft({
      mode: 'edit',
      editingId: tc.id,
      label: `Edit ${label}`,
      input: tc.input,
      expectedOutput: tc.expectedOutput,
      sample: tc.sample,
    });
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft) return;

    const payload: TestcaseInput = {
      input: draft.input,
      expectedOutput: draft.expectedOutput,
      sample: draft.sample,
    };
    const errs = validateTestcaseInput(payload);
    if (errs.input || errs.expectedOutput) {
      setFieldErrors(errs);
      return;
    }

    setFieldErrors({});
    try {
      const shouldRejudge = hasExistingSubmissions && rejudgeOlder;
      if (draft.mode === 'create') {
        await onAdd(payload, shouldRejudge);
      } else if (draft.editingId) {
        await onUpdate(draft.editingId, payload, shouldRejudge);
      }
      setDraft(null);
      setRejudgeOlder(false);
    } catch {
      // Action error displayed via errorMessage prop
    }
  };

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="ps-tc-workspace">
      <div className="ps-section-header">
        <div>
          <h2 className="ps-section-title">Testcases</h2>
          <p className="ps-section-subtitle">
            Version {testcaseVersion} · {testcases.length} {testcases.length === 1 ? 'testcase' : 'testcases'} ({sampleCases.length} visible, {hiddenCases.length} hidden)
          </p>
        </div>

        {editable && (
          <button
            type="button"
            className="ps-btn-primary"
            disabled={isBusy}
            onClick={openCreate}
          >
            <Plus size={15} aria-hidden="true" />
            <span>Add testcase</span>
          </button>
        )}
      </div>

      {hasExistingSubmissions && editable && (
        <div className="ps-version-notice" role="note">
          <div className="ps-version-notice-copy">
            <strong>Versioned Testcases (v{testcaseVersion})</strong>
            <p>
              Submissions already exist on this version. Saving changes snapshots a new testcase version so past student records stay accurate unless you mark older submissions for rejudge.
            </p>
          </div>
          <label className="ps-check-label">
            <input
              type="checkbox"
              checked={rejudgeOlder}
              onChange={event => setRejudgeOlder(event.target.checked)}
            />
            <span>Flag older submissions as Pending Rejudge</span>
          </label>
        </div>
      )}

      {errorMessage && (
        <div role="alert" className="ps-inline-alert">
          {errorMessage}
        </div>
      )}

      {draft && (
        <form className="ps-tc-composer" onSubmit={event => void handleSave(event)}>
          <div className="ps-tc-composer-head">
            <h3>{draft.label}</h3>
            <div className="ps-visibility-group" role="group" aria-label="Testcase visibility">
              <button
                type="button"
                className="ps-choice-btn"
                aria-pressed={draft.sample}
                onClick={() => setDraft(prev => (prev ? { ...prev, sample: true } : prev))}
              >
                Visible (Sample)
              </button>
              <button
                type="button"
                className="ps-choice-btn"
                aria-pressed={!draft.sample}
                onClick={() => setDraft(prev => (prev ? { ...prev, sample: false } : prev))}
              >
                Hidden (Judge only)
              </button>
            </div>
          </div>

          <div className="ps-tc-composer-grid">
            <label className="ps-field">
              <span>Standard Input / Arguments</span>
              <textarea
                rows={8}
                maxLength={TESTCASE_IO_MAX}
                value={draft.input}
                onChange={event =>
                  setDraft(prev => (prev ? { ...prev, input: event.target.value } : prev))
                }
                placeholder="Enter exact input payload…"
                className="ps-mono-textarea"
              />
              {fieldErrors.input && <small className="ps-field-error">{fieldErrors.input}</small>}
            </label>

            <label className="ps-field">
              <span>Expected Output</span>
              <textarea
                rows={8}
                maxLength={TESTCASE_IO_MAX}
                value={draft.expectedOutput}
                onChange={event =>
                  setDraft(prev => (prev ? { ...prev, expectedOutput: event.target.value } : prev))
                }
                placeholder="Enter exact expected stdout / return value…"
                className="ps-mono-textarea"
              />
              {fieldErrors.expectedOutput && (
                <small className="ps-field-error">{fieldErrors.expectedOutput}</small>
              )}
            </label>
          </div>

          <div className="ps-tc-composer-foot">
            <button
              type="button"
              className="ps-btn-secondary"
              disabled={isBusy}
              onClick={() => setDraft(null)}
            >
              Cancel
            </button>
            <button type="submit" className="ps-btn-primary" disabled={isBusy}>
              {isBusy
                ? 'Saving…'
                : draft.mode === 'create'
                  ? 'Add testcase'
                  : 'Save changes'}
            </button>
          </div>
        </form>
      )}

      <div className="ps-tab-strip ps-tc-filter-strip" role="tablist" aria-label="Filter testcases by visibility">
        {(
          [
            { key: 'ALL', label: 'All cases', count: testcases.length },
            { key: 'VISIBLE', label: 'Visible', count: sampleCases.length },
            { key: 'HIDDEN', label: 'Hidden', count: hiddenCases.length },
          ] as const
        ).map(tab => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={filter === tab.key}
            className="ps-tab-item"
            data-active={filter === tab.key ? 'true' : 'false'}
            onClick={() => setFilter(tab.key)}
          >
            <span>{tab.label}</span>
            <span className="ps-tab-count">{tab.count}</span>
          </button>
        ))}
      </div>

      {filteredRows.length === 0 ? (
        <PracticeEmptyState
          compact
          title={testcases.length === 0 ? 'No testcases configured' : 'No testcases in this filter'}
          description={
            testcases.length === 0
              ? 'Publish readiness requires at least one visible sample case and one hidden judge case.'
              : 'Switch visibility tabs or add a new testcase.'
          }
          action={
            editable ? (
              <button type="button" className="ps-btn-secondary" onClick={openCreate}>
                <Plus size={14} aria-hidden="true" />
                <span>Add testcase</span>
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="ps-table-wrap">
            <table className="ps-data-table ps-tc-table">
              <thead>
                <tr>
                  <th scope="col">Testcase</th>
                  <th scope="col">Visibility</th>
                  <th scope="col">Type</th>
                  <th scope="col" className="ps-col-preview">
                    Preview
                  </th>
                  <th scope="col" className="ps-col-actions">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map(({ tc, label }) => {
                  const isSelected = activeExpandedId === tc.id;
                  const menuItems: ActionMenuItem[] = [
                    {
                      id: 'inspect',
                      label: isSelected ? 'Inspecting below' : 'Inspect payload',
                      onSelect: () => setSelectedId(tc.id),
                    },
                  ];
                  if (editable) {
                    menuItems.push(
                      {
                        id: 'edit',
                        label: 'Edit testcase',
                        onSelect: () => openEdit(tc, label),
                      },
                      {
                        id: 'delete',
                        label: 'Delete testcase',
                        tone: 'danger',
                        onSelect: () => {
                          setDeleteError(null);
                          setConfirmDeleteTc({ id: tc.id, label });
                        },
                      },
                    );
                  }

                  return (
                    <tr
                      key={tc.id}
                      className="ps-clickable-row"
                      data-selected={isSelected ? 'true' : 'false'}
                      onClick={event => {
                        if ((event.target as HTMLElement).closest('button, a')) return;
                        setSelectedId(tc.id);
                      }}
                    >
                      <td>
                        <button
                          type="button"
                          className="ps-row-title-btn"
                          aria-expanded={isSelected}
                          onClick={() => setSelectedId(tc.id)}
                        >
                          {label}
                        </button>
                      </td>
                      <td>
                        <span className="ps-visibility-text" data-visible={tc.sample ? 'true' : 'false'}>
                          {tc.sample ? 'Visible' : 'Hidden'}
                        </span>
                      </td>
                      <td className="ps-muted-cell">{formatProblemTypeLabel(problemType)}</td>
                      <td className="ps-col-preview">
                        <span className="ps-mono-snippet">{summarizeSnippet(tc.input)}</span>
                      </td>
                      <td className="ps-col-actions">
                        <ActionMenu
                          items={menuItems}
                          triggerLabel={`Actions for ${label}`}
                          disabled={isBusy}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {expandedRow && (
            <section className="ps-tc-detail-panel" aria-label={`${expandedRow.label} payload`}>
              <div className="ps-tc-detail-head">
                <div className="ps-tc-detail-meta">
                  <h3>{expandedRow.label}</h3>
                  <span>
                    {expandedRow.tc.sample ? 'Visible sample case' : 'Hidden judge case'} · Order #{expandedRow.tc.orderIndex}
                  </span>
                </div>

                {editable && (
                  <button
                    type="button"
                    className="ps-btn-secondary ps-btn-sm"
                    disabled={isBusy}
                    onClick={() => openEdit(expandedRow.tc, expandedRow.label)}
                  >
                    Edit testcase
                  </button>
                )}
              </div>

              <div className="ps-example-pair ps-tc-detail-io">
                <div className="ps-io-column">
                  <div className="ps-io-head">
                    <span>Input</span>
                    <button
                      type="button"
                      className="ps-inline-copy"
                      onClick={() => void copyText('tc-in', expandedRow.tc.input)}
                    >
                      {copiedKey === 'tc-in' ? (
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
                  </div>
                  <pre className="ps-io-pre">{expandedRow.tc.input || '(empty)'}</pre>
                </div>

                <div className="ps-io-column">
                  <div className="ps-io-head">
                    <span>Expected output</span>
                    <button
                      type="button"
                      className="ps-inline-copy"
                      onClick={() => void copyText('tc-out', expandedRow.tc.expectedOutput)}
                    >
                      {copiedKey === 'tc-out' ? (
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
                  </div>
                  <pre className="ps-io-pre">{expandedRow.tc.expectedOutput || '(empty)'}</pre>
                </div>
              </div>
            </section>
          )}
        </>
      )}

      <ConfirmationModal
        isOpen={confirmDeleteTc !== null}
        title={confirmDeleteTc ? `Delete ${confirmDeleteTc.label}?` : 'Delete testcase?'}
        description={
          hasExistingSubmissions && rejudgeOlder
            ? 'This removes the testcase from a newly snapshotted version and marks older submissions for rejudge.'
            : 'This removes the testcase from the active version. If submissions already exist, a new version will be snapshotted.'
        }
        confirmLabel="Delete testcase"
        variant="danger"
        isConfirming={isBusy}
        errorMessage={deleteError}
        onCancel={() => {
          setConfirmDeleteTc(null);
          setDeleteError(null);
        }}
        onConfirm={async () => {
          if (!confirmDeleteTc) return;
          try {
            await onDelete(confirmDeleteTc.id, hasExistingSubmissions && rejudgeOlder);
            setConfirmDeleteTc(null);
            setDeleteError(null);
          } catch (err) {
            setDeleteError(err instanceof Error ? err.message : 'Unable to delete testcase.');
          }
        }}
      />
    </div>
  );
};

