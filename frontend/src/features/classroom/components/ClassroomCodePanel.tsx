import React, { useEffect, useId, useState } from 'react';
import { Classroom, JoinConfigurationInput } from '../types';
import { Copy, Check } from 'lucide-react';
import './classroom-code-panel.css';

interface ClassroomCodePanelProps {
  classroom: Pick<Classroom, 'classCode' | 'status' | 'codeLocked' | 'joiningOpen' | 'joinMode' | 'codeExpiresAt'>;
  isOwnerOrAdmin: boolean;
  pending?: boolean;
  errorMessage?: string;
  onRegenerateCode: () => void;
  onUpdateConfig: (config: JoinConfigurationInput) => void | boolean | Promise<void | boolean>;
}

const vietnamDate = (iso: string | null) => iso
  ? new Date(new Date(iso).getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)
  : '';

export const ClassroomCodePanel: React.FC<ClassroomCodePanelProps> = ({
  classroom,
  isOwnerOrAdmin,
  pending = false,
  errorMessage,
  onRegenerateCode,
  onUpdateConfig,
}) => {
  const id = useId();
  const [copied, setCopied] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = pending || saving;

  // Local form state for join configuration
  const [codeLocked, setCodeLocked] = useState(classroom.codeLocked);
  const [joiningOpen, setJoiningOpen] = useState(classroom.joiningOpen);
  const [joinMode, setJoinMode] = useState(classroom.joinMode);
  const [expiresAt, setExpiresAt] = useState<string>(
    vietnamDate(classroom.codeExpiresAt),
  );

  useEffect(() => {
    setCodeLocked(classroom.codeLocked);
    setJoiningOpen(classroom.joiningOpen);
    setJoinMode(classroom.joinMode);
    setExpiresAt(vietnamDate(classroom.codeExpiresAt));
  }, [classroom.codeLocked, classroom.joiningOpen, classroom.joinMode, classroom.codeExpiresAt]);

  const isArchived = classroom.status === 'ARCHIVED';
  const isExpired =
    classroom.codeExpiresAt && new Date(classroom.codeExpiresAt).getTime() <= Date.now();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(classroom.classCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy the class code. Please copy it manually.');
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || isArchived || !isOwnerOrAdmin) return;
    setSaveSuccess(false);
    setError(null);
    setSaving(true);
    try {
      const result = await onUpdateConfig({
        codeLocked,
        joiningOpen,
        joinMode,
        codeExpiresAt: expiresAt === vietnamDate(classroom.codeExpiresAt)
          ? classroom.codeExpiresAt
          : expiresAt ? new Date(`${expiresAt}T23:59:59+07:00`).toISOString() : null,
      });
      if (result !== false) {
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2500);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save join configuration.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="class-access-panel" aria-labelledby={`${id}-title`}>
      <header className="class-access-header">
        <h2 id={`${id}-title`}>Class access</h2>
        <p>{isOwnerOrAdmin ? 'Choose how students join your class.' : 'Class code and joining status.'}</p>
      </header>

      {(error || errorMessage) && <p role="alert" className="class-access-error">{error || errorMessage}</p>}

      <div className="class-access-code">
        <div className="class-access-code-main">
          <span className="class-access-eyebrow">Class code</span>
          <div className="class-access-code-line">
            <code>{classroom.classCode}</code>
            <button type="button" className="class-access-copy" onClick={handleCopy} aria-label={copied ? 'Copied code' : 'Copy code to clipboard'}>
              {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
              <span>{copied ? 'Copied' : 'Copy code'}</span>
            </button>
          </div>
          <ul className="class-access-status" aria-label="Current access status">
            <li>{classroom.joiningOpen ? 'Joining open' : 'Joining closed'}</li>
            <li>{classroom.codeLocked ? 'Code locked' : 'Code active'}</li>
            <li>{isExpired ? 'Expired' : classroom.codeExpiresAt
              ? `Expires ${new Date(classroom.codeExpiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' })}`
              : 'No expiry'}</li>
          </ul>
        </div>
        {isOwnerOrAdmin && !isArchived && (
          <button type="button" className="class-access-regenerate" onClick={onRegenerateCode} disabled={busy}
            title="Generate a new code. The existing code will stop working.">
            Regenerate
          </button>
        )}
      </div>

      {isOwnerOrAdmin && (
        <form onSubmit={handleSaveConfig} className="class-access-form" aria-label="Class enrollment settings">
          <fieldset className="class-access-settings" disabled={isArchived || busy}>
            <legend className="sr-only">Enrollment settings</legend>
            <div className="class-access-row class-access-row--options">
              <div className="class-access-row-copy">
                <span className="class-access-label" id={`${id}-mode`}>Enrollment</span>
                <p className="class-access-hint" id={`${id}-mode-hint`}>
                  {joinMode === 'AUTO_JOIN' ? 'Students join immediately with a valid code.' : 'Review each request before students join.'}
                </p>
              </div>
              <div className="class-access-choices" role="radiogroup" aria-label="Enrollment Mode" aria-describedby={`${id}-mode-hint`}>
                <label>
                  <input type="radio" name={`${id}-mode`} value="AUTO_JOIN" checked={joinMode === 'AUTO_JOIN'}
                    onChange={() => { setJoinMode('AUTO_JOIN'); setSaveSuccess(false); }} />
                  <span>Auto join</span>
                </label>
                <label>
                  <input type="radio" name={`${id}-mode`} value="REQUIRE_APPROVAL" checked={joinMode === 'REQUIRE_APPROVAL'}
                    onChange={() => { setJoinMode('REQUIRE_APPROVAL'); setSaveSuccess(false); }} />
                  <span>Require approval</span>
                </label>
              </div>
            </div>

            <div className="class-access-row class-access-row--expiry">
              <div className="class-access-row-copy">
                <label className="class-access-label" htmlFor={`${id}-expiry`}>Expires on</label>
                <p className="class-access-hint" id={`${id}-expiry-hint`}>Leave blank for no expiry.</p>
              </div>
              <div className="class-access-date-controls">
                <input id={`${id}-expiry`} type="date" value={expiresAt} aria-describedby={`${id}-expiry-hint`}
                  onChange={event => { setExpiresAt(event.target.value); setSaveSuccess(false); }} />
                {expiresAt && <button type="button" className="class-access-clear" aria-label="Clear code expiration"
                  onClick={() => { setExpiresAt(''); setSaveSuccess(false); }}>Clear</button>}
              </div>
            </div>

            <div className="class-access-row">
              <div className="class-access-row-copy">
                <label className="class-access-label" htmlFor={`${id}-lock`}>Lock class code</label>
                <p className="class-access-hint" id={`${id}-lock-hint`}>Pause access through this code.</p>
              </div>
              <input id={`${id}-lock`} type="checkbox" role="switch" className="class-access-switch" checked={codeLocked}
                aria-describedby={`${id}-lock-hint`} onChange={event => { setCodeLocked(event.target.checked); setSaveSuccess(false); }} />
            </div>

            <div className="class-access-row">
              <div className="class-access-row-copy">
                <label className="class-access-label" htmlFor={`${id}-joining`}>Accept new students</label>
                <p className="class-access-hint" id={`${id}-joining-hint`}>Allow new enrollments.</p>
              </div>
              <input id={`${id}-joining`} type="checkbox" role="switch" className="class-access-switch" checked={joiningOpen}
                aria-describedby={`${id}-joining-hint`} onChange={event => { setJoiningOpen(event.target.checked); setSaveSuccess(false); }} />
            </div>
          </fieldset>
          <footer className="class-access-footer">
            <span role="status" className="class-access-feedback">
              {saving ? 'Saving…' : saveSuccess ? 'Settings saved' : isArchived ? 'Archived classrooms are read-only.' : ''}
            </span>
            <button type="submit" className="class-access-save" disabled={isArchived || busy}>Save changes</button>
          </footer>
        </form>
      )}
    </section>
  );
};
