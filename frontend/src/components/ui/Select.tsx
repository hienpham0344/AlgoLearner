import { Children, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import './select.css';

interface SelectProps {
  id: string;
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
  size?: 'md' | 'sm';
  children: ReactNode;
}

export function Select({ id, value, onValueChange, disabled, size = 'md', children }: SelectProps) {
  const listId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const search = useRef({ text: '', time: 0 });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState<CSSProperties>({ left: 0, top: 0, width: 0, maxHeight: 280 });
  const options = Children.toArray(children).flatMap(child =>
    isValidElement<{ value: string; children: ReactNode; disabled?: boolean }>(child)
      ? [{ value: child.props.value, label: child.props.children, disabled: child.props.disabled }]
      : []
  );
  const selected = options.findIndex(option => option.value === value);

  function show() {
    setActive(Math.max(0, selected));
    setOpen(true);
  }

  function choose(index: number) {
    const option = options[index];
    if (!option || option.disabled) return;
    onValueChange(option.value);
    setOpen(false);
    button.current?.focus();
  }

  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const rect = button.current.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const height = Math.min(280, Math.max(below, above));
    const upward = below < Math.min(280, options.length * 44 + 12) && above > below;
    setPosition({
      left: rect.left,
      width: rect.width,
      ...(upward ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
      maxHeight: height,
    });
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: Event) {
      if (event.target instanceof Node &&
          (button.current?.contains(event.target) || menu.current?.contains(event.target))) return;
      setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [open]);

  useEffect(() => {
    menu.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const available = options.flatMap((option, index) => option.disabled ? [] : [index]);
      if (!available.length) return;
      const current = available.indexOf(active);
      let next = selected;
      if (open) {
        const direction = event.key === 'ArrowUp' ? -1 : 1;
        next = available[(current + direction + available.length) % available.length];
      }
      if (event.key === 'Home') next = available[0];
      if (event.key === 'End') next = available[available.length - 1];
      setActive(Math.max(0, next));
      setOpen(true);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open) choose(active);
      else show();
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      if (open && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
      }
      setOpen(false);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      const text = (now - search.current.time < 700 ? search.current.text : '') + event.key.toLowerCase();
      search.current = { text, time: now };
      const index = options.findIndex(option => !option.disabled && String(option.label).toLowerCase().startsWith(text));
      if (index >= 0) {
        event.preventDefault();
        setActive(index);
        setOpen(true);
      }
    }
  }

  return (
    <>
      <button
        ref={button}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? listId + '-' + active : undefined}
        disabled={disabled}
        className={size === 'sm' ? 'form-select-trigger form-select-trigger--sm' : 'form-select-trigger'}
        onClick={() => open ? setOpen(false) : show()}
        onKeyDown={handleKeyDown}
        onBlur={() => setOpen(false)}
      >
        <span className="form-select-value">{options[selected]?.label}</span>
        <ChevronDown size={16} aria-hidden="true" className="form-select-chevron" />
      </button>
      {open && createPortal(
        <div
          ref={menu}
          id={listId}
          role="listbox"
          aria-labelledby={id}
          className="form-select-menu"
          style={position}
          onMouseDown={event => event.preventDefault()}
        >
          {options.map((option, index) => (
            <div
              key={option.value}
              id={listId + '-' + index}
              role="option"
              aria-selected={option.value === value}
              aria-disabled={option.disabled || undefined}
              data-active={active === index}
              className="form-select-option"
              onPointerMove={() => !option.disabled && setActive(index)}
              onClick={() => choose(index)}
            >
              <span>{option.label}</span>
              {option.value === value && <Check size={16} aria-hidden="true" />}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
