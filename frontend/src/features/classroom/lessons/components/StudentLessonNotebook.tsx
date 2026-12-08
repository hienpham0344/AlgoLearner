import { useState, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ArrowUpRight, CheckCircle2, ChevronDown, Clock, List } from 'lucide-react';
import { classroomHref } from '../../navigation/classroomNavigation';
import { computeSegmentFills, type LessonOutlineItem } from '../lessonReading';
import { canCompleteLesson, lessonDate, resolveLessonActivityPath } from '../lessonRules';
import type { Lesson, LessonCapabilities, LessonRole } from '../types';
import { LessonAttachments } from './LessonAttachments';
import { LessonContent } from './LessonContent';
import { LessonProgress } from './LessonProgress';
import { CourseLessonsChapterStrip } from './CourseLessonsChapterStrip';
import { TeacherLessonToolbar } from './TeacherLessonToolbar';

interface SegmentedProgressProps {
  percent: number;
  mobile?: boolean;
}

function SegmentedReadingBar({ percent, mobile = false }: SegmentedProgressProps) {
  const fills = computeSegmentFills(percent, 20);
  return (
    <div
      className={mobile ? 'nb-segments nb-segments--mobile' : 'nb-segments'}
      role="progressbar"
      aria-label={mobile ? undefined : 'Lesson reading progress'}
      aria-hidden={mobile || undefined}
      aria-valuemin={mobile ? undefined : 0}
      aria-valuemax={mobile ? undefined : 100}
      aria-valuenow={mobile ? undefined : percent}
    >
      {fills.map((fill, idx) => (
        <span key={idx} className="nb-segment">
          <span className="nb-segment-fill" style={{ width: `${fill}%` }} />
        </span>
      ))}
    </div>
  );
}

function formatNotebookDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return lessonDate(iso);
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(parsed);
}

function buildLessonHref(base: string, lessonId: string): string {
  const [pathname, search] = base.split('?');
  return `${pathname}/${encodeURIComponent(lessonId)}${search ? `?${search}` : ''}`;
}

export interface StudentLessonNotebookProps {
  lesson: Lesson;
  classroomName: string;
  classroomCode?: string | null;
  classId: string;
  authRole: LessonRole;
  base: string;
  preview: boolean;
  writable: boolean;
  displayPercent: number;
  totalMinutes: number;
  remainingMinutes: number;
  isCompleted: boolean;
  outline: LessonOutlineItem[];
  activeSectionId: string;
  onSelectSection: (id: string) => void;
  orderedLessons: Lesson[];
  currentIdx: number;
  prevLesson: Lesson | null;
  nextLesson: Lesson | null;
  readingRef: RefObject<HTMLElement | null>;
  policy: LessonCapabilities | null;
  completing: boolean;
  refreshingCompletion: boolean;
  mutationError: string | null;
  notice: string;
  onComplete: () => Promise<void>;
  onRefreshCompletion: () => Promise<void>;
  onAttachmentsChanged: () => Promise<void>;
  viewRole?: LessonRole;
  editable?: boolean;
  userId?: string;
  mutationPending?: boolean;
  serviceDependencyError?: boolean;
  onRetryServices?: () => void;
  onPreviewAsStudent?: () => void;
  onEditLesson?: () => void;
  onLifecycleAction?: (action: 'publish' | 'draft' | 'archive' | 'restore' | 'delete') => void;
}

