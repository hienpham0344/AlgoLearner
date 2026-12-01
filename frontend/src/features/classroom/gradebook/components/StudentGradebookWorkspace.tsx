import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowUpRight, BookOpen, RefreshCw } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { ClassroomLayout } from '@/features/classroom/components/ClassroomLayout';
import { classroomApi, classroomError, classroomKeys } from '@/features/classroom/api/classroomApi';
import { runViewTransition } from '@/features/practice/utils/viewTransition';
import { gradebookApi, gradebookError } from '../api/gradebookApi';
import { gradebookKeys } from '../api/gradebookKeys';
import { formatGrade, formatPercentage, gradeItemKey } from '../gradebookUtils';
import type { GradeSourceType } from '../types';
import { ScoreCompositionStrip } from './ScoreCompositionStrip';
import { StudentStandingCard } from './StudentStandingCard';
import '../styles/gradebook-student-override.css';

type SourceFilter = 'ALL' | GradeSourceType;

export function StudentGradebookWorkspace() {
  const { id: classId = '' } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('ALL');
  const [highlightedKey, setHighlightedKey] = useState<string | null>(null);
  const pollCountRef = useRef(0);

  const classroom = useQuery({
    queryKey: classroomKeys.detail(classId),
    queryFn: () => classroomApi.get(classId),
    enabled: Boolean(classId),
    retry: false,
  });

  const myGradebook = useQuery({
    queryKey: gradebookKeys.me(classId),
    queryFn: ({ signal }) => gradebookApi.me(classId, signal),
    enabled: Boolean(classId),
    retry: false,
    refetchInterval: query => {
      if (query.state.data?.overallStatus === 'UPDATING' && pollCountRef.current < 15) {
        return 2000;
      }
      return false;
    },
  });

  useEffect(() => {
    if (myGradebook.data?.overallStatus === 'UPDATING') {
      pollCountRef.current += 1;
    } else {
      pollCountRef.current = 0;
    }
  }, [myGradebook.data, myGradebook.dataUpdatedAt]);

  const items = myGradebook.data?.items ?? [];
  const hasMultipleTypes = useMemo(() => {
    const types = new Set(items.map(item => item.sourceType));
    return types.size > 1;
  }, [items]);

  const filteredItems = useMemo(() => {
    if (sourceFilter === 'ALL') return items;
    return items.filter(item => item.sourceType === sourceFilter);
  }, [items, sourceFilter]);

  const persona = {
    id: user?.id || '',
    username: user?.username || '',
    email: user?.email || '',
    fullName: user?.fullName || user?.username || 'Student',
    role: 'STUDENT' as const,
  };

  const handleFilterChange = (nextFilter: SourceFilter) => {
    runViewTransition(() => {
      setSourceFilter(nextFilter);
    });
  };

  return (
    <ClassroomLayout role="STUDENT" persona={persona} breadcrumbChild="My Grades" className="gb-workspace">
      <div className="gb-student-page">
        <div className="gb-student-navrow">
          <Link className="gb-back" to={`/student/classrooms/${encodeURIComponent(classId)}`}>
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to classroom</span>
          </Link>
          <span className="gb-student-scope-tag">ACADEMIC RECORD · PRIVATE TO YOUR ACCOUNT</span>
        </div>

        <header className="gb-student-header">
          <div>
            <p className="gb-class-context">{classroom.data?.name || 'Classroom'}</p>
            <h1>My Grades</h1>
          </div>
          <button
            type="button"
            className="gb-action-secondary"
            onClick={() => void myGradebook.refetch()}
            disabled={myGradebook.isFetching}
          >
            <RefreshCw
              size={14}
              className={myGradebook.isFetching ? 'gb-spin-slow' : ''}
              aria-hidden="true"
            />
            <span>{myGradebook.isFetching ? 'Refreshing…' : 'Refresh'}</span>
          </button>
        </header>

        {classroom.isError && (
          <p className="gb-error" role="alert">
            {classroomError(classroom.error)}{' '}
            <button type="button" onClick={() => void classroom.refetch()}>
              Retry
            </button>
          </p>
        )}

        {myGradebook.isPending && (
          <div className="gb-student-skeleton" role="status" aria-label="Loading your grades">
            <div className="gb-student-skeleton-grid">
              <div className="gb-skeleton-anchor" />
              <div className="gb-skeleton-strip" />
            </div>
            <div className="gb-skeleton-ledger">
              <i />
              <i />
              <i />
            </div>
          </div>
        )}

        {myGradebook.isError && (
          <div className="gb-empty gb-student-error-card" role="alert">
            <strong>Grades unavailable</strong>
            <p>{gradebookError(myGradebook.error)}</p>
            <div className="gb-error-actions">
              <button type="button" onClick={() => void myGradebook.refetch()}>
                Try again
              </button>
              <Link to="/student/classrooms">My classrooms</Link>
            </div>
          </div>
        )}

        {myGradebook.data && (
          <>
            <div className="gb-student-hero-grid">
              <StudentStandingCard
                classNameValue={classroom.data?.name || 'Enrolled Classroom'}
                overall={myGradebook.data.overall}
                overallStatus={myGradebook.data.overallStatus ?? null}
                publishedItemCount={items.length}
                isFetching={myGradebook.isFetching}
                onRefresh={() => void myGradebook.refetch()}
              />
              <ScoreCompositionStrip
                items={items}
                highlightedKey={highlightedKey}
                onHighlight={setHighlightedKey}
              />
            </div>

            <section className="gb-student-ledger" aria-labelledby="gb-student-ledger-title">
              <header className="gb-student-ledger-head">
                <div>
                  <span className="gb-eyebrow">PUBLISHED ASSESSMENTS</span>
                  <h2 id="gb-student-ledger-title">Released item ledger</h2>
                </div>

                {hasMultipleTypes && (
                  <div className="gb-source-filter" role="group" aria-label="Filter assessments">
                    {(['ALL', 'ASSIGNMENT', 'QUIZ'] as const).map(filterValue => (
                      <button
                        key={filterValue}
                        type="button"
                        aria-pressed={sourceFilter === filterValue}
                        onClick={() => handleFilterChange(filterValue)}
                      >
                        {filterValue === 'ALL'
                          ? `All (${items.length})`
                          : filterValue === 'ASSIGNMENT'
                            ? 'Assignments'
                            : 'Quizzes'}
                      </button>
                    ))}
                  </div>
                )}
              </header>

              {filteredItems.length === 0 ? (
                <div className="gb-student-empty">
                  <div className="gb-student-empty-icon" aria-hidden="true">
                    <BookOpen size={20} />
                  </div>
                  <strong>No published item grades yet</strong>
                  <p>
                    Results appear here once your instructor releases individual assignment or quiz
                    grades.
                  </p>
                  <div className="gb-student-empty-links">
                    <Link to={`/student/classrooms/${encodeURIComponent(classId)}/assignments`}>
                      View assignments
                    </Link>
                    <Link to={`/student/classrooms/${encodeURIComponent(classId)}/quizzes`}>
                      View quizzes
                    </Link>
                  </div>
                </div>
              ) : (
                <ul className="gb-student-rows">
                  {filteredItems.map((item, idx) => {
                    const key = gradeItemKey(item.sourceType, item.sourceId);
                    const pct =
                      item.earnedPoints !== null &&
                      item.possiblePoints !== null &&
                      item.possiblePoints > 0
                        ? Math.max(0, Math.min(100, (item.earnedPoints / item.possiblePoints) * 100))
                        : null;
                    const itemHref =
                      item.sourceType === 'QUIZ'
                        ? `/student/classrooms/${encodeURIComponent(classId)}/quizzes/${encodeURIComponent(item.sourceId)}`
                        : `/student/classrooms/${encodeURIComponent(classId)}/assignments/${encodeURIComponent(item.sourceId)}`;
                    const staggerDelay = Math.min(idx, 6) * 35;

                    return (
                      <li
                        key={key}
                        className="gb-student-row"
                        data-highlighted={highlightedKey === key}
                        onMouseEnter={() => setHighlightedKey(key)}
                        onMouseLeave={() => setHighlightedKey(null)}
                      >
                        <div className="gb-student-row-main">
                          <span className="gb-type-tag">
                            {item.sourceType === 'QUIZ' ? 'QUIZ' : 'ASGN'}
                          </span>
                          <div className="gb-student-row-title">
                            <strong>{item.title}</strong>
                            <span>
                              {item.sourceType === 'QUIZ' ? 'Classroom Quiz' : 'Classroom Assignment'}
                            </span>
                          </div>
                        </div>

                        <div className="gb-student-row-meter" aria-hidden="true">
                          <div className="gb-student-meter-track">
                            <span
                              className="gb-student-meter-fill"
                              style={{
                                transform: `scaleX(${pct !== null ? pct / 100 : 0})`,
                                transitionDelay: `${staggerDelay}ms`,
                              }}
                            />
                          </div>
                        </div>

                        <div className="gb-student-row-score gb-tabular">
                          <strong>{formatGrade(item.earnedPoints, item.possiblePoints)}</strong>
                          <span>{formatPercentage(pct)}</span>
                        </div>

                        <Link
                          to={itemHref}
                          className="gb-student-row-link"
                          aria-label={`Review ${item.title}`}
                        >
                          <span>Review</span>
                          <ArrowUpRight size={14} aria-hidden="true" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </ClassroomLayout>
  );
}

