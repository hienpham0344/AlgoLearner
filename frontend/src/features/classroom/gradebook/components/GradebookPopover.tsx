import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface GradebookPopoverProps {
  label: string;
  children: ReactNode;
  icon?: ReactNode;
  align?: 'start' | 'end';
  className?: string;
  width?: number;
}

export function GradebookPopover({ label, children, icon, align = 'start', className = '', width: preferredWidth = 260 }: GradebookPopoverProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0, width: 240 });
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const anchor = triggerRef.current?.getBoundingClientRect();
      if (!anchor) return;
      const width = Math.min(preferredWidth, window.innerWidth - 24);
      const preferredLeft = align === 'end' ? anchor.right - width : anchor.left;
      const height = panelRef.current?.offsetHeight ?? 0;
      const below = anchor.bottom + 6;
      const top = below + height > window.innerHeight - 12 && anchor.top - height - 6 >= 12
        ? anchor.top - height - 6 : Math.min(below, window.innerHeight - height - 12);
      setPosition({ top: Math.max(12, top),
        left: Math.max(12, Math.min(preferredLeft, window.innerWidth - width - 12)), width });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    panelRef.current?.querySelector<HTMLElement>('button:not([disabled]), input:not([disabled])')?.focus({ preventScroll: true });
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open, align, preferredWidth]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); close(); }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || !panelRef.current?.contains(document.activeElement)) return;
      const choices = [...panelRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])')];
      if (!choices.length) return;
      event.preventDefault();
      const current = choices.indexOf(document.activeElement as HTMLElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? choices.length - 1
        : (current + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length;
      choices[next]?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', keys, true);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', keys, true); };
  }, [open, close]);

  return <>
    <button ref={triggerRef} type="button" className={`gb-popover-trigger ${className}`} aria-expanded={open} aria-controls={open ? panelId : undefined}
      aria-haspopup="menu" onClick={() => setOpen(value => !value)}>{icon}{label}</button>
    {open && createPortal(<div ref={panelRef} id={panelId} className="gb-popover-panel" role="menu" aria-label={label}
      style={position} onClick={event => { if ((event.target as HTMLElement).closest('[data-close-popover]')) close(); }}>
      {children}
    </div>, document.body)}
  </>;
}
