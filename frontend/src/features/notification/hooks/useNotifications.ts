import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import type { PaginatedData } from '@/types/api';
import type { AdminDashboardResponse, StudentDashboardResponse, TeacherDashboardResponse } from '@/features/dashboard/api/dashboardApi';
import { notificationApi, notificationKeys, type NotificationRecord } from '../api/notificationApi';

type DashboardCache = StudentDashboardResponse | TeacherDashboardResponse | AdminDashboardResponse;
type NotificationPage = PaginatedData<NotificationRecord>;
interface ChangedQuery {
  key: QueryKey;
  readAt: string | null;
}
interface ReadContext {
  notificationPages: ChangedQuery[];
  dashboards: ChangedQuery[];
  optimisticReadAt: string;
}

export function useNotifications(pageNumber = 0, enabled = true) {
  const { user, isLoading } = useAuth();
  const isDemo = useIsDemoMode();
  return useQuery({
    queryKey: notificationKeys.list(user?.id ?? '', pageNumber),
    queryFn: ({ signal }) => notificationApi.list(pageNumber, signal),
    enabled: enabled && !isLoading && user?.role === 'STUDENT' && !isDemo,
    staleTime: 30_000,
    retry: false,
  });
}

/** Updates just this notification, so a failed request cannot undo another item's successful read. */
export function useMarkNotificationRead() {
  const client = useQueryClient();
  const { user, isLoading } = useAuth();
  const isDemo = useIsDemoMode();
  const requireStudent = () => {
    if (isLoading || user?.role !== 'STUDENT' || isDemo) {
      throw new Error('Notifications can only be marked as read by a signed-in student.');
    }
  };

  return useMutation<void, Error, string, ReadContext>({
    mutationKey: [...notificationKeys.all, 'mark-read'],
    mutationFn: notificationId => {
      requireStudent();
      return notificationApi.markRead(notificationId);
    },
    onMutate: async notificationId => {
      requireStudent();
      await Promise.all([
        client.cancelQueries({ queryKey: notificationKeys.all }),
        // Keep an initial dashboard load running; there is no cached read state to patch yet.
        client.cancelQueries({ queryKey: ['dashboard'], predicate: query => query.state.data !== undefined }),
      ]);
      const optimisticReadAt = new Date().toISOString();
      const notificationPages: ChangedQuery[] = [];
      const dashboards: ChangedQuery[] = [];

      for (const [key, data] of client.getQueriesData<NotificationPage>({ queryKey: notificationKeys.all })) {
        const item = data?.items?.find(notification => notification.id === notificationId);
        if (!item || item.readAt !== null) continue;
        notificationPages.push({ key, readAt: item.readAt });
        client.setQueryData<NotificationPage>(key, current => current && ({
          ...current,
          items: current.items.map(notification => notification.id === notificationId
            ? { ...notification, readAt: optimisticReadAt } : notification),
        }));
      }
      for (const [key, data] of client.getQueriesData<DashboardCache>({ queryKey: ['dashboard'] })) {
        if (!data || !('recentNotifications' in data)) continue;
        const item = data.recentNotifications.items.find(notification => notification.notificationId === notificationId);
        if (!item || item.readAt !== null) continue;
        dashboards.push({ key, readAt: item.readAt });
        client.setQueryData<DashboardCache>(key, current => {
          if (!current || !('recentNotifications' in current)) return current;
          return { ...current, recentNotifications: { ...current.recentNotifications,
            items: current.recentNotifications.items.map(notification => notification.notificationId === notificationId
              ? { ...notification, readAt: optimisticReadAt } : notification),
          } };
        });
      }
      return { notificationPages, dashboards, optimisticReadAt };
    },
    onError: (_error, notificationId, context) => {
      if (!context) return;
      for (const { key, readAt } of context.notificationPages) {
        client.setQueryData<NotificationPage>(key, current => current && ({
          ...current,
          items: current.items.map(notification => notification.id === notificationId && notification.readAt === context.optimisticReadAt
            ? { ...notification, readAt } : notification),
        }));
      }
      for (const { key, readAt } of context.dashboards) {
        client.setQueryData<DashboardCache>(key, current => {
          if (!current || !('recentNotifications' in current)) return current;
          return { ...current, recentNotifications: { ...current.recentNotifications,
            items: current.recentNotifications.items.map(notification => notification.notificationId === notificationId && notification.readAt === context.optimisticReadAt
              ? { ...notification, readAt } : notification),
          } };
        });
      }
    },
    onSettled: () => {
      // A list refetch must not replace another read mutation's optimistic value.
      if (client.isMutating({ mutationKey: [...notificationKeys.all, 'mark-read'] }) === 1) {
        return client.invalidateQueries({ queryKey: notificationKeys.all });
      }
    },
  });
}
