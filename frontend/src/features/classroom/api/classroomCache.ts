import type { QueryClient } from '@tanstack/react-query';
import type { PaginatedData } from '@/types/api';
import { classroomKeys, type ClassroomRecord } from './classroomApi';

export function patchPaginatedFilter<T>(client: QueryClient, queryKey: readonly unknown[], predicate: (item: T) => boolean): void {
  client.setQueriesData<PaginatedData<T>>({ queryKey }, old => {
    if (!old) return old;
    const items = old.items.filter(predicate);
    const totalElements = Math.max(0, old.pagination.totalElements - (old.items.length - items.length));
    const totalPages = Math.ceil(totalElements / Math.max(1, old.pagination.size));
    return { ...old, items, pagination: { ...old.pagination, totalElements, totalPages, isLast: totalPages === 0 || old.pagination.page >= totalPages - 1 } };
  });
}

export function patchClassroomRecord(client: QueryClient, updated: ClassroomRecord | undefined): void {
  if (!updated?.id) return;
  client.setQueryData(classroomKeys.detail(updated.id), updated);
  client.setQueriesData<PaginatedData<ClassroomRecord>>({ queryKey: [...classroomKeys.all, 'list'] }, old =>
    old ? { ...old, items: old.items.map(item => item.id === updated.id ? updated : item) } : old);
}

export function patchClassroomFields(client: QueryClient, classId: string, patch: Partial<ClassroomRecord>): void {
  client.setQueryData<ClassroomRecord>(classroomKeys.detail(classId), old => old ? { ...old, ...patch } : old);
  client.setQueriesData<PaginatedData<ClassroomRecord>>({ queryKey: [...classroomKeys.all, 'list'] }, old =>
    old ? { ...old, items: old.items.map(item => item.id === classId ? { ...item, ...patch } : item) } : old);
}

export function prependClassroomRecord(client: QueryClient, created: ClassroomRecord | undefined): void {
  if (!created?.id) return;
  client.setQueryData(classroomKeys.detail(created.id), created);
  client.setQueriesData<PaginatedData<ClassroomRecord>>({ queryKey: [...classroomKeys.all, 'list'] }, old => {
    if (!old || old.items.some(item => item.id === created.id)) return old;
    const size = Math.max(1, old.pagination.size);
    const totalElements = old.pagination.totalElements + 1;
    const totalPages = Math.ceil(totalElements / size);
    return {
      ...old,
      items: old.pagination.page === 0 ? [created, ...old.items].slice(0, size) : old.items,
      pagination: { ...old.pagination, totalElements, totalPages, isLast: old.pagination.page >= totalPages - 1 },
    };
  });
}

export function removeClassroomRecord(client: QueryClient, classId: string): void {
  client.removeQueries({ queryKey: classroomKeys.detail(classId) });
  // The total applies to every cached page, even when the removed row is on another page.
  const listKey = [...classroomKeys.all, 'list'];
  const wasListed = client.getQueriesData<PaginatedData<ClassroomRecord>>({ queryKey: listKey })
    .some(([, page]) => page?.items.some(item => item.id === classId));
  client.setQueriesData<PaginatedData<ClassroomRecord>>({ queryKey: listKey }, old => {
    if (!old) return old;
    const totalElements = Math.max(0, old.pagination.totalElements - (wasListed ? 1 : 0));
    const totalPages = Math.ceil(totalElements / Math.max(1, old.pagination.size));
    return {
      ...old, items: old.items.filter(item => item.id !== classId),
      pagination: { ...old.pagination, totalElements, totalPages, isLast: totalPages === 0 || old.pagination.page >= totalPages - 1 },
    };
  });
}
