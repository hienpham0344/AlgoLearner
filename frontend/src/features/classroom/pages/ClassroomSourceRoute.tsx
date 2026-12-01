import { Suspense, type ReactNode } from 'react';
import { ClassroomSourceProvider, useClassroomSource } from '../context/ClassroomSourceContext';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import { useQuery } from '@tanstack/react-query';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { ComponentLoading } from '@/components/ui/ComponentLoading';
import type { DemoRole } from '../types';
import { classroomApi, classroomApiUnavailable, classroomError, classroomKeys } from '../api/classroomApi';
import { BackendClassroomPage } from './BackendClassroomPage';
import { TeacherClassroomListPage } from '../teacher/pages/TeacherClassroomListPage';
import { TeacherClassroomDetailPage } from '../teacher/pages/TeacherClassroomDetailPage';
import { StudentClassroomListPage } from '../student/pages/StudentClassroomListPage';
import { StudentClassroomDetailPage } from '../student/pages/StudentClassroomDetailPage';
import { AdminClassroomListPage } from '../admin/pages/AdminClassroomListPage';
import { AdminClassroomDetailPage } from '../admin/pages/AdminClassroomDetailPage';

const mockPages = {
  TEACHER: { list: TeacherClassroomListPage, detail: TeacherClassroomDetailPage },
  STUDENT: { list: StudentClassroomListPage, detail: StudentClassroomDetailPage },
  ADMIN: { list: AdminClassroomListPage, detail: AdminClassroomDetailPage },
};

/** Choose one data source for the whole classroom workspace. Never hide API authorization errors with demo data. */
export function ClassroomSourceRoute({
  role,
  detail,
  suspendChildren = true,
  children,
}: {
  role: DemoRole;
  detail: boolean;
  suspendChildren?: boolean;
  children?: ReactNode;
}) {
  if (!detail) return <ClassroomListSourceRoute role={role} />;
  return (
    <ClassroomDetailSourceRoute role={role} suspendChildren={suspendChildren}>
      {children}
    </ClassroomDetailSourceRoute>
  );
}

function ClassroomDetailSourceRoute({
  role,
  suspendChildren,
  children,
}: {
  role: DemoRole;
  suspendChildren: boolean;
  children?: ReactNode;
}) {
  const { token, user, isLoading } = useAuth();
  const isDemo = useIsDemoMode();
  if (isLoading) return <LoadingScreen variant="fullscreen" message="Loading account…" submessage="Syncing your sign-in session" />;
  if (!isDemo && (!token || !user)) return <Navigate to="/login" replace />;
  if (!isDemo && user?.role !== role) return <Navigate to="/dashboard" replace />;
  const content = children ?? <ClassroomDetailPage role={role} />;
  return (
    <ClassroomSourceProvider role={role}>
      {suspendChildren ? <Suspense fallback={<ComponentLoading />}>{content}</Suspense> : content}
    </ClassroomSourceProvider>
  );
}

export function ClassroomDetailPage({ role }: { role: DemoRole }) {
  const source = useClassroomSource();
  const Page = mockPages[role].detail;
  return source.classroom === 'mock' ? <Page /> : <BackendClassroomPage role={role} />;
}

function ClassroomListSourceRoute({ role }: { role: DemoRole }) {
  const { token, user, isLoading } = useAuth();
  const forceMock = useIsDemoMode();
  const availability = useQuery({
    queryKey: classroomKeys.list(0),
    queryFn: () => classroomApi.list(0),
    enabled: !isLoading && Boolean(token) && user?.role === role && !forceMock,
    retry: false,
    staleTime: 30_000,
  });

  if (forceMock) {
    const Page = mockPages[role].list;
    return <Page />;
  }
  if (isLoading) {
    return (
      <LoadingScreen
        variant="fullscreen"
        message="Loading account…"
        submessage="Syncing your sign-in session"
      />
    );
  }
  if (!token || !user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <div role="alert" className="p-8">
    This workspace belongs to {role.toLowerCase()} accounts. <Link to="/classrooms">Open my classrooms</Link>
  </div>;
  if (availability.isPending) {
    return <BackendClassroomPage role={role} />;
  }
  if (availability.isError) {
    if (import.meta.env.DEV && classroomApiUnavailable(availability.error)) {
      const Page = mockPages[role].list;
      return <Page />;
    }
    return <div role="alert" className="p-8">
      <p>Classroom API: {classroomError(availability.error)}</p>
      <button type="button" onClick={() => availability.refetch()}>Try again</button>
    </div>;
  }
  return <BackendClassroomPage role={role} />;
}