export function StudentLessonNotebook({
  lesson,
  classroomName,
  classroomCode,
  classId,
  authRole,
  base,
  preview,
  writable,
  displayPercent,
  totalMinutes,
  remainingMinutes,
  isCompleted,
  outline,
  activeSectionId,
  onSelectSection,
  orderedLessons,
  currentIdx,
  prevLesson,
  nextLesson,
  readingRef,
  policy,
  completing,
  refreshingCompletion,
  mutationError,
  notice,
  onComplete,
  onRefreshCompletion,
  onAttachmentsChanged,
  viewRole = 'STUDENT',
  editable = false,
  userId = '',
  mutationPending = false,
  serviceDependencyError = false,
  onRetryServices,
  onPreviewAsStudent,
  onEditLesson,
  onLifecycleAction,
}: StudentLessonNotebookProps) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const isTeacher = viewRole === 'TEACHER';
  const canManuallyComplete =
    !isTeacher &&
    lesson.completionMode === 'MANUAL' &&
    !isCompleted &&
    (preview || (writable && canCompleteLesson(lesson)));
  const manualDisabled = !preview && (!writable || !canCompleteLesson(lesson) || completing);
  const availableActivities = isTeacher
    ? lesson.activities
    : lesson.activities.filter(activity => activity.available);
  const courseIdentifier = classroomCode?.trim() || classroomName;
  const remainingText =
    displayPercent >= 100
      ? isCompleted
        ? 'Lesson completed.'
        : lesson.completionMode === 'CONDITION_BASED'
          ? 'Finished reading · Complete linked activity below.'
          : 'Reached the end of this lesson.'
      : `~${remainingMinutes} min remaining`;

  function scrollToSection(id: string) {
    onSelectSection(id);
    setMobileDrawerOpen(false);
    document.getElementById(id)?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }

  return (
    <div className="lesson-notebook">
      {/* Compact single-row desktop navigation beneath global topbar */}
      <div className="nb-nav-row">
        <Link className="nb-back-link" to={base}>
          <ArrowLeft size={15} aria-hidden="true" />
          <span>All lessons</span>
        </Link>
        {currentIdx >= 0 && (
          <nav className="nb-seq-nav" aria-label="Lesson navigation">
            {prevLesson ? (
              <Link
                to={buildLessonHref(base, prevLesson.id)}
                className="nb-seq-btn"
                aria-label={`Previous lesson: ${prevLesson.title}`}
              >
                <ArrowLeft size={13} aria-hidden="true" />
                <span>Previous</span>
              </Link>
            ) : (
              <span className="nb-seq-btn" aria-disabled="true">
                <ArrowLeft size={13} aria-hidden="true" />
                <span>Previous</span>
              </span>
            )}
            <span className="nb-seq-pos">
              Lesson {currentIdx + 1} of {orderedLessons.length}
            </span>
            {nextLesson ? (
              <Link
                to={buildLessonHref(base, nextLesson.id)}
                className="nb-seq-btn"
                aria-label={`Next lesson: ${nextLesson.title}`}
              >
                <span>Next</span>
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            ) : (
              <span className="nb-seq-btn" aria-disabled="true">
                <span>Next</span>
                <ArrowRight size={13} aria-hidden="true" />
              </span>
            )}
          </nav>
        )}
      </div>

      {/* Mobile compact navigation + reading progress + expandable Contents */}
      <div className="nb-mobile-bar">
        <div className="nb-mobile-bar-top">
          <Link className="nb-back-link" to={base}>
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Lessons</span>
          </Link>
          <button
            type="button"
            className="nb-mobile-contents-btn"
            aria-expanded={mobileDrawerOpen}
            aria-controls="nb-mobile-drawer"
            onClick={() => setMobileDrawerOpen(open => !open)}
          >
            <List size={14} aria-hidden="true" />
            <span>Contents</span>
            <ChevronDown size={14} className="nb-lessons-chevron" aria-hidden="true" />
          </button>
        </div>
        <div className="nb-mobile-progress-row">
          <span>Reading progress</span>
          <span className="nb-mobile-progress-pct">
            {displayPercent}<span>%</span>
          </span>
        </div>
        <SegmentedReadingBar percent={displayPercent} mobile />
        {mobileDrawerOpen && (
          <div id="nb-mobile-drawer" className="nb-mobile-drawer">
            {outline.length > 0 && (
              <div>
                <h2 className="nb-companion-heading">Contents</h2>
                <nav aria-label="Lesson contents">
                  <ul className="nb-toc-list">
                    {outline.map((item, idx) => {
                      const isActive = activeSectionId === item.id || (!activeSectionId && idx === 0);
                      return (
                        <li key={item.id}>
                          <a
                            href={`#${item.id}`}
                            className="nb-toc-link"
                            data-level={item.level}
                            data-active={isActive}
                            onClick={event => {
                              event.preventDefault();
                              scrollToSection(item.id);
                            }}
                          >
                            {item.label}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </nav>
              </div>
            )}
            <CourseLessonsChapterStrip
              orderedLessons={orderedLessons}
              currentLesson={lesson}
              currentIdx={currentIdx}
              prevLesson={prevLesson}
              nextLesson={nextLesson}
              base={base}
              preview={preview}
              onNavigate={() => setMobileDrawerOpen(false)}
            />
          </div>
        )}
      </div>

      {mutationError && <p className="lesson-alert" role="alert">{mutationError}</p>}
      {notice && <p className="lesson-notice" role="status">{notice}</p>}
      {isTeacher && serviceDependencyError && (
        <div className="lesson-dependency" role="status">
          <p>File uploads or activity linking are currently unavailable. You can continue editing lesson content.</p>
          {onRetryServices && (
            <button className="lesson-button text" type="button" onClick={onRetryServices}>
              Retry available services
            </button>
          )}
        </div>
      )}

      {isTeacher && (
        <TeacherLessonToolbar
          status={lesson.status}
          writable={writable}
          editable={editable}
          canDelete={lesson.canDelete}
          mutationPending={mutationPending}
          onPreviewAsStudent={onPreviewAsStudent}
          onEditLesson={onEditLesson}
          onLifecycleAction={onLifecycleAction}
        />
      )}

      <div className="nb-layout">
        {/* Left: Continuous White Study Notebook Surface */}
        <div className="nb-main-col">
          <article ref={readingRef} className="nb-sheet lesson-reading">
            <header className="nb-header">
              <div className="nb-header-kicker">
                <span className="nb-course-id">{courseIdentifier}</span>
                <span className="nb-read-time">
                  <Clock size={12} aria-hidden="true" />
                  {totalMinutes} min read
                </span>
              </div>
              <h1 className="nb-title lesson-title">{lesson.title}</h1>
              <div className="nb-header-meta">
                {isTeacher ? (
                  <span className="nb-status-text">
                    {lesson.status === 'DRAFT' ? 'Draft' : lesson.status === 'PUBLISHED' ? 'Published' : 'Archived'}
                  </span>
                ) : (
                  !preview && <span className="nb-status-text">Published</span>
                )}
                {(isTeacher || !preview) && <span className="nb-header-dot" aria-hidden="true">·</span>}
                <time
                  dateTime={lesson.updatedAt}
                  title={`Updated ${lessonDate(lesson.updatedAt)} · UTC+7 (Stored as ISO-8601 UTC)`}
                >
                  Updated {formatNotebookDate(lesson.updatedAt)}
                </time>
              </div>
            </header>

            <div className="nb-prose-wrap">
              <LessonContent lesson={lesson} />
            </div>

            {/* Unified End-of-Lesson Resources, Activities & Completion */}
            <div id="lesson-materials-completion" className="nb-end-resources">
              <LessonAttachments
                lesson={lesson}
                editable={isTeacher ? editable : false}
                policy={policy}
                onChanged={onAttachmentsChanged}
                variant="notebook"
              />

              <section className="nb-resource-block" aria-label="Linked activities">
                <div className="nb-resource-heading-row">
                  <h2 className="nb-resource-heading">Linked activities</h2>
                </div>
                {availableActivities.length === 0 ? (
                  <p className="nb-muted-line">No activities linked yet.</p>
                ) : (
                  <ul className="nb-activity-list">
                    {availableActivities.map(activity => {
                      const path = resolveLessonActivityPath(activity, classId, authRole);
                      let href: string | null = null;
                      if (path) {
                        const url = new URL(path, 'https://algolearner.invalid');
                        const canonical = classroomHref({
                          role: authRole,
                          classId,
                          section: activity.type === 'QUIZ' ? 'quizzes' : 'assignments',
                          search: url.search,
                          preview,
                        });
                        url.search = canonical.split('?')[1] || '';
                        href = url.pathname + url.search;
                      }
                      return (
                        <li key={activity.id} className="nb-activity-row">
                          <div className="nb-activity-meta">
                            <span className="nb-activity-type">
                              {activity.type.toLowerCase()}
                              {lesson.requiredActivityIds.includes(activity.id) ? ' · Required for completion' : ''}
                            </span>
                            <span className="nb-activity-title">{activity.title}</span>
                          </div>
                          {href ? (
                            <Link className="nb-download-btn" to={href}>
                              <span>Open</span>
                              <ArrowUpRight size={14} aria-hidden="true" />
                              <span className="sr-only">{activity.title}</span>
                            </Link>
                          ) : (
                            <span className="nb-muted-line">Unavailable</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section className="nb-resource-block lesson-completion" aria-label="Lesson completion">
                <div className="nb-resource-heading-row">
                  <h2 className="nb-resource-heading">{isTeacher ? 'Completion mode' : 'Lesson completion'}</h2>
                </div>
                <p className="nb-muted-line">
                  {lesson.completionMode === 'MANUAL'
                    ? isTeacher
                      ? 'Students mark this lesson as completed.'
                      : 'Mark this lesson as completed.'
                    : 'Completion depends on the configured requirements of linked assignments or quizzes.'}
                </p>
                {!isTeacher && (
                  <div className="nb-completion-bar">
                    <div className="nb-completion-actions">
                      {isCompleted ? (
                        <p className="lesson-completed">
                          <CheckCircle2 size={17} aria-hidden="true" />
                          {preview
                            ? 'Completed in preview'
                            : <>Completed · {lessonDate(lesson.progress?.completedAt || null)} · UTC+7</>}
                        </p>
                      ) : lesson.completionMode === 'MANUAL' ? (
                        <button
                          type="button"
                          className="nb-complete-btn"
                          disabled={manualDisabled}
                          onClick={() => void onComplete()}
                        >
                          Complete lesson
                        </button>
                      ) : (
                        <div className="nb-completion-actions">
                          <span className="nb-muted-line">
                            Not completed yet. Return here after completing the required activities.
                          </span>
                          <button
                            type="button"
                            className="nb-download-btn"
                            disabled={refreshingCompletion}
                            onClick={() => void onRefreshCompletion()}
                          >
                            Refresh completion
                          </button>
                        </div>
                      )}
                    </div>
                    {nextLesson && (
                      <Link to={buildLessonHref(base, nextLesson.id)} className="nb-next-lesson-btn">
                        <span>Next: {nextLesson.title}</span>
                        <ArrowRight size={14} aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                )}
              </section>
              {isTeacher && <LessonProgress userId={userId} classId={classId} lessonId={lesson.id} />}
            </div>
          </article>
        </div>

        {/* Right: Lightweight Reading Companion */}
        <aside className="nb-companion" aria-label="Lesson reading companion">
          <div>
            <p className="nb-progress-label">Reading progress</p>
            <div className="nb-progress-value-row" aria-live="polite">
              <span className="nb-progress-num">{displayPercent}</span>
              <span className="nb-progress-pct">%</span>
            </div>
            <SegmentedReadingBar percent={displayPercent} />
            <p className="nb-progress-sub">{remainingText}</p>
          </div>

          {canManuallyComplete && (
            <button
              type="button"
              className="nb-complete-btn nb-complete-btn--full"
              disabled={manualDisabled}
              onClick={() => void onComplete()}
            >
              Complete lesson
            </button>
          )}

          {outline.length > 0 && (
            <section className="nb-companion-section" aria-label="Lesson contents">
              <h2 className="nb-companion-heading">Contents</h2>
              <nav aria-label="Lesson outline">
                <ul className="nb-toc-list">
                  {outline.map((item, idx) => {
                    const isActive = activeSectionId === item.id || (!activeSectionId && idx === 0);
                    return (
                      <li key={item.id}>
                        <a
                          href={`#${item.id}`}
                          className="nb-toc-link"
                          data-level={item.level}
                          data-active={isActive}
                          onClick={event => {
                            event.preventDefault();
                            scrollToSection(item.id);
                          }}
                        >
                          {item.label}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            </section>
          )}

          <CourseLessonsChapterStrip
            orderedLessons={orderedLessons}
            currentLesson={lesson}
            currentIdx={currentIdx}
            prevLesson={prevLesson}
            nextLesson={nextLesson}
            base={base}
            preview={preview}
          />
        </aside>
      </div>
    </div>
  );
}

