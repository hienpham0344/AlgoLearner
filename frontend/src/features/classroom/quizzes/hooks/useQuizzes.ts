/**
 * React Query Hooks for Quiz Listing and Teacher Management Mutations
 */

import { useQuery, useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { dashboardKeys } from '@/features/dashboard/api/dashboardApi';
import type { PaginatedData } from '@/types/api';
import { quizApi } from '../api/quizApi';
import { quizKeys } from '../api/quizKeys';
import type {
  CreateQuizRequest,
  UpdateQuizRequest,
  QuizStatus,
  QuizView,
} from '../types';

type QuizListCache = PaginatedData<QuizView> | QuizView[];

function mergeQuizView(existing: QuizView | undefined, updated: QuizView): QuizView {
  if (!existing) return updated;
  return {
    ...existing,
    ...updated,
    teacherConfiguration: updated.teacherConfiguration ?? existing.teacherConfiguration,
    questions: updated.questions.length > 0 ? updated.questions : existing.questions,
  };
}

function patchQuizLists(
  queryClient: QueryClient,
  classroomId: string,
  quiz: QuizView,
  mode: 'create' | 'update',
): void {
  queryClient.setQueriesData<QuizListCache>(
    { queryKey: [...quizKeys.lists(), classroomId] },
    old => {
      if (!old) return old;
      if (Array.isArray(old)) {
        const idx = old.findIndex(item => item.id === quiz.id);
        if (idx >= 0) {
          const next = [...old];
          next[idx] = mergeQuizView(old[idx], quiz);
          return next;
        }
        return mode === 'create' ? [quiz, ...old] : old;
      }
      if ('items' in old && Array.isArray(old.items)) {
        const idx = old.items.findIndex(item => item.id === quiz.id);
        if (idx >= 0) {
          const nextItems = [...old.items];
          nextItems[idx] = mergeQuizView(old.items[idx], quiz);
          return { ...old, items: nextItems };
        }
        if (mode !== 'create') return old;
        const size = Math.max(1, old.pagination.size);
        const totalElements = old.pagination.totalElements + 1;
        const totalPages = Math.ceil(totalElements / size);
        const items = old.pagination.page === 0 ? [quiz, ...old.items].slice(0, size) : old.items;
        return {
          items,
          pagination: {
            ...old.pagination,
            totalElements,
            totalPages,
            isLast: totalPages === 0 || old.pagination.page >= totalPages - 1,
          },
        };
      }
      return old;
    },
  );
}

function removeQuizFromLists(queryClient: QueryClient, classroomId: string, quizId: string): void {
  queryClient.setQueriesData<QuizListCache>(
    { queryKey: [...quizKeys.lists(), classroomId] },
    old => {
      if (!old) return old;
      if (Array.isArray(old)) {
        return old.filter(item => item.id !== quizId);
      }
      if ('items' in old && Array.isArray(old.items)) {
        const removed = old.items.some(item => item.id === quizId);
        const items = old.items.filter(item => item.id !== quizId);
        const size = Math.max(1, old.pagination.size);
        const totalElements = removed ? Math.max(0, old.pagination.totalElements - 1) : old.pagination.totalElements;
        const totalPages = totalElements === 0 ? 0 : Math.ceil(totalElements / size);
        return {
          items,
          pagination: {
            ...old.pagination,
            totalElements,
            totalPages,
            isLast: totalPages === 0 || old.pagination.page >= totalPages - 1,
          },
        };
      }
      return old;
    },
  );
}

async function syncQuizCache(
  queryClient: QueryClient,
  classroomId: string,
  quiz: QuizView,
  mode: 'create' | 'update',
): Promise<void> {
  const detailKey = quizKeys.detail(classroomId, quiz.id);
  const listFilter = { queryKey: [...quizKeys.lists(), classroomId] };
  await Promise.all([
    queryClient.cancelQueries({ queryKey: detailKey }),
    queryClient.cancelQueries(listFilter),
  ]);
  queryClient.setQueryData<QuizView>(detailKey, prev => mergeQuizView(prev, quiz));
  patchQuizLists(queryClient, classroomId, quiz, mode);
  void queryClient.invalidateQueries({ queryKey: detailKey });
  void queryClient.invalidateQueries(listFilter);
  void queryClient.invalidateQueries({ queryKey: dashboardKeys.teacher() });
}

export function useQuizList(
  classroomId: string,
  page: number = 0,
  size: number = 20,
  { enabled = true }: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: quizKeys.list(classroomId, page, size),
    queryFn: ({ signal }) => quizApi.list(classroomId, page, size, signal),
    enabled: Boolean(classroomId) && enabled,
  });
}

export function useCreateQuiz(classroomId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (request: CreateQuizRequest) => quizApi.create(classroomId, request),
    onSuccess: created => syncQuizCache(queryClient, classroomId, created, 'create'),
  });
}

export function useUpdateQuiz(classroomId: string, quizId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (request: UpdateQuizRequest) => quizApi.update(classroomId, quizId, request),
    onSuccess: updated => syncQuizCache(queryClient, classroomId, updated, 'update'),
  });
}

export function useDeleteQuiz(classroomId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (quizId: string) => quizApi.delete(classroomId, quizId),
    onSuccess: async (_result, quizId) => {
      const detailKey = quizKeys.detail(classroomId, quizId);
      const listFilter = { queryKey: [...quizKeys.lists(), classroomId] };
      await Promise.all([
        queryClient.cancelQueries({ queryKey: detailKey }),
        queryClient.cancelQueries(listFilter),
      ]);
      queryClient.removeQueries({ queryKey: detailKey });
      removeQuizFromLists(queryClient, classroomId, quizId);
      void queryClient.invalidateQueries(listFilter);
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.teacher() });
    },
  });
}

export function useChangeQuizStatus(classroomId: string, quizId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (status: QuizStatus) => quizApi.changeStatus(classroomId, quizId, status),
    onSuccess: updated => syncQuizCache(queryClient, classroomId, updated, 'update'),
  });
}

export function useDuplicateQuiz(classroomId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (quizId: string) => quizApi.duplicate(classroomId, quizId),
    onSuccess: duplicated => syncQuizCache(queryClient, classroomId, duplicated, 'create'),
  });
}

export function usePublishGrades(classroomId: string, quizId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (published: boolean) => quizApi.publishGrades(classroomId, quizId, published),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: quizKeys.detail(classroomId, quizId) });
      void queryClient.invalidateQueries({ queryKey: quizKeys.results() });
      void queryClient.invalidateQueries({ queryKey: quizKeys.attempts() });
    },
  });
}
