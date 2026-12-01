import React, { useState } from 'react';
import { X, Copy } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { classroomApi, classroomError, classroomKeys } from '../../../api/classroomApi';
import { assignmentError } from '../../api/assignmentApi';

interface CloneAssignmentModalProps {
  isOpen: boolean;
  sourceClassroomId: string;
  onClose: () => void;
  onClone: (targetClassroomId: string) => Promise<void>;
  isLoading?: boolean;
}

export const CloneAssignmentModal: React.FC<CloneAssignmentModalProps> = ({
  isOpen,
  sourceClassroomId,
  onClose,
  onClone,
  isLoading = false,
}) => {
  const [targetClassroomId, setTargetClassroomId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { user } = useAuth();
  const classroomsQuery = useQuery({
    queryKey: classroomKeys.cloneTargets(user?.id ?? ''),
    queryFn: async () => {
      const firstPage = await classroomApi.list(0);
      const remainingPages = await Promise.all(
        Array.from({ length: Math.max(0, firstPage.pagination.totalPages - 1) }, (_, index) =>
          classroomApi.list(index + 1)
        )
      );
      return [firstPage, ...remainingPages].flatMap(page => page.items);
    },
    enabled: isOpen && user?.role === 'TEACHER',
    retry: false,
  });
  const classrooms = (classroomsQuery.data ?? []).filter(classroom =>
    classroom.id !== sourceClassroomId && classroom.status === 'ACTIVE' && classroom.ownerId === user?.id
  );
  const selectedClassroom = classrooms.find(classroom => classroom.id === targetClassroomId);
  const selectionDisabled = isLoading || classroomsQuery.isFetching || classroomsQuery.isError || classrooms.length === 0;

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading || classroomsQuery.isFetching || classroomsQuery.isError) return;
    if (!selectedClassroom) {
      setError('Please select a target classroom.');
      return;
    }

    try {
      setError(null);
      await onClone(selectedClassroom.id);
      onClose();
    } catch (err) {
      setError(assignmentError(err));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="clone-assignment-title"
    >
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Copy size={18} className="text-slate-700" />
            <h3 id="clone-assignment-title" className="text-base font-bold text-slate-900">
              Clone Assignment
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            This will copy the assignment settings and questions into a new <strong>Draft</strong> assignment in the
            target classroom. Student submissions and grade history will not be copied.
          </p>

          <div>
            <label htmlFor="target-class-id" className="block text-xs font-bold text-slate-700 mb-1">
              Target Classroom <span className="text-rose-500">*</span>
            </label>
            <Select
              id="target-class-id"
              value={targetClassroomId}
              onValueChange={(value) => {
                setTargetClassroomId(value);
                setError(null);
              }}
              disabled={selectionDisabled}
            >
              <option value="" disabled>Select a classroom</option>
              {classrooms.map(classroom => (
                <option key={classroom.id} value={classroom.id}>{classroom.name}</option>
              ))}
            </Select>
            {classroomsQuery.isFetching && (
              <p role="status" className="text-xs text-slate-500 mt-2">Loading classrooms…</p>
            )}
            {classroomsQuery.isError && (
              <div className="mt-2 space-y-2">
                <p role="alert" className="text-xs text-rose-600">{classroomError(classroomsQuery.error)}</p>
                <Button type="button" variant="outline" size="sm" className="text-slate-700 border-slate-300 hover:bg-slate-100 hover:border-slate-400 focus-visible:ring-offset-white" onClick={() => void classroomsQuery.refetch()}>
                  Retry loading classrooms
                </Button>
              </div>
            )}
            {!classroomsQuery.isFetching && !classroomsQuery.isError && classrooms.length === 0 && (
              <p role="status" className="text-xs text-slate-600 mt-2">No other active classrooms available.</p>
            )}
            {error && <p role="alert" className="text-xs text-rose-600 mt-1">{error}</p>}
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <Button type="button" variant="outline" size="sm" className="text-slate-700 border-slate-300 hover:bg-slate-100 hover:border-slate-400 focus-visible:ring-offset-white" onClick={onClose} disabled={isLoading}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={selectionDisabled || !selectedClassroom}>
              {isLoading ? 'Cloning...' : 'Clone Assignment'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
