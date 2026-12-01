import React, { useMemo, useState } from 'react';
import { PanelRightClose, Plus, Trash2 } from 'lucide-react';
import { ConfirmationModal } from '@/features/classroom/components/ConfirmationModal';
import type { PracticeProblemType, TeacherTestcase, TestcaseInput } from '../../types';
import { formatProblemTypeLabel } from '../../utils/practiceFormatters';
import { TESTCASE_IO_MAX, validateTestcaseInput } from '../../utils/practiceValidation';

interface FocusTestcasesSectionProps {
  isEditing: boolean;
  isArchivedLocked: boolean;
  problemType: PracticeProblemType;
  previewOpen: boolean;
  onCollapsePreview: () => void;
  /** Create mode state */
  initialTestcases: TestcaseInput[];
  initialError?: string;
  onChangeInitialTestcases: (next: TestcaseInput[]) => void;
  /** Edit mode state & server mutations */
  testcaseVersion: number;
  serverTestcases: TeacherTestcase[];
  hasExistingSubmissions: boolean;
  isBusyServer: boolean;
  serverError: string | null;
  onAddServerTestcase: (input: TestcaseInput, rejudge: boolean) => Promise<void>;
  onUpdateServerTestcase: (testcaseId: string, input: TestcaseInput, rejudge: boolean) => Promise<void>;
  onDeleteServerTestcase: (testcaseId: string, rejudge: boolean) => Promise<void>;
}

function previewLine(val: string): string {
  const flat = val.replace(/\s+/g, ' ').trim();
  if (!flat) return '(empty)';
  return flat.length > 36 ? `${flat.slice(0, 36)}…` : flat;
}

/**
 * Section 9 — Master-Detail Test Cases Workspace.
 * Preserves whitespace-exact multiline inputs/outputs, keeps hidden judge cases out of student
 * preview, adapts to Create (local array) and Edit (vN server persistence + ?rejudge=true),
 * and lets teachers collapse Student preview for maximum I/O editing width.
 */
