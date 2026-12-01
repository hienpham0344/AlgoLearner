import React from 'react';
import { ArrowLeft, Columns2, Eye, PanelLeft } from 'lucide-react';
import type { FocusPreviewMode, FocusSaveStatus } from './focusWorkspaceTypes';
import type { PublishReadiness } from '../../utils/practiceValidation';

interface FocusCommandHeaderProps {
  title: string;
  isEditing: boolean;
  saveStatus: FocusSaveStatus;
  mode: FocusPreviewMode;
  splitSupported: boolean;
  isSaving: boolean;
  isArchivedLocked: boolean;
  readiness: PublishReadiness;
  onBackToStudio: () => void;
  onBackToDetail?: () => void;
  onModeChange: (next: FocusPreviewMode) => void;
  onSaveDraftOrUpdate: () => void;
  onCreateAndPublish: () => void;
}

/**
 * Compact persistent command header (72-84px) hosting Practice Studio breadcrumb,
 * live exercise title readout, truthful save-state badge, focus mode switcher,
 * and sticky Draft / Publish / Save actions.
 */
export const FocusCommandHeader: React.FC<FocusCommandHeaderProps> = ({
  title,
  isEditing,
  saveStatus,
  mode,
  splitSupported,
  isSaving,
  isArchivedLocked,
  readiness,
  onBackToStudio,
  onBackToDetail,
  onModeChange,
  onSaveDraftOrUpdate,
  onCreateAndPublish,
}) => {
  const displayTitle = title.trim() || 'Untitled exercise';

  return (
    <header className="ps-focus-cmd-header">
      <div className="ps-focus-cmd-left">
        <div className="ps-focus-cmd-crumb">
          <button
            type="button"
            className="ps-focus-crumb-btn"
            onClick={onBackToStudio}
          >
            <ArrowLeft size={13} aria-hidden="true" />
            <span>Practice Studio</span>
          </button>
          {isEditing && onBackToDetail && (
            <>
              <span className="ps-focus-crumb-sep" aria-hidden="true">/</span>
              <button
                type="button"
                className="ps-focus-crumb-btn"
                onClick={onBackToDetail}
              >
                <span>Overview</span>
              </button>
            </>
          )}
          <span className="ps-focus-crumb-sep" aria-hidden="true">/</span>
          <span className="ps-focus-mode-label">
            {isEditing ? 'Edit exercise' : 'New exercise'}
          </span>
        </div>

        <div className="ps-focus-cmd-title-row">
          <h1 className="ps-focus-cmd-title" title={displayTitle}>
            {displayTitle}
          </h1>

          <span
            className="ps-focus-state-badge"
            data-tone={saveStatus.tone}
            aria-live="polite"
          >
            <span className="ps-focus-state-dot" aria-hidden="true" />
            <span>{saveStatus.label}</span>
          </span>

          {saveStatus.demoNote && (
            <span className="ps-focus-demo-chip" title="Changes are stored only inside this browser demo session">
              {saveStatus.demoNote}
            </span>
          )}
        </div>
      </div>

      <div className="ps-focus-cmd-actions">
        <div className="ps-focus-view-switch" role="group" aria-label="Workspace view mode">
          <button
            type="button"
            className="ps-focus-mode-btn"
            aria-pressed={mode === 'editor'}
            data-active={mode === 'editor' ? 'true' : 'false'}
            title="Editor focus (collapse preview)"
            onClick={() => onModeChange('editor')}
          >
            <PanelLeft size={14} aria-hidden="true" />
            <span>Editor</span>
          </button>

          {splitSupported && (
            <button
              type="button"
              className="ps-focus-mode-btn"
              aria-pressed={mode === 'split'}
              data-active={mode === 'split' ? 'true' : 'false'}
              title="Split view (editor + student preview)"
              onClick={() => onModeChange('split')}
            >
              <Columns2 size={14} aria-hidden="true" />
              <span>Split</span>
            </button>
          )}

          <button
            type="button"
            className="ps-focus-mode-btn"
            aria-pressed={mode === 'preview'}
            data-active={mode === 'preview' ? 'true' : 'false'}
            title="Preview focus (expanded student view)"
            onClick={() => onModeChange('preview')}
          >
            <Eye size={14} aria-hidden="true" />
            <span>Preview</span>
          </button>
        </div>

        <div className="ps-focus-cta-pair">
          {isEditing ? (
            <button
              type="button"
              className="ps-btn-primary"
              disabled={isSaving || isArchivedLocked}
              onClick={onSaveDraftOrUpdate}
            >
              {isSaving ? 'Saving…' : 'Save changes'}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="ps-btn-secondary"
                disabled={isSaving || isArchivedLocked}
                onClick={onSaveDraftOrUpdate}
              >
                {isSaving ? 'Saving…' : 'Save as Draft'}
              </button>
              <button
                type="button"
                className="ps-btn-primary"
                disabled={isSaving || isArchivedLocked || !readiness.ready}
                title={
                  readiness.ready
                    ? 'Create and publish immediately'
                    : readiness.missingReasons.join(' ')
                }
                onClick={onCreateAndPublish}
              >
                Create & Publish
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
};

