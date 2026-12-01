import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { assignmentApi } from '../api/assignmentApi';
import { assignmentKeys } from '../api/assignmentKeys';
import { dashboardKeys } from '@/features/dashboard/api/dashboardApi';
import type {
  AssignmentDetailView,
  AssignmentSummaryView,
  CreateAssignmentRequest,
  UpdateAssignmentRequest,
} from '../types';

function toAssignmentSummary(
  detail: AssignmentDetailView,
  existing?: AssignmentSummaryView,
): AssignmentSummaryView {
  return {
    ...existing,
    id: detail.id,
    classroomId: detail.classroomId,
    title: detail.title,
    type: detail.type,
    status: detail.status,
    startTime: detail.startTime ?? null,
    deadline: detail.deadline ?? null,
    durationMinutes: detail.durationMinutes ?? null,
    maxAttempts: detail.maxAttempts,
    isGradePublished: detail.isGradePublished,
    myRemainingAttempts: detail.myRemainingAttempts ?? existing?.myRemainingAttempts ?? null,
    myBestScore: detail.myBestScore ?? existing?.myBestScore ?? null,
    createdAt: detail.createdAt,
  };
}

function upsertAssignmentSummary(
  items: AssignmentSummaryView[],
  detail: AssignmentDetailView,
  mode: 'create' | 'update',
): AssignmentSummaryView[] {
  const index = items.findIndex(item => item.id === detail.id);
  if (index >= 0) {
    const next = [...items];
    next[index] = toAssignmentSummary(detail, items[index]);
    return next;
  }
  return mode === 'create' ? [toAssignmentSummary(detail), ...items] : items;
}

function patchAssignmentLists(
  queryClient: QueryClient,
  classId: string,
  updater: (items: AssignmentSummaryView[]) => AssignmentSummaryView[],
): void {
  queryClient.setQueriesData<AssignmentSummaryView[]>(
    { queryKey: [...assignmentKeys.lists(), classId] },
    old => (old ? updater(old) : old),
  );
}

async function syncAssignmentCache(
  queryClient: QueryClient,
  classId: string,
  detail: AssignmentDetailView,
  mode: 'create' | 'update',
): Promise<void> {
  const detailKey = assignmentKeys.detail(classId, detail.id);
  const listFilter = { queryKey: [...assignmentKeys.lists(), classId] };
  await Promise.all([
    queryClient.cancelQueries({ queryKey: detailKey }),
    queryClient.cancelQueries(listFilter),
  ]);
  queryClient.setQueryData(detailKey, detail);
  patchAssignmentLists(queryClient, classId, items => upsertAssignmentSummary(items, detail, mode));
  void queryClient.invalidateQueries(listFilter);
  void queryClient.invalidateQueries({ queryKey: dashboardKeys.teacher() });
}

export function useAssignmentList(
  classId: string,
  role?: string,
  { enabled = true }: { enabled?: boolean } = {},
) {
  return useQuery<AssignmentSummaryView[]>({
    queryKey: assignmentKeys.list(classId, role),
    queryFn: ({ signal }) => assignmentApi.list(classId, signal),
    enabled: Boolean(classId) && enabled,
    staleTime: 30_000,
  });
}

export function useAssignmentDetail(classId: string, assignmentId: string, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery<AssignmentDetailView>({
    queryKey: assignmentKeys.detail(classId, assignmentId),
    queryFn: ({ signal }) => assignmentApi.get(classId, assignmentId, signal),
    enabled: Boolean(classId && assignmentId) && enabled,
    staleTime: 30_000,
  });
}

export function useCreateAssignment(classId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: CreateAssignmentRequest) => assignmentApi.create(classId, request),
    onSuccess: newAssignment => syncAssignmentCache(queryClient, classId, newAssignment, 'create'),
  });
}

export function useUpdateAssignment(classId: string, assignmentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: UpdateAssignmentRequest) => assignmentApi.update(classId, assignmentId, request),
    onSuccess: updated => syncAssignmentCache(queryClient, classId, updated, 'update'),
  });
}

export function useDeleteAssignment(classId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (assignmentId: string) => assignmentApi.delete(classId, assignmentId),
    onSuccess: async (_, assignmentId) => {
      const detailKey = assignmentKeys.detail(classId, assignmentId);
      const listFilter = { queryKey: [...assignmentKeys.lists(), classId] };
      await Promise.all([
        queryClient.cancelQueries({ queryKey: detailKey }),
        queryClient.cancelQueries(listFilter),
      ]);
      queryClient.removeQueries({ queryKey: detailKey });
      patchAssignmentLists(queryClient, classId, items => items.filter(item => item.id !== assignmentId));
      void queryClient.invalidateQueries(listFilter);
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.teacher() });
    },
  });
}

export function usePublishAssignment(classId: string, assignmentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => assignmentApi.publish(classId, assignmentId),
    onSuccess: updated => syncAssignmentCache(queryClient, classId, updated, 'update'),
  });
}

export function useCloseAssignment(classId: string, assignmentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => assignmentApi.close(classId, assignmentId),
    onSuccess: updated => syncAssignmentCache(queryClient, classId, updated, 'update'),
  });
}

export function usePublishGrades(classId: string, assignmentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => assignmentApi.publishGrades(classId, assignmentId),
    onSuccess: async () => {
      const detailKey = assignmentKeys.detail(classId, assignmentId);
      const listFilter = { queryKey: [...assignmentKeys.lists(), classId] };
      await Promise.all([
        queryClient.cancelQueries({ queryKey: detailKey }),
        queryClient.cancelQueries(listFilter),
      ]);
      queryClient.setQueryData<AssignmentDetailView>(detailKey, prev =>
        prev ? { ...prev, isGradePublished: true } : prev,
      );
      patchAssignmentLists(queryClient, classId, items =>
        items.map(item => (item.id === assignmentId ? { ...item, isGradePublished: true } : item)),
      );
      void queryClient.invalidateQueries({ queryKey: detailKey });
      void queryClient.invalidateQueries(listFilter);
      void queryClient.invalidateQueries({ queryKey: assignmentKeys.submissions(classId, assignmentId) });
      void queryClient.invalidateQueries({ queryKey: assignmentKeys.attempts() });
    },
  });
}

export function useCloneAssignment(classId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ assignmentId, targetClassroomId }: { assignmentId: string; targetClassroomId: string }) =>
      assignmentApi.clone(classId, assignmentId, targetClassroomId),
    onSuccess: (cloned, { targetClassroomId }) =>
      syncAssignmentCache(queryClient, cloned.classroomId || targetClassroomId, cloned, 'create'),
  });
}
