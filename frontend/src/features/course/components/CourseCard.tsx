import { ArrowRight, BookOpen, CheckCircle2, Circle, CircleDot, Clock, HelpCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/ui/Card';
import type { CourseLevel, CourseSummary, ProgressStatus } from '../types';
import { formatDurationMinutes, formatLevelLabel, formatProgressLabel } from '../utils/courseFormatters';

interface CourseCardProps {
  course: CourseSummary;
  enrollmentStatus: ProgressStatus | null;
  progressPercent?: number;
  hasUpdate?: boolean;
}

function getActiveDifficultyBars(level: CourseLevel | null | undefined): number {
  switch (level) {
    case 'BEGINNER':
      return 1;
    case 'INTERMEDIATE':
      return 2;
    case 'ADVANCED':
      return 3;
    default:
      return 0;
  }
}

export function DifficultyBars({ level }: { level: CourseLevel | null | undefined }) {
  const activeBars = getActiveDifficultyBars(level);
  return (
    <svg
      viewBox="0 0 14 14"
      className="h-3.5 w-3.5 shrink-0"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="1.5"
        y="8.5"
        width="2.5"
        height="4"
        rx="0.75"
        fill={activeBars >= 1 ? '#A1A1AA' : '#3F3F46'}
      />
      <rect
        x="5.75"
        y="5.5"
        width="2.5"
        height="7"
        rx="0.75"
        fill={activeBars >= 2 ? '#A1A1AA' : '#3F3F46'}
      />
      <rect
        x="10"
        y="2.5"
        width="2.5"
        height="10"
        rx="0.75"
        fill={activeBars >= 3 ? '#A1A1AA' : '#3F3F46'}
      />
    </svg>
  );
}

export function StatusIndicator({ status }: { status: ProgressStatus }) {
  if (status === 'COMPLETED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        {formatProgressLabel(status)}
      </span>
    );
  }
  if (status === 'IN_PROGRESS') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-300">
        <CircleDot className="h-3.5 w-3.5" aria-hidden="true" />
        {formatProgressLabel(status)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
      <Circle className="h-3.5 w-3.5" aria-hidden="true" />
      {formatProgressLabel(status)}
    </span>
  );
}

export function CourseCard({ course, enrollmentStatus, progressPercent, hasUpdate }: CourseCardProps) {
  const ctaLabel =
    enrollmentStatus === 'COMPLETED'
      ? 'Review course'
      : enrollmentStatus === 'IN_PROGRESS'
        ? 'Continue learning'
        : enrollmentStatus === 'NOT_STARTED'
          ? 'Start course'
          : 'View details';

  return (
    <Card className="relative z-0 flex flex-col justify-between gap-4 bg-[#141518] border-[#26272b] p-5 transition-[transform,box-shadow,border-color] duration-300 delay-75 ease-[cubic-bezier(0.22,1,0.36,1)] hover:z-10 hover:delay-0 hover:-translate-y-1 hover:scale-[1.015] hover:border-[#d64527]/70 hover:shadow-[0_18px_36px_-12px_rgba(0,0,0,0.55)] focus-within:z-10 focus-within:delay-0 focus-within:-translate-y-1 focus-within:scale-[1.015] focus-within:border-[#d64527]/70 focus-within:shadow-[0_18px_36px_-12px_rgba(0,0,0,0.55)] motion-reduce:transition-none motion-reduce:hover:transform-none motion-reduce:focus-within:transform-none">
      <div className="space-y-3">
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
          {enrollmentStatus && <StatusIndicator status={enrollmentStatus} />}
        </div>

        <div>
          <h3 className="text-base font-semibold text-slate-100 line-clamp-2">
            <Link
              to={`/student/courses/${course.id}`}
              className="hover:text-sky-300 focus:outline-none focus-visible:underline"
            >
              {course.title}
            </Link>
          </h3>
          {course.description && (
            <p className="mt-1.5 text-sm text-slate-400 line-clamp-3">
              {course.description}
            </p>
          )}
        </div>

        {hasUpdate && (
          <div className="rounded-md border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-300">
            New content available
          </div>
        )}
      </div>

      <div className="space-y-3 border-t border-slate-800 pt-3">
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1">
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            {course.lessonCount} {course.lessonCount === 1 ? 'lesson' : 'lessons'}
          </span>
          <span className="inline-flex items-center gap-1">
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            {course.quizCount} {course.quizCount === 1 ? 'quiz' : 'quizzes'}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {formatDurationMinutes(course.estimatedMinutes)}
          </span>
        </div>

        {typeof progressPercent === 'number' && enrollmentStatus && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Progress</span>
              <span>{Math.round(progressPercent)}%</span>
            </div>
            <div
              className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800"
              role="progressbar"
              aria-valuenow={Math.round(progressPercent)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Course progress ${Math.round(progressPercent)}%`}
            >
              <div
                className="h-full rounded-full bg-[#d64527] transition-all"
                style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
              />
            </div>
          </div>
        )}

        <Link
          to={`/student/courses/${course.id}`}
          className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 ${
            enrollmentStatus === 'IN_PROGRESS'
              ? 'bg-[#d64527] text-white hover:bg-[#b8381d] focus-visible:ring-[#d64527]'
              : 'bg-slate-100 text-slate-900 hover:bg-white focus-visible:ring-sky-500'
          }`}
        >
          <span>{ctaLabel}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </Card>
  );
}
