import React, { useLayoutEffect, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface FloatingPortalPopoverProps {
  open: boolean;
  anchorEl: HTMLElement | null;
  onClose: () => void;
  align?: 'start' | 'end';
  matchWidth?: boolean;
  minWidth?: number;
  maxWidth?: number;
  maxHeight?: number;
  role: 'menu' | 'listbox';
  ariaLabel?: string;
  ariaLabelledBy?: string;
  id?: string;
  className?: string;
  children: React.ReactNode;
}

const VIEWPORT_PADDING = 14;
const TRIGGER_GAP = 6;

/**
 * Shared Portal-based floating popover anchored dynamically to a trigger button.
 * Renders directly inside document.body so restrictive containers never clip items,
 * automatically flips upward near the bottom viewport edge, and clamps horizontally
 * inside the viewport with 14px collision padding.
 */
export const FloatingPortalPopover: React.FC<FloatingPortalPopoverProps> = ({
  open,
  anchorEl,
  onClose,
  align = 'end',
  matchWidth = false,
  minWidth = 196,
  maxWidth = 340,
  maxHeight = 300,
  role,
  ariaLabel,
  ariaLabelledBy,
  id,
  className = '',
  children,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width?: number;
    maxH: number;
    side: 'top' | 'bottom';
    ready: boolean;
  }>({
    top: -9999,
    left: -9999,
    maxH: maxHeight,
    side: 'bottom',
    ready: false,
  });

  useLayoutEffect(() => {
    if (!open || !anchorEl) {
      setCoords(prev => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }

    const updatePosition = () => {
      const panel = panelRef.current;
      if (!anchorEl || !panel) return;

      const anchorRect = anchorEl.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      const measuredW = matchWidth
        ? Math.max(minWidth, anchorRect.width)
        : Math.max(minWidth, Math.min(panel.offsetWidth || minWidth, Math.min(maxWidth, vw - VIEWPORT_PADDING * 2)));

      const naturalH = panel.scrollHeight || 160;
      const spaceBelow = Math.max(80, vh - anchorRect.bottom - TRIGGER_GAP - VIEWPORT_PADDING);
      const spaceAbove = Math.max(80, anchorRect.top - TRIGGER_GAP - VIEWPORT_PADDING);

      const shouldFlipUp = spaceBelow < Math.min(naturalH, maxHeight) && spaceAbove > spaceBelow;
      const side: 'top' | 'bottom' = shouldFlipUp ? 'top' : 'bottom';
      const availH = Math.min(maxHeight, side === 'top' ? spaceAbove : spaceBelow);
      const clampedH = Math.min(naturalH, availH);

      const rawTop =
        side === 'top'
          ? anchorRect.top - clampedH - TRIGGER_GAP
          : anchorRect.bottom + TRIGGER_GAP;
      const top = Math.max(
        VIEWPORT_PADDING,
        Math.min(rawTop, vh - clampedH - VIEWPORT_PADDING),
      );

      let rawLeft =
        matchWidth || align === 'start'
          ? anchorRect.left
          : anchorRect.right - measuredW;
      const left = Math.max(
        VIEWPORT_PADDING,
        Math.min(rawLeft, vw - measuredW - VIEWPORT_PADDING),
      );

      setCoords({
        top,
        left,
        width: matchWidth ? anchorRect.width : undefined,
        maxH: availH,
        side,
        ready: true,
      });
    };

    updatePosition();
    const raf = window.requestAnimationFrame(updatePosition);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, anchorEl, align, matchWidth, minWidth, maxWidth, maxHeight]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (anchorEl?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        anchorEl?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, anchorEl, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={panelRef}
      id={id}
      role={role}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      className={`ps-floating-portal-menu ${className}`.trim()}
      data-side={coords.side}
      data-ready={coords.ready ? 'true' : 'false'}
      style={{
        position: 'fixed',
        top: `${coords.top}px`,
        left: `${coords.left}px`,
        ...(coords.width ? { width: `${coords.width}px` } : { minWidth: `${minWidth}px`, maxWidth: `min(${maxWidth}px, calc(100vw - 28px))` }),
        maxHeight: `${coords.maxH}px`,
      }}
      onClick={event => event.stopPropagation()}
    >
      {children}
    </div>,
    document.body,
  );
};

