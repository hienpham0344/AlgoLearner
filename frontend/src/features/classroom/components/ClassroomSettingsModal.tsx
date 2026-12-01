import { useEffect, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ShieldAlert, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { classroomApi, classroomError, classroomKeys } from '../api/classroomApi';
import { patchClassroomFields, patchClassroomRecord } from '../api/classroomCache';
import { useClassroomSource } from '../context/ClassroomSourceContext';
import type { ClassroomShellModel } from '../hooks/useClassroomShellData';
import type { JoinConfigurationInput } from '../types';
import { ClassroomAccessSummary } from './ClassroomAccessSummary';
import { ClassroomCodePanel } from './ClassroomCodePanel';
import { ConfirmationModal } from './ConfirmationModal';

const field = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900';
const button = 'rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';

interface ClassroomSettingsModalProps {
  isOpen: boolean;
  model: ClassroomShellModel;
  onClose: () => void;
  onRequestArchive: () => void;
  onRequestRestore: () => void;
  onRequestDelete: () => void;
  hasExternalConfirmation?: boolean;
}

export function ClassroomSettingsModal({
  isOpen,
  model,
  onClose,
  onRequestArchive,
  onRequestRestore,
  onRequestDelete,
  hasExternalConfirmation = false,
}: ClassroomSettingsModalProps) {
  const source = useClassroomSource();
  const client = useQueryClient();
  const { classroom, role, classId } = model;

  const [name, setName] = useState(classroom?.name ?? '');
  const [description, setDescription] = useState(classroom?.description ?? '');
  const [ownerId, setOwnerId] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmation, setConfirmation] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    variant?: 'danger' | 'warning';
    action: () => Promise<boolean>;
  } | null>(null);

  useEffect(() => {
    if (!isOpen || !classroom) return;
    setName(classroom.name);
    setDescription(classroom.description ?? '');
    setError('');
    setNotice('');
    setConfirmation(null);
  }, [isOpen, classroom?.id, classroom?.name, classroom?.description]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !pending && !confirmation && !hasExternalConfirmation) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, pending, confirmation, hasExternalConfirmation, onClose]);

  if (!isOpen || !classroom || !model.canManage) return null;

  async function runAction(task: () => Promise<void>, successMessage: string): Promise<boolean> {
    setPending(true);
    setError('');
    setNotice('');
    try {
      await task();
      setNotice(successMessage);
      return true;
    } catch (failure) {
      setError(classroomError(failure));
      return false;
    } finally {
      setPending(false);
    }
  }

  const handleSaveDetails = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedDescription = description.trim();
    await runAction(async () => {
      if (source.classroom === 'mock') {
        const store = source.mockStore;
        if (!store) throw new Error('Classroom demo is unavailable.');
        store.updateClassroom(classId, { name: trimmedName, description: trimmedDescription });
        return;
      }
      const updated = await classroomApi.update(classId, { name: trimmedName, description: trimmedDescription });
      await client.cancelQueries({ queryKey: classroomKeys.all });
      patchClassroomRecord(client, updated);
      void client.invalidateQueries({ queryKey: classroomKeys.all });
      void client.invalidateQueries({ queryKey: ['dashboard'] });
    }, 'Classroom updated.');
  };

  const handleRegenerateCode = () => {
    setError('');
    setConfirmation({
      title: 'Regenerate Class Code?',
      description: 'The existing class code will stop working. Enrolled students will keep their access.',
      confirmLabel: 'Regenerate Code',
      variant: 'warning',
      action: () =>
        runAction(async () => {
          if (source.classroom === 'mock') {
            const store = source.mockStore;
            if (!store) throw new Error('Classroom demo is unavailable.');
            store.regenerateCode(classId);
            return;
          }
          const updated = await classroomApi.regenerateCode(classId);
          await client.cancelQueries({ queryKey: classroomKeys.all });
          patchClassroomRecord(client, updated);
          void client.invalidateQueries({ queryKey: classroomKeys.all });
        }, 'Class code regenerated.'),
    });
  };

  const handleUpdateConfig = async (config: JoinConfigurationInput): Promise<boolean> => {
    return runAction(async () => {
      if (source.classroom === 'mock') {
        const store = source.mockStore;
        if (!store) throw new Error('Classroom demo is unavailable.');
        store.updateJoinConfig(classId, config);
        return;
      }
      const updated = await classroomApi.configure(classId, config);
      await client.cancelQueries({ queryKey: classroomKeys.all });
      patchClassroomRecord(client, updated);
      void client.invalidateQueries({ queryKey: classroomKeys.all });
    }, 'Join settings saved.');
  };

  const handleTransferOwner = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const targetOwnerId = ownerId.trim();
    if (!targetOwnerId) return;
    setError('');
    setConfirmation({
      title: 'Transfer Classroom Ownership?',
      description: 'The selected teacher will become the classroom owner. Existing student learning records will be preserved.',
      confirmLabel: 'Transfer Ownership',
      variant: 'warning',
      action: () =>
        runAction(async () => {
          if (source.classroom === 'mock') {
            const store = source.mockStore;
            if (!store) throw new Error('Classroom demo is unavailable.');
            store.transferOwnership(classId, targetOwnerId);
            return;
          }
          await classroomApi.transferOwner(classId, targetOwnerId);
          await client.cancelQueries({ queryKey: classroomKeys.all });
          patchClassroomFields(client, classId, { ownerId: targetOwnerId });
          void client.invalidateQueries({ queryKey: classroomKeys.all });
        }, 'Ownership transferred.'),
    });
  };

  const isArchived = classroom.status === 'ARCHIVED';
  const canDelete = source.classroom === 'backend' || role === 'ADMIN';

  return (
    <>
      <div
        className="classroom-modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="classroom-settings-modal-title"
        onClick={event => {
          if (event.target === event.currentTarget && !pending && !confirmation && !hasExternalConfirmation) {
            onClose();
          }
        }}
      >
        <div
          className="classroom-modal-content !p-0 !overflow-hidden flex flex-col"
          style={{ maxWidth: '680px', maxHeight: '85vh' }}
        >
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-6 py-4 shrink-0">
            <div>
              <h2 id="classroom-settings-modal-title" className="classroom-modal-title">
                {role === 'ADMIN' ? 'Security & Access Settings' : 'Classroom Settings'}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Manage classroom details, enrollment access, and lifecycle actions.
              </p>
            </div>
            <button
              type="button"
              disabled={pending}
              onClick={onClose}
              className="classroom-modal-close disabled:opacity-50"
              aria-label="Close settings dialog"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto bg-slate-50/70 px-6 py-5 space-y-5">
            {error && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
                {error}
              </div>
            )}
            {notice && (
              <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-700">
                {notice}
              </div>
            )}

            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="border-b border-slate-100 pb-3 mb-4">
                <h3 className="text-base font-bold text-slate-900">Edit classroom</h3>
                <p className="text-xs text-slate-500 mt-0.5">Update classroom name and public syllabus description.</p>
              </div>
              <form className="grid gap-4" onSubmit={handleSaveDetails}>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Classroom Name *
                  </label>
                  <input
                    className={field}
                    aria-label="Classroom name"
                    maxLength={150}
                    required
                    value={name}
                    disabled={pending || isArchived}
                    onChange={event => setName(event.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Description & Syllabus
                  </label>
                  <textarea
                    rows={4}
                    className={field}
                    aria-label="Description"
                    maxLength={2000}
                    value={description}
                    disabled={pending || isArchived}
                    onChange={event => setDescription(event.target.value)}
                  />
                  <div className="flex justify-between items-center text-xs text-slate-400 mt-1">
                    <span>Markdown supported.</span>
                    <span>{description.length} / 2000 characters</span>
                  </div>
                </div>
                <div className="flex justify-end pt-2">
                  <button className={button} disabled={pending || isArchived}>
                    Save Changes
                  </button>
                </div>
              </form>
            </section>

            {model.canManageEnrollment && classroom.classCode && (
              <ClassroomCodePanel
                key={`${classroom.id}-${classroom.updatedAt}`}
                classroom={{ ...classroom, classCode: classroom.classCode }}
                isOwnerOrAdmin={true}
                pending={pending}
                errorMessage={error}
                onRegenerateCode={handleRegenerateCode}
                onUpdateConfig={handleUpdateConfig}
              />
            )}

            {role === 'ADMIN' && (
              <>
                <p className="text-xs text-slate-600">Enrollment settings are managed by the classroom&apos;s teacher.</p>
                <ClassroomAccessSummary classroom={classroom} />
              </>
            )}

            <section className="rounded-xl border border-rose-200 bg-white p-5">
              <div className="border-b border-rose-100 pb-3 mb-4">
                <h3 className="text-base font-bold text-rose-900 flex items-center gap-2">
                  <ShieldAlert size={18} className="text-rose-600" />
                  Danger Zone
                </h3>
                <p className="text-xs text-rose-600 mt-0.5">
                  Actions that affect the overall classroom lifecycle and access.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-2">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {isArchived ? 'Unarchive this classroom' : 'Archive this classroom'}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {isArchived
                      ? 'Makes the classroom active again and preserves existing learning records and join settings.'
                      : 'Locks the classroom into read-only mode for all students.'}
                  </div>
                </div>
                {!isArchived ? (
                  <button
                    className="rounded-lg border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 shadow-sm transition disabled:opacity-50 whitespace-nowrap"
                    type="button"
                    disabled={pending}
                    onClick={onRequestArchive}
                  >
                    Archive classroom
                  </button>
                ) : (
                  <Button variant="outline" size="sm" disabled={pending} onClick={onRequestRestore}>
                    Unarchive classroom
                  </Button>
                )}
              </div>

              {role === 'ADMIN' && (
                <div className="mt-5 pt-4 border-t border-rose-100">
                  <h4 className="mb-2 text-sm font-bold text-slate-900">Transfer ownership</h4>
                  <form className="flex gap-3" onSubmit={handleTransferOwner}>
                    <input
                      className={field}
                      aria-label="New teacher account UUID"
                      placeholder="New teacher account UUID"
                      required
                      value={ownerId}
                      onChange={event => setOwnerId(event.target.value)}
                    />
                    <button className={button} disabled={pending}>
                      Transfer
                    </button>
                  </form>
                </div>
              )}

              {canDelete && (
                <div className="mt-5 pt-4 border-t border-rose-100 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-bold text-rose-900">Permanently delete classroom</div>
                    <div className="text-xs text-rose-600">
                      Deletion is permanent and is only allowed when no retained classroom data depends on this classroom.
                    </div>
                  </div>
                  <button
                    className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition disabled:opacity-50"
                    type="button"
                    disabled={pending}
                    onClick={onRequestDelete}
                  >
                    Delete classroom
                  </button>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
      {confirmation && (
        <ConfirmationModal
          isOpen={true}
          title={confirmation.title}
          description={confirmation.description}
          confirmLabel={confirmation.confirmLabel}
          variant={confirmation.variant}
          isConfirming={pending}
          errorMessage={error || null}
          onConfirm={async () => {
            if (await confirmation.action()) setConfirmation(null);
          }}
          onCancel={() => {
            setConfirmation(null);
            setError('');
          }}
        />
      )}
    </>
  );
}
