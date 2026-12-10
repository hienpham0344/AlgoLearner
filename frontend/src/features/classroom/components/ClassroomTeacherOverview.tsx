import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Award, BarChart3, Check, CheckCircle2, Code2, Copy, FileCode, FilePenLine, Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { Lesson } from '../lessons/types';
import type { ClassroomAnnouncement, JoinMode } from '../types';
import { ClassroomAnnouncementPreview } from './ClassroomAnnouncementPreview';
import { ClassroomModuleSkeleton, ClassroomPendingText } from './ClassroomContentSkeletons';
import { classroomHref, type ClassroomSearch } from '../navigation/classroomNavigation';

export interface ClassroomTeacherOverviewProps {
  classroom: { id: string; description: string | null; classCode: string | null; joinMode: JoinMode; status: 'ACTIVE' | 'ARCHIVED' };
  lessons: Lesson[];
  lessonTotal?: number | null;
  lessonsPending?: boolean;
  lessonsError?: string | null;
  assignmentsCount?: number | null;
  assignmentsPending?: boolean;
  quizzesCount?: number | null;
  quizzesPending?: boolean;
  announcementsCount?: number | null;
  announcements?: ClassroomAnnouncement[];
  announcementsPending?: boolean;
  announcementsError?: string | null;
  onOpenAnnouncements: (id?: string) => void;
  search?: ClassroomSearch;
}

