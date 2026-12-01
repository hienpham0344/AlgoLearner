import { Bell, Pin } from 'lucide-react';
import type { ClassroomAnnouncement } from '../types';
import { ClassroomPendingText } from './ClassroomContentSkeletons';

interface ClassroomAnnouncementPreviewProps {
  announcements: ClassroomAnnouncement[];
  totalCount?: number;
  loading?: boolean;
  error?: string;
  onViewAll: () => void;
  onOpen?: (id: string) => void;
  mode?: 'teacher' | 'student';
}

/** A noticeboard with the same presentation for API records and prototype data. */
export function ClassroomAnnouncementPreview({ announcements, totalCount, loading, error, onViewAll, onOpen, mode = 'teacher' }: ClassroomAnnouncementPreviewProps) {
  const student = mode === 'student';
  const count = totalCount ?? (error ? undefined : announcements.length);
  const showCount = !error || totalCount !== undefined;
  const items = announcements.slice(0, student ? 1 : 2);
  if (student && !loading && !error && count === 0) return null;

  return <section className="classroom-glass-card p-5 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        {student && <Bell size={14} className="text-slate-700" aria-hidden="true" />}
        <h2 className={student ? 'text-xs font-bold text-slate-900 uppercase tracking-wide' : 'text-[10.5px] uppercase font-mono font-bold tracking-widest text-slate-600'}>
          {student ? 'Instructor Announcements' : 'Announcements Noticeboard'}
        </h2>
      </div>
      <button type="button" onClick={onViewAll} className="text-xs font-bold text-slate-900 hover:underline">
        {student ? <>View All{showCount && <> ({loading ? <ClassroomPendingText className="w-4" /> : count})</>} →</> : 'Open →'}
      </button>
    </div>
    {loading ? <div role="status">
      <span className="sr-only">Loading announcements…</span>
      <div className="space-y-2" aria-busy="true">{Array.from({ length: student ? 1 : 2 }, (_, index) => <PreviewNotice key={index} student={student} />)}</div>
    </div>
      : error ? <p role="alert" className="text-xs text-rose-700">{error}</p>
        : items.length === 0 ? <p className="text-xs text-slate-600">No announcements published yet.</p>
          : <div className="space-y-2">{items.map(announcement => <PreviewNotice key={announcement.id} student={student} announcement={announcement} onOpen={() => onOpen ? onOpen(announcement.id) : onViewAll()} />)}</div>}

  </section>;
}

function PreviewNotice({ student, announcement, onOpen }: { student: boolean; announcement?: ClassroomAnnouncement; onOpen?: () => void }) {
  return <button type="button" disabled={!announcement} onClick={onOpen}
    className={`block w-full text-left rounded-xl border border-slate-200 bg-slate-50 hover:bg-white transition-colors ${student ? 'p-3.5' : 'p-3'}`}
    aria-hidden={!announcement || undefined}>
    <div className="w-full min-w-0 whitespace-normal">
      <div className="flex flex-wrap items-center gap-1.5 mb-1">
        {announcement?.isPinned && <span className="inline-flex items-center gap-0.5 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"><Pin size={10} aria-hidden="true" />{student ? 'Pinned Notice' : 'Pinned'}</span>}
        <span className="text-xs font-bold text-slate-900 break-words min-w-0">{announcement?.title ?? <ClassroomPendingText className="w-28 max-w-full" />}</span>
        {student && <time dateTime={announcement?.createdAt} className="ml-auto text-[11px] text-slate-500">{announcement ? new Date(announcement.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }) : <ClassroomPendingText className="w-16" />}</time>}
      </div>
      <span className={`block text-slate-600 ${student ? 'line-clamp-2 text-xs leading-relaxed' : 'line-clamp-1 text-[11px]'}`}>{announcement ? announcement.content.slice(0, student ? 140 : 80) : <ClassroomPendingText className="w-48 max-w-full" />}</span>
    </div>
  </button>;
}
