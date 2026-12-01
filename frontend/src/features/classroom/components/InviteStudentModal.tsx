import React, { useState } from 'react';
import { DemoPersona } from '../types';
import { X, Mail, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/Button';

interface InviteStudentModalProps {
  isOpen: boolean;
  students: DemoPersona[];
  pending?: boolean;
  errorMessage?: string;
  onClose: () => void;
  onInvite: (email: string, expiresAt: string) => void | boolean | Promise<void | boolean>;
}

export const InviteStudentModal: React.FC<InviteStudentModalProps> = ({
  isOpen,
  students,
  pending = false,
  errorMessage,
  onClose,
  onInvite,
}) => {
  const [email, setEmail] = useState(students.length > 0 ? students[0].email : '');
  const [expiresAt, setExpiresAt] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = pending || saving;

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);

    if (!email.trim()) {
      setError('Student email is required.');
      return;
    }

    if (!expiresAt) {
      setError('Please select an expiration date for the invitation.');
      return;
    }

    try {
      const expirationIso = new Date(`${expiresAt}T23:59:59+07:00`).toISOString();
      setSaving(true);
      const result = await onInvite(email.trim(), expirationIso);
      if (result !== false) onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send invitation.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="classroom-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invite-student-title"
    >
      <div className="classroom-modal-content max-w-md">
        <div className="classroom-modal-header">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <Mail size={16} aria-hidden="true" />
            </div>
            <div>
              <h3 id="invite-student-title" className="classroom-modal-title">
                Send Class Invitation
              </h3>
              <p className="text-xs text-slate-500">
                Send an invitation directly to a registered student's email.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="classroom-modal-close"
            aria-label="Close dialog"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {(error || errorMessage) && (
          <div role="alert" className="p-3 mb-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
            <ShieldAlert size={15} className="shrink-0" />
            <span>{error || errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="invite-student-email-select" className="text-xs font-bold text-slate-800 uppercase tracking-wide">
              Target Registered Student
            </label>
            {students.length > 0 ? <select
              id="invite-student-email-select"
              value={email}
              disabled={busy}
              onChange={e => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-900"
            >
              {students.map(s => (
                <option key={s.id} value={s.email}>
                  {s.fullName} ({s.email})
                </option>
              ))}
            </select> : <input
              id="invite-student-email-select"
              type="email"
              autoComplete="email"
              required
              disabled={busy}
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-900"
            />}
            <p className="text-[11px] text-slate-400">
              Invitations may only be sent to registered student accounts.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="invite-expiry-date" className="text-xs font-bold text-slate-800 uppercase tracking-wide">
              Invitation Expiration Date *
            </label>
            <input
              id="invite-expiry-date"
              type="date"
              required
              disabled={busy}
              value={expiresAt}
              onChange={e => setExpiresAt(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-900"
            />
          </div>

          <div className="classroom-modal-footer">
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={busy} isLoading={busy} className="bg-slate-900 text-white">
              Send Invitation
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
