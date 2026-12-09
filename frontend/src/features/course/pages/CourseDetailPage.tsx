import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  HelpCircle,
  Lock,
  PlayCircle,
  RefreshCw,
} from 'lucide-react';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { DifficultyBars, StatusIndicator } from '../components/CourseCard';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { extractCourseError } from '../courseApi';
import {
  useAcknowledgeUpdateMutation,
  useEnrollCourseMutation,
  useUnenrollCourseMutation,
} from '../hooks/useCourseMutations';
import { useCourseDetailQuery } from '../hooks/useCourseQueries';
import {
  formatDurationMinutes,
  formatLevelLabel,
  formatUtcToVn,
  getCourseErrorMessage,
} from '../utils/courseFormatters';

export function CourseDetailPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const navigate = useNavigate();
  const detailQuery = useCourseDetailQuery(courseId);
  const enrollMutation = useEnrollCourseMutation(courseId ?? '');
  const unenrollMutation = useUnenrollCourseMutation(courseId ?? '');
  const ackMutation = useAcknowledgeUpdateMutation(courseId ?? '');
  const [confirmUnenroll, setConfirmUnenroll] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (detailQuery.isLoading) {
    return (
      <WorkspaceLayout>
        <div className="space-y-4" aria-busy="true">
          <Card className="h-40 animate-pulse bg-slate-100 p-6 dark:bg-slate-800/50" />
          <Card className="h-64 animate-pulse bg-slate-100 p-6 dark:bg-slate-800/50" />
        </div>
      </WorkspaceLayout>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    const err = extractCourseError(detailQuery.error, 'Failed to load course details.');
    return (
      <WorkspaceLayout>
        <Card className="p-6 text-center space-y-3">
          <p className="text-sm text-red-600 dark:text-red-400">
            {getCourseErrorMessage(err.errorCode, err.message)}
          </p>
          <div className="flex justify-center gap-3">
            <Button variant="secondary" size="sm" onClick={() => navigate('/student/courses')}>
              <ArrowLeft className="mr-1.5 h-4 w-4" /> Back to catalog
            </Button>
            <Button variant="secondary" size="sm" onClick={() => detailQuery.refetch()}>
              <RefreshCw className="mr-1.5 h-4 w-4" /> Retry
            </Button>
          </div>
        </Card>
      </WorkspaceLayout>
    );
  }

  const { course, lessons, quizzes, progress, contentAccessible } = detailQuery.data;
  const isEnrolled = Boolean(progress);
  const firstLesson = lessons[0];
  const nextIncompleteLesson = lessons.find((l) => !l.completed) ?? firstLesson;

  const handleEnroll = async () => {
    setActionError(null);
    try {
      await enrollMutation.mutateAsync();
    } catch (err) {
      const parsed = extractCourseError(err, 'Unable to enroll in this course.');
      setActionError(getCourseErrorMessage(parsed.errorCode, parsed.message));
    }
  };

  const handleUnenroll = async () => {
    setActionError(null);
    try {
      await unenrollMutation.mutateAsync();
      setConfirmUnenroll(false);
    } catch (err) {
      const parsed = extractCourseError(err, 'Unable to unenroll from this course.');
      setActionError(getCourseErrorMessage(parsed.errorCode, parsed.message));
      setConfirmUnenroll(false);
    }
  };

  const handleAcknowledgeUpdate = async () => {
    setActionError(null);
    try {
      await ackMutation.mutateAsync();
    } catch (err) {
      const parsed = extractCourseError(err, 'Unable to acknowledge update.');
      setActionError(getCourseErrorMessage(parsed.errorCode, parsed.message));
    }
  };

  return (
    <WorkspaceLayout>
      <div className="space-y-6">
        <div>
          <Link
            to="/student/courses"
            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Public Courses
          </Link>
        </div>

        {actionError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{actionError}</span>
          </div>
        )}

        {progress?.hasUpdate && (
          <div className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-amber-900/60 dark:bg-amber-950/40">
            <div className="text-sm text-amber-900 dark:text-amber-200">
              <strong>New content available:</strong> This course has been updated since you last completed it. Your completion status is preserved.
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleAcknowledgeUpdate}
              disabled={ackMutation.isPending}
            >
              {ackMutation.isPending ? 'Dismissing...' : 'Acknowledge update'}
            </Button>
          </div>
        )}

        {progress?.contentLocked && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-lg border border-slate-300 bg-slate-100 p-4 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Course content is currently locked by an administrator. Your progress and learning history remain preserved.
            </span>
          </div>
        )}

        <Card className="bg-[#141518] border-[#26272b] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs font-medium text-[#A1A1AA]">
              <span className="inline-flex shrink-0 items-center gap-1.5">
                <DifficultyBars level={course.level} />
                <span>{formatLevelLabel(course.level)}</span>
              </span>
              {course.topic && (
                <>
                  <span aria-hidden="true" className="text-[#52525B]">·</span>
                  <span className="truncate">{course.topic}</span>
                </>
              )}
            </div>
            {progress && <StatusIndicator status={progress.status} />}
          </div>

          {course.description && (
            <p className="text-sm leading-relaxed text-slate-300 whitespace-pre-line">
              {course.description}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              {lessons.length} {lessons.length === 1 ? 'lesson' : 'lessons'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              {quizzes.length} {quizzes.length === 1 ? 'quiz' : 'quizzes'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4" aria-hidden="true" />
              {formatDurationMinutes(course.estimatedMinutes)}
            </span>
            {course.authorName && <span>Author: {course.authorName}</span>}
          </div>

          {progress && (
            <div className="rounded-lg border border-slate-800 bg-[#1a1b1f] p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-medium text-slate-100">
                  Progress: {Math.round(progress.progressPercent)}%
                </span>
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  {progress.completedUnits}/{progress.totalUnits} lessons · {progress.completedMandatoryQuizzes}/{progress.totalMandatoryQuizzes} mandatory quizzes
                </span>
              </div>
              <div
                className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800"
                role="progressbar"
                aria-label="Course progress"
                aria-valuenow={Math.round(progress.progressPercent)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full bg-[#d64527] transition-all"
                  style={{ width: `${Math.min(100, Math.max(0, progress.progressPercent))}%` }}
                />
              </div>
              <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-400 pt-1">
                <span>Enrolled: {formatUtcToVn(progress.enrolledAt)}</span>
                {progress.startedAt && <span>Started: {formatUtcToVn(progress.startedAt)}</span>}
                {progress.completedAt && <span>Completed: {formatUtcToVn(progress.completedAt)}</span>}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {!isEnrolled ? (
              <button
                type="button"
                onClick={handleEnroll}
                disabled={enrollMutation.isPending}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#d64527] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#b8381d] active:bg-[#9f2f18] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d64527] focus-visible:ring-offset-2 focus-visible:ring-offset-[#141518] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {enrollMutation.isPending ? 'Enrolling...' : 'Enroll in course'}
              </button>
            ) : (
              <>
                {contentAccessible && nextIncompleteLesson && (
                  <button
                    type="button"
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#d64527] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#b8381d] active:bg-[#9f2f18] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d64527] focus-visible:ring-offset-2 focus-visible:ring-offset-[#141518]"
                    onClick={() => navigate(`/student/courses/${course.id}/lessons/${nextIncompleteLesson.id}`)}
                  >
                    <PlayCircle className="h-4 w-4" aria-hidden="true" />
                    {progress?.status === 'NOT_STARTED' ? 'Start learning' : 'Continue learning'}
                  </button>
                )}
                {progress?.status === 'NOT_STARTED' && !confirmUnenroll && (
                  <Button
                    variant="secondary"
                    onClick={() => setConfirmUnenroll(true)}
                  >
                    Unenroll
                  </Button>
                )}
                {confirmUnenroll && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-600 dark:text-slate-400">Confirm unenroll?</span>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={handleUnenroll}
                      disabled={unenrollMutation.isPending}
                    >
                      {unenrollMutation.isPending ? 'Unenrolling...' : 'Yes, unenroll'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmUnenroll(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </Card>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="bg-[#141518] border-[#26272b] p-5 lg:col-span-2 space-y-4">
            <h2 className="text-base font-semibold text-slate-100">
              Lessons ({lessons.length})
            </h2>
            {lessons.length === 0 ? (
              <p className="text-sm text-slate-600 dark:text-slate-400">No lessons in this course yet.</p>
            ) : (
              <ul className="divide-y divide-slate-800">
                {lessons.map((lesson, idx) => {
                  const canOpen = (isEnrolled && contentAccessible) || lesson.preview;
                  return (
                    <li key={lesson.id} className="flex items-center justify-between gap-4 py-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="font-medium text-sm text-slate-100">
                            {lesson.title}
                          </span>
                          {lesson.preview && !isEnrolled && (
                            <span className="text-xs text-[#A1A1AA]">· Preview</span>
                          )}
                          {lesson.completed && (
                            <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-label="Completed" />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                          {lesson.estimatedMinutes && (
                            <span>{formatDurationMinutes(lesson.estimatedMinutes)}</span>
                          )}
                          {lesson.prerequisiteNote && (
                            <span>Note: {lesson.prerequisiteNote}</span>
                          )}
                        </div>
                      </div>
                      {canOpen ? (
                        <Link
                          to={`/student/courses/${course.id}/lessons/${lesson.id}`}
                          className="shrink-0 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-900 transition-colors hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-100"
                        >
                          {lesson.completed ? 'Review' : !isEnrolled ? 'Preview' : 'Open'}
                        </Link>
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-1 text-xs text-slate-600 dark:text-slate-400">
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                          Locked
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card className="bg-[#141518] border-[#26272b] p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-100">
              Quizzes ({quizzes.length})
            </h2>
            {quizzes.length === 0 ? (
              <p className="text-sm text-slate-600 dark:text-slate-400">No quizzes in this course.</p>
            ) : (
              <ul className="space-y-3">
                {quizzes.map((quiz) => (
                  <li
                    key={quiz.id}
                    className="rounded-lg border border-slate-800 p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium text-slate-100">
                        {quiz.title}
                      </span>
                      {quiz.completed && (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-label="Completed" />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA]">
                      <span>{quiz.mandatory ? 'Mandatory' : 'Optional'}</span>
                      <span aria-hidden="true" className="text-[#52525B]">·</span>
                      <span>{quiz.questionCount} {quiz.questionCount === 1 ? 'question' : 'questions'}</span>
                    </div>
                    {isEnrolled && contentAccessible ? (
                      <Link
                        to={`/student/courses/${course.id}/quizzes/${quiz.id}`}
                        className="inline-block text-xs font-medium text-[#d64527] hover:text-[#e85a3c] focus:outline-none focus-visible:underline"
                      >
                        View quiz & attempts →
                      </Link>
                    ) : (
                      <span className="block text-xs text-slate-600 dark:text-slate-400">
                        Enroll to take quiz
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </WorkspaceLayout>
  );
}
