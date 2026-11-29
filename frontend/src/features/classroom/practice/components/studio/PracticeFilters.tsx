import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import type { PracticeStatus } from '../../types';

export type LibraryStatusFilter = 'ALL' | PracticeStatus;
export type LibrarySortOrder = 'updated_desc' | 'created_desc' | 'title_asc';

const SORT_OPTIONS: Array<{ value: LibrarySortOrder; label: string }> = [
  { value: 'updated_desc', label: 'Recently updated' },
  { value: 'created_desc', label: 'Newest created' },
  { value: 'title_asc', label: 'Title (A–Z)' },
];

interface PracticeFiltersProps {
  statusFilter: LibraryStatusFilter;
  onStatusChange: (next: LibraryStatusFilter) => void;
  searchQuery: string;
  onSearchChange: (next: string) => void;
  sortOrder: LibrarySortOrder;
  onSortChange: (next: LibrarySortOrder) => void;
  counts: {
    all: number;
    published: number;
    draft: number;
    archived: number;
  };
}

/**
 * Cohesive Exercise Management Toolbar:
 * Uses semantic tab buttons with plain non-editable count spans inside a wrap-safe
 * non-scrolling rail (eliminating vertical overflow/spinner arrows at their root cause),
 * unified with search and an accessible custom Sort popover.
 */
export const PracticeFilters: React.FC<PracticeFiltersProps> = ({
  statusFilter,
  onStatusChange,
  searchQuery,
  onSearchChange,
  sortOrder,
  onSortChange,
  counts,
}) => {
  const [sortOpen, setSortOpen] = useState(false);
  const sortRef = useRef<HTMLDivElement | null>(null);
  const sortTriggerRef = useRef<HTMLButtonElement | null>(null);
  const sortOptionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const sortMenuId = useId();

  useEffect(() => {
    if (!sortOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!sortRef.current?.contains(event.target as Node)) {
        setSortOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setSortOpen(false);
        sortTriggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [sortOpen]);

  useEffect(() => {
    if (!sortOpen) return;
    const activeIdx = Math.max(
      0,
      SORT_OPTIONS.findIndex(o => o.value === sortOrder),
    );
    sortOptionRefs.current[activeIdx]?.focus();
  }, [sortOpen, sortOrder]);

  const activeSortLabel = SORT_OPTIONS.find(o => o.value === sortOrder)?.label ?? 'Sort';
  const tabs: Array<{ key: LibraryStatusFilter; label: string; count: number }> = [
    { key: 'ALL', label: 'All exercises', count: counts.all },
    { key: 'PUBLISHED', label: 'Published', count: counts.published },
    { key: 'DRAFT', label: 'Drafts', count: counts.draft },
    { key: 'ARCHIVED', label: 'Archived', count: counts.archived },
  ];

  return (
    <div className="ps-filter-bar">
      <div className="ps-segmented-tabs" role="tablist" aria-label="Filter exercises by status">
        {tabs.map(tab => {
          const active = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              className="ps-segmented-tab"
              data-active={active ? 'true' : 'false'}
              onClick={() => onStatusChange(tab.key)}
            >
              <span>{tab.label}</span>
              <span className="ps-segmented-count">{tab.count}</span>
            </button>
          );
        })}
      </div>

      <div className="ps-filter-controls">
        <label className="ps-search-input">
          <Search size={15} aria-hidden="true" className="ps-search-icon" />
          <span className="sr-only">Search exercises</span>
          <input
            type="search"
            value={searchQuery}
            onChange={event => onSearchChange(event.target.value)}
            placeholder="Search exercises…"
          />
          {searchQuery && (
            <button
              type="button"
              className="ps-search-clear"
              aria-label="Clear exercise search"
              onClick={() => onSearchChange('')}
            >
              <X size={13} aria-hidden="true" />
            </button>
          )}
        </label>

        <div ref={sortRef} className="ps-popover-anchor">
          <button
            ref={sortTriggerRef}
            type="button"
            className="ps-btn-secondary ps-sort-trigger"
            aria-label={`Sort exercises: ${activeSortLabel}`}
            aria-haspopup="listbox"
            aria-expanded={sortOpen}
            aria-controls={sortOpen ? sortMenuId : undefined}
            onClick={() => setSortOpen(prev => !prev)}
          >
            <span>{activeSortLabel}</span>
            <ChevronDown size={14} aria-hidden="true" />
          </button>

          {sortOpen && (
            <div
              id={sortMenuId}
              role="listbox"
              aria-label="Sort exercises"
              className="ps-select-popover"
            >
              {SORT_OPTIONS.map((option, idx) => {
                const selected = option.value === sortOrder;
                return (
                  <button
                    key={option.value}
                    ref={el => {
                      sortOptionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className="ps-select-option"
                    onClick={() => {
                      onSortChange(option.value);
                      setSortOpen(false);
                      sortTriggerRef.current?.focus();
                    }}
                    onKeyDown={event => {
                      if (event.key === 'ArrowDown') {
                        event.preventDefault();
                        sortOptionRefs.current[(idx + 1) % SORT_OPTIONS.length]?.focus();
                      } else if (event.key === 'ArrowUp') {
                        event.preventDefault();
                        sortOptionRefs.current[
                          (idx - 1 + SORT_OPTIONS.length) % SORT_OPTIONS.length
                        ]?.focus();
                      }
                    }}
                  >
                    <span>{option.label}</span>
                    {selected && <Check size={14} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
