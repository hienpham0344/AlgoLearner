import React, { useEffect, useRef } from 'react';
import { AlertCircle, AlertTriangle, ArchiveRestore, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';

interface ConfirmationModalProps {
  isOpen: boolean;
  title: string;
  description?: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'default' | 'warning';
  isConfirming?: boolean;
  errorMessage?: string | null;
  restoreClassroomName?: string;
  brandConfirm?: boolean;
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
}

export const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  isOpen,
  title,
  description,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'default',
  isConfirming = false,
  errorMessage = null,
  restoreClassroomName,
  brandConfirm = false,
  onConfirm,
  onCancel,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const pendingRef = useRef(isConfirming);
  const cancelRef = useRef(onCancel);
  pendingRef.current = isConfirming;
  cancelRef.current = onCancel;
  useEffect(() => {
    if (!isOpen) return;
    const origin = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (restoreClassroomName) closeRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !pendingRef.current) {
        cancelRef.current();
      }
      if (event.key === 'Tab' && restoreClassroomName && dialogRef.current) {
        const controls = Array.from(dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled)'));
        if (!controls.length) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (restoreClassroomName) {
        const trigger = Array.from(document.querySelectorAll<HTMLButtonElement>('.admin-cls-more'))
          .find(button => button.getAttribute('aria-label') === `More actions for ${restoreClassroomName}`);
        (trigger ?? origin)?.focus();
      }
    };
  }, [isOpen, restoreClassroomName]);

  if (!isOpen) return null;

  const contentText = description || message || '';

  return (
    <div
      className={`classroom-modal-backdrop${restoreClassroomName ? ' admin-cls-restore-backdrop' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      aria-describedby={restoreClassroomName ? 'confirm-modal-description' : undefined}
    >
      <div ref={dialogRef} className={`classroom-modal-content max-w-md${restoreClassroomName ? ' admin-cls-restore-dialog' : ''}${brandConfirm ? ' admin-cls-archive-dialog' : ''}`}>
        <div className="classroom-modal-header">
          {restoreClassroomName && <span className="admin-cls-restore-icon"><ArchiveRestore size={21} aria-hidden="true" /></span>}
          <div className="flex items-center gap-3">
            {(variant === 'danger' || variant === 'warning') && (
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                  variant === 'danger'
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-amber-100 text-amber-700'
                }`}
              >
                <AlertTriangle size={18} aria-hidden="true" />
              </div>
            )}
            <h3 id="confirm-modal-title" className="classroom-modal-title">
              {title}
            </h3>
          </div>
          <button
            ref={closeRef}
            type="button"
            disabled={isConfirming}
            onClick={onCancel}
            className="classroom-modal-close disabled:opacity-50"
            aria-label="Close dialog"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <p id={restoreClassroomName ? 'confirm-modal-description' : undefined} className="text-sm text-slate-600 leading-relaxed mb-4">{contentText}</p>

        {restoreClassroomName && <div className="admin-cls-restore-context"><span className="admin-cls-restore-context-label">Classroom</span><strong>{restoreClassroomName}</strong><div className="admin-cls-restore-transition"><span className="is-archived"><i aria-hidden="true" />Archived</span><span aria-hidden="true">→</span><span className="is-active"><i aria-hidden="true" />Active</span></div></div>}

        {errorMessage && (
          <div
            role="alert"
            className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2"
          >
            <AlertCircle size={15} className="shrink-0 text-rose-600" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="classroom-modal-footer">
          <Button
            variant="outline"
            size="sm"
            disabled={isConfirming}
            onClick={onCancel}
            className="text-slate-700 border-slate-300 hover:bg-slate-100"
          >
            {cancelLabel}
          </Button>
          <Button
            variant={variant === 'danger' ? 'danger' : 'primary'}
            size="sm"
            isLoading={isConfirming}
            disabled={isConfirming}
            onClick={() => void onConfirm()}
          >
            {restoreClassroomName && isConfirming ? 'Restoring...' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
};
