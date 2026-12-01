import { createContext, useContext, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useIsDemoMode, useIsPrototypeDemo } from '@/components/BackendStatusBanner';
import { useAuth } from '@/hooks/useAuth';
import { readStoredClassrooms, useClassroomStore } from '../mock/useClassroomStore';
import { DEMO_PERSONAS, INITIAL_MOCK_ANNOUNCEMENTS, INITIAL_MOCK_NOTIFICATIONS } from '../mock/classroomMockData';
import type { DemoRole } from '../types';

export interface ClassroomSource {
  classroom: 'backend' | 'mock';
  lesson: 'backend' | 'mock' | 'lessons-demo';
  assessment: 'backend' | 'mock';
  assessmentSupported: boolean;
  authRole: DemoRole;
  effectiveRole: DemoRole;
  isPreview: boolean;
  mockStore?: ReturnType<typeof useClassroomStore>;
}

const ClassroomSourceContext = createContext<ClassroomSource | null>(null);

/** Mounted only for the prototype: backend workspaces never initialize local stores. */
function MockSourceProvider({ value, children }: { value: ClassroomSource; children: ReactNode }) {
  return value.isPreview
    ? <MockPreviewSourceProvider value={value}>{children}</MockPreviewSourceProvider>
    : <WritableMockSourceProvider value={value}>{children}</WritableMockSourceProvider>;
}

function WritableMockSourceProvider({ value, children }: { value: ClassroomSource; children: ReactNode }) {
  const mockStore = useClassroomStore(value.authRole);
  return <ClassroomSourceContext.Provider value={{ ...value, mockStore }}>{children}</ClassroomSourceContext.Provider>;
}

/** Read the prototype snapshot without mounting its persistence effects. */
function MockPreviewSourceProvider({ value, children }: { value: ClassroomSource; children: ReactNode }) {
  const [mockStore] = useState<ReturnType<typeof useClassroomStore>>(() => {
    function readList<T>(key: string, fallback: T[]): T[] {
      try {
        const stored: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null');
        return Array.isArray(stored) ? stored as T[] : fallback;
      } catch { return fallback; }
    }
    const classrooms = readStoredClassrooms();
    const announcements = readList('algolearn_prototype_announcements_v1', INITIAL_MOCK_ANNOUNCEMENTS);
    const notifications = readList('algolearn_prototype_notifications_v1', INITIAL_MOCK_NOTIFICATIONS);
    let personaId: string | null = null;
    try { personaId = sessionStorage.getItem('algolearn_prototype_persona_v1'); } catch { /* Use the default persona. */ }
    const currentPersona = DEMO_PERSONAS.find(persona => persona.id === personaId && persona.role === value.authRole)
      ?? DEMO_PERSONAS.find(persona => persona.role === value.authRole) ?? DEMO_PERSONAS[0];
    const readOnly = (): never => { throw new Error('Student preview is read-only.'); };
    return {
      classrooms, announcements, notifications, currentRole: value.authRole, currentPersona,
      allPersonas: DEMO_PERSONAS,
      teachers: DEMO_PERSONAS.filter(persona => persona.role === 'TEACHER'),
      students: DEMO_PERSONAS.filter(persona => persona.role === 'STUDENT'),
      getClassroom: id => classrooms.find(classroom => classroom.id === id),
      getAnnouncements: classId => announcements.filter(item => item.classroomId === classId).sort((a, b) =>
        Number(b.isPinned) - Number(a.isPinned) || Date.parse(b.createdAt) - Date.parse(a.createdAt)),
      getAnnouncement: id => announcements.find(item => item.id === id),
      getStudentNotifications: studentId => notifications.filter(item => item.recipientId === studentId),
      setRole: readOnly, setPersona: readOnly, createClassroom: readOnly, updateClassroom: readOnly,
      archiveClassroom: readOnly, restoreClassroom: readOnly, deleteClassroom: readOnly,
      regenerateCode: readOnly, updateJoinConfig: readOnly, joinByCode: readOnly, leaveClassroom: readOnly,
      directAddMember: readOnly, removeMember: readOnly, approveJoinRequest: readOnly, rejectJoinRequest: readOnly,
      createInvitation: readOnly, revokeInvitation: readOnly, transferOwnership: readOnly, resetMockData: readOnly,
      createAnnouncement: readOnly, updateAnnouncement: readOnly, deleteAnnouncement: readOnly,
      togglePinAnnouncement: readOnly, markNotificationRead: readOnly,
    };
  });
  return <ClassroomSourceContext.Provider value={{ ...value, mockStore }}>{children}</ClassroomSourceContext.Provider>;
}

export function ClassroomSourceProvider({ role, children }: { role: DemoRole; children: ReactNode }) {
  const { user } = useAuth();
  const [search] = useSearchParams();
  const isDemo = useIsDemoMode();
  const isPrototype = useIsPrototypeDemo();
  const authRole = isDemo ? role : user?.role ?? role;
  const isPreview = role === 'TEACHER' && authRole === 'TEACHER' && search.get('preview') === 'student';
  const value: ClassroomSource = {
    classroom: isPrototype ? 'mock' : 'backend',
    lesson: isPrototype ? 'mock' : isDemo ? 'lessons-demo' : 'backend',
    assessment: isPrototype ? 'mock' : 'backend',
    assessmentSupported: !isDemo,
    authRole,
    effectiveRole: isPreview ? 'STUDENT' : authRole,
    isPreview,
  };
  return isPrototype
    ? <MockSourceProvider value={value}>{children}</MockSourceProvider>
    : <ClassroomSourceContext.Provider value={value}>{children}</ClassroomSourceContext.Provider>;
}

export function useClassroomSource(): ClassroomSource {
  const source = useOptionalClassroomSource();
  if (!source) throw new Error('useClassroomSource must be used within a ClassroomSourceProvider');
  return source;
}

export function useOptionalClassroomSource(): ClassroomSource | null {
  return useContext(ClassroomSourceContext);
}
