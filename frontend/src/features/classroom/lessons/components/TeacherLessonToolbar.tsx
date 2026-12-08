import { useEffect, useId, useRef, useState } from 'react';
import { Archive, Eye, FileEdit, MoreHorizontal, Pencil, RotateCcw, Send, Trash2 } from 'lucide-react';
import type { Lesson } from '../types';

export type TeacherLifecycleAction = 'publish' | 'draft' | 'archive' | 'restore' | 'delete';

export interface TeacherLessonToolbarProps {
  status: Lesson['status'];
  writable: boolean;
  editable: boolean;
  canDelete: boolean;
  mutationPending: boolean;
  onPreviewAsStudent?: () => void;
  onEditLesson?: () => void;
  onLifecycleAction?: (action: TeacherLifecycleAction) => void;
}

const STATUS_LABEL: Record<Lesson['status'], string> = {
  DRAFT: 'Draft',
  PUBLISHED: 'Published',
  ARCHIVED: 'Archived',
};

export function TeacherLessonToolbar({
  status,
  writable,
  editable,
  canDelete,
  mutationPending,
  onPreviewAsStudent,
  onEditLesson,
  onLifecycleAction,
}: TeacherLessonToolbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!menuWrapRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const selectAction = (action: TeacherLifecycleAction) => {
    setMenuOpen(false);
    onLifecycleAction?.(action);
  };

  return (
    <div className="nb-teacher-toolbar" role="region" aria-label="Lesson management toolbar">
      <div className="nb-toolbar-left">
        <span className={`nb-toolbar-status-dot ${status.toLowerCase()}`} aria-hidden="true" />
        <span className={`nb-toolbar-status lesson-status ${status.toLowerCase()}`}>
          {STATUS_LABEL[status]}
        </span>
      </div>

      <div className="nb-toolbar-right">
        {onPreviewAsStudent && (
          <button
            type="button"
            className="nb-toolbar-preview-btn"
            onClick={onPreviewAsStudent}
          >
            <Eye size={14} aria-hidden="true" />
            <span className="nb-toolbar-preview-label">Preview as student</span>
            <span className="nb-toolbar-preview-short">Preview</span>
          </button>
        )}

        {writable && editable && onEditLesson && (
          <button
            type="button"
            className="nb-toolbar-edit-btn"
            disabled={mutationPending}
            onClick={onEditLesson}
          >
            <Pencil size={14} aria-hidden="true" />
            <span>Edit lesson</span>
          </button>
        )}

        {writable && onLifecycleAction && (
          <div className="nb-toolbar-more-wrap" ref={menuWrapRef}>
            <button
              ref={triggerRef}
              type="button"
              className="nb-toolbar-more-btn"
              aria-label="More actions"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-controls={menuOpen ? menuId : undefined}
              disabled={mutationPending}
              onClick={() => setMenuOpen(open => !open)}
            >
              <MoreHorizontal size={16} aria-hidden="true" />
            </button>

            {menuOpen && (
              <div
                id={menuId}
                className="nb-toolbar-menu"
                role="menu"
                aria-label="Manage lesson"
              >
                <div className="nb-toolbar-menu-header">Manage lesson</div>
                {status === 'DRAFT' && (
                  <button
                    type="button"
                    role="menuitem"
                    className="nb-toolbar-menu-item"
                    disabled={mutationPending}
                    onClick={() => selectAction('publish')}
                  >
                    <Send size={14} aria-hidden="true" />
                    <span>Publish lesson</span>
                  </button>
                )}
                {status === 'PUBLISHED' && (
                  <button
                    type="button"
                    role="menuitem"
                    className="nb-toolbar-menu-item"
                    disabled={mutationPending}
                    onClick={() => selectAction('draft')}
                  >
                    <FileEdit size={14} aria-hidden="true" />
                    <span>Move to draft</span>
                  </button>
                )}
                {status === 'ARCHIVED' ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="nb-toolbar-menu-item"
                    disabled={mutationPending}
                    onClick={() => selectAction('restore')}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>Restore lesson</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    className="nb-toolbar-menu-item"
                    disabled={mutationPending}
                    onClick={() => selectAction('archive')}
                  >
                    <Archive size={14} aria-hidden="true" />
                    <span>Archive lesson</span>
                  </button>
                )}
                <hr className="nb-toolbar-menu-divider" />
                <button
                  type="button"
                  role="menuitem"
                  className="nb-toolbar-menu-item nb-toolbar-menu-item--danger"
                  disabled={mutationPending || !canDelete}
                  aria-describedby={!canDelete ? 'lesson-delete-reason' : undefined}
                  onClick={() => selectAction('delete')}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>Delete lesson</span>
                </button>
                {!canDelete && (
                  <p id="lesson-delete-reason" className="nb-toolbar-delete-note">
                    This lesson has related learning data. Archive it to preserve history.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

