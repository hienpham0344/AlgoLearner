import React, { useEffect, useId, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';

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
 * Accessible popover menu with Escape handling, outside-click dismissal,
 * ArrowUp/ArrowDown keyboard focus movement, and automatic focus restoration.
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
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const firstEnabled = itemRefs.current.find(el => el && !el.disabled);
    firstEnabled?.focus();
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
      ref={rootRef}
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

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={triggerLabel}
          className="ps-menu-popover"
          data-align={align}
        >
          {items.map((item, idx) => (
            <button
              key={item.id}
              ref={el => {
                itemRefs.current[idx] = el;
              }}
              type="button"
              role="menuitem"
              className="ps-menu-item"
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
                }
              }}
            >
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

