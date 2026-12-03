import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { classroomApi, classroomKeys, type ClassroomRecord } from '../../api/classroomApi';
import { assignmentApi, type ReviewQueueItemView, type ReviewQueueParams } from '../api/assignmentApi';
import { assignmentKeys } from '../api/assignmentKeys';
import type { PaginatedData } from '@/types/api';

export function useTeacherReviewQueue(params: ReviewQueueParams, enabled = true) {
  return useQuery<PaginatedData<ReviewQueueItemView>>({
    queryKey: assignmentKeys.reviewQueue(params),
    queryFn: ({ signal }) => assignmentApi.reviewQueue(params, signal),
    enabled,
    staleTime: 15_000,
    refetchOnMount: 'always',
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useTeacherReviewQueueClassrooms(ownerId: string, enabled: boolean) {
  return useQuery<ClassroomRecord[]>({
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
    select: classrooms =>
      classrooms
        .filter(classroom => classroom.status === 'ACTIVE')
        .sort((left, right) => left.name.localeCompare(right.name, 'en')),
    enabled: enabled && Boolean(ownerId),
    staleTime: 30_000,
    retry: false,
  });
}
