import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';

interface AdminTransferOwnerModalProps {
  isOpen: boolean;
  classroom: { id: string; name: string; ownerId: string; ownerName?: string | null } | null;
  teachers: Array<{ id: string; name: string; email: string }>;
  teachersLoading?: boolean;
  pending: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (targetTeacherId: string) => void;
}

type TransferDialogProps = Omit<AdminTransferOwnerModalProps, 'isOpen' | 'classroom'> & {
  classroom: NonNullable<AdminTransferOwnerModalProps['classroom']>;
};

const teacherUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function AdminTransferOwnerModal({ isOpen, classroom, ...props }: AdminTransferOwnerModalProps) {
  return isOpen && classroom ? <TransferOwnerDialog key={classroom.id} classroom={classroom} {...props} /> : null;
}

function TransferOwnerDialog({ classroom, teachers, teachersLoading, pending, error, onClose, onSubmit }: TransferDialogProps) {
  const id = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [teacherId, setTeacherId] = useState('');
  const [manualId, setManualId] = useState('');
  const [manualEntry, setManualEntry] = useState(false);
  const [validationError, setValidationError] = useState('');
  const eligibleTeachers = teachers.filter(teacher => teacher.id !== classroom.ownerId);
  const showManual = manualEntry || eligibleTeachers.length === 0;

  useEffect(() => {
    const previousFocus = document.activeElement;
    dialogRef.current?.focus();
    return () => {
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && !pending) onClose();
    if (event.key !== 'Tab') return;
    const dialog = event.currentTarget;
    const controls = dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled)');
    const first = controls[0];
    const last = controls[controls.length - 1];
    const current = document.activeElement;
    if (!first || current === dialog || !dialog.contains(current) || current?.matches(':disabled') || current === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const targetId = showManual ? manualId.trim() : teacherId;
    if (showManual && !teacherUuid.test(targetId)) {
      setValidationError('Enter a valid Teacher Account UUID.');
    } else if (targetId.toLowerCase() === classroom.ownerId.toLowerCase()) {
      setValidationError('Choose a teacher other than the current owner.');
    } else if (!showManual && !eligibleTeachers.some(teacher => teacher.id === targetId)) {
      setValidationError('Select an active teacher.');
    } else {
      setValidationError('');
      onSubmit(targetId);
    }
  }

  return (
    <div className="admin-modal-backdrop" onClick={event => {
      if (event.target === event.currentTarget && !pending) onClose();
    }}>
      <div ref={dialogRef} tabIndex={-1} className="classroom-modal-content admin-modal-content admin-cls-transfer-dialog"
        role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
        onKeyDown={handleKeyDown}>
        <div className="admin-modal-header">
          <div>
            <h2 className="admin-modal-title" id={`${id}-title`}>Transfer Ownership</h2>
            <p className="admin-modal-description" id={`${id}-description`}>
              Choose a new owner for <strong>{classroom.name}</strong>. Current owner: {classroom.ownerName || classroom.ownerId}.
            </p>
          </div>
          <button type="button" className="admin-btn admin-btn-ghost admin-cls-icon" aria-label="Close dialog" disabled={pending} onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {(validationError || error) && <p role="alert" className="admin-cls-feedback admin-cls-feedback--error">{validationError || error}</p>}
        <form onSubmit={handleSubmit}>
          <fieldset className="admin-cls-transfer-fields" disabled={pending}>
            {teachersLoading && <p className="admin-cls-scope" role="status">Loading active teachers…</p>}
            {showManual ? (
              <>
                <label className="admin-field-label" htmlFor={`${id}-teacher-id`}>Teacher Account UUID</label>
                <input id={`${id}-teacher-id`} className="admin-input" autoComplete="off" spellCheck={false}
                  value={manualId} onChange={event => {
                    setManualId(event.target.value);
                    setManualEntry(true);
                    setValidationError('');
                  }} />
              </>
            ) : (
              <>
                <label className="admin-field-label" htmlFor={`${id}-teacher`}>New owner teacher</label>
                <select id={`${id}-teacher`} className="admin-select" value={teacherId} onChange={event => {
                  setTeacherId(event.target.value);
                  setValidationError('');
                }}>
                  <option value="">Select an active teacher</option>
                  {eligibleTeachers.map(teacher => <option key={teacher.id} value={teacher.id}>{teacher.name} — {teacher.email}</option>)}
                </select>
              </>
            )}
            {eligibleTeachers.length > 0 && (
              <button type="button" className="admin-btn admin-btn-ghost admin-cls-entry-toggle" onClick={() => {
                setManualEntry(!showManual);
                setValidationError('');
              }}>
                {showManual ? 'Choose from teacher list' : 'Enter Teacher Account UUID'}
              </button>
            )}
            <div className="admin-modal-footer">
              <button type="button" className="admin-btn admin-btn-secondary" onClick={onClose}>Cancel</button>
              <button type="submit" className="admin-btn admin-btn-primary">{pending ? 'Transferring…' : 'Confirm Transfer'}</button>
            </div>
          </fieldset>
        </form>
      </div>
    </div>
  );
}
