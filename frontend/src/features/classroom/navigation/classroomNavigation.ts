import type { DemoRole } from '../types';

export type ClassroomSection = 'overview' | 'lessons' | 'assignments' | 'quizzes' | 'practice' | 'announcements' | 'members' | 'classmates' | 'settings' | 'security' | 'analytics';
export type ClassroomSearch = string | URLSearchParams;

interface SectionLocation {
  pathname: string;
  search: ClassroomSearch;
  role: DemoRole;
}

const modules = new Set<ClassroomSection>(['lessons', 'assignments', 'quizzes', 'practice']);
const sections = new Set<string>(['overview', ...modules, 'announcements', 'members', 'classmates', 'settings', 'security', 'analytics']);

export function resolveClassroomSection({ pathname, search, role }: SectionLocation): ClassroomSection {
  const pathSection = pathname.match(/^\/(?:teacher|student|admin)\/classrooms\/[^/]+\/(lessons|assignments|quizzes|practice)(?:\/|$)/)?.[1];
  if (pathSection) return pathSection as ClassroomSection;
  const params = new URLSearchParams(search);
  const tab = params.get('tab')?.toLowerCase();
  if (role === 'TEACHER' && (tab === 'code' || tab === 'security')) return 'settings';
  if (role === 'ADMIN' && tab === 'settings') return 'security';
  if (tab === 'analytics') return role === 'ADMIN' ? 'analytics' : 'overview';
  if (tab && sections.has(tab)) return tab as ClassroomSection;
  return params.has('announcementId') ? 'announcements' : 'overview';
}

/** Canonical query parameters; module sections belong in the pathname. */
export function normalizeClassroomSearch({ pathname, search, role, section, preview, announcementId }: SectionLocation & {
  section?: ClassroomSection;
  preview?: boolean | 'student';
  announcementId?: string;
}): URLSearchParams {
  const params = new URLSearchParams(search);
  const active = section ?? resolveClassroomSection({ pathname, search, role });
  params.delete('tab');
  if (active !== 'overview' && !modules.has(active)) params.set('tab', active);
  const keepPreview = role === 'TEACHER' && (preview === undefined ? params.get('preview') === 'student' : Boolean(preview));
  params.delete('preview');
  if (keepPreview) params.set('preview', 'student');
  if (active === 'announcements') {
    if (announcementId !== undefined) params.set('announcementId', announcementId);
  } else {
    params.delete('announcementId');
  }
  return params;
}

export function classroomHref({ role, classId, section, search = '', preview, announcementId }: {
  role: DemoRole;
  classId: string;
  section: ClassroomSection;
  search?: ClassroomSearch;
  preview?: boolean | 'student';
  announcementId?: string;
}): string {
  const base = `/${role.toLowerCase()}/classrooms/${encodeURIComponent(classId)}`;
  const canonicalSection = role === 'TEACHER' && section === 'security' ? 'settings'
    : role === 'ADMIN' && section === 'settings' ? 'security'
      : role !== 'ADMIN' && section === 'analytics' ? 'overview' : section;
  const pathname = modules.has(canonicalSection) ? `${base}/${canonicalSection}` : base;
  const params = normalizeClassroomSearch({ pathname, search, role, section: canonicalSection, preview, announcementId });
  const query = params.toString();
  return `${pathname}${query ? `?${query}` : ''}`;
}
