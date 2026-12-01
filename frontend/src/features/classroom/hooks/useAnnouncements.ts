import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PaginatedData } from '@/types/api';
import { announcementApi } from '../api/announcementApi';
import { announcementKeys } from '../api/announcementKeys';
import type {
  ClassroomAnnouncement,
  CreateAnnouncementInput,
  UpdateAnnouncementInput,
} from '../types';

function sortAnnouncements(items: ClassroomAnnouncement[]): ClassroomAnnouncement[] {
  return [...items].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    if (a.isPinned && b.isPinned) {
      const aPin = a.pinnedAt ?? a.createdAt;
      const bPin = b.pinnedAt ?? b.createdAt;
      if (aPin !== bPin) return bPin.localeCompare(aPin);
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function useAnnouncementsQuery(
  classId: string,
  page = 0,
  size = 20,
  enabled = true,
) {
  return useQuery({
    queryKey: announcementKeys.list(classId, page, size),
    queryFn: ({ signal }) => announcementApi.list(classId, page, size, signal),
    enabled: Boolean(classId) && enabled,
    retry: false,
  });
}

export function useAnnouncementDetailQuery(
  classId: string,
  announcementId: string | null | undefined,
  enabled = true,
) {
  return useQuery({
    queryKey: announcementKeys.detail(classId, announcementId || ''),
    queryFn: ({ signal }) => announcementApi.get(classId, announcementId!, signal),
    enabled: Boolean(classId && announcementId) && enabled,
    retry: false,
  });
}

export function useCreateAnnouncementMutation(classId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateAnnouncementInput) => announcementApi.create(classId, input),
    onSuccess: async created => {
      const detailKey = announcementKeys.detail(classId, created.id);
      const listsKey = announcementKeys.lists(classId);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: detailKey }),
        queryClient.cancelQueries({ queryKey: listsKey }),
      ]);
      queryClient.setQueryData(detailKey, created);
      queryClient.setQueriesData<PaginatedData<ClassroomAnnouncement>>(
        { queryKey: listsKey },
        old => {
          if (!old) return old;
          const existingIdx = old.items.findIndex(item => item.id === created.id);
          if (existingIdx >= 0) {
            const nextItems = [...old.items];
            nextItems[existingIdx] = created;
            return { ...old, items: nextItems };
          }
          const size = Math.max(1, old.pagination.size);
          const totalElements = old.pagination.totalElements + 1;
          const totalPages = Math.ceil(totalElements / size);
          const items =
            old.pagination.page === 0
              ? sortAnnouncements([created, ...old.items]).slice(0, size)
              : old.items;
          return {
            items,
            pagination: {
              ...old.pagination,
              totalElements,
              totalPages,
              isLast: totalPages === 0 || old.pagination.page >= totalPages - 1,
            },
          };
        },
      );
      void queryClient.invalidateQueries({ queryKey: listsKey });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useUpdateAnnouncementMutation(classId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      announcementId,
      input,
    }: {
      announcementId: string;
      input: UpdateAnnouncementInput;
    }) => announcementApi.update(classId, announcementId, input),
    onSuccess: async updated => {
      const detailKey = announcementKeys.detail(classId, updated.id);
      const listsKey = announcementKeys.lists(classId);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: detailKey }),
        queryClient.cancelQueries({ queryKey: listsKey }),
      ]);
      queryClient.setQueryData(detailKey, updated);
      queryClient.setQueriesData<PaginatedData<ClassroomAnnouncement>>(
        { queryKey: listsKey },
        old =>
          old
            ? {
                ...old,
                items: old.items.map(item => (item.id === updated.id ? updated : item)),
              }
            : old,
      );
      void queryClient.invalidateQueries({ queryKey: listsKey });
    },
  });
}

export function useDeleteAnnouncementMutation(classId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (announcementId: string) => announcementApi.remove(classId, announcementId),
    onSuccess: async (_result, announcementId) => {
      const detailKey = announcementKeys.detail(classId, announcementId);
      const listsKey = announcementKeys.lists(classId);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: detailKey }),
        queryClient.cancelQueries({ queryKey: listsKey }),
      ]);
      queryClient.removeQueries({ queryKey: detailKey });
      queryClient.setQueriesData<PaginatedData<ClassroomAnnouncement>>(
        { queryKey: listsKey },
        old => {
          if (!old) return old;
          const removed = old.items.some(item => item.id === announcementId);
          const items = old.items.filter(item => item.id !== announcementId);
          const size = Math.max(1, old.pagination.size);
          const totalElements = removed
            ? Math.max(0, old.pagination.totalElements - 1)
            : old.pagination.totalElements;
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
        },
      );
      void queryClient.invalidateQueries({ queryKey: listsKey });
    },
  });
}

export function useTogglePinAnnouncementMutation(classId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (announcement: Pick<ClassroomAnnouncement, 'id' | 'isPinned'>) =>
      announcement.isPinned
        ? announcementApi.unpin(classId, announcement.id)
        : announcementApi.pin(classId, announcement.id),
    onSuccess: async updated => {
      const detailKey = announcementKeys.detail(classId, updated.id);
      const listsKey = announcementKeys.lists(classId);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: detailKey }),
        queryClient.cancelQueries({ queryKey: listsKey }),
      ]);
      queryClient.setQueryData(detailKey, updated);
      queryClient.setQueriesData<PaginatedData<ClassroomAnnouncement>>(
        { queryKey: listsKey },
        old =>
          old
            ? {
                ...old,
                items: sortAnnouncements(
                  old.items.map(item => (item.id === updated.id ? updated : item)),
                ),
              }
            : old,
      );
      void queryClient.invalidateQueries({ queryKey: listsKey });
    },
  });
}
