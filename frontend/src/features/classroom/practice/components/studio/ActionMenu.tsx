import React, { useEffect, useId, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { FloatingPortalPopover } from './FloatingPortalPopover';

export interface ActionMenuItem {
  id: string;
  label: string;
  tone?: 'default' | 'danger';
  disabled?: boolean;
  onSelect: () => void;
}

interface ActionMenuProps {
  items: ActionMenuItem[];
  triggerLabel: string;
  triggerContent?: React.ReactNode;
  triggerClassName?: string;
  align?: 'start' | 'end';
  disabled?: boolean;
}

/**
 * Portal-backed contextual dropdown menu with collision-aware positioning,
 * Arrow/Home/End/Escape keyboard navigation, and focus restoration.
 */
export const ActionMenu: React.FC<ActionMenuProps> = ({
  items,
  triggerLabel,
  triggerContent,
  triggerClassName = 'ps-icon-btn',
  align = 'end',
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      const firstEnabled = itemRefs.current.find(el => el && !el.disabled);
      firstEnabled?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  const moveFocus = (currentIdx: number, delta: 1 | -1) => {
    const enabledIndices = items
      .map((item, idx) => (!item.disabled ? idx : -1))
      .filter(idx => idx !== -1);
    if (enabledIndices.length === 0) return;
    const pos = enabledIndices.indexOf(currentIdx);
    const nextPos = pos === -1 ? 0 : (pos + delta + enabledIndices.length) % enabledIndices.length;
    itemRefs.current[enabledIndices[nextPos]]?.focus();
  };

  if (items.length === 0) return null;

  return (
    <div
      className="ps-menu-root"
      onClick={event => event.stopPropagation()}
      onKeyDown={event => event.stopPropagation()}
    >
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        onClick={event => {
          event.stopPropagation();
          setOpen(prev => !prev);
        }}
      >
        {triggerContent ?? <MoreHorizontal size={16} aria-hidden="true" />}
      </button>

      <FloatingPortalPopover
        id={menuId}
        role="menu"
        ariaLabel={triggerLabel}
        open={open}
        anchorEl={triggerRef.current}
        align={align}
        onClose={() => setOpen(false)}
      >
        {items.map((item, idx) => (
          <button
            key={item.id}
            ref={el => {
              itemRefs.current[idx] = el;
            }}
            type="button"
            role="menuitem"
            className="ps-portal-menu-item"
            data-tone={item.tone ?? 'default'}
            disabled={item.disabled}
            onClick={event => {
              event.stopPropagation();
              setOpen(false);
              item.onSelect();
            }}
            onKeyDown={event => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                moveFocus(idx, 1);
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                moveFocus(idx, -1);
              } else if (event.key === 'Home') {
                event.preventDefault();
                itemRefs.current.find(el => el && !el.disabled)?.focus();
              } else if (event.key === 'End') {
                event.preventDefault();
                [...itemRefs.current].reverse().find(el => el && !el.disabled)?.focus();
              }
            }}
          >
            <span>{item.label}</span>
          </button>
        ))}
      </FloatingPortalPopover>
    </div>
  );
};
