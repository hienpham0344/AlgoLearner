import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { classroomApi, classroomError, classroomKeys, type ClassroomRecord } from '../api/classroomApi';
import { announcementApi } from '../api/announcementApi';
import { announcementKeys } from '../api/announcementKeys';
import { assignmentApi } from '../assignments/api/assignmentApi';
import { assignmentKeys } from '../assignments/api/assignmentKeys';
import { quizApi } from '../quizzes/api/quizApi';
import { quizKeys } from '../quizzes/api/quizKeys';
import { lessonApi, lessonKeys } from '../lessons/api/lessonApi';
import { lessonMockStore } from '../lessons/mock/lessonMockStore';
import type { Lesson } from '../lessons/types';
import { useClassroomSource } from '../context/ClassroomSourceContext';
import type { Classroom, ClassroomAnnouncement, DemoPersona, DemoRole } from '../types';

export type ClassroomCountState = { status: 'loading' | 'ready' | 'unavailable'; value?: number };
export type ClassroomCountKey = 'lessons' | 'assignments' | 'quizzes' | 'announcements' | 'members' | 'classmates' | 'pendingRequests';

export interface ClassroomShellModel {
  classId: string;
  role: DemoRole;
  level: 'primary' | 'detail';
  classroom?: ClassroomRecord | Classroom;
  persona: DemoPersona;
  isLoading: boolean;
  error?: string;
  canAccess: boolean;
  canManage: boolean;
  canManageEnrollment: boolean;
  counts: Record<ClassroomCountKey, ClassroomCountState>;
  lessons: Lesson[];
  lessonsPending: boolean;
  lessonPagePartial: boolean;
  announcements: ClassroomAnnouncement[];
  announcementsPending: boolean;
  lessonsError?: string;
  announcementsError?: string;
  retry: () => void;
}

function countState(enabled: boolean, pending: boolean, error: boolean, value: number | undefined): ClassroomCountState {
  if (!enabled || error) return { status: 'unavailable' };
  if (pending) return { status: 'loading' };
  return value === undefined ? { status: 'unavailable' } : { status: 'ready', value };
}