export const FocusTestcasesSection: React.FC<FocusTestcasesSectionProps> = ({
  isEditing,
  isArchivedLocked,
  problemType,
  previewOpen,
  onCollapsePreview,
  initialTestcases,
  initialError,
  onChangeInitialTestcases,
  testcaseVersion,
  serverTestcases,
  hasExistingSubmissions,
  isBusyServer,
  serverError,
  onAddServerTestcase,
  onUpdateServerTestcase,
  onDeleteServerTestcase,
}) => {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [selectedServerId, setSelectedServerId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    mode: 'create' | 'edit';
    id?: string;
    input: string;
    expectedOutput: string;
    sample: boolean;
  } | null>(null);
  const [rejudgeOlder, setRejudgeOlder] = useState(false);
  const [draftErrors, setDraftErrors] = useState<{ input?: string; expectedOutput?: string }>({});
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const createEntries = useMemo(() => {
    let sCount = 0;
    let hCount = 0;
    return initialTestcases.map((tc, idx) => ({
      key: String(idx),
      idx,
      tc,
      label: tc.sample ? `Sample ${++sCount}` : `Hidden ${++hCount}`,
    }));
  }, [initialTestcases]);

  const serverEntries = useMemo(() => {
    let sCount = 0;
    let hCount = 0;
    return serverTestcases.map((tc, idx) => ({
      key: tc.id,
      idx,
      id: tc.id,
      tc,
      label: tc.sample ? `Sample ${++sCount}` : `Hidden ${++hCount}`,
    }));
  }, [serverTestcases]);

  const activeList = isEditing ? serverEntries : createEntries;
  const sampleCount = activeList.filter(x => x.tc.sample).length;
  const hiddenCount = activeList.filter(x => !x.tc.sample).length;

  const currentCreateIndex =
    selectedIndex >= 0 && selectedIndex < createEntries.length ? selectedIndex : 0;
  const selectedCreateEntry = !isEditing ? (createEntries[currentCreateIndex] ?? null) : null;

  const currentServerEntry = useMemo(() => {
    if (!isEditing) return null;
    if (selectedServerId) {
      const match = serverEntries.find(x => x.id === selectedServerId);
      if (match) return match;
    }
    return serverEntries[0] ?? null;
  }, [isEditing, serverEntries, selectedServerId]);

  const handleAddCreateCase = (sample: boolean) => {
    if (isArchivedLocked) return;
    const nextIdx = initialTestcases.length;
    onChangeInitialTestcases([
      ...initialTestcases,
      { input: '', expectedOutput: '', sample, orderIndex: nextIdx },
    ]);
    setSelectedIndex(nextIdx);
  };

  const handleStartServerCreate = (sample: boolean) => {
    if (isArchivedLocked) return;
    setDraftErrors({});
    setEditDraft({
      mode: 'create',
      input: '',
      expectedOutput: '',
      sample,
    });
  };

  const handleStartServerEdit = () => {
    if (!currentServerEntry || isArchivedLocked) return;
    setDraftErrors({});
    setEditDraft({
      mode: 'edit',
      id: currentServerEntry.id,
      input: currentServerEntry.tc.input,
      expectedOutput: currentServerEntry.tc.expectedOutput,
      sample: currentServerEntry.tc.sample,
    });
  };

  const handleSaveServerDraft = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editDraft) return;
    const payload: TestcaseInput = {
      input: editDraft.input,
      expectedOutput: editDraft.expectedOutput,
      sample: editDraft.sample,
    };
    const errs = validateTestcaseInput(payload);
    if (errs.input || errs.expectedOutput) {
      setDraftErrors(errs);
      return;
    }
    setDraftErrors({});
    const shouldRejudge = hasExistingSubmissions && rejudgeOlder;
    try {
      if (editDraft.mode === 'create') {
        await onAddServerTestcase(payload, shouldRejudge);
      } else if (editDraft.id) {
        await onUpdateServerTestcase(editDraft.id, payload, shouldRejudge);
      }
      setEditDraft(null);
      setRejudgeOlder(false);
    } catch {
      // Handled via serverError
    }
  };

  return (
    <div id="ps-focus-testcases-panel" className="ps-focus-tc-root">
      <div className="ps-focus-section-top">
        <div>
          <h2 className="ps-focus-section-title">Test cases</h2>
          <p className="ps-focus-section-subtitle">
            {isEditing ? `Version v${testcaseVersion} · ` : ''}
            {activeList.length} total · {sampleCount} public {sampleCount === 1 ? 'sample' : 'samples'} · {hiddenCount} hidden judge
          </p>
        </div>

        <div className="ps-focus-tc-toolbar">
          {previewOpen && (
            <button
              type="button"
              className="ps-btn-secondary ps-btn-sm"
              onClick={onCollapsePreview}
              title="Collapse live student preview for wider I/O editors"
            >
              <PanelRightClose size={13} aria-hidden="true" />
              <span>Expand width</span>
            </button>
          )}
          {!isArchivedLocked && (
            <>
              <button
                type="button"
                className="ps-btn-secondary ps-btn-sm"
                disabled={isBusyServer}
                onClick={() => (isEditing ? handleStartServerCreate(true) : handleAddCreateCase(true))}
              >
                <Plus size={13} aria-hidden="true" />
                <span>Add sample</span>
              </button>
              <button
                type="button"
                className="ps-btn-secondary ps-btn-sm"
                disabled={isBusyServer}
                onClick={() => (isEditing ? handleStartServerCreate(false) : handleAddCreateCase(false))}
              >
                <Plus size={13} aria-hidden="true" />
                <span>Add hidden</span>
              </button>
            </>
          )}
        </div>
      </div>

      {isEditing && hasExistingSubmissions && !isArchivedLocked && (
        <div className="ps-version-notice" role="note">
          <div className="ps-version-notice-copy">
            <strong>Versioned Testcases (v{testcaseVersion})</strong>
            <p>
              Submissions exist on this version. Changes snapshot a new testcase version unless older submissions are flagged for rejudge.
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

      {initialError && <small className="ps-field-error">{initialError}</small>}
      {serverError && (
        <div role="alert" className="ps-inline-alert">
          {serverError}
        </div>
      )}

      {isEditing && editDraft && (
        <form className="ps-tc-composer" onSubmit={event => void handleSaveServerDraft(event)}>
          <div className="ps-tc-composer-head">
            <h3>{editDraft.mode === 'create' ? 'New testcase' : 'Edit selected testcase'}</h3>
            <div className="ps-visibility-group" role="group" aria-label="Testcase visibility">
              <button
                type="button"
                className="ps-choice-btn ps-choice-sm"
                aria-pressed={editDraft.sample}
                onClick={() => setEditDraft(prev => (prev ? { ...prev, sample: true } : prev))}
              >
                Visible (Sample)
              </button>
              <button
                type="button"
                className="ps-choice-btn ps-choice-sm"
                aria-pressed={!editDraft.sample}
                onClick={() => setEditDraft(prev => (prev ? { ...prev, sample: false } : prev))}
              >
                Hidden (Judge)
              </button>
            </div>
          </div>

          <div className="ps-tc-composer-grid">
            <label className="ps-field">
              <span>Input payload</span>
              <textarea
                rows={7}
                maxLength={TESTCASE_IO_MAX}
                value={editDraft.input}
                onChange={event =>
                  setEditDraft(prev => (prev ? { ...prev, input: event.target.value } : prev))
                }
                placeholder="Exact stdin or arguments (whitespace preserved)…"
                className="ps-mono-textarea"
              />
              {draftErrors.input && <small className="ps-field-error">{draftErrors.input}</small>}
            </label>

            <label className="ps-field">
              <span>Expected output</span>
              <textarea
                rows={7}
                maxLength={TESTCASE_IO_MAX}
                value={editDraft.expectedOutput}
                onChange={event =>
                  setEditDraft(prev => (prev ? { ...prev, expectedOutput: event.target.value } : prev))
                }
                placeholder="Exact expected output…"
                className="ps-mono-textarea"
              />
              {draftErrors.expectedOutput && (
                <small className="ps-field-error">{draftErrors.expectedOutput}</small>
              )}
            </label>
          </div>

          <div className="ps-tc-composer-foot">
            <button
              type="button"
              className="ps-btn-secondary ps-btn-sm"
              disabled={isBusyServer}
              onClick={() => setEditDraft(null)}
            >
              Cancel
            </button>
            <button type="submit" className="ps-btn-primary ps-btn-sm" disabled={isBusyServer}>
              {isBusyServer ? 'Saving…' : editDraft.mode === 'create' ? 'Save testcase' : 'Update testcase'}
            </button>
          </div>
        </form>
      )}

      {activeList.length === 0 ? (
        <div className="ps-focus-empty-box">
          <p className="ps-focus-empty-title">No test cases added yet</p>
          <p className="ps-focus-empty-desc">
            Publishing requires at least 1 visible sample case and 1 hidden judge case. Hidden cases stay private from student previews.
          </p>
        </div>
      ) : (
        <div className="ps-focus-tc-master-detail">
          <div className="ps-focus-tc-list" role="listbox" aria-label="Test case collection">
            {activeList.map(entry => {
              const isSelected = isEditing
                ? currentServerEntry?.key === entry.key
                : selectedCreateEntry?.key === entry.key;

              return (
                <button
                  key={entry.key}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className="ps-focus-tc-row"
                  data-selected={isSelected ? 'true' : 'false'}
                  onClick={() => {
                    if (isEditing && 'id' in entry && typeof entry.id === 'string') {
                      setSelectedServerId(entry.id);
                    } else {
                      setSelectedIndex(entry.idx);
                    }
                  }}
                >
                  <div className="ps-focus-tc-row-top">
                    <span className="ps-focus-tc-row-name">{entry.label}</span>
                    <span
                      className="ps-focus-tc-vis-tag"
                      data-sample={entry.tc.sample ? 'true' : 'false'}
                    >
                      {entry.tc.sample ? 'Sample' : 'Hidden'}
                    </span>
                  </div>
                  <span className="ps-focus-tc-row-snippet ps-mono-val">
                    {previewLine(entry.tc.input)}
                  </span>
                </button>
              );
            })}
          </div>

          {!isEditing && selectedCreateEntry && (
            <div className="ps-focus-tc-detail">
              <div className="ps-focus-tc-detail-head">
                <div>
                  <h3 className="ps-focus-tc-detail-title">{selectedCreateEntry.label}</h3>
                  <span className="ps-focus-tc-detail-meta">
                    {formatProblemTypeLabel(problemType)} ·{' '}
                    {selectedCreateEntry.tc.sample ? 'Visible in student preview & RUN' : 'Secret judge case only'}
                  </span>
                </div>

                {!isArchivedLocked && (
                  <div className="ps-focus-tc-detail-controls">
                    <button
                      type="button"
                      className="ps-choice-btn ps-choice-sm"
                      aria-pressed={selectedCreateEntry.tc.sample}
                      onClick={() => {
                        const idx = selectedCreateEntry.idx;
                        onChangeInitialTestcases(
                          initialTestcases.map((row, i) =>
                            i === idx ? { ...row, sample: !row.sample } : row,
                          ),
                        );
                      }}
                    >
                      {selectedCreateEntry.tc.sample ? 'Visible (Sample)' : 'Hidden (Judge)'}
                    </button>

                    <button
                      type="button"
                      className="ps-icon-btn ps-icon-danger"
                      aria-label={`Remove ${selectedCreateEntry.label}`}
                      onClick={() => {
                        const idx = selectedCreateEntry.idx;
                        const next = initialTestcases.filter((_, i) => i !== idx);
                        onChangeInitialTestcases(next);
                        setSelectedIndex(Math.max(0, idx - 1));
                      }}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>

              <div className="ps-focus-tc-io-stack">
                <label className="ps-field">
                  <span className="ps-focus-io-label-row">
                    <span>Input</span>
                    <span className="ps-mono-val ps-muted-cell">
                      {selectedCreateEntry.tc.input.length.toLocaleString()} chars
                    </span>
                  </span>
                  <textarea
                    rows={6}
                    disabled={isArchivedLocked}
                    maxLength={TESTCASE_IO_MAX}
                    className="ps-mono-textarea"
                    aria-label={`${selectedCreateEntry.label} Input`}
                    value={selectedCreateEntry.tc.input}
                    onChange={event => {
                      const idx = selectedCreateEntry.idx;
                      const nextVal = event.target.value;
                      onChangeInitialTestcases(
                        initialTestcases.map((row, i) =>
                          i === idx ? { ...row, input: nextVal } : row,
                        ),
                      );
                    }}
                    placeholder="Enter exact input payload (newlines and trailing spaces preserved)…"
                  />
                </label>

                <label className="ps-field">
                  <span className="ps-focus-io-label-row">
                    <span>Expected output</span>
                    <span className="ps-mono-val ps-muted-cell">
                      {selectedCreateEntry.tc.expectedOutput.length.toLocaleString()} chars
                    </span>
                  </span>
                  <textarea
                    rows={6}
                    disabled={isArchivedLocked}
                    maxLength={TESTCASE_IO_MAX}
                    className="ps-mono-textarea"
                    aria-label={`${selectedCreateEntry.label} Expected output`}
                    value={selectedCreateEntry.tc.expectedOutput}
                    onChange={event => {
                      const idx = selectedCreateEntry.idx;
                      const nextVal = event.target.value;
                      onChangeInitialTestcases(
                        initialTestcases.map((row, i) =>
                          i === idx ? { ...row, expectedOutput: nextVal } : row,
                        ),
                      );
                    }}
                    placeholder="Enter exact expected stdout / return value…"
                  />
                </label>
              </div>
            </div>
          )}

          {isEditing && currentServerEntry && 'id' in currentServerEntry && (
            <div className="ps-focus-tc-detail">
              <div className="ps-focus-tc-detail-head">
                <div>
                  <h3 className="ps-focus-tc-detail-title">{currentServerEntry.label}</h3>
                  <span className="ps-focus-tc-detail-meta">
                    {currentServerEntry.tc.sample ? 'Visible sample case' : 'Hidden judge case'} ·{' '}
                    Order #{currentServerEntry.tc.orderIndex}
                  </span>
                </div>

                {!isArchivedLocked && (
                  <div className="ps-focus-tc-detail-controls">
                    <button
                      type="button"
                      className="ps-btn-secondary ps-btn-sm"
                      disabled={isBusyServer}
                      onClick={handleStartServerEdit}
                    >
                      Edit testcase
                    </button>
                    <button
                      type="button"
                      className="ps-icon-btn ps-icon-danger"
                      disabled={isBusyServer}
                      aria-label={`Delete ${currentServerEntry.label}`}
                      onClick={() => {
                        setDeleteError(null);
                        setDeleteTarget({
                          id: currentServerEntry.id,
                          label: currentServerEntry.label,
                        });
                      }}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>

              <div className="ps-focus-tc-io-stack">
                <div className="ps-io-column">
                  <div className="ps-io-head">
                    <span>Input</span>
                  </div>
                  <pre className="ps-io-pre">{currentServerEntry.tc.input || '(empty)'}</pre>
                </div>
                <div className="ps-io-column">
                  <div className="ps-io-head">
                    <span>Expected output</span>
                  </div>
                  <pre className="ps-io-pre">{currentServerEntry.tc.expectedOutput || '(empty)'}</pre>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmationModal
        isOpen={deleteTarget !== null}
        title={deleteTarget ? `Delete ${deleteTarget.label}?` : 'Delete testcase?'}
        description={
          hasExistingSubmissions && rejudgeOlder
            ? 'Removes this testcase from a new snapshot version and flags prior submissions as Pending Rejudge.'
            : 'Removes this testcase from the active version (or snapshots a new version if submissions exist).'
        }
        confirmLabel="Delete testcase"
        variant="danger"
        isConfirming={isBusyServer}
        errorMessage={deleteError}
        onCancel={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await onDeleteServerTestcase(deleteTarget.id, hasExistingSubmissions && rejudgeOlder);
            setDeleteTarget(null);
            setDeleteError(null);
          } catch (err) {
            setDeleteError(err instanceof Error ? err.message : 'Could not delete testcase.');
          }
        }}
      />
    </div>
  );
};
