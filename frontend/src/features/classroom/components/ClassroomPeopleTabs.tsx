import type { KeyboardEvent } from 'react';

export type PeopleSection = 'ROSTER' | 'REQUESTS' | 'INVITATIONS';

interface ClassroomPeopleTabsProps {
  active: PeopleSection;
  onChange: (section: PeopleSection) => void;
  rosterCount?: number;
  requestCount?: number;
  invitationCount?: number;
  allowRequests?: boolean;
}

/** Shared membership navigation; counts come from the selected data source. */
export function ClassroomPeopleTabs({
  active,
  onChange,
  rosterCount,
  requestCount,
  invitationCount,
  allowRequests = true,
}: ClassroomPeopleTabsProps) {
  const tabs: { id: PeopleSection; label: string; count?: number }[] = [
    { id: 'ROSTER', label: 'Enrolled Students', count: rosterCount },
    ...(allowRequests ? [
      { id: 'REQUESTS' as const, label: 'Join Requests', count: requestCount },
      { id: 'INVITATIONS' as const, label: 'Invitations', count: invitationCount },
    ] : []),
  ];

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = tabs.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    onChange(tabs[nextIndex].id);
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus();
  };

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3" role="tablist" aria-label="Membership sections">
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          tabIndex={active === tab.id ? 0 : -1}
          aria-selected={active === tab.id}
          onClick={() => onChange(tab.id)}
          onKeyDown={event => handleTabKeyDown(event, index)}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${active === tab.id ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
        >
          <span>{tab.label}</span>
          <span aria-hidden="true" className="inline-flex min-w-[24px] items-center justify-center tabular-nums">
            {tab.id === 'REQUESTS'
              ? !!tab.count && (
                <span className="min-w-[22px] rounded-full bg-amber-100 px-1.5 py-0.5 text-center text-[10px] font-bold text-amber-950">
                  {tab.count}
                </span>
              )
              : tab.count !== undefined && (
                <span
                  className={`min-w-[22px] rounded-full px-1.5 py-0.5 text-center text-[10px] font-bold ${
                    active === tab.id ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-700'
                  }`}
                >
                  {tab.count}
                </span>
              )}
          </span>
        </button>
      ))}
    </div>
  );
}