/** Teacher overview shared by real API and prototype adapters; metadata is always caller supplied. */
export function ClassroomTeacherOverview({
  classroom, lessons, lessonTotal, lessonsPending = false, lessonsError,
  assignmentsCount, assignmentsPending = false, quizzesCount, quizzesPending = false, announcementsCount, announcements = [],
  announcementsPending = false, announcementsError, onOpenAnnouncements, search,
}: ClassroomTeacherOverviewProps) {
  const [copyState, setCopyState] = useState<'idle' | 'copying' | 'copied' | 'error'>('idle');
  useEffect(() => { setCopyState('idle'); }, [classroom.classCode]);
  const copyCode = async () => {
    if (!classroom.classCode || copyState === 'copying') return;
    setCopyState('copying');
    try {
      await navigator.clipboard.writeText(classroom.classCode);
      setCopyState('copied');
    } catch {
      setCopyState('error');
    }
  };
  const moduleHref = (section: 'lessons' | 'assignments' | 'quizzes' | 'practice', child?: string) => {
    const [path, query] = classroomHref({ role: 'TEACHER', classId: classroom.id, section, search }).split('?');
    return `${path}${child ? `/${encodeURIComponent(child)}` : ''}${query ? `?${query}` : ''}`;
  };
  const publishedCount = lessons.filter(lesson => lesson.status === 'PUBLISHED').length;
  const draftCount = lessons.filter(lesson => lesson.status === 'DRAFT').length;
  const isPartialPage = lessonTotal != null && lessonTotal > lessons.length;
  const isArchived = classroom.status === 'ARCHIVED';
  return (
    <div>
      <div className="classroom-metrics-strip">
        <div className="classroom-metric-item">
          <strong>{lessonsPending ? <ClassroomPendingText className="w-8" /> : lessonsError ? '—' : lessonTotal ?? lessons.length}</strong>
          <span>Lessons {lessonsPending || lessonsError ? '' : `(${publishedCount} published · ${draftCount} drafts${isPartialPage ? ' on this page' : ''})`}</span>
        </div>
        <span className="text-slate-300" aria-hidden="true">|</span>
        <div className="classroom-metric-item"><strong>{assignmentsPending ? <ClassroomPendingText className="w-8" /> : assignmentsCount ?? '—'}</strong><span>Assignments</span></div>
        <span className="text-slate-300" aria-hidden="true">|</span>
        <div className="classroom-metric-item"><strong>{quizzesPending ? <ClassroomPendingText className="w-8" /> : quizzesCount ?? '—'}</strong><span>Quizzes</span></div>
        <span className="text-slate-300" aria-hidden="true">|</span>
        <div className="classroom-metric-item"><strong>{announcementsPending ? <ClassroomPendingText className="w-8" /> : announcementsError ? '—' : announcementsCount ?? announcements.length}</strong><span>Announcements</span></div>
      </div>
      <div className="classroom-detail-grid">
        <div className="classroom-detail-main">
          <div className="classroom-glass-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Class lessons curriculum</h3>
                <p className="text-xs text-slate-600 mt-0.5">Manage lessons, draft modules, and published study materials</p>
              </div>
              <div className="flex items-center gap-2">
                {!isArchived && <Link to={moduleHref('lessons', 'new')} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#d64527] hover:bg-[#b8381d] active:bg-[#9f2f18] text-white text-xs font-semibold transition-colors"><Plus size={14} aria-hidden="true" /><span>New lesson</span></Link>}
                <Link to={moduleHref('lessons')} className="text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 px-3.5 py-2 rounded-lg border border-slate-300 transition-colors">Manage lessons →</Link>
              </div>
            </div>
            {lessonsPending ? <ClassroomModuleSkeleton /> : lessonsError ? <p role="alert" className="text-xs text-rose-700 py-4">{lessonsError}</p> : lessons.length === 0 ? (
              <div className="p-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center"><p className="text-sm font-semibold text-slate-800">No lessons created yet</p><p className="text-xs text-slate-600 mt-1">Create your first draft lesson to start structuring this classroom.</p></div>
            ) : <div className="space-y-2.5">{lessons.slice(0, 5).map((lesson, index) => (
              <Link key={lesson.id} to={moduleHref('lessons', lesson.id)} className="p-3.5 rounded-xl bg-white/70 hover:bg-white border border-slate-200/80 hover:border-slate-300 flex items-center justify-between gap-3 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="classroom-module-number-card shrink-0">{String(index + 1).padStart(2, '0')}</span>
                  <div className="min-w-0"><strong className="text-sm font-bold text-slate-900 block truncate">{lesson.title}</strong><span className="text-xs text-slate-600">{lesson.materialCount ?? lesson.attachments.length} materials · {lesson.completionMode === 'MANUAL' ? 'Manual' : 'Activity-linked'}</span></div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 shrink-0">
                  {lesson.status === 'PUBLISHED' ? (
                    <><CheckCircle2 size={14} className="text-emerald-600 shrink-0" aria-hidden="true" /><span>Published</span></>
                  ) : lesson.status === 'DRAFT' ? (
                    <><FilePenLine size={14} className="text-amber-600 shrink-0" aria-hidden="true" /><span>Draft</span></>
                  ) : (
                    <><Archive size={14} className="text-slate-400 shrink-0" aria-hidden="true" /><span>Archived</span></>
                  )}
                </span>
              </Link>
            ))}</div>}
          </div>
          <div className="classroom-glass-card p-6 space-y-4">
            <div className="flex items-center justify-between"><h3 className="text-sm font-bold text-slate-900">Teaching &amp; Evaluation Hub</h3><span className="text-xs font-medium text-slate-600">Integrated Modules</span></div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Link to={moduleHref('assignments')} className="p-3.5 rounded-xl bg-slate-50 hover:bg-white border border-slate-200 flex items-center justify-between gap-2 transition-colors"><div className="flex items-center gap-3 min-w-0"><div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0"><FileCode size={16} aria-hidden="true" /></div><div className="min-w-0"><strong className="text-xs font-bold text-slate-900 block truncate">Assignments &amp; Code Judge</strong><span className="text-[11px] text-slate-600 block truncate">Automated test suite &amp; grading</span></div></div></Link>
              <Link to={moduleHref('quizzes')} className="p-3.5 rounded-xl bg-slate-50 hover:bg-white border border-slate-200 flex items-center justify-between gap-2 transition-colors"><div className="flex items-center gap-3 min-w-0"><div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-800 flex items-center justify-center shrink-0"><CheckCircle2 size={16} aria-hidden="true" /></div><div className="min-w-0"><strong className="text-xs font-bold text-slate-900 block truncate">Quizzes &amp; Review Queue</strong><span className="text-[11px] text-slate-600 block truncate">Timed quizzes &amp; manual feedback</span></div></div></Link>
              <Link to={moduleHref('practice')} className="p-3.5 rounded-xl bg-slate-50 hover:bg-white border border-slate-200 flex items-center justify-between gap-2 transition-colors"><div className="flex items-center gap-3 min-w-0"><div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-900 flex items-center justify-center shrink-0"><Code2 size={16} aria-hidden="true" /></div><div className="min-w-0"><strong className="text-xs font-bold text-slate-900 block truncate">Class Practice</strong><span className="text-[11px] text-slate-600 block truncate">Ungraded coding exercises &amp; judge</span></div></div></Link>
              <Link to={`/teacher/classrooms/${encodeURIComponent(classroom.id)}/gradebook`} className="p-3.5 rounded-xl bg-slate-50 hover:bg-white border border-slate-200 flex items-center justify-between gap-2 transition-colors"><div className="flex items-center gap-3 min-w-0"><div className="w-8 h-8 rounded-lg bg-slate-200 text-slate-900 flex items-center justify-center shrink-0"><Award size={16} aria-hidden="true" /></div><div className="min-w-0"><strong className="text-xs font-bold text-slate-900 block truncate">Gradebook &amp; Overrides</strong><span className="text-[11px] text-slate-600 block truncate">Class grades, weights, overrides &amp; publishing</span></div></div></Link>
              <Link to={`/teacher/classrooms/${encodeURIComponent(classroom.id)}/reports`} className="p-3.5 rounded-xl bg-slate-50 hover:bg-white border border-slate-200 flex items-center justify-between gap-2 transition-colors"><div className="flex items-center gap-3 min-w-0"><div className="w-8 h-8 rounded-lg bg-orange-100 text-[#d64527] flex items-center justify-center shrink-0"><BarChart3 size={16} aria-hidden="true" /></div><div className="min-w-0"><strong className="text-xs font-bold text-slate-900 block truncate">Reports &amp; Export</strong><span className="text-[11px] text-slate-600 block truncate">Analytics, charts &amp; CSV/Excel export</span></div></div></Link>
            </div>
          </div>
        </div>
        <aside className="classroom-detail-rail">
          <div className="classroom-glass-card p-5 space-y-2.5"><h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">Course Syllabus &amp; Objectives</h3><p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">{classroom.description || 'No description provided yet.'}</p></div>
          {classroom.classCode && <div className="classroom-glass-card p-5 space-y-2.5">
            <span className="text-[10.5px] uppercase font-mono font-bold tracking-widest text-slate-600 block">Class Code for Students</span>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="font-mono font-bold text-2xl tracking-wider text-slate-900">{classroom.classCode}</div>
              <Button variant="outline" size="sm" onClick={copyCode} isLoading={copyState === 'copying'}
                aria-label="Copy class code to clipboard"
                leftIcon={copyState === 'copied' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}>
                {copyState === 'copied' ? 'Copied' : 'Copy'}
              </Button>
            </div>
            {copyState === 'copied' && <p role="status" className="text-xs text-emerald-800">Class code copied.</p>}
            {copyState === 'error' && <p role="alert" className="text-xs text-rose-700">Could not copy the class code. Please copy it manually or try again.</p>}
            <p className="text-xs text-slate-600">{classroom.joinMode === 'AUTO_JOIN' ? 'Students join immediately using this code.' : 'Requests require your approval.'}</p>
          </div>}
          <ClassroomAnnouncementPreview announcements={announcements} totalCount={announcementsCount ?? undefined} loading={announcementsPending} error={announcementsError ?? undefined} onViewAll={() => onOpenAnnouncements()} onOpen={onOpenAnnouncements} mode="teacher" />
        </aside>
      </div>
    </div>
  );
}
