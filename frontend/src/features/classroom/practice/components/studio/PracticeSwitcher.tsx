import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import type { PracticeSummary } from '../../types';
import { formatPracticeStatusLabel } from '../../utils/practiceFormatters';

interface PracticeSwitcherProps {
  practices: PracticeSummary[];
  currentPracticeId: string;
  currentTitle: string;
  recentIds: string[];
  onSelect: (practiceId: string) => void;
}

/**
 * Raycast/Linear-inspired searchable exercise switcher popover.
 * Lets teachers jump between exercises cleanly without keeping a permanent dark roster open.
 */
export const PracticeSwitcher: React.FC<PracticeSwitcherProps> = ({
  practices,
  currentPracticeId,
  currentTitle,
  recentIds,
  onSelect,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(0);

  const anchorRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const dialogId = useId();

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (!anchorRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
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
    if (open) {
      setQuery('');
      setHighlightedIdx(0);
      window.setTimeout(() => searchInputRef.current?.focus(), 0);
    }
  }, [open]);

  const { recentItems, otherItems, flatItems } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? practices.filter(p => p.title.toLowerCase().includes(q))
      : practices;

    const recentSet = new Set(recentIds);
    const recent = filtered.filter(p => recentSet.has(p.id) || p.id === currentPracticeId);
    const rest = filtered.filter(p => !recentSet.has(p.id) && p.id !== currentPracticeId);

    return {
      recentItems: q ? [] : recent.slice(0, 3),
      otherItems: q ? filtered : rest,
      flatItems: q ? filtered : [...recent.slice(0, 3), ...rest],
    };
  }, [practices, query, recentIds, currentPracticeId]);

  const handleSelectItem = (id: string) => {
    setOpen(false);
    if (id !== currentPracticeId) {
      onSelect(id);
    }
    triggerRef.current?.focus();
  };

  const renderItem = (item: PracticeSummary, flatIndex: number) => {
    const isCurrent = item.id === currentPracticeId;
    const isHighlighted = flatIndex === highlightedIdx;
    return (
      <button
        key={item.id}
        type="button"
        role="option"
        aria-selected={isCurrent}
        className="ps-switcher-option"
        data-highlighted={isHighlighted ? 'true' : 'false'}
        onMouseEnter={() => setHighlightedIdx(flatIndex)}
        onClick={() => handleSelectItem(item.id)}
      >
        <div className="ps-switcher-option-main">
          <span className="ps-status-dot" data-status={item.status} aria-hidden="true" />
          <span className="ps-switcher-option-title">{item.title}</span>
        </div>
        <div className="ps-switcher-option-right">
          <span className="ps-switcher-status-text">{formatPracticeStatusLabel(item.status)}</span>
          {isCurrent && <Check size={14} aria-hidden="true" className="ps-switcher-check" />}
        </div>
      </button>
    );
  };

  return (
    <div ref={anchorRef} className="ps-popover-anchor">
      <button
        ref={triggerRef}
        type="button"
        className="ps-switcher-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? dialogId : undefined}
        onClick={() => setOpen(prev => !prev)}
      >
        <span>Switch exercise</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>

      {open && (
        <div
          id={dialogId}
          className="ps-switcher-popover"
          role="dialog"
          aria-label={`Switch from ${currentTitle}`}
        >
          <label className="ps-switcher-search">
            <Search size={14} aria-hidden="true" />
            <span className="sr-only">Search exercises</span>
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              placeholder="Search exercises…"
              onChange={event => {
                setQuery(event.target.value);
                setHighlightedIdx(0);
              }}
              onKeyDown={event => {
                if (flatItems.length === 0) return;
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setHighlightedIdx(idx => (idx + 1) % flatItems.length);
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setHighlightedIdx(idx => (idx - 1 + flatItems.length) % flatItems.length);
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  const chosen = flatItems[highlightedIdx] ?? flatItems[0];
                  if (chosen) handleSelectItem(chosen.id);
                }
              }}
            />
          </label>

          <div className="ps-switcher-results" role="listbox" aria-label="Classroom exercises">
            {flatItems.length === 0 ? (
              <p className="ps-switcher-empty">No exercises match “{query.trim()}”.</p>
            ) : (
              <>
                {recentItems.length > 0 && (
                  <div className="ps-switcher-group">
                    <div className="ps-switcher-group-label">Recent</div>
                    {recentItems.map((item, idx) => renderItem(item, idx))}
                  </div>
                )}
                {otherItems.length > 0 && (
                  <div className="ps-switcher-group">
                    {!query.trim() && <div className="ps-switcher-group-label">All exercises</div>}
                    {otherItems.map((item, idx) =>
                      renderItem(item, recentItems.length + idx),
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

