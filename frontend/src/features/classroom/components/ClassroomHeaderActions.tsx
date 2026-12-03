import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { Archive, ArchiveRestore, Eye, LogOut, Pencil, Plus, Settings, Share2, Trash2 } from 'lucide-react';
import { AdminSlideDrawer } from '@/features/admin/components/AdminEditorialPrimitives';
import type { AdminAccountView } from '@/features/admin/api/adminAccountsApi';
import { adminAuditKeys } from '@/features/admin/api/adminAuditApi';
import { Button } from '@/components/ui/Button';
import { classroomApi, classroomError, classroomKeys } from '../api/classroomApi';
import { patchClassroomFields, removeClassroomRecord } from '../api/classroomCache';
import { useClassroomSource } from '../context/ClassroomSourceContext';
import type { ClassroomShellModel } from '../hooks/useClassroomShellData';
import { classroomHref } from '../navigation/classroomNavigation';
import { ClassroomSettingsModal } from './ClassroomSettingsModal';
import { TransferOwnershipModal } from './TransferOwnershipModal';
import { ConfirmationModal } from './ConfirmationModal';

type Action = 'archive' | 'restore' | 'leave' | 'delete';
const confirmations = (backend: boolean): Record<Action, { title: string; description: string; confirmLabel: string; variant: 'warning' | 'danger' }> => ({
  archive: { title: 'Archive Classroom?', description: 'The classroom will become read-only. Existing learning records will be preserved.', confirmLabel: 'Archive Classroom', variant: 'warning' },
  restore: backend
    ? { title: 'Unarchive Classroom?', description: 'The classroom will become active again. Existing learning records will be preserved.', confirmLabel: 'Unarchive Classroom', variant: 'warning' }
    : { title: 'Restore Classroom?', description: 'The classroom will become active again. Existing learning records will be preserved.', confirmLabel: 'Restore Classroom', variant: 'warning' },
  leave: { title: 'Leave Classroom?', description: 'You will lose access to this classroom. Your previous learning records will be preserved.', confirmLabel: 'Leave Classroom', variant: 'danger' },
  delete: { title: 'Permanently Delete Classroom?', description: 'This action cannot be undone. The server requires zero retained records and rejects deletion if enrollment history, assignments, quizzes, submissions, or other dependent records exist.', confirmLabel: 'Delete Classroom', variant: 'danger' },
});

interface ClassroomHeaderActionsProps {
  model: ClassroomShellModel;
  showPreviewExit?: boolean;
  teacherDirectory?: { data?: AdminAccountView[]; isPending: boolean; isError: boolean; refetch: () => Promise<unknown> };
}

