import React, { useEffect, useRef, useState } from 'react';
import type { FocusPreviewMode } from './focusWorkspaceTypes';

interface FocusSplitPaneProps {
  mode: FocusPreviewMode;
  onSplitSupportChange: (supported: boolean) => void;
  editor: React.ReactNode;
  preview: React.ReactNode;
}

const STORAGE_KEY = 'ps-focus-editor-ratio';
const MIN_EDITOR_PX = 420;
const MIN_PREVIEW_PX = 340;
const DIVIDER_PX = 8;
const DEFAULT_EDITOR_RATIO = 0.57;

function readSavedRatio(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed >= 0.35 && parsed <= 0.78) {
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_EDITOR_RATIO;
}

/**
 * Adaptive IDE Split Container with Pointer + Keyboard Resizing.
 * Uses ResizeObserver on actual container width to enforce 420px min editor and 340px
 * min preview targets without horizontal page overflow, automatically switching to single-pane
 * focus mode when available workspace width cannot cleanly fit both panes side by side.
 */
export const FocusSplitPane: React.FC<FocusSplitPaneProps> = ({
  mode,
  onSplitSupportChange,
  editor,
  preview,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(960);
  const [ratio, setRatio] = useState<number>(readSavedRatio);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const measure = () => {
      setContainerWidth(el.clientWidth);
    };
    measure();

    const ro = new ResizeObserver(entries => {
      for (const entry of entries) {
        setContainerWidth(entry.contentRect.width);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const canSplit = containerWidth >= MIN_EDITOR_PX + MIN_PREVIEW_PX + DIVIDER_PX;

  useEffect(() => {
    onSplitSupportChange(canSplit);
  }, [canSplit, onSplitSupportChange]);

  useEffect(() => {
    if (!dragging) return;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    return () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, [dragging]);

  const effectiveMode: FocusPreviewMode =
    mode === 'split' && !canSplit ? 'editor' : mode;

  const clampRatio = (rawRatio: number, width: number) => {
    if (width <= MIN_EDITOR_PX + MIN_PREVIEW_PX + DIVIDER_PX) return DEFAULT_EDITOR_RATIO;
    const minRatio = MIN_EDITOR_PX / width;
    const maxRatio = (width - MIN_PREVIEW_PX - DIVIDER_PX) / width;
    return Math.min(Math.max(rawRatio, minRatio), Math.max(minRatio, maxRatio));
  };

  const commitRatio = (nextRatio: number) => {
    const clamped = clampRatio(nextRatio, containerWidth);
    setRatio(clamped);
    try {
      window.localStorage.setItem(STORAGE_KEY, clamped.toFixed(4));
    } catch {
      // Ignore storage failures
    }
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!canSplit || effectiveMode !== 'split') return;
    event.preventDefault();
    const container = containerRef.current;
    if (!container) return;

    setDragging(true);
    const rect = container.getBoundingClientRect();

    const onMove = (moveEvent: PointerEvent) => {
      const offsetX = moveEvent.clientX - rect.left;
      const clamped = clampRatio(offsetX / rect.width, rect.width);
      setRatio(clamped);
    };

    const onUp = (upEvent: PointerEvent) => {
      const offsetX = upEvent.clientX - rect.left;
      commitRatio(offsetX / rect.width);
      setDragging(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleSeparatorKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!canSplit || effectiveMode !== 'split') return;
    const step = event.shiftKey ? 0.06 : 0.025;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      commitRatio(ratio - step);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      commitRatio(ratio + step);
    } else if (event.key === 'Home') {
      event.preventDefault();
      commitRatio(DEFAULT_EDITOR_RATIO);
    }
  };

  const clampedRatio = clampRatio(ratio, containerWidth);
  const editorBasis = `${(clampedRatio * 100).toFixed(2)}%`;
  const showEditor = effectiveMode === 'split' || effectiveMode === 'editor';
  const showPreview = effectiveMode === 'split' || effectiveMode === 'preview';

  return (
    <div
      ref={containerRef}
      className="ps-focus-split-host"
      data-mode={effectiveMode}
      data-dragging={dragging ? 'true' : 'false'}
    >
      {showEditor && (
        <section
          className="ps-focus-editor-region"
          style={
            effectiveMode === 'split'
              ? { flex: `0 0 calc(${editorBasis} - ${DIVIDER_PX / 2}px)`, minWidth: 0 }
              : { flex: '1 1 100%', minWidth: 0 }
          }
        >
          {editor}
        </section>
      )}

      {effectiveMode === 'split' && (
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label="Resize editor and preview panels"
          aria-valuenow={Math.round(clampedRatio * 100)}
          aria-valuemin={Math.round((MIN_EDITOR_PX / Math.max(containerWidth, 800)) * 100)}
          aria-valuemax={Math.round(((containerWidth - MIN_PREVIEW_PX - DIVIDER_PX) / Math.max(containerWidth, 800)) * 100)}
          className="ps-focus-resizer"
          onPointerDown={handlePointerDown}
          onKeyDown={handleSeparatorKeyDown}
          title="Drag or use Left/Right arrows to resize preview (Home resets)"
        >
          <span className="ps-focus-resizer-grip" aria-hidden="true" />
        </div>
      )}

      {showPreview && (
        <div
          className="ps-focus-preview-region"
          style={
            effectiveMode === 'split'
              ? { flex: '1 1 0%', minWidth: 0 }
              : { flex: '1 1 100%', minWidth: 0 }
          }
        >
          {preview}
        </div>
      )}
    </div>
  );
};
