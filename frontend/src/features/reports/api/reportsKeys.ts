import type { AdminReportFilters, TeacherReportFilters } from '../types';

export const reportsKeys = {
  all: ['reports'] as const,
  teacher: (userId: string, classroomId: string) =>
    [...reportsKeys.all, 'teacher', userId, classroomId] as const,
  teacherReport: (userId: string, filters: TeacherReportFilters) =>
    [
      ...reportsKeys.teacher(userId, filters.classroomId),
      {
        category: filters.category,
        fromDate: filters.fromDate,
        toDate: filters.toDate,
        page: filters.page,
        size: filters.size,
      },
    ] as const,
  admin: (userId: string) => [...reportsKeys.all, 'admin', userId] as const,
  adminReport: (userId: string, filters: AdminReportFilters) =>
    [
      ...reportsKeys.admin(userId),
      {
        category: filters.category,
        fromDate: filters.fromDate,
        toDate: filters.toDate,
        page: filters.page,
        size: filters.size,
      },
    ] as const,
};
