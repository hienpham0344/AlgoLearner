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
export function ClassroomPeopleTabs({ active, onChange, rosterCount, requestCount, invitationCount, allowRequests = true }: ClassroomPeopleTabsProps) {
  const tabs: { id: PeopleSection; label: string; count?: number }[] = [
    { id: 'ROSTER', label: 'Enrolled Students', count: rosterCount },
    ...(allowRequests ? [
      { id: 'REQUESTS' as const, label: 'Join Requests', count: requestCount },
      { id: 'INVITATIONS' as const, label: 'Invitations', count: invitationCount },
    ] : []),
  ];
  return <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3" role="tablist" aria-label="Membership sections">
    {tabs.map(tab => <button
      key={tab.id} type="button" role="tab" aria-selected={active === tab.id}
      onClick={() => onChange(tab.id)}
      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${active === tab.id ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
    >
      <span>{tab.label}{tab.id !== 'REQUESTS' && tab.count !== undefined ? ` (${tab.count})` : ''}</span>
      {tab.id === 'REQUESTS' && !!tab.count && <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">{tab.count}</span>}
    </button>)}
  </div>;
}
