import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { runViewTransition } from '../../utils/practiceFormatters';

export type PracticeDetailTab = 'overview' | 'testcases' | 'progress' | 'submissions';

interface PracticeTabsProps {
  activeTab: PracticeDetailTab;
  testcaseCount?: number;
  submissionCount?: number;
  onChangeTab: (next: PracticeDetailTab) => void;
}

/**
 * Sticky understated tab bar with typography-only labels and a sliding underline indicator.
 */
export const PracticeTabs: React.FC<PracticeTabsProps> = ({
  activeTab,
  testcaseCount,
  submissionCount,
  onChangeTab,
}) => {
  const navRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const syncIndicator = useCallback(() => {
    const activeEl = tabRefs.current[activeTab];
    const containerEl = navRef.current;
    if (!activeEl || !containerEl) return;
    setIndicator({
      left: activeEl.offsetLeft,
      width: activeEl.offsetWidth,
      ready: true,
    });
  }, [activeTab]);

  useLayoutEffect(() => {
    syncIndicator();
  }, [syncIndicator, testcaseCount, submissionCount]);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const nav = navRef.current;
    if (!nav) return;
    const observer = new ResizeObserver(() => syncIndicator());
    observer.observe(nav);
    return () => observer.disconnect();
  }, [syncIndicator]);

  const tabs: Array<{ key: PracticeDetailTab; label: string; count?: number }> = [
    { key: 'overview', label: 'Overview' },
    { key: 'testcases', label: 'Testcases', count: testcaseCount },
    { key: 'progress', label: 'Student Progress' },
    { key: 'submissions', label: 'Submissions', count: submissionCount },
  ];

  return (
    <div className="ps-detail-tabs-shell">
      <div
        ref={navRef}
        className="ps-detail-tabs"
        role="tablist"
        aria-label="Practice sections"
      >
        {tabs.map(tab => {
          const isActive = tab.key === activeTab;
          return (
            <button
              key={tab.key}
              ref={el => {
                tabRefs.current[tab.key] = el;
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              className="ps-detail-tab"
              data-active={isActive ? 'true' : 'false'}
              onClick={() => {
                if (tab.key === activeTab) return;
                runViewTransition(() => onChangeTab(tab.key));
              }}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span className="ps-tab-count">{tab.count}</span>
              )}
            </button>
          );
        })}

        {indicator.ready && indicator.width > 0 && (
          <span
            className="ps-tab-underline"
            aria-hidden="true"
            style={{
              transform: `translateX(${indicator.left}px)`,
              width: `${indicator.width}px`,
            }}
          />
        )}
      </div>
    </div>
  );
};

