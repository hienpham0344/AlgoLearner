export type WorkspaceRole = 'STUDENT' | 'TEACHER' | 'ADMIN';

export type WorkspaceNavIconKey =
  | 'dashboard'
  | 'classes'
  | 'courses'
  | 'practice'
  | 'assignments'
  | 'review'
  | 'submissions'
  | 'logs'
  | 'audit'
  | 'moderation'
  | 'accounts'
  | 'reports'
  | 'settings';

export interface WorkspaceNavItemConfig {
  label: string;
  href: string;
  iconKey: WorkspaceNavIconKey;
  isCurrent: boolean;
}

export function isTeacherProblemProposalRoute(pathname: string): boolean {
  return pathname === '/teacher/problems' || pathname.startsWith('/teacher/problems/')
    || pathname === '/teacher/public-problems' || pathname.startsWith('/teacher/public-problems/');
}

/** Resolve unified left-taskbar items and active states for the current role and route. */
export function getWorkspaceNavItems(
  role: WorkspaceRole,
  currentPath: string,
): WorkspaceNavItemConfig[] {
  const isAdminCourseRoute = role === 'ADMIN' &&
    (currentPath === '/admin/courses' || currentPath.startsWith('/admin/courses/'));
  const pathname = isAdminCourseRoute ? '/admin/content' : currentPath;
  const rolePrefix = role.toLowerCase();
  const isOnDashboard = pathname === '/dashboard';
  const isClassroomsRoute = pathname.startsWith(`/${rolePrefix}/classrooms`);

  if (role === 'TEACHER') {
    return [
      { label: 'Dashboard', href: '/dashboard', iconKey: 'dashboard', isCurrent: isOnDashboard },
      { label: 'My classes', href: '/teacher/classrooms', iconKey: 'classes', isCurrent: isClassroomsRoute },
      { label: 'Course authoring', href: '/teacher/courses', iconKey: 'courses', isCurrent: pathname.startsWith('/teacher/courses') },
      { label: 'Public courses', href: '/student/courses', iconKey: 'courses', isCurrent: pathname.startsWith('/student/courses') },
      { label: 'Problem proposals', href: '/teacher/problems', iconKey: 'practice', isCurrent: isTeacherProblemProposalRoute(pathname) },
      { label: 'Assessments', href: '/teacher/assessments', iconKey: 'assignments', isCurrent: pathname === '/teacher/assessments' || pathname === '/teacher/assignments' },
      { label: 'Review queue', href: '/teacher/review-queue', iconKey: 'review', isCurrent: pathname === '/teacher/review-queue' },
      { label: 'Coding practice', href: '/practice?scope=public', iconKey: 'practice', isCurrent: pathname === '/practice' || pathname.startsWith('/practice/problems') },
    ];
  }

  if (role === 'ADMIN') {
    return [
      { label: 'Dashboard', href: '/dashboard', iconKey: 'dashboard', isCurrent: isOnDashboard },
      { label: 'Accounts', href: '/admin/accounts', iconKey: 'accounts', isCurrent: pathname === '/admin/accounts' },
      { label: 'Classrooms', href: '/admin/classrooms', iconKey: 'classes', isCurrent: isClassroomsRoute },
      { label: 'Content & Reviews', href: '/admin/submissions', iconKey: 'submissions', isCurrent: pathname === '/admin/submissions' || pathname === '/admin/content' },
      { label: 'Reports & Export', href: '/admin/reports', iconKey: 'reports', isCurrent: pathname === '/admin/reports' || pathname === '/admin/reports/system' },
      { label: 'Audit Log', href: '/admin/security-audit', iconKey: 'audit', isCurrent: pathname === '/admin/security-audit' || pathname === '/admin/system-logs' },
      { label: 'System Config', href: '/admin/settings', iconKey: 'settings', isCurrent: pathname === '/admin/settings' },
    ];
  }

  return [
    { label: 'Dashboard', href: '/dashboard', iconKey: 'dashboard', isCurrent: isOnDashboard },
    { label: 'My classes', href: '/student/classrooms', iconKey: 'classes', isCurrent: isClassroomsRoute },
    { label: 'Public courses', href: '/student/courses', iconKey: 'courses', isCurrent: pathname.startsWith('/student/courses') },
    { label: 'Coding practice', href: '/practice', iconKey: 'practice', isCurrent: pathname === '/practice' || pathname.startsWith('/practice/') },
  ];
}
