const ADMIN_TARGETS = new Set([
  '/dashboard', '/admin/submissions', '/admin/courses', '/admin/accounts',
  '/admin/classrooms', '/admin/security-audit', '/admin/settings',
]);

export function notificationFallback(role: string) {
  if (role === 'ADMIN') return '/admin/submissions';
  if (role === 'STUDENT' || role === 'TEACHER') return `/${role.toLowerCase()}/classrooms`;
  return '/dashboard';
}

/** API links use generic classroom paths; assessment routes require the current role prefix. */
export function notificationHref(actionUrl: string | null | undefined, role: string) {
  const fallback = notificationFallback(role);
  if (!actionUrl?.startsWith('/') || actionUrl.startsWith('//') || /[\\\u0000-\u0020]/.test(actionUrl)) return fallback;
  const path = actionUrl.split(/[?#]/, 1)[0];
  if (role === 'ADMIN') {
    if (path === '/admin/audit-logs') return `/admin/security-audit${actionUrl.slice(path.length)}`;
    return ADMIN_TARGETS.has(path) || /^\/admin\/(?:classrooms|courses\/reviews)\/[\w-]+$/.test(path)
      ? actionUrl : fallback;
  }
  return path === '/classrooms' || path.startsWith('/classrooms/')
    ? `/${role.toLowerCase()}${actionUrl}`
    : actionUrl;
}
