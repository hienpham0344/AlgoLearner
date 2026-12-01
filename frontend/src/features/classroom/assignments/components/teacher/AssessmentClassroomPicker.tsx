import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import type { ClassroomRecord } from '../../../api/classroomApi';
import type { AssessmentKind } from '../../hooks/useTeacherAssessmentHub';

interface AssessmentClassroomPickerProps {
  kind: AssessmentKind;
  classrooms: ClassroomRecord[];
  initialClassroomId: string;
  onContinue: (classroomId: string) => void;
  onClose: () => void;
}

export function AssessmentClassroomPicker({ kind, classrooms, initialClassroomId, onContinue, onClose }: AssessmentClassroomPickerProps) {
  const [classroomId, setClassroomId] = useState(initialClassroomId);
  const dialog = useRef<HTMLDivElement>(null);
  const noun = kind === 'assignments' ? 'assignment' : 'quiz';
  const eligible = classrooms.filter(classroom => classroom.status === 'ACTIVE');
  const selected = eligible.find(classroom => classroom.id === classroomId);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.querySelector<HTMLElement>('[role="combobox"]')?.focus();
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        // Let the Select close its portal before closing the entire dialog.
        if (document.querySelector('[role="listbox"]')) return;
        onClose();
      }
      if (event.key !== 'Tab') return;
      const elements = dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled)');
      if (!elements?.length) return;
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
    document.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKey);
      previousFocus?.focus();
    };
  }, [onClose]);

  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
    <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="assessment-picker-title"
      className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
      <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
        <h2 id="assessment-picker-title" className="text-base font-bold text-slate-900">Create {noun}</h2>
        <button type="button" aria-label="Close dialog" onClick={onClose}
          className="rounded-lg p-1 text-slate-600 hover:bg-slate-100"><X size={18} /></button>
      </div>
      <form className="space-y-4 p-6" onSubmit={event => { event.preventDefault(); if (selected) onContinue(selected.id); }}>
        <p className="text-xs text-slate-600">Choose the classroom for this {noun}. You can configure its content and settings next.</p>
        <div>
          <label htmlFor="new-assessment-classroom" className="mb-1 block text-xs font-semibold text-slate-700">Classroom for new {noun}</label>
          <Select id="new-assessment-classroom" value={classroomId} onValueChange={setClassroomId} disabled={!eligible.length}>
            <option value="">Select a classroom</option>
            {eligible.map(classroom => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}
          </Select>
        </div>
        {!eligible.length && <p className="text-xs text-slate-600">Create or reactivate a classroom before adding coursework.</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button type="submit" size="sm" disabled={!selected}>Continue</Button>
        </div>
      </form>
    </div>
  </div>;
}