export function ClassroomHeaderActions({ model, showPreviewExit = true, teacherDirectory }: ClassroomHeaderActionsProps) {
  const source = useClassroomSource();
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [confirmation, setConfirmation] = useState<Action | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const policyId = useId();
  const editFormId = useId();
  const transferRef = useRef<HTMLDivElement>(null);
  const { classroom, role, classId } = model;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const busy = useRef(false);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => { setConfirmation(null); setSettingsOpen(false); setTransferOpen(false); setEditOpen(false); setError(''); setNotice(''); }, [model.classId, source.isPreview]);
  useEffect(() => {
    if (!model.canManage || source.isPreview || role === 'ADMIN') return;
    const params = new URLSearchParams(location.search);
    const tab = params.get('tab')?.toLowerCase();
    if (tab === 'settings' || tab === 'security' || tab === 'code') {
      setSettingsOpen(true);
      params.delete('tab');
      const query = params.toString();
      navigate({ pathname: location.pathname, search: query ? `?${query}` : '', hash: location.hash }, { replace: true });
    }
  }, [model.canManage, role, source.isPreview, location.pathname, location.search, location.hash, navigate]);
  useEffect(() => {
    const panel = transferRef.current;
    if (!transferOpen || !panel) return;
    const previousFocus = document.activeElement;
    panel.querySelector<HTMLElement>('select, button')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTransferOpen(false);
      if (event.key !== 'Tab') return;
      const controls = [...panel.querySelectorAll<HTMLElement>('button:enabled, select:enabled')];
      const first = controls[0];
      const last = controls.at(-1);
      if ((event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    panel.addEventListener('keydown', onKeyDown);
    return () => {
      panel.removeEventListener('keydown', onKeyDown);
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [transferOpen]);
  const href = (section: 'members') => classroomHref({ role, classId, section });
  const togglePreview = () => {
    const params = new URLSearchParams(location.search);
    if (source.isPreview) params.delete('preview');
    else params.set('preview', 'student');
    // Management-only panels have no student counterpart.
    if (['members', 'settings', 'security', 'code'].includes(params.get('tab') ?? '')) params.delete('tab');
    const query = params.toString();
    navigate({ pathname: location.pathname, search: query ? `?${query}` : '', hash: location.hash });
  };
  const request = (action: Action) => { setError(''); setNotice(''); setConfirmation(action); };
  const confirm = async () => {
    if (!confirmation || busy.current || !classroom || source.isPreview || !model.canAccess) return;
    if (confirmation === 'leave' ? role !== 'STUDENT' : !model.canManage) return;
    const action = confirmation;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      if (source.classroom === 'mock') {
        const store = source.mockStore;
        if (!store) throw new Error('Classroom demo is unavailable.');
        if (action === 'delete') {
          if (role !== 'ADMIN') throw new Error('Only administrators can delete demo classrooms.');
          const storedClassroom = store.getClassroom(classId);
          if (!storedClassroom || storedClassroom.members.length > 0) throw new Error('Cannot delete a classroom that contains student records. Archive instead.');
          // Persist the prototype store's effects before navigation unmounts its provider.
          flushSync(() => store.deleteClassroom(classId));
        } else if (action === 'archive') store.archiveClassroom(classId);
        else if (action === 'restore') store.restoreClassroom(classId);
        else flushSync(() => store.leaveClassroom(classId));
      } else {
        if (action === 'archive') await classroomApi.archive(classId);
        else if (action === 'restore') await classroomApi.unarchive(classId);
        else if (action === 'leave') await classroomApi.leave(classId);
        else await classroomApi.remove(classId);
        // Stop reads started during the mutation before applying its confirmed result.
        await client.cancelQueries({ queryKey: classroomKeys.all });
        if (action === 'archive' || action === 'restore') patchClassroomFields(client, classId, { status: action === 'archive' ? 'ARCHIVED' : 'ACTIVE' });
        else removeClassroomRecord(client, classId);
        void client.invalidateQueries({ queryKey: classroomKeys.all,
          predicate: query => action === 'archive' || action === 'restore' || query.queryKey[1] !== 'detail' || query.queryKey[2] !== classId,
        });
        void client.invalidateQueries({ queryKey: ['notifications'] });
        void client.invalidateQueries({ queryKey: ['dashboard'] });
        if (role === 'ADMIN') void client.invalidateQueries({ queryKey: adminAuditKeys.all });
      }
      if (active.current) {
        setConfirmation(null);
        if (action === 'leave' || action === 'delete') navigate(`/${role.toLowerCase()}/classrooms`);
        else setNotice(action === 'archive' ? 'Classroom archived.' : 'Classroom restored.');
      }
    } catch (failure) {
      if (active.current) setError(classroomError(failure));
    } finally {
      busy.current = false;
      if (active.current) setPending(false);
    }
  };
  async function saveGovernance(task: () => Promise<void>, success: string) {
    if (!model.canManage || role !== 'ADMIN' || classroom?.status !== 'ACTIVE' || busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');
    setNotice('');
    try {
      await task();
      if (active.current) {
        setEditOpen(false);
        setTransferOpen(false);
        setNotice(success);
      }
    } catch (failure) {
      if (active.current) setError(classroomError(failure));
    } finally {
      busy.current = false;
      if (active.current) setPending(false);
    }
  }

  async function transferOwner(targetTeacherId: string) {
    await saveGovernance(async () => {
      if (source.classroom === 'mock') {
        if (!source.mockStore) throw new Error('Classroom demo is unavailable.');
        source.mockStore.transferOwnership(classId, targetTeacherId);
        return;
      }
      await classroomApi.transferOwner(classId, targetTeacherId);
      await client.cancelQueries({ queryKey: classroomKeys.all });
      patchClassroomFields(client, classId, { ownerId: targetTeacherId });
      void client.invalidateQueries({ queryKey: classroomKeys.all });
      void client.invalidateQueries({ queryKey: adminAuditKeys.all });
    }, 'Ownership transferred.');
  }

  async function editInfo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = { name: name.trim(), description: description.trim() };
    if (!fields.name) {
      setError('Classroom name is required.');
      return;
    }
    await saveGovernance(async () => {
      if (source.classroom === 'mock') {
        if (!source.mockStore) throw new Error('Classroom demo is unavailable.');
        source.mockStore.updateClassroom(classId, fields);
        return;
      }
      const updated = await classroomApi.update(classId, fields);
      await client.cancelQueries({ queryKey: classroomKeys.all });
      patchClassroomFields(client, classId, { name: updated.name, description: updated.description });
      void client.invalidateQueries({ queryKey: classroomKeys.all });
      void client.invalidateQueries({ queryKey: ['dashboard'] });
      void client.invalidateQueries({ queryKey: adminAuditKeys.all });
    }, 'Classroom updated.');
  }

  if (!classroom || !model.canAccess) return null;
  const previewAllowed = role === 'TEACHER' && source.authRole === 'TEACHER' && classroom.ownerId === model.persona.id;
  const settingsModal = role !== 'ADMIN' && settingsOpen && model.canManage && (
    <ClassroomSettingsModal
      isOpen={true}
      model={model}
      onClose={() => setSettingsOpen(false)}
      onRequestArchive={() => request('archive')}
      onRequestRestore={() => request('restore')}
      onRequestDelete={() => request('delete')}
      hasExternalConfirmation={Boolean(confirmation)}
    />
  );
  const modal = confirmation && <ConfirmationModal isOpen {...confirmations(source.classroom === 'backend')[confirmation]} isConfirming={pending} errorMessage={error}
    onConfirm={confirm} onCancel={() => { if (!busy.current) { setConfirmation(null); setError(''); } }} />;
  if (role === 'ADMIN') {
    if (!model.canManage) return null;
    const demo = source.classroom === 'mock';
    const archived = classroom.status === 'ARCHIVED';
    const retained = source.mockStore?.getClassroom(classId)?.members.length ?? 0;
    const deletionPolicy = demo && retained > 0 ? 'Deletion disabled: classroom has retained student records. Archive instead.'
      : !demo && model.counts.members.status === 'ready' && (model.counts.members.value ?? 0) > 0
        ? 'Deletion disabled: classroom has active enrolled students. Archive instead.' : undefined;
    const teachers = demo ? source.mockStore?.teachers ?? []
      : (teacherDirectory?.data ?? []).filter(teacher => teacher.status === 'ACTIVE').map(teacher => ({
        ...teacher, role: 'TEACHER' as const, fullName: teacher.fullName || teacher.username,
      }));
    const owner = teacherDirectory?.data?.find(teacher => teacher.id === classroom.ownerId);
    const transferClassroom = 'members' in classroom ? classroom : {
      ...classroom, description: classroom.description ?? '', classCode: classroom.classCode ?? '',
      ownerName: owner?.fullName || owner?.username || classroom.ownerId, ownerEmail: owner?.email ?? '',
      members: [], joinRequests: [], invitations: [],
    };

    return <>
      <div className="flex flex-wrap items-center lg:justify-end gap-2">
        <Button variant="outline" size="sm" disabled={pending || archived || (!demo && teacherDirectory?.isPending)}
          title={archived ? 'Unarchive the classroom to transfer ownership.' : undefined}
          onClick={() => { setError(''); setNotice(''); setTransferOpen(true); }}
          leftIcon={<Share2 size={14} aria-hidden="true" />}>Transfer Owner</Button>
        <Button variant="outline" size="sm" disabled={pending} onClick={() => request(archived ? 'restore' : 'archive')}
          leftIcon={archived ? <ArchiveRestore size={14} aria-hidden="true" /> : <Archive size={14} aria-hidden="true" />}>
          {archived ? 'Unarchive' : 'Archive'}
        </Button>
        <Button variant="outline" size="sm" disabled={pending || archived}
          title={archived ? 'Unarchive the classroom to edit its information.' : undefined}
          onClick={() => { setError(''); setNotice(''); setName(classroom.name); setDescription(classroom.description ?? ''); setEditOpen(true); }}
          leftIcon={<Pencil size={14} aria-hidden="true" />}>Edit Info</Button>
        <Button variant="outline" size="sm" className="text-rose-300" disabled={pending || Boolean(deletionPolicy)}
          aria-describedby={deletionPolicy ? policyId : undefined} title={deletionPolicy}
          onClick={() => request('delete')} leftIcon={<Trash2 size={14} aria-hidden="true" />}>Delete</Button>
      </div>
      {deletionPolicy && <p id={policyId} className="text-xs text-[#A0A0A0] lg:text-right">{deletionPolicy}</p>}
      {notice && <p role="status" className="text-xs font-medium text-emerald-300 lg:text-right">{notice}</p>}
      {!demo && teacherDirectory?.isError && <p role="alert" className="text-xs text-rose-300 lg:text-right">
        Unable to load teacher accounts. <button type="button" className="underline text-white" onClick={() => void teacherDirectory.refetch()}>Retry</button>
      </p>}
      {error && !confirmation && !editOpen && !transferOpen && <p role="alert" className="text-xs text-rose-300 lg:text-right">{error}</p>}
      {typeof document !== 'undefined' && (modal || transferOpen) && createPortal(<>
        {transferOpen && <div ref={transferRef}>
          <TransferOwnershipModal isOpen classroom={transferClassroom} teachers={teachers}
            onClose={() => { if (!busy.current) { setTransferOpen(false); setError(''); } }} onTransfer={transferOwner} />
          {error && <p role="alert" className="fixed bottom-4 right-4 z-[60] max-w-md rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 shadow-lg">{error}</p>}
        </div>}
        {modal}
      </>, document.body)}
      <AdminSlideDrawer open={editOpen} onClose={() => { if (!busy.current) setEditOpen(false); }} title="Edit Classroom Info"
        footer={<button type="submit" form={editFormId} className="admin-btn admin-btn-primary" disabled={pending || archived || !name.trim()}>Save changes</button>}>
        <form id={editFormId} onSubmit={editInfo} className="space-y-4">
          <label className="block text-sm font-semibold">Classroom name
            <input className="admin-input mt-1 w-full" data-admin-initial-focus required maxLength={150} value={name} onChange={event => setName(event.target.value)} />
          </label>
          <label className="block text-sm font-semibold">Description
            <textarea className="admin-input mt-1 w-full" rows={4} maxLength={2000} value={description} onChange={event => setDescription(event.target.value)} />
          </label>
          {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
        </form>
      </AdminSlideDrawer>
    </>;
  }

  const overlays = (settingsModal || modal) && (
    <>
      {settingsModal}
      {modal}
    </>
  );
  return <>
    <div className="flex flex-wrap items-center gap-2">
      {previewAllowed && (!source.isPreview || showPreviewExit) && <Button variant="outline" size="sm" onClick={togglePreview} disabled={pending} leftIcon={<Eye size={14} aria-hidden="true" />}>{source.isPreview ? 'Exit preview' : 'Preview as student'}</Button>}
      {model.canManageEnrollment && classroom.status === 'ACTIVE' && <Button variant="outline" size="sm" disabled={pending} onClick={() => navigate(`${href('members')}&action=add`)} leftIcon={<Plus size={14} aria-hidden="true" />}>Add Student</Button>}
      {model.canManage && (classroom.status === 'ACTIVE'
        ? <Button variant="outline" size="sm" disabled={pending} onClick={() => request('archive')} leftIcon={<Archive size={14} aria-hidden="true" />}>Archive</Button>
        : <Button variant="outline" size="sm" disabled={pending} onClick={() => request('restore')} leftIcon={<ArchiveRestore size={14} aria-hidden="true" />}>{source.classroom === 'backend' ? 'Unarchive' : 'Restore'}</Button>)}
      {model.canManage && <Button variant="outline" size="sm" disabled={pending} onClick={() => setSettingsOpen(true)} leftIcon={<Settings size={14} aria-hidden="true" />}>Settings</Button>}
      {role === 'STUDENT' && !source.isPreview && <Button variant="outline" size="sm" disabled={pending} onClick={() => request('leave')} leftIcon={<LogOut size={14} aria-hidden="true" />}>Leave Classroom</Button>}
      {notice && <span role="status" className="w-full text-xs">{notice}</span>}
    </div>
    {overlays && (typeof document === 'undefined' ? overlays : createPortal(overlays, document.body))}
  </>;
}
