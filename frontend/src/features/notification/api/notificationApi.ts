import { apiClient } from '@/services/apiClient';
import type { PageResponse, PaginatedData } from '@/types/api';
import type { InvitationNotificationRecord } from '@/features/classroom/api/classroomApi';

export type NotificationRecord = InvitationNotificationRecord;

export const notificationKeys = {
  all: ['notifications'] as const,
  list: (userId: string, pageNumber = 0) => [...notificationKeys.all, 'feed', userId, pageNumber] as const,
};

export const notificationApi = {
  list: async (pageNumber = 0, signal?: AbortSignal): Promise<PaginatedData<NotificationRecord>> => {
    const response = await apiClient.get<PageResponse<NotificationRecord>>('/notifications', {
      params: { page: pageNumber, size: 20 },
      signal,
    });
    return response.data.data;
  },
  markRead: async (notificationId: string): Promise<void> => {
    await apiClient.post(`/notifications/${encodeURIComponent(notificationId)}/read`);
  },
};
