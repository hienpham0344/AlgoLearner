import { skipToken, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { dashboardDemoData } from '@/features/dashboard/dashboardDemoData';
import type { DashboardNotification } from '@/features/dashboard/types';
import { useAuth } from '@/hooks/useAuth';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import type { PaginatedData } from '@/types/api';
import type { AdminDashboardResponse, StudentDashboardResponse, TeacherDashboardResponse } from '@/features/dashboard/api/dashboardApi';
import {
  notificationApi,
  notificationKeys,
  type MarkAllReadResponse,
  type NotificationRecord,
  type UnreadCountResponse,
} from '../api/notificationApi';

type DashboardCache = StudentDashboardResponse | TeacherDashboardResponse | AdminDashboardResponse;
type NotificationPage = PaginatedData<NotificationRecord>;
interface ChangedQuery {
  key: QueryKey;
  readAt: string | null;
}
interface ChangedUnreadCount {
  key: QueryKey;
  previousCount: number;
}
interface ReadContext {
  notificationPages: ChangedQuery[];
  dashboards: ChangedQuery[];
  unreadCounts: ChangedUnreadCount[];
  optimisticReadAt: string;
}
interface BulkChangedQuery {
  key: QueryKey;
  ids: Set<string>;
}
interface MarkAllReadContext {
  notificationPages: BulkChangedQuery[];
  dashboards: BulkChangedQuery[];
  unreadCounts: ChangedUnreadCount[];
  optimisticReadAt: string;
}

const MARK_READ_MUTATION_KEY = [...notificationKeys.all, 'mark-read'] as const;
const MARK_ALL_READ_MUTATION_KEY = [...notificationKeys.all, 'mark-all-read'] as const;

function isNotificationRecipient(role?: string): boolean {
  return role === 'STUDENT' || role === 'TEACHER' || role === 'ADMIN';
}

function isNotificationPage(data: unknown): data is NotificationPage {
  return Boolean(data && typeof data === 'object' && Array.isArray((data as NotificationPage).items));
}

function isUnreadCountData(data: unknown): data is UnreadCountResponse {
  return Boolean(data && typeof data === 'object' && typeof (data as UnreadCountResponse).unreadCount === 'number');
}

export function useNotifications(pageNumber = 0, enabled = true, unreadOnly = false) {
  const { user, isLoading } = useAuth();
  const isDemo = useIsDemoMode();
  return useQuery({
    queryKey: notificationKeys.list(user?.id ?? '', pageNumber, unreadOnly),
    queryFn: ({ signal }) => notificationApi.list(pageNumber, signal, unreadOnly),
    enabled: enabled && !isLoading && isNotificationRecipient(user?.role) && !isDemo,
    staleTime: 30_000,
    retry: false,
  });
}

export function useNotificationUnreadCount() {
  const { user, isLoading } = useAuth();
  const isDemo = useIsDemoMode();
  return useQuery({
    queryKey: notificationKeys.unreadCount(user?.id ?? ''),
    queryFn: ({ signal }) => notificationApi.getUnreadCount(signal),
    enabled: !isLoading && isNotificationRecipient(user?.role) && !isDemo,
    staleTime: 30_000,
    retry: false,
  });
}

export function useDemoNotifications() {
  const { user } = useAuth();
  const isDemo = useIsDemoMode();
  const client = useQueryClient();
  const role = user?.role;
  const queryKey = ['demo-notifications', user?.id, role, isDemo] as const;
  const feed = useQuery({
    queryKey,
    queryFn: skipToken,
    initialData: (): DashboardNotification[] => {
      if (!isDemo || !role) return [];
      if (role !== 'ADMIN') return dashboardDemoData.notifications;
      const createdAt = new Date().toISOString();
      return [
        { id: 'demo-admin-review', title: 'Problem proposal ready for review', createdAt, read: false, href: '/admin/submissions', detail: 'A teacher submitted a new problem proposal.' },
        { id: 'demo-admin-audit', title: 'Security audit event recorded', createdAt, read: false, href: '/admin/security-audit', detail: 'Review the latest account activity.' },
      ];
    },
  });
  const markDemoRead = (ids: string[]) => {
    if (!isDemo) return;
    client.setQueryData<DashboardNotification[]>(queryKey, current =>
      current?.map(item => ids.includes(item.id) ? { ...item, read: true } : item));
  };
  return { demoItems: isDemo ? feed.data ?? [] : [], markDemoRead };
}

/** Updates just this notification, so a failed request cannot undo another item's successful read. */
export function useMarkNotificationRead() {
  const client = useQueryClient();
  const { user, isLoading } = useAuth();
  const isDemo = useIsDemoMode();
  const requireRecipient = () => {
    if (isLoading || !isNotificationRecipient(user?.role) || isDemo) {
      throw new Error('Notifications can only be marked as read by a signed-in account.');
    }
  };

  return useMutation<void, Error, string, ReadContext>({
    mutationKey: MARK_READ_MUTATION_KEY,
    mutationFn: notificationId => {
      requireRecipient();
      return notificationApi.markRead(notificationId);
    },
    onMutate: async notificationId => {
      requireRecipient();
      await Promise.all([
        client.cancelQueries({ queryKey: notificationKeys.all }),
        // Keep an initial dashboard load running; there is no cached read state to patch yet.
        client.cancelQueries({ queryKey: ['dashboard'], predicate: query => query.state.data !== undefined }),
      ]);
      const optimisticReadAt = new Date().toISOString();
      const notificationPages: ChangedQuery[] = [];
      const dashboards: ChangedQuery[] = [];
      const unreadCounts: ChangedUnreadCount[] = [];
      let markedUnreadItem = false;

      for (const [key, data] of client.getQueriesData<unknown>({ queryKey: notificationKeys.all })) {
        if (!isNotificationPage(data)) continue;
        const item = data.items.find(notification => notification.id === notificationId);
        if (!item || item.readAt !== null) continue;
        markedUnreadItem = true;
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
        markedUnreadItem = true;
        dashboards.push({ key, readAt: item.readAt });
        client.setQueryData<DashboardCache>(key, current => {
          if (!current || !('recentNotifications' in current)) return current;
          return {
            ...current,
            recentNotifications: {
              ...current.recentNotifications,
              items: current.recentNotifications.items.map(notification => notification.notificationId === notificationId
                ? { ...notification, readAt: optimisticReadAt } : notification),
            },
          };
        });
      }
      if (markedUnreadItem) {
        for (const [key, data] of client.getQueriesData<unknown>({ queryKey: notificationKeys.all })) {
          if (!isUnreadCountData(data) || data.unreadCount <= 0) continue;
          unreadCounts.push({ key, previousCount: data.unreadCount });
          client.setQueryData<UnreadCountResponse>(key, current =>
            current ? { unreadCount: Math.max(0, current.unreadCount - 1) } : current
          );
        }
      }
      return { notificationPages, dashboards, unreadCounts, optimisticReadAt };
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
          return {
            ...current,
            recentNotifications: {
              ...current.recentNotifications,
              items: current.recentNotifications.items.map(notification => notification.notificationId === notificationId && notification.readAt === context.optimisticReadAt
                ? { ...notification, readAt } : notification),
            },
          };
        });
      }
      for (const { key } of context.unreadCounts) {
        client.setQueryData<UnreadCountResponse>(key, current =>
          current ? { unreadCount: current.unreadCount + 1 } : current
        );
      }
    },
    onSettled: () => {
      // A list refetch must not replace another read mutation's optimistic value.
      const activeMarkMutations =
        client.isMutating({ mutationKey: MARK_READ_MUTATION_KEY }) +
        client.isMutating({ mutationKey: MARK_ALL_READ_MUTATION_KEY });
      if (activeMarkMutations <= 1) {
        return client.invalidateQueries({ queryKey: notificationKeys.all });
      }
    },
  });
}