export function useClassroomShellData({ classId, role, level }: {
  classId: string;
  role: DemoRole;
  level: 'primary' | 'detail';
}): ClassroomShellModel {
  const { user, token, isLoading: authLoading } = useAuth();
  const source = useClassroomSource();
  const isMock = source.classroom === 'mock';
  const isLessonsDemo = source.lesson === 'lessons-demo';
  const persona: DemoPersona = source.mockStore?.currentPersona ?? {
    id: user?.id ?? '', username: user?.username ?? '', email: user?.email ?? '',
    fullName: user?.fullName || user?.username || role, role: source.authRole,
  };
  const authorized = isMock || (!authLoading && Boolean(token && user) && user?.role === role);
  const metadata = useQuery({
    queryKey: classroomKeys.detail(classId),
    queryFn: () => classroomApi.get(classId),
    enabled: Boolean(classId) && !isMock && authorized,
    retry: false,
  });
  const storedClassroom = isMock ? source.mockStore?.getClassroom(classId) : undefined;
  const classroom = isMock ? storedClassroom : metadata.isError ? undefined : metadata.data;
  const isOwner = classroom?.ownerId === persona.id;
  const mockEnrolled = storedClassroom?.members.some(member => member.studentId === persona.id && member.status === 'ACTIVE') ?? false;
  const accessError = !classId ? 'Classroom ID is required.'
    : !authLoading && !authorized ? 'This classroom workspace is not available to your account.'
    : isMock && !classroom ? 'Classroom not found.'
    : classroom && role === 'TEACHER' && !isOwner ? 'Only the classroom owner: teacher accounts can only access classrooms they own.'
    : classroom && isMock && role === 'STUDENT' && !mockEnrolled ? 'You are not enrolled in this classroom.'
    : undefined;
  const canAccess = Boolean(authorized && classroom && !accessError);
  const primary = canAccess && level === 'primary';
  const learningEnabled = primary && source.effectiveRole !== 'ADMIN';
  const assessmentsEnabled = learningEnabled && source.assessmentSupported && !source.isPreview;
  const announcementsEnabled = learningEnabled && !isMock && !isLessonsDemo;
  const rosterEnabled = primary && !isMock && !isLessonsDemo && !source.isPreview && role !== 'STUDENT';
  const requestsEnabled = rosterEnabled && role === 'TEACHER' && isOwner;

  const lessons = useQuery({
    queryKey: source.lesson === 'mock' || source.isPreview
      ? [...lessonKeys.list(persona.id, classId, 0), source.lesson, source.effectiveRole]
      : lessonKeys.list(persona.id, classId, 0),
    queryFn: ({ signal }) => source.lesson === 'mock'
      ? Promise.resolve(lessonMockStore.list(classId, source.effectiveRole === 'TEACHER' ? 'TEACHER' : 'STUDENT', persona.id, 0))
      : lessonApi.list(classId, 0, signal),
    enabled: learningEnabled,
    retry: false,
  });
  const assignments = useQuery({
    queryKey: assignmentKeys.list(classId),
    queryFn: ({ signal }) => assignmentApi.list(classId, signal),
    enabled: assessmentsEnabled,
    retry: false,
  });
  const quizzes = useQuery({
    queryKey: quizKeys.list(classId, 0, 20),
    queryFn: ({ signal }) => quizApi.list(classId, 0, 20, signal),
    enabled: assessmentsEnabled,
    retry: false,
  });
  const announcements = useQuery({
    queryKey: announcementKeys.list(classId, 0, 20),
    queryFn: ({ signal }) => announcementApi.list(classId, 0, 20, signal),
    enabled: announcementsEnabled,
    retry: false,
  });
  const members = useQuery({
    queryKey: classroomKeys.members(classId, 0),
    queryFn: () => classroomApi.members(classId, 0),
    enabled: rosterEnabled,
    retry: false,
  });
  const requests = useQuery({
    queryKey: classroomKeys.requests(classId, 0),
    queryFn: () => classroomApi.requests(classId, 0),
    enabled: requestsEnabled,
    retry: false,
  });

  const mockClassroom = canAccess ? storedClassroom : undefined;
  const mockMembers = primary && mockClassroom ? { status: 'ready' as const, value: mockClassroom.members.filter(m => m.status === 'ACTIVE').length } : undefined;
  const mockAnnouncements = learningEnabled && isMock ? source.mockStore?.getAnnouncements(classId) : undefined;
  const lessonCountEnabled = learningEnabled && !(source.isPreview && source.lesson !== 'mock');
  const counts: ClassroomShellModel['counts'] = {
    lessons: countState(lessonCountEnabled, lessons.isPending, lessons.isError, lessons.data?.pagination.totalElements),
    assignments: countState(assessmentsEnabled, assignments.isPending, assignments.isError, assignments.data?.length),
    quizzes: countState(assessmentsEnabled, quizzes.isPending, quizzes.isError, quizzes.data?.pagination.totalElements),
    announcements: mockAnnouncements ? { status: 'ready', value: mockAnnouncements.length }
      : countState(announcementsEnabled, announcements.isPending, announcements.isError, announcements.data?.pagination.totalElements),
    members: mockMembers ?? countState(rosterEnabled, members.isPending, members.isError, members.data?.pagination.totalElements),
    classmates: mockMembers ?? { status: 'unavailable' },
    pendingRequests: primary && mockClassroom && role === 'TEACHER' && !source.isPreview
      ? { status: 'ready', value: mockClassroom.joinRequests.filter(request => request.status === 'PENDING_APPROVAL').length }
      : countState(requestsEnabled, requests.isPending, requests.isError, requests.data?.pagination.totalElements),
  };
  const lessonItems = learningEnabled && !lessons.isError ? lessons.data?.items ?? [] : [];
  return {
    classId, role, level, classroom: canAccess ? classroom : undefined, persona,
    canAccess,
    canManage: canAccess && !source.isPreview && (role === 'ADMIN' || role === 'TEACHER' && isOwner),
    canManageEnrollment: canAccess && !source.isPreview && role === 'TEACHER' && isOwner,
    isLoading: !accessError && !isMock && (authLoading || authorized && metadata.isPending),
    error: accessError ?? (!isMock && metadata.isError ? classroomError(metadata.error) : undefined),
    counts,
    lessonsPending: learningEnabled && lessons.isPending,
    lessonPagePartial: Boolean(lessons.data && lessons.data.pagination.totalElements > lessons.data.items.length),
    lessons: source.effectiveRole === 'STUDENT' ? lessonItems.filter(lesson => lesson.status === 'PUBLISHED').map(lesson =>
      source.isPreview ? { ...lesson, progress: null } : lesson) : lessonItems,
    announcements: mockAnnouncements ?? (announcementsEnabled && !announcements.isError ? announcements.data?.items ?? [] : []),
    announcementsPending: announcementsEnabled && announcements.isPending,
    lessonsError: learningEnabled && lessons.isError ? classroomError(lessons.error) : undefined,
    announcementsError: announcementsEnabled && announcements.isError ? classroomError(announcements.error) : undefined,
    retry: () => {
      if (!isMock && authorized) void metadata.refetch();
      if (learningEnabled) void lessons.refetch();
      if (assessmentsEnabled) { void assignments.refetch(); void quizzes.refetch(); }
      if (announcementsEnabled) void announcements.refetch();
      if (rosterEnabled) void members.refetch();
      if (requestsEnabled) void requests.refetch();
    },
  };
}
