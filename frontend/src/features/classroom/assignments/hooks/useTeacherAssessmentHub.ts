import { useQueries, useQuery } from '@tanstack/react-query';
import { classroomApi, classroomKeys, type ClassroomRecord } from '../../api/classroomApi';
import { quizApi } from '../../quizzes/api/quizApi';
import { quizKeys } from '../../quizzes/api/quizKeys';
import type { QuizView } from '../../quizzes/types';
import { assignmentApi } from '../api/assignmentApi';
import { assignmentKeys } from '../api/assignmentKeys';
import type { AssignmentSummaryView } from '../types';

export type AssessmentKind = 'assignments' | 'quizzes';
export type AssessmentSort = 'deadline' | 'title';
export type AssessmentHubRow = {
  classroom: ClassroomRecord;
} & (
  | { kind: 'assignments'; assessment: AssignmentSummaryView }
  | { kind: 'quizzes'; assessment: QuizView }
);

export function useTeacherAssessmentHub(ownerId: string, kind: AssessmentKind, classroomId: string, enabled: boolean, sort: AssessmentSort = 'deadline') {
  const classroomsQuery = useQuery({
    queryKey: classroomKeys.assessmentHub(ownerId),
    queryFn: async () => {
      const first = await classroomApi.list(0);
      const classrooms = [...first.items];
      if (first.pagination.totalPages > 1) {
        const restPages = await Promise.all(
          Array.from({ length: first.pagination.totalPages - 1 }, (_, index) =>
            classroomApi.list(index + 1),
          ),
        );
        for (const page of restPages) {
          classrooms.push(...page.items);
        }
      }
      return classrooms.filter(classroom => classroom.ownerId === ownerId);
    },
    enabled,
    retry: false,
  });
  const classrooms = classroomsQuery.data ?? [];
  const scopedClassrooms = classroomId ? classrooms.filter(classroom => classroom.id === classroomId) : classrooms;
  const assignmentQueries = useQueries({
    queries: enabled && kind === 'assignments' ? scopedClassrooms.map(classroom => ({
      queryKey: assignmentKeys.list(classroom.id, 'TEACHER'),
      queryFn: ({ signal }: { signal: AbortSignal }) => assignmentApi.list(classroom.id, signal),
      staleTime: 30_000,
      retry: false,
    })) : [],
  });
  const quizQueries = useQueries({
    queries: enabled && kind === 'quizzes' ? scopedClassrooms.map(classroom => ({
      queryKey: quizKeys.classroomList(classroom.id),
      queryFn: ({ signal }: { signal: AbortSignal }) => quizApi.listAll(classroom.id, signal),
      staleTime: 30_000,
      retry: false,
    })) : [],
  });
  const rows: AssessmentHubRow[] = kind === 'assignments'
    ? assignmentQueries.flatMap((query, index) => (query.data ?? []).map(assessment => ({
      kind: 'assignments' as const, classroom: scopedClassrooms[index], assessment,
    })))
    : quizQueries.flatMap((query, index) => (query.data ?? []).map(assessment => ({
      kind: 'quizzes' as const, classroom: scopedClassrooms[index], assessment,
    })));
  const queries = [...assignmentQueries, ...quizQueries];
  const failedClassrooms = scopedClassrooms.filter((_, index) => queries[index]?.isError);
  const deadlineTime = (row: AssessmentHubRow) => {
    const time = row.assessment.deadline ? Date.parse(row.assessment.deadline) : NaN;
    return Number.isFinite(time) ? time : Infinity;
  };
  rows.sort((left, right) =>
    (sort === 'deadline' ? deadlineTime(left) - deadlineTime(right) : 0) ||
    left.assessment.title.localeCompare(right.assessment.title, 'en'),
  );

  return {
    classrooms,
    classroomsQuery,
    rows,
    failedClassrooms,
    isPending: enabled && (classroomsQuery.isPending || queries.some(query => query.isPending)),
    retry: () => {
      if (classroomsQuery.isError) void classroomsQuery.refetch();
      queries.filter(query => query.isError).forEach(query => { void query.refetch(); });
    },
  };
}
