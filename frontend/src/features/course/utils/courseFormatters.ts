import type { CourseLevel, ProgressStatus, PublicationStatus, ReviewStatus } from '../types';

const VN_DATE_TIME_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function formatUtcToVn(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return `${VN_DATE_TIME_FORMATTER.format(date)} (UTC+7)`;
}

export function formatDurationMinutes(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return 'Flexible';
  if (minutes < 60) return `${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

export function formatTimerSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function isSafeHttpsUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatLevelLabel(level: CourseLevel | null | undefined): string {
  switch (level) {
    case 'BEGINNER':
      return 'Beginner';
    case 'INTERMEDIATE':
      return 'Intermediate';
    case 'ADVANCED':
      return 'Advanced';
    default:
      return 'All levels';
  }
}

export function formatProgressLabel(status: ProgressStatus | null | undefined): string {
  switch (status) {
    case 'NOT_STARTED':
      return 'Not started';
    case 'IN_PROGRESS':
      return 'In progress';
    case 'COMPLETED':
      return 'Completed';
    default:
      return 'Not enrolled';
  }
}

export function formatPublicationLabel(status: PublicationStatus): string {
  switch (status) {
    case 'DRAFT':
      return 'Draft';
    case 'PUBLISHED':
      return 'Published';
    case 'UNPUBLISHED':
      return 'Unpublished';
    case 'ARCHIVED':
      return 'Archived';
  }
}

export function formatReviewLabel(status: ReviewStatus): string {
  switch (status) {
    case 'DRAFT':
      return 'Draft';
    case 'PENDING_REVIEW':
      return 'Pending review';
    case 'APPROVED':
      return 'Approved';
    case 'CHANGES_REQUESTED':
      return 'Changes requested';
    case 'REJECTED':
      return 'Rejected';
  }
}

const COURSE_ERROR_MESSAGES: Record<string, string> = {
  COURSE_NOT_ENROLLED: 'You need to enroll in this course before accessing this lesson.',
  COURSE_NOT_ENROLLABLE: 'This course is currently not accepting new enrollments.',
  COURSE_ALREADY_STARTED: 'You cannot unenroll after starting the course.',
  COURSE_ACCESS_LOCKED: 'Course content has been locked by an administrator.',
  COURSE_REVIEW_PENDING: 'This revision is currently pending review and cannot be edited.',
  COURSE_HAS_LEARNING_DATA: 'Cannot permanently delete a course with existing learner data. Please archive it instead.',
  QUIZ_ATTEMPTS_EXHAUSTED: 'You have used all allowed attempts for this quiz.',
  QUIZ_TIME_EXPIRED: 'The quiz time limit has expired. Your saved answers have been submitted.',
};

export function getCourseErrorMessage(errorCode: string | null | undefined, fallback: string): string {
  if (errorCode && COURSE_ERROR_MESSAGES[errorCode]) {
    return COURSE_ERROR_MESSAGES[errorCode];
  }
  return fallback;
}
