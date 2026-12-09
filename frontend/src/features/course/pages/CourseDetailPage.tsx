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
import { Badge } from '../components/CourseBadge';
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
  formatProgressLabel,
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
            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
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

        <Card className="p-6 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default">{formatLevelLabel(course.level)}</Badge>
            {course.topic && <Badge variant="primary">{course.topic}</Badge>}
            {progress && (
              <Badge variant={progress.status === 'COMPLETED' ? 'success' : 'primary'}>
                {formatProgressLabel(progress.status)}
              </Badge>
            )}
          </div>

          {course.description && (
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-line">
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
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 dark:border-slate-800 dark:bg-slate-900/50">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  Progress: {Math.round(progress.progressPercent)}%
                </span>
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  {progress.completedUnits}/{progress.totalUnits} lessons · {progress.completedMandatoryQuizzes}/{progress.totalMandatoryQuizzes} mandatory quizzes
                </span>
              </div>
              <div
                className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                role="progressbar"
                aria-label="Course progress"
                aria-valuenow={Math.round(progress.progressPercent)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full bg-blue-600 transition-all dark:bg-blue-500"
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
              <Button
                variant="primary"
                onClick={handleEnroll}
                disabled={enrollMutation.isPending}
              >
                {enrollMutation.isPending ? 'Enrolling...' : 'Enroll in course'}
              </Button>
            ) : (
              <>
                {contentAccessible && nextIncompleteLesson && (
                  <Button
                    variant="primary"
                    onClick={() => navigate(`/student/courses/${course.id}/lessons/${nextIncompleteLesson.id}`)}
                  >
                    <PlayCircle className="mr-2 h-4 w-4" />
                    {progress?.status === 'NOT_STARTED' ? 'Start learning' : 'Continue learning'}
                  </Button>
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
          <Card className="p-5 lg:col-span-2 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Lessons ({lessons.length})
            </h2>
            {lessons.length === 0 ? (
              <p className="text-sm text-slate-600 dark:text-slate-400">No lessons in this course yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {lessons.map((lesson, idx) => {
                  const canOpen = (isEnrolled && contentAccessible) || lesson.preview;
                  return (
                    <li key={lesson.id} className="flex items-center justify-between gap-4 py-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="font-medium text-sm text-slate-900 dark:text-slate-100">
                            {lesson.title}
                          </span>
                          {lesson.preview && !isEnrolled && (
                            <Badge variant="primary">Preview</Badge>
                          )}
                          {lesson.completed && (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-label="Completed" />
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
                          className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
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

          <Card className="p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Quizzes ({quizzes.length})
            </h2>
            {quizzes.length === 0 ? (
              <p className="text-sm text-slate-600 dark:text-slate-400">No quizzes in this course.</p>
            ) : (
              <ul className="space-y-3">
                {quizzes.map((quiz) => (
                  <li
                    key={quiz.id}
                    className="rounded-lg border border-slate-200 p-3 space-y-2 dark:border-slate-800"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {quiz.title}
                      </span>
                      {quiz.completed && (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label="Completed" />
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant={quiz.mandatory ? 'warning' : 'default'}>
                        {quiz.mandatory ? 'Mandatory' : 'Optional'}
                      </Badge>
                      <Badge variant="default">{quiz.questionCount} Qs</Badge>
                    </div>
                    {isEnrolled && contentAccessible ? (
                      <Link
                        to={`/student/courses/${course.id}/quizzes/${quiz.id}`}
                        className="inline-block text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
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
