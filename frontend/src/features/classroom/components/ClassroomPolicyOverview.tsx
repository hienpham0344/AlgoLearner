import { ShieldCheck } from 'lucide-react';

interface ClassroomPolicyOverviewProps {
  historicalMemberCount?: number;
  canHardDelete?: boolean;
}

/** Active-only API rosters cannot determine whether retained history allows deletion. */
export function ClassroomPolicyOverview({ historicalMemberCount, canHardDelete }: ClassroomPolicyOverviewProps) {
  return <section className="classroom-glass-card p-6">
    <h2 className="text-base font-bold text-slate-900 mb-2">Classroom Policy &amp; Access Overview</h2>
    <div className="space-y-3 text-xs text-slate-600">
      <div className="p-3.5 rounded-xl bg-white/50 border border-white/70 flex items-start gap-2.5">
        <ShieldCheck size={16} className="text-emerald-600 mt-0.5 shrink-0" aria-hidden="true" />
        <p><strong className="text-slate-800">Private Classroom Isolation:</strong> All student submissions, grades, and code executions are isolated strictly to this classroom instance.</p>
      </div>
      <div className="p-3.5 rounded-xl bg-white/50 border border-white/70 flex items-start gap-2.5">
        <ShieldCheck size={16} className="text-emerald-600 mt-0.5 shrink-0" aria-hidden="true" />
        <p><strong className="text-slate-800">Deletion Safety Policy:</strong>{' '}
          {historicalMemberCount === undefined
            ? 'The server checks retained student history and dependent classroom data before allowing permanent deletion. Archive the classroom to preserve learning records.'
            : <>Hard deletion is blocked if any member records exist. Current member count: {historicalMemberCount}. {canHardDelete ? 'Classroom is empty and eligible for deletion.' : 'Classroom contains student history and can only be archived.'}</>}
        </p>
      </div>
    </div>
  </section>;
}
