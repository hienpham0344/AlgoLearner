import { isAxiosError } from 'axios';
import { apiClient } from '@/services/apiClient';
import type { ApiResponse, PageResponse, PaginatedData } from '@/types/api';
import type { InvitationNotificationRecord } from '@/features/classroom/api/classroomApi';

export type NotificationRecord = InvitationNotificationRecord;

export interface MarkAllReadResponse {
  updatedCount: number;
}

export interface UnreadCountResponse {
  unreadCount: number;
}

export const notificationKeys = {
  all: ['notifications'] as const,
  list: (userId: string, pageNumber = 0, unreadOnly = false) => [...notificationKeys.all, 'feed', userId, pageNumber, unreadOnly] as const,
  unreadCount: (userId: string) => [...notificationKeys.all, 'unread-count', userId] as const,
};

async function getUnreadCount(signal?: AbortSignal): Promise<UnreadCountResponse> {
  const response = await apiClient.get<ApiResponse<{ unreadCount?: number; count?: number }>>('/notifications/unread-count', { signal });
  const raw = response.data.data;
  return { unreadCount: Number(raw?.unreadCount ?? raw?.count ?? 0) };
}

export const notificationApi = {
  list: async (pageNumber = 0, signal?: AbortSignal, unreadOnly = false): Promise<PaginatedData<NotificationRecord>> => {
    const response = await apiClient.get<PageResponse<NotificationRecord>>('/notifications', {
      params: { page: pageNumber, size: 20, ...(unreadOnly && { unreadOnly }) },
      signal,
    });
    return response.data.data;
  },
  markRead: async (notificationId: string): Promise<void> => {
    const path = `/notifications/${encodeURIComponent(notificationId)}/read`;
    try {
      await apiClient.patch(path);
    } catch (error) {
      if (!isAxiosError(error) || (error.response?.status !== 404 && error.response?.status !== 405)) throw error;
      await apiClient.post(path);
    }
  },
  markAllRead: async (): Promise<MarkAllReadResponse> => {
    const response = await apiClient.post<ApiResponse<{ updatedCount?: number; updated?: number }>>('/notifications/read-all');
    const raw = response.data.data;
    return { updatedCount: Number(raw?.updatedCount ?? raw?.updated ?? 0) };
  },
  getUnreadCount,
  unreadCount: getUnreadCount,
};
