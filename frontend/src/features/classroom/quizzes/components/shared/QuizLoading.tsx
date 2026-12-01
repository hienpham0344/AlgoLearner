import { LoadingValue } from '@/components/ui/LoadingScreen';

export const QUIZ_LIST_ROW_CLASS = 'flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs hover:border-slate-300 transition-colors';

export function QuizBadgeLoading() {
  return <span className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold"><LoadingValue width="8ch" /></span>;
}

export function QuizListLoading({ teacher = false }: { teacher?: boolean }) {
  return <div role="status" className={`grid ${teacher ? 'gap-3' : 'gap-3.5'}`}>
    <span className="sr-only">Loading quizzes…</span>
    {[0, 1, 2].map(row => <div className={QUIZ_LIST_ROW_CLASS} key={row} aria-hidden="true">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 mb-1.5">
          {[0, 1].map(badge => <span className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold" key={badge}><LoadingValue width="8ch" /></span>)}
        </div>
        <div className="block text-base font-bold text-slate-900 truncate"><LoadingValue width="65%" /></div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500"><span>Max attempts: <LoadingValue width="2ch" /></span></div>
      </div>
      <div className="flex items-center gap-2 shrink-0 text-xs py-2"><LoadingValue width={teacher ? '24ch' : '10ch'} /></div>
    </div>)}
  </div>;
}

export function QuizQuestionLoading() {
  return <div role="status" className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-2">
    <span className="sr-only">Loading questions…</span>
    <div className="flex items-center justify-between text-xs"><span>Question <LoadingValue width="2ch" /></span><LoadingValue width="8ch" /></div>
    <p className="text-sm font-semibold"><LoadingValue width="80%" /></p>
  </div>;
}