/** Optimistically marks every cached unread notification as read and rolls back untouched entries on error. */
export function useMarkAllNotificationsRead() {
  const client = useQueryClient();
  const { user, isLoading } = useAuth();
  const isDemo = useIsDemoMode();
  const requireRecipient = () => {
    if (isLoading || !isNotificationRecipient(user?.role) || isDemo) {
      throw new Error('Notifications can only be marked as read by a signed-in account.');
    }
  };

  return useMutation<MarkAllReadResponse, Error, void, MarkAllReadContext>({
    mutationKey: MARK_ALL_READ_MUTATION_KEY,
    mutationFn: () => {
      requireRecipient();
      return notificationApi.markAllRead();
    },
    onMutate: async () => {
      requireRecipient();
      await Promise.all([
        client.cancelQueries({ queryKey: notificationKeys.all }),
        client.cancelQueries({ queryKey: ['dashboard'], predicate: query => query.state.data !== undefined }),
      ]);
      const optimisticReadAt = new Date().toISOString();
      const notificationPages: BulkChangedQuery[] = [];
      const dashboards: BulkChangedQuery[] = [];
      const unreadCounts: ChangedUnreadCount[] = [];

      for (const [key, data] of client.getQueriesData<unknown>({ queryKey: notificationKeys.all })) {
        if (isNotificationPage(data)) {
          const unreadIds = data.items.filter(notification => notification.readAt === null).map(notification => notification.id);
          if (unreadIds.length === 0) continue;
          const ids = new Set(unreadIds);
          notificationPages.push({ key, ids });
          client.setQueryData<NotificationPage>(key, current => current && ({
            ...current,
            items: current.items.map(notification => ids.has(notification.id)
              ? { ...notification, readAt: optimisticReadAt } : notification),
          }));
        } else if (isUnreadCountData(data) && data.unreadCount > 0) {
          unreadCounts.push({ key, previousCount: data.unreadCount });
          client.setQueryData<UnreadCountResponse>(key, { unreadCount: 0 });
        }
      }

      for (const [key, data] of client.getQueriesData<DashboardCache>({ queryKey: ['dashboard'] })) {
        if (!data || !('recentNotifications' in data)) continue;
        const unreadIds = data.recentNotifications.items
          .filter(notification => notification.readAt === null)
          .map(notification => notification.notificationId);
        if (unreadIds.length === 0) continue;
        const ids = new Set(unreadIds);
        dashboards.push({ key, ids });
        client.setQueryData<DashboardCache>(key, current => {
          if (!current || !('recentNotifications' in current)) return current;
          return {
            ...current,
            recentNotifications: {
              ...current.recentNotifications,
              items: current.recentNotifications.items.map(notification => ids.has(notification.notificationId)
                ? { ...notification, readAt: optimisticReadAt } : notification),
            },
          };
        });
      }

      return { notificationPages, dashboards, unreadCounts, optimisticReadAt };
    },
    onError: (_error, _variables, context) => {
      if (!context) return;
      for (const { key, ids } of context.notificationPages) {
        client.setQueryData<NotificationPage>(key, current => current && ({
          ...current,
          items: current.items.map(notification => ids.has(notification.id) && notification.readAt === context.optimisticReadAt
            ? { ...notification, readAt: null } : notification),
        }));
      }
      for (const { key, ids } of context.dashboards) {
        client.setQueryData<DashboardCache>(key, current => {
          if (!current || !('recentNotifications' in current)) return current;
          return {
            ...current,
            recentNotifications: {
              ...current.recentNotifications,
              items: current.recentNotifications.items.map(notification => ids.has(notification.notificationId) && notification.readAt === context.optimisticReadAt
                ? { ...notification, readAt: null } : notification),
            },
          };
        });
      }
      for (const { key, previousCount } of context.unreadCounts) {
        client.setQueryData<UnreadCountResponse>(key, current =>
          current && current.unreadCount === 0 ? { unreadCount: previousCount } : current
        );
      }
    },
    onSettled: () => {
      const activeMarkMutations =
        client.isMutating({ mutationKey: MARK_READ_MUTATION_KEY }) +
        client.isMutating({ mutationKey: MARK_ALL_READ_MUTATION_KEY });
      if (activeMarkMutations <= 1) {
        return client.invalidateQueries({ queryKey: notificationKeys.all });
      }
    },
  });
}
