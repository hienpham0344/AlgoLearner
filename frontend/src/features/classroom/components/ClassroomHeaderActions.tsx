import { useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { Archive, ArchiveRestore, Eye, LogOut, Plus, Settings, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { classroomApi, classroomError, classroomKeys } from '../api/classroomApi';
import { patchClassroomFields, removeClassroomRecord } from '../api/classroomCache';
import { useClassroomSource } from '../context/ClassroomSourceContext';
import type { ClassroomShellModel } from '../hooks/useClassroomShellData';
import { classroomHref } from '../navigation/classroomNavigation';
import { ClassroomSettingsModal } from './ClassroomSettingsModal';
import { ConfirmationModal } from './ConfirmationModal';

type Action = 'archive' | 'restore' | 'leave' | 'delete';
const confirmations = (backend: boolean): Record<Action, { title: string; description: string; confirmLabel: string; variant: 'warning' | 'danger' }> => ({
  archive: { title: 'Archive Classroom?', description: 'The classroom will become read-only. Existing learning records will be preserved.', confirmLabel: 'Archive Classroom', variant: 'warning' },
  restore: backend
    ? { title: 'Unarchive Classroom?', description: 'The classroom will become active again. Existing learning records will be preserved.', confirmLabel: 'Unarchive Classroom', variant: 'warning' }
    : { title: 'Restore Classroom?', description: 'The classroom will become active again. Existing learning records will be preserved.', confirmLabel: 'Restore Classroom', variant: 'warning' },
  leave: { title: 'Leave Classroom?', description: 'You will lose access to this classroom. Your previous learning records will be preserved.', confirmLabel: 'Leave Classroom', variant: 'danger' },
  delete: { title: 'Permanently Delete Classroom?', description: 'This action cannot be undone. The server will refuse deletion when retained classroom data must be preserved.', confirmLabel: 'Delete Classroom', variant: 'danger' },
});

export function ClassroomHeaderActions({ model, showPreviewExit = true }: { model: ClassroomShellModel; showPreviewExit?: boolean }) {
  const source = useClassroomSource();
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [confirmation, setConfirmation] = useState<Action | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const busy = useRef(false);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => { setConfirmation(null); setSettingsOpen(false); setError(''); setNotice(''); }, [model.classId, source.isPreview]);
  useEffect(() => {
    if (!model.canManage || source.isPreview) return;
    const params = new URLSearchParams(location.search);
    const tab = params.get('tab')?.toLowerCase();
    if (tab === 'settings' || tab === 'security' || tab === 'code') {
      setSettingsOpen(true);
      params.delete('tab');
      const query = params.toString();
      navigate({ pathname: location.pathname, search: query ? `?${query}` : '', hash: location.hash }, { replace: true });
    }
  }, [model.canManage, source.isPreview, location.pathname, location.search, location.hash, navigate]);
  const { classroom, role, classId } = model;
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
  if (!classroom || !model.canAccess) return null;
  const previewAllowed = role === 'TEACHER' && source.authRole === 'TEACHER' && classroom.ownerId === model.persona.id;
  const settingsModal = settingsOpen && model.canManage && (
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
      {model.canManage && role === 'ADMIN' && <Button variant="outline" size="sm" disabled={pending} onClick={() => setSettingsOpen(true)} leftIcon={<Share2 size={14} aria-hidden="true" />}>Transfer Owner</Button>}
      {model.canManage && <Button variant="outline" size="sm" disabled={pending} onClick={() => setSettingsOpen(true)} leftIcon={<Settings size={14} aria-hidden="true" />}>Settings</Button>}
      {role === 'STUDENT' && !source.isPreview && <Button variant="outline" size="sm" disabled={pending} onClick={() => request('leave')} leftIcon={<LogOut size={14} aria-hidden="true" />}>Leave Classroom</Button>}
      {notice && <span role="status" className="w-full text-xs">{notice}</span>}
    </div>
    {overlays && (typeof document === 'undefined' ? overlays : createPortal(overlays, document.body))}
  </>;
}
