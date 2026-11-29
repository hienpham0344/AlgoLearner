import { Skeleton } from '@/components/ui/LoadingScreen';

/** Keeps the parent's font line box while only the value is pending. */
export function ClassroomPendingText({ className = 'w-28' }: { className?: string }) {
  return <span className={`relative inline-block align-middle ${className}`} aria-hidden="true">
    <span className="invisible">—</span>
    <Skeleton className="absolute inset-x-0 top-[.2em] h-[.7em]!" />
  </span>;
}

export function ClassroomLedgerSkeleton({ message }: { message: string }) {
  return <div role="status">
    <span className="sr-only">{message}</span>
    <div className="classroom-ledger" aria-busy="true" aria-hidden="true">
      {[0, 1, 2].map(row => <div className="classroom-ledger-row" key={row}>
        <div className="flex items-center gap-3 min-w-0">
          <Skeleton className="w-9 h-9! rounded-xl! shrink-0" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold"><ClassroomPendingText className="w-36" /></div>
            <div className="classroom-ledger-meta text-[11px]"><ClassroomPendingText className="w-28" /><ClassroomPendingText className="w-32" /></div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-xs"><ClassroomPendingText className="w-20" /></div>
      </div>)}
    </div>
  </div>;
}

export function ClassroomModuleSkeleton({ student = false }: { student?: boolean }) {
  return <div role="status">
    <span className="sr-only">Loading classroom lessons…</span>
    <div className={student ? 'space-y-3' : 'space-y-2.5'} aria-busy="true" aria-hidden="true">
      {[0, 1, 2].map(row => <div key={row} className={student
        ? 'p-4 rounded-xl border border-slate-200 bg-white/70 flex items-center justify-between gap-3'
        : 'p-3.5 rounded-xl bg-white/70 border border-slate-200/80 flex items-center justify-between gap-3'}>
        <div className={`flex items-center min-w-0 ${student ? 'gap-3.5' : 'gap-3'}`}>
          <span className="classroom-module-number-card shrink-0"><ClassroomPendingText className="w-4" /></span>
          <div className="min-w-0">
            <div className="text-sm font-bold"><ClassroomPendingText className="w-40 max-w-full" /></div>
            <div className="text-xs"><ClassroomPendingText className="w-48 max-w-full" /></div>
          </div>
        </div>
        <span className="shrink-0 text-[11px]"><ClassroomPendingText className="w-16" /></span>
      </div>)}
    </div>
  </div>;
}

export function ClassroomActivityListSkeleton({ message }: { message: string }) {
  return <div role="status">
    <span className="sr-only">{message}</span>
    <ul className="divide-y divide-slate-100" aria-busy="true" aria-hidden="true">
      {[0, 1, 2].map(row => <li key={row} className="flex items-center justify-between gap-4 py-3 text-sm">
        <div className="min-w-0">
          <div className="font-semibold"><ClassroomPendingText className="w-48 max-w-full" /></div>
          <span className="text-xs"><ClassroomPendingText className="w-32 max-w-full" /></span>
        </div>
        <span className="text-xs font-semibold shrink-0">Open →</span>
      </li>)}
    </ul>
  </div>;
}
