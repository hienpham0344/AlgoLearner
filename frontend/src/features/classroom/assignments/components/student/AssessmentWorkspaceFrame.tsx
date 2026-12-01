import type { ReactNode } from 'react';
import { Send } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { AssignmentPendingValue } from '../shared/AssignmentPendingValue';

export function AssessmentWorkspaceFrame({ title, status, actions, navigation, children, dialog }: {
  title: ReactNode;
  status?: ReactNode;
  actions: ReactNode;
  navigation: ReactNode;
  children: ReactNode;
  dialog?: ReactNode;
}) {
  return <div className="min-h-screen bg-slate-50 flex flex-col">
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200 shadow-xs px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">{title}</h1>
        {status}
      </div>
      <div className="flex items-center gap-3 shrink-0">{actions}</div>
    </header>
    <div className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <aside className="lg:col-span-3 lg:sticky lg:top-20 order-2 lg:order-1">{navigation}</aside>
      <main className="lg:col-span-9 order-1 lg:order-2 space-y-6">{children}</main>
    </div>
    {dialog}
  </div>;
}

/** Until a real attempt arrives, do not mount autosave, answer editors or a running timer. */
export function AssessmentWorkspacePending({ title }: { title?: string }) {
  return <AssessmentWorkspaceFrame
    title={title ?? <span aria-hidden="true"><AssignmentPendingValue className="w-56" /></span>}
    actions={<><AssignmentPendingValue className="w-16" /><Button size="sm" disabled className="bg-emerald-600 text-white font-bold gap-1.5 h-8 text-xs"><Send size={13} /><span>Submit</span></Button></>}
    navigation={<div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs space-y-3"><h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Questions</h3><AssignmentPendingValue className="w-full" /></div>}
  >
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-8" aria-busy="true">
      <span className="sr-only" role="status">Loading assessment workspace…</span>
      <div className="space-y-4" aria-hidden="true">
        <div className="text-xs"><AssignmentPendingValue className="w-24" /></div>
        <div className="text-lg font-bold"><AssignmentPendingValue className="w-3/4" /></div>
        <p><AssignmentPendingValue className="w-full" /></p>
        <p><AssignmentPendingValue className="w-2/3" /></p>
      </div>
    </div>
  </AssessmentWorkspaceFrame>;
}
