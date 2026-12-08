import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { ClassroomLayout } from '@/features/classroom/components/ClassroomLayout';
import { classroomApi, classroomError, classroomKeys } from '@/features/classroom/api/classroomApi';
import { gradebookApi, gradebookError } from '../api/gradebookApi';
import { gradebookKeys } from '../api/gradebookKeys';
import {
  AssessmentBreakdownSection,
  type GradeSheetFilter,
} from './AssessmentBreakdownSection';
import { CourseResultSummary } from './CourseResultSummary';
import '../styles/grade-sheet.css';

export function StudentGradebookWorkspace() {
  const { id: classId = '' } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [sourceFilter, setSourceFilter] = useState<GradeSheetFilter>('ALL');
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

  return (
    <ClassroomLayout
      role="STUDENT"
      persona={persona}
      breadcrumbChild="My Grades"
      className="gs-workspace"
    >
      <div className="gs-page">
        <Link className="gs-back" to={`/student/classrooms/${encodeURIComponent(classId)}`}>
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to classroom</span>
        </Link>

        <header className="gs-header">
          <div>
            <p className="gs-course-name">{classroom.data?.name || 'Classroom'}</p>
            <h1>My Grades</h1>
          </div>

          <button
            type="button"
            className="gs-refresh-btn"
            onClick={() => void myGradebook.refetch()}
            disabled={myGradebook.isFetching}
          >
            <RefreshCw
              size={14}
              className={myGradebook.isFetching ? 'gs-spin' : ''}
              aria-hidden="true"
            />
            <span>{myGradebook.isFetching ? 'Refreshing…' : 'Refresh'}</span>
          </button>
        </header>

        {classroom.isError && (
          <p className="gs-inline-alert" role="alert">
            {classroomError(classroom.error)}
            <button type="button" onClick={() => void classroom.refetch()}>
              Retry
            </button>
          </p>
        )}

        {myGradebook.isPending && (
          <div className="gs-sheet" role="status" aria-label="Loading your grades">
            <div className="gs-result-band">
              <div className="gs-result-primary">
                <span className="gs-skeleton-block gs-skeleton-score" />
                <span className="gs-skeleton-block gs-skeleton-sub" />
              </div>
              <div className="gs-result-meta">
                <div className="gs-meta-list">
                  <div className="gs-meta-row">
                    <span className="gs-skeleton-block gs-skeleton-meta" />
                  </div>
                  <div className="gs-meta-row">
                    <span className="gs-skeleton-block gs-skeleton-meta" />
                  </div>
                  <div className="gs-meta-row">
                    <span className="gs-skeleton-block gs-skeleton-meta" />
                  </div>
                </div>
              </div>
            </div>
            <div className="gs-ledger">
              <div className="gs-ledger-head">
                <div className="gs-ledger-heading">
                  <h2>Assessment record</h2>
                </div>
              </div>
              {[0, 1, 2].map(idx => (
                <div key={idx} className="gs-skeleton-row" aria-hidden="true">
                  <span className="gs-skeleton-block" style={{ width: '58%', height: 18 }} />
                  <span className="gs-skeleton-block" style={{ width: '16%', height: 18 }} />
                </div>
              ))}
            </div>
          </div>
        )}

        {myGradebook.isError && (
          <div className="gs-sheet" role="alert">
            <div className="gs-empty">
              <strong>Grades unavailable</strong>
              <p>{gradebookError(myGradebook.error)}</p>
              <div className="gs-empty-actions">
                <button
                  type="button"
                  className="gs-text-btn"
                  onClick={() => void myGradebook.refetch()}
                >
                  Try again
                </button>
                <Link to="/student/classrooms">My classrooms</Link>
              </div>
            </div>
          </div>
        )}

        {myGradebook.data && (
          <article className="gs-sheet" aria-label="Student grade sheet">
            <CourseResultSummary
              overall={myGradebook.data.overall}
              overallStatus={myGradebook.data.overallStatus ?? null}
              items={items}
              isFetching={myGradebook.isFetching}
              onRefresh={() => void myGradebook.refetch()}
            />

            <AssessmentBreakdownSection
              classId={classId}
              items={items}
              filteredItems={filteredItems}
              sourceFilter={sourceFilter}
              onFilterChange={setSourceFilter}
            />
          </article>
        )}
      </div>
    </ClassroomLayout>
  );
}
