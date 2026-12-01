import { useEffect, useId, useRef } from 'react';
import { Button } from '@/components/ui/Button';

export function StatusChangeConfirm({ title, message, pending, error, onConfirm, onCancel }: {
  title: string;
  message: string;
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    const scope = element?.closest('main');
    element?.showModal();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
      else scope?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"], button[aria-pressed="true"]')?.focus();
    };
  }, []);
  return <dialog ref={dialog} aria-labelledby={`${id}-title`} aria-describedby={`${id}-message`}
    className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-950/50"
    onCancel={event => { event.preventDefault(); if (!pending) onCancel(); }}>
    <h2 id={`${id}-title`} className="text-lg font-bold">{title}</h2>
    <p id={`${id}-message`} className="mt-3 text-sm leading-relaxed text-slate-600">{message}</p>
    {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
    <div className="mt-6 flex justify-end gap-2">
      <Button type="button" autoFocus size="sm" variant="outline" disabled={pending} onClick={onCancel}>Cancel</Button>
      <Button type="button" size="sm" disabled={pending} isLoading={pending} onClick={onConfirm}>Confirm</Button>
    </div>
  </dialog>;
}
