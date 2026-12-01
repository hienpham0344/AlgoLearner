import type { ReactNode, Ref } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Clock } from 'lucide-react';
import { Skeleton } from '@/components/ui/LoadingScreen';
import type { LessonRole } from '../types';

export function LessonValue({ className = '' }: { className?: string }) {
  return <span className={`lesson-loading-value ${className}`} aria-hidden="true">
    <span className="invisible">0</span><Skeleton className="lesson-loading-value-bone" />
  </span>;
}

export function LessonListRow({ href, number, metadata, title, description, updated, action, quickAction, completed, status, loading = false }: {
  href?: string;
  number: ReactNode;
  metadata: ReactNode;
  title: ReactNode;
  description: ReactNode;
  updated: ReactNode;
  action: ReactNode;
  quickAction?: ReactNode;
  completed?: boolean;
  status?: string;
  loading?: boolean;
}) {
  const copy = <>
      <div className="lesson-item-meta">{metadata}</div>
      <h3 aria-hidden={loading || undefined}>{title}</h3>
      <p>{description}</p>
      <small>{updated}</small>
  </>;
  if (href && quickAction) return <div className="lesson-list-item" data-completed={completed} data-status={status}>
    <span className="lesson-number">{number}</span>
    <Link to={href} className="lesson-list-copy">{copy}</Link>
    <div className="lesson-row-actions">{quickAction}<Link to={href} className="lesson-list-cta">{action}</Link></div>
  </div>;
  const content = <>
    <span className="lesson-number">{number}</span>
    <div className="lesson-list-copy">
      {copy}
    </div>
    <span className="lesson-list-cta" aria-hidden="true">{action}</span>
  </>;
  return href
    ? <Link to={href} className="lesson-list-item" data-completed={completed} data-status={status}>{content}</Link>
    : <div className="lesson-list-item" data-loading="true" aria-hidden="true">{content}</div>;
}

export function LessonListRowSkeleton({ role }: { role: LessonRole }) {
  return <LessonListRow loading
    number={<LessonValue className="lesson-loading-number" />}
    metadata={<><span className="lesson-status"><LessonValue className="lesson-loading-status" /></span><span className="lesson-duration"><Clock size={12} aria-hidden="true" /><LessonValue className="lesson-loading-number" /></span></>}
    title={<LessonValue className="lesson-loading-title" />}
    description={<LessonValue className="lesson-loading-description" />}
    updated={<LessonValue className="lesson-loading-date" />}
    action={<>{role === 'TEACHER' ? 'Manage' : 'Open lesson'}<ArrowUpRight size={15} /></>}
  />;
}

export function LessonReadingPanel({ sectionRef, percent, metadata, title, loading = false, children }: {
  sectionRef?: Ref<HTMLElement>;
  percent?: number;
  metadata: ReactNode;
  title: ReactNode;
  loading?: boolean;
  children: ReactNode;
}) {
  return <section ref={sectionRef} className="lesson-panel lesson-reading" aria-busy={loading || undefined}>
    <div className="lesson-card-meter" aria-hidden="true"><span style={{ width: `${percent ?? 0}%` }} /></div>
    <div className="lesson-section-head">{metadata}</div>
    <h2 className="lesson-title" aria-hidden={loading || undefined}>{title}</h2>
    {children}
  </section>;
}

export function LessonDetailSkeleton({ backTo, classroomBase, classroomName }: { backTo: string; classroomBase: string; classroomName: string }) {
  return <>
    <div className="lesson-compact-bar">
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <Link className="lesson-back" to={backTo}><ArrowLeft size={15} aria-hidden="true" /><span>All lessons</span></Link>
        <span className="text-slate-300" aria-hidden="true">·</span>
        <Link to={classroomBase} className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline truncate max-w-[260px]">{classroomName}</Link>
      </div>
    </div>
    <span className="sr-only" role="status">Loading lesson content…</span>
    <div className="lesson-detail-layout">
      <div className="lesson-detail-main">
        <LessonReadingPanel loading metadata={<><LessonValue className="lesson-loading-meta" /><LessonValue className="lesson-loading-date" /></>} title={<LessonValue className="lesson-loading-title" />}>
          <div className="lesson-content" aria-hidden="true"><div className="lesson-prose lesson-loading-prose">
            {[0, 1, 2, 3, 4, 5].map(line => <p key={line}><LessonValue className={line % 3 === 2 ? 'lesson-loading-description' : ''} /></p>)}
          </div></div>
        </LessonReadingPanel>
      </div>
      <aside className="lesson-rail" aria-label="Lesson reading progress and outline">
        <div className="lesson-console" aria-busy="true">
          <div className="lesson-console-head"><div className="lesson-console-head-inner">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="lesson-console-eyebrow">READ · <LessonValue className="lesson-loading-number" /></span>
                <div className="mt-1.5 flex items-center gap-2 flex-wrap"><span className="lesson-console-badge"><LessonValue className="lesson-loading-status" /></span></div>
              </div>
              <div className="lesson-ring" aria-hidden="true">
                <svg width="52" height="52" viewBox="0 0 52 52"><circle cx="26" cy="26" r="21" className="lesson-ring-track" /></svg>
                <span><LessonValue className="lesson-loading-number" /></span>
              </div>
            </div>
            <div className="lesson-console-meter" aria-hidden="true" />
            <p className="lesson-console-meta"><LessonValue /></p>
          </div></div>
          <div className="lesson-console-section"><div className="lesson-rail-head"><span className="lesson-rail-eyebrow">ON THIS PAGE</span></div><ul className="lesson-timeline-outline" aria-hidden="true"><li className="lesson-outline-node"><LessonValue /></li><li className="lesson-outline-node"><LessonValue /></li></ul></div>
        </div>
      </aside>
    </div>
  </>;
}
