import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, CheckCircle2 } from 'lucide-react';
import { useClassroomSource } from '../context/ClassroomSourceContext';
import type { ClassroomShellModel } from '../hooks/useClassroomShellData';
import { classroomHref } from '../navigation/classroomNavigation';
import { ClassroomAnnouncementPreview } from './ClassroomAnnouncementPreview';
import { ClassroomModuleSkeleton, ClassroomPendingText } from './ClassroomContentSkeletons';

export function ClassroomStudentOverview({ model }: { model: ClassroomShellModel }) {
  const source = useClassroomSource();
  const navigate = useNavigate();
  const { classroom, lessons, counts } = model;
  if (!classroom || !model.canAccess) return null;
  const href = (section: 'overview' | 'lessons' | 'assignments' | 'quizzes' | 'practice' | 'announcements' | 'classmates', announcementId?: string) =>
    classroomHref({ role: model.role, classId: model.classId, section, preview: source.isPreview, announcementId });
  const lessonHref = (id: string) => {
    const [path, query] = href('lessons').split('?');
    return `${path}/${encodeURIComponent(id)}${query ? `?${query}` : ''}`;
  };
  const published = lessons.filter(lesson => lesson.status === 'PUBLISHED');
  const completed = published.filter(lesson => lesson.progress?.completed).length;
  const progressAvailable = !source.isPreview && !model.lessonsPending && !model.lessonsError
    && (published.length === 0 || published.every(lesson => lesson.progress !== null && lesson.progress !== undefined));
  const progressPercent = published.length ? Math.round(completed / published.length * 100) : 0;
  const nextLesson = progressAvailable ? published.find(lesson => !lesson.progress?.completed) : undefined;
  return <div className="classroom-detail-grid">
    <div className="classroom-detail-main">
      <section className="classroom-glass-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div><h2 className="text-base font-bold text-slate-900">Learning Modules &amp; Practice</h2><p className="text-xs text-slate-600 mt-0.5">Published curriculum lessons synced with this classroom</p></div>
          <Link to={href('lessons')} className="text-xs font-bold text-slate-900 hover:underline">View all →</Link>
        </div>
        {model.lessonsPending ? <ClassroomModuleSkeleton /> : model.lessonsError ? <p role="alert" className="text-sm text-rose-700">{model.lessonsError} <button type="button" className="underline" onClick={model.retry}>Retry</button></p>
          : published.length === 0 ? <div className="p-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center"><p className="text-sm font-semibold text-slate-800">{model.lessonPagePartial ? 'No published lessons on this page' : 'No published lessons yet'}</p><p className="text-xs text-slate-600 mt-1">Published lessons will appear here automatically.</p></div>
            : <div className="space-y-3">{published.slice(0, 6).map((lesson, index) => <Link key={lesson.id} to={lessonHref(lesson.id)} className="p-4 rounded-xl border border-slate-200 bg-white/70 hover:bg-white hover:border-slate-300 flex items-center justify-between gap-3 transition-colors">
              <div className="flex items-center gap-3.5 min-w-0"><span className="classroom-module-number-card" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <div className="min-w-0"><h3 className="text-sm font-bold text-slate-900 truncate">{lesson.title}</h3><p className="text-xs text-slate-600">{lesson.completionMode === 'MANUAL' ? 'Manual completion' : 'Linked activity required'} · {lesson.materialCount ?? lesson.attachments.length} materials</p></div>
              </div>
              <div className="flex items-center gap-2 shrink-0">{!source.isPreview && lesson.progress?.completed ? <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"><CheckCircle2 size={14} aria-hidden="true" />Completed</span> : <span className="inline-flex items-center gap-1.5 text-xs text-slate-600"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />Available</span>}<ArrowUpRight size={15} className="text-slate-600" aria-hidden="true" /></div>
            </Link>)}</div>}
      </section>
      <section className="classroom-glass-card p-6"><h2 className="text-base font-bold text-slate-900 mb-2">Class Syllabus &amp; Description</h2><p className="text-sm text-slate-600 whitespace-pre-wrap leading-relaxed">{classroom.description || 'No description provided yet.'}</p></section>
      <section className="classroom-glass-card p-6">
        <h2 className="text-sm font-bold text-slate-900 mb-3">Assignments, Quizzes &amp; Practice</h2>
        <div className="flex flex-wrap gap-4">
          {(['assignments', 'quizzes'] as const).map(section => <Link key={section} to={href(section)} className="text-sm font-semibold text-slate-900 hover:underline">
            {section === 'assignments' ? 'Class assignments' : 'Class quizzes'}
            {counts[section].status === 'ready' && <span aria-hidden="true"> ({counts[section].value})</span>}
          </Link>)}
          <Link to={href('practice')} className="inline-flex items-center gap-1 text-sm font-semibold text-slate-900 hover:underline">
            <span>Class practice</span>
            <ArrowUpRight size={14} className="text-slate-600" aria-hidden="true" />
          </Link>
          {!source.isPreview && (
            <Link
              to={`/student/classrooms/${encodeURIComponent(classroom.id)}/gradebook`}
              className="text-sm font-semibold text-slate-900 hover:underline"
            >
              My grades
            </Link>
          )}
        </div>
        {!source.assessmentSupported && <p className="mt-2 text-xs text-slate-600">Assessments are unavailable in this demo.</p>}
      </section>
    </div>
    <aside className="classroom-detail-rail">
      <section className="classroom-glass-card p-5 space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wide text-slate-600">{model.lessonPagePartial ? 'Lesson progress · this page' : 'Course Progress'}</h2>
        {source.isPreview ? <p className="text-sm text-slate-600">Student progress is unavailable in preview. Exploring lessons does not save progress.</p>
          : model.lessonsPending ? <><span role="status" className="sr-only">Loading lesson progress…</span><ClassroomPendingText className="w-16" /></>
            : !progressAvailable ? <p className="text-sm text-slate-600">Lesson progress is unavailable.</p>
              : <><p className="text-lg font-extrabold text-slate-900">{progressPercent}%</p>
                <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden" aria-hidden="true"><div className="h-full bg-slate-900" style={{ width: `${progressPercent}%` }} /></div>
                <p className="text-xs text-slate-600">{completed} of {published.length} published lessons completed{model.lessonPagePartial ? ' on this page' : ''}</p>
                {nextLesson && <Link to={lessonHref(nextLesson.id)} className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 hover:underline">Continue next lesson<ArrowUpRight size={14} aria-hidden="true" /></Link>}</>}
      </section>
      <ClassroomAnnouncementPreview mode="student" announcements={model.announcements}
        totalCount={counts.announcements.status === 'ready' ? counts.announcements.value : undefined}
        loading={model.announcementsPending} error={model.announcementsError}
        onViewAll={() => navigate(href('announcements'))} onOpen={id => navigate(href('announcements', id))} />
      {counts.classmates.status === 'ready' && <section className="classroom-glass-card p-5 flex items-center justify-between gap-3">
        <p className="text-sm font-bold text-slate-900">{counts.classmates.value} active classmates</p><Link to={href('classmates')} className="text-xs font-bold text-[#d64527] hover:underline">View roster →</Link>
      </section>}
    </aside>
  </div>;
}
