import {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { Outlet, useLocation, useParams } from 'react-router-dom';
import { useIsFetching } from '@tanstack/react-query';
import { ComponentLoading } from '@/components/ui/ComponentLoading';
import type { ClassroomShellModel } from '../hooks/useClassroomShellData';
import { resolveClassroomSection, type ClassroomSection } from '../navigation/classroomNavigation';
import type { DemoRole } from '../types';
import { ClassroomShell } from './ClassroomShell';
import { ClassroomSectionSkeleton } from './ClassroomSectionSkeleton';

const ClassroomPrimaryOutletContext = createContext<ClassroomShellModel | null>(null);

/**
 * Returns the persistent Level 1 ClassroomShellModel when rendered inside
 * ClassroomPrimaryLayout's `<Outlet />`, or `null` when mounted standalone.
 */
export function useClassroomPrimaryOutlet(): ClassroomShellModel | null {
  return useContext(ClassroomPrimaryOutletContext);
}

const SECTION_ORDER: Record<ClassroomSection, number> = {
  overview: 0,
  lessons: 1,
  assignments: 2,
  quizzes: 3,
  practice: 4,
  announcements: 5,
  members: 6,
  classmates: 6,
  inspect: 7,
  settings: 7,
  security: 7,
  analytics: 8,
};

const CLASSROOM_CONTENT_QUERY_ROOTS = new Set([
  'classrooms',
  'lessons',
  'assignments',
  'quizzes',
  'announcements',
  'teacher-practice',
  'practice',
]);

function isClassroomContentQuery(queryKey: readonly unknown[], classId: string): boolean {
  if (!classId || queryKey.length < 2) {
    return false;
  }
  const root = queryKey[0];
  if (typeof root !== 'string' || !CLASSROOM_CONTENT_QUERY_ROOTS.has(root)) {
    return false;
  }
  if (
    root === 'classrooms' &&
    (queryKey[1] === 'list' || queryKey[1] === 'clone-targets' || queryKey[1] === 'assessment-hub')
  ) {
    return false;
  }
  return queryKey.includes(classId);
}

type TransitionDirection = 'none' | 'left' | 'right';

interface SectionTransitionState {
  classId: string;
  section: ClassroomSection;
  direction: TransitionDirection;
  revision: number;
}

function SuspensePendingBridge({
  onPendingChange,
  children,
}: {
  onPendingChange: (pending: boolean) => void;
  children: ReactNode;
}) {
  useEffect(() => {
    onPendingChange(true);
    return () => {
      onPendingChange(false);
    };
  }, [onPendingChange]);

  return <>{children}</>;
}

function CommittedTabSignal({
  classId,
  onCommit,
}: {
  classId: string;
  onCommit: (committedId: string) => void;
}) {
  useEffect(() => {
    onCommit(classId);
  }, [classId, onCommit]);

  return null;
}

export interface ClassroomPrimaryLayoutProps {
  role: DemoRole;
}

/**
 * Persistent Level 1 Classroom layout shell. Keeps the banner and subnav
 * mounted across section switches while isolating `<Suspense>` and directional
 * stage transitions around `<Outlet />`.
 */
export function ClassroomPrimaryLayout({ role }: ClassroomPrimaryLayoutProps) {
  const { id = '' } = useParams<{ id: string }>();
  const location = useLocation();
  const activeSection = resolveClassroomSection({
    pathname: location.pathname,
    search: location.search,
    role,
  });

  const [suspensePending, setSuspensePending] = useState(false);
  const [committedClassId, setCommittedClassId] = useState<string | null>(null);
  const [transition, setTransition] = useState<SectionTransitionState>(() => ({
    classId: id,
    section: activeSection,
    direction: 'none',
    revision: 0,
  }));

  if (transition.classId !== id) {
    setTransition({
      classId: id,
      section: activeSection,
      direction: 'none',
      revision: 0,
    });
  } else if (transition.section !== activeSection) {
    const prevOrder = SECTION_ORDER[transition.section] ?? 0;
    const nextOrder = SECTION_ORDER[activeSection] ?? 0;
    setTransition({
      classId: id,
      section: activeSection,
      direction: nextOrder >= prevOrder ? 'right' : 'left',
      revision: transition.revision + 1,
    });
  }

  const hasCommittedTab = committedClassId === id;
  const handleCommit = useCallback((committedId: string) => {
    setCommittedClassId(committedId);
  }, []);

  const classroomQueriesFetching = useIsFetching({
    predicate: (query) => isClassroomContentQuery(query.queryKey, id),
  });
  const isSectionLoading = suspensePending || classroomQueriesFetching > 0;

  const isStudentPracticeSection = activeSection === 'practice' && role === 'STUDENT';
  const stageKey =
    transition.direction === 'none'
      ? `${id}:initial`
      : `${id}:${transition.section}:${transition.revision}`;
  const stageClassName = [
    'classroom-section-stage',
    transition.direction === 'right'
      ? 'classroom-pane-enter-right'
      : transition.direction === 'left'
        ? 'classroom-pane-enter-left'
        : '',
    isStudentPracticeSection ? 'flex-1 min-h-0 min-w-0 flex flex-col overflow-y-auto' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <ClassroomShell
      classId={id}
      role={role}
      level="primary"
      section={activeSection}
      className={
        activeSection === 'lessons'
          ? 'lesson-shell'
          : isStudentPracticeSection
            ? 'practice-page practice-class-library-page'
            : undefined
      }
      isNavigationLoading={isSectionLoading}
    >
      {(model) => (
        <ClassroomPrimaryOutletContext.Provider value={model}>
          <div key={stageKey} className={stageClassName}>
            <Suspense
              fallback={
                <SuspensePendingBridge onPendingChange={setSuspensePending}>
                  {hasCommittedTab ? (
                    <ClassroomSectionSkeleton section={activeSection} />
                  ) : (
                    <ComponentLoading />
                  )}
                </SuspensePendingBridge>
              }
            >
              <CommittedTabSignal classId={id} onCommit={handleCommit} />
              <Outlet context={model} />
            </Suspense>
          </div>
        </ClassroomPrimaryOutletContext.Provider>
      )}
    </ClassroomShell>
  );
}
