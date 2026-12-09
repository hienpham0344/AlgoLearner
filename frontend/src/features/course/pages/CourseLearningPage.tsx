import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  List,
  Lock,
  RefreshCw,
  X,
} from 'lucide-react';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { LessonBlockRenderer } from '../components/LessonBlockRenderer';
import { extractCourseError } from '../courseApi';
import { useCompleteLessonMutation } from '../hooks/useCourseMutations';
import { useCourseDetailQuery, useCourseLessonQuery } from '../hooks/useCourseQueries';
import { formatDurationMinutes, getCourseErrorMessage } from '../utils/courseFormatters';

export function CourseLearningPage() {
  const { courseId, lessonId } = useParams<{ courseId: string; lessonId: string }>();
  const navigate = useNavigate();
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const detailQuery = useCourseDetailQuery(courseId);
  const lessonQuery = useCourseLessonQuery(courseId, lessonId);
  const completeMutation = useCompleteLessonMutation(courseId ?? '', lessonId ?? '');

  const lessons = detailQuery.data?.lessons ?? [];
  const quizzes = detailQuery.data?.quizzes ?? [];
  const progress = detailQuery.data?.progress ?? null;
  const isEnrolled = Boolean(progress);
  const contentAccessible = detailQuery.data?.contentAccessible ?? false;

  const currentIndex = lessons.findIndex((l) => l.id === lessonId);
  const prevLesson = currentIndex > 0 ? lessons[currentIndex - 1] : null;
  const nextLesson = currentIndex >= 0 && currentIndex < lessons.length - 1 ? lessons[currentIndex + 1] : null;

  const handleComplete = async () => {
    setActionError(null);
    try {
      await completeMutation.mutateAsync();
    } catch (err) {
      const parsed = extractCourseError(err, 'Unable to mark lesson as completed.');
      setActionError(getCourseErrorMessage(parsed.errorCode, parsed.message));
    }
  };

  return (
    <WorkspaceLayout>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={`/student/courses/${courseId}`}
            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Course overview
          </Link>

          <Button
            variant="secondary"
            size="sm"
            className="lg:hidden"
            onClick={() => setOutlineOpen((o) => !o)}
            aria-expanded={outlineOpen}
          >
            {outlineOpen ? <X className="mr-1.5 h-4 w-4" /> : <List className="mr-1.5 h-4 w-4" />}
            Lessons ({lessons.length})
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
          <aside
            className={`${outlineOpen ? 'block' : 'hidden'} lg:block lg:col-span-1`}
            aria-label="Course lesson outline"
          >
            <Card className="bg-[#141518] border-[#26272b] p-4 space-y-3 lg:sticky lg:top-6">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-100">
                  Outline
                </h2>
                {progress && (
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    {Math.round(progress.progressPercent)}%
                  </span>
                )}
              </div>
              <ul className="space-y-1">
                {lessons.map((item, idx) => {
                  const isCurrent = item.id === lessonId;
                  const canOpen = (isEnrolled && contentAccessible) || item.preview;
                  return (
                    <li key={item.id}>
                      {canOpen ? (
                        <Link
                          to={`/student/courses/${courseId}/lessons/${item.id}`}
                          onClick={() => setOutlineOpen(false)}
                          className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs transition ${
                            isCurrent
                              ? 'bg-slate-800 text-slate-100 font-medium'
                              : 'text-slate-300 hover:bg-slate-800/60 hover:text-slate-100'
                          }`}
                        >
                          <span className="truncate">
                            {idx + 1}. {item.title}
                          </span>
                          {item.completed && (
                            <CheckCircle2
                              className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                              aria-label="Completed"
                            />
                          )}
                        </Link>
                      ) : (
                        <div className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs text-slate-600 dark:text-slate-400">
                          <span className="truncate">
                            {idx + 1}. {item.title}
                          </span>
                          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          </aside>

          <main className="lg:col-span-3 space-y-5">
            {lessonQuery.isLoading ? (
              <Card className="h-96 animate-pulse bg-slate-100 p-6 dark:bg-slate-800/50" aria-busy="true" />
            ) : lessonQuery.isError || !lessonQuery.data ? (
              <Card className="p-6 text-center space-y-3">
                <p className="text-sm text-red-600 dark:text-red-400">
                  {(() => {
                    const err = extractCourseError(lessonQuery.error, 'Unable to load this lesson.');
                    return getCourseErrorMessage(err.errorCode, err.message);
                  })()}
                </p>
                <div className="flex justify-center gap-3">
                  <Button variant="secondary" size="sm" onClick={() => navigate(`/student/courses/${courseId}`)}>
                    Back to course
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => lessonQuery.refetch()}>
                    <RefreshCw className="mr-1.5 h-4 w-4" /> Retry
                  </Button>
                </div>
              </Card>
            ) : (
              <Card className="bg-[#141518] border-[#26272b] p-6 space-y-6">
                {!isEnrolled && lessonQuery.data.preview && (
                  <div className="rounded-lg border border-slate-800 bg-[#1a1b1f] px-4 py-3 text-sm text-slate-300">
                    You are viewing a free preview lesson. Enroll in the course to track progress and take quizzes.
                  </div>
                )}

                <div className="space-y-2 border-b border-slate-800 pb-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <h1 className="text-xl font-bold text-slate-100">
                      {lessonQuery.data.title}
                    </h1>
                    {lessonQuery.data.completed && (
                      <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                        Completed
                      </span>
                    )}
                    {lessonQuery.data.preview && !isEnrolled && (
                      <span className="text-xs text-[#A1A1AA]">· Preview</span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-400">
                    {lessonQuery.data.estimatedMinutes && (
                      <span>Estimated: {formatDurationMinutes(lessonQuery.data.estimatedMinutes)}</span>
                    )}
                    {lessonQuery.data.prerequisiteNote && (
                      <span>Recommended prerequisite: {lessonQuery.data.prerequisiteNote}</span>
                    )}
                  </div>
                </div>

                <div className="space-y-6">
                  {lessonQuery.data.blocks.map((block, index) => (
                    <LessonBlockRenderer
                      key={index}
                      block={block}
                      courseId={courseId!}
                      quizzes={quizzes}
                      isPreviewOnly={!isEnrolled}
                    />
                  ))}
                </div>

                {actionError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{actionError}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    {prevLesson && ((isEnrolled && contentAccessible) || prevLesson.preview) && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => navigate(`/student/courses/${courseId}/lessons/${prevLesson.id}`)}
                      >
                        <ArrowLeft className="mr-1.5 h-4 w-4" /> Previous
                      </Button>
                    )}
                    {nextLesson && ((isEnrolled && contentAccessible) || nextLesson.preview) && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => navigate(`/student/courses/${courseId}/lessons/${nextLesson.id}`)}
                      >
                        Next <ArrowRight className="ml-1.5 h-4 w-4" />
                      </Button>
                    )}
                  </div>

                  {isEnrolled && !lessonQuery.data.completed && (
                    <button
                      type="button"
                      onClick={handleComplete}
                      disabled={completeMutation.isPending}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#d64527] px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#b8381d] active:bg-[#9f2f18] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d64527] focus-visible:ring-offset-2 focus-visible:ring-offset-[#141518] disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      {completeMutation.isPending ? 'Saving...' : 'Mark as completed'}
                    </button>
                  )}
                </div>
              </Card>
            )}
          </main>
        </div>
      </div>
    </WorkspaceLayout>
  );
}
