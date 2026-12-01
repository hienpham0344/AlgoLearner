/** API links use generic classroom paths; assessment routes require the current role prefix. */
export function notificationHref(actionUrl: string | null | undefined, role: string) {
  const prefix = role.toLowerCase();
  const fallback = `/${prefix}/classrooms`;
  if (!actionUrl?.startsWith('/') || actionUrl.startsWith('//') || /[\\\u0000-\u001f]/.test(actionUrl)) return fallback;
  return actionUrl === '/classrooms' || actionUrl.startsWith('/classrooms/')
    ? `/${prefix}${actionUrl}`
    : actionUrl;
}
