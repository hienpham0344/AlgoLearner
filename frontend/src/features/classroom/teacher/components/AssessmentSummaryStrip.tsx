export function AssessmentSummaryStrip({ items }: { items: { label: string; value: number | null }[] }) {
  return <dl aria-label="Assessment summary" className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0">
    {items.map(({ label, value }) => <div key={label} className="space-y-1 px-4 py-3">
      <dt className="text-xs font-semibold text-slate-700">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums text-slate-900">{value ?? '—'}</dd>
    </div>)}
  </dl>;
}
