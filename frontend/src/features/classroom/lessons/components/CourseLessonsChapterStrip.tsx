import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, ChevronDown } from 'lucide-react';
import type { Lesson } from '../types';

function buildLessonHref(base: string, lessonId: string): string {
  const [pathname, search] = base.split('?');
  return `${pathname}/${encodeURIComponent(lessonId)}${search ? `?${search}` : ''}`;
}

export interface CourseLessonsChapterStripProps {
  orderedLessons: Lesson[];
  currentLesson: Lesson;
  currentIdx: number;
  prevLesson: Lesson | null;
  nextLesson: Lesson | null;
  base: string;
  preview: boolean;
  onNavigate?: () => void;
}

export function CourseLessonsChapterStrip({
  orderedLessons,
  currentLesson,
  currentIdx,
  prevLesson,
  nextLesson,
  base,
  preview,
  onNavigate,
}: CourseLessonsChapterStripProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    setMenuOpen(false);
  }, [currentLesson.id]);

  useEffect(() => {
    if (!menuOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false);
    }
    function onPointerDown(event: MouseEvent) {
      if (menuWrapRef.current && !menuWrapRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [menuOpen]);

  if (orderedLessons.length === 0) return null;

  const completedCount = preview
    ? 0
    : orderedLessons.filter(item => Boolean(item.progress?.completed)).length;
  const currentDone = !preview && Boolean(currentLesson.progress?.completed);
  const useDropdown = orderedLessons.length > 3;

  return (
    <section className="nb-companion-section nb-chapter-section" aria-label="Course lessons">
      <div className="nb-chapter-header">
        <h2 className="nb-chapter-heading">Course lessons</h2>
        <span className="nb-chapter-summary">
          {preview
            ? `${orderedLessons.length} lessons`
            : `${completedCount} of ${orderedLessons.length} completed`}
        </span>
      </div>

      {!useDropdown ? (
        <nav aria-label="Chapter selector">
          <div
            className="nb-chapter-strip"
            style={{ gridTemplateColumns: `repeat(${orderedLessons.length}, minmax(0, 1fr))` }}
          >
            {orderedLessons.map((item, idx) => {
              const isCurrent = item.id === currentLesson.id;
              const isDone = !preview && Boolean(item.progress?.completed);
              return (
                <Link
                  key={item.id}
                  to={buildLessonHref(base, item.id)}
                  className="nb-chapter-tab"
                  data-current={isCurrent}
                  data-done={isDone}
                  aria-current={isCurrent ? 'page' : undefined}
                  aria-label={`Lesson ${idx + 1}: ${item.title}${isDone ? ' (Completed)' : ''}`}
                  onClick={onNavigate}
                >
                  <span>Lesson {idx + 1}</span>
                  {isDone && (
                    <Check size={13} strokeWidth={2.4} className="nb-chapter-check" aria-hidden="true" />
                  )}
                </Link>
              );
            })}
          </div>
        </nav>
      ) : (
        <div className="nb-chapter-selector-wrap" ref={menuWrapRef}>
          <button
            type="button"
            className="nb-chapter-selector-btn"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            onClick={() => setMenuOpen(open => !open)}
          >
            <span>
              Lesson {currentIdx >= 0 ? currentIdx + 1 : 1} of {orderedLessons.length}
            </span>
            <ChevronDown size={15} className="nb-lessons-chevron" aria-hidden="true" />
          </button>
          {menuOpen && (
            <nav id={menuId} className="nb-chapter-dropdown" aria-label="All course lessons">
              <ul className="nb-chapter-dropdown-list">
                {orderedLessons.map((item, idx) => {
                  const isCurrent = item.id === currentLesson.id;
                  const isDone = !preview && Boolean(item.progress?.completed);
                  return (
                    <li key={item.id}>
                      <Link
                        to={buildLessonHref(base, item.id)}
                        className="nb-chapter-dropdown-link"
                        data-current={isCurrent}
                        aria-current={isCurrent ? 'page' : undefined}
                        onClick={() => {
                          setMenuOpen(false);
                          onNavigate?.();
                        }}
                      >
                        <span className="nb-chapter-dropdown-num">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="nb-chapter-dropdown-title">{item.title}</span>
                        {isDone && (
                          <Check
                            size={14}
                            strokeWidth={2.4}
                            className="nb-chapter-dropdown-check"
                            aria-label="Completed"
                          />
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
          )}
        </div>
      )}

      <div className="nb-chapter-info" key={currentLesson.id}>
        <p className="nb-chapter-status">
          <span className="nb-chapter-reading-flag">Currently reading</span>
          {currentDone && (
            <>
              <span aria-hidden="true"> · </span>
              <span className="nb-chapter-completed-flag">Completed</span>
            </>
          )}
        </p>
        <p className="nb-chapter-title">{currentLesson.title}</p>
      </div>

      <div className="nb-chapter-nav">
        {prevLesson ? (
          <Link
            to={buildLessonHref(base, prevLesson.id)}
            className="nb-chapter-nav-link"
            aria-label={`Previous lesson: ${prevLesson.title}`}
            onClick={onNavigate}
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Previous</span>
          </Link>
        ) : (
          <span className="nb-chapter-nav-link" aria-disabled="true">
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Previous</span>
          </span>
        )}

        {nextLesson ? (
          <Link
            to={buildLessonHref(base, nextLesson.id)}
            className="nb-chapter-nav-link"
            aria-label={`Next lesson: ${nextLesson.title}`}
            onClick={onNavigate}
          >
            <span>Next</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        ) : (
          <span className="nb-chapter-nav-link" aria-disabled="true">
            <span>Next</span>
            <ArrowRight size={14} aria-hidden="true" />
          </span>
        )}
      </div>
    </section>
  );
}

