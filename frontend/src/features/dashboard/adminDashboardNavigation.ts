const SYSTEM_LOGS_HREF = '/admin/system-logs';
const SECURITY_AUDIT_HREF = '/admin/security-audit';

const adminRoutes: ReadonlyArray<{ href: string; sourceModule: RegExp; action?: RegExp }> = [
  {
    href: '/admin/classrooms',
    sourceModule: /^(CLASSROOM|CLASS|CLASSROOMS)$/,
    action: /CLASS_|CLASSROOM_|ENROLL|CLASS_OWNERSHIP|ARCHIVE_CLASS/,
  },
  {
    href: '/admin/submissions?tab=reports',
    sourceModule: /PROBLEM_REPORT/,
    action: /PROBLEM_REPORT|CONTENT_REPORT|REPORT_RESOLV|REPORT_DISMISS|REPORT_REVIEW/,
  },
  {
    href: '/admin/reports',
    sourceModule: /^(REPORT|REPORTS|ANALYTICS)$/,
    action: /REPORT_EXPORT|EXPORT_|ANALYTICS/,
  },
  {
    href: '/admin/submissions?tab=problems',
    sourceModule: /^(PROBLEM|PROBLEMS)$/,
    action: /PROBLEM_/,
  },
  {
    href: '/admin/submissions?tab=courses',
    sourceModule: /^(COURSE|COURSES)$/,
    action: /COURSE_/,
  },
  {
    href: '/admin/settings',
    sourceModule: /^(SETTINGS|CONFIG|CONFIGURATION|POLICY|SYSTEM_CONFIG|SANDBOX|LANGUAGE|UPLOAD)$/,
    action: /CONFIG|SETTING|POLICY|LANGUAGE_|UPLOAD_|SANDBOX|FEATURE_FLAG/,
  },
  {
    href: '/admin/accounts',
    sourceModule: /^(ACCOUNT|ACCOUNTS|USER|USERS|AUTH|PROFILE)$/,
    action: /ACCOUNT_|USER_|ADMIN_LOCK|ADMIN_UNLOCK|LOCK|UNLOCK|SUSPEND|VIOLATION|ROLE_|PROFILE_|LOGIN|PASSWORD|AUTH_/,
  },
  {
    href: SYSTEM_LOGS_HREF,
    sourceModule: /^(EVALUATION|JUDGE|SUBMISSION|SUBMISSIONS|SYSTEM)$/,
    action: /BATCH_GRADED|REJUDGE|JUDGE|TESTCASE/,
  },
  {
    href: '/admin/submissions?tab=courses',
    sourceModule: /^(CATALOG|CONTENT|MODERATION|PUBLICATION)$/,
  },
];

function findAdminHref(sourceModule: string, action: string): string | undefined {
  const normalizedModule = sourceModule.trim().toUpperCase();
  const normalizedAction = action.toUpperCase();

  return adminRoutes.find(route =>
    route.sourceModule.test(normalizedModule) || route.action?.test(normalizedAction),
  )?.href;
}

export function resolveAdminActivityHref(item: { sourceModule?: string | null; action?: string | null }): string {
  return findAdminHref(item.sourceModule ?? '', item.action?.trim() ?? '') ?? SYSTEM_LOGS_HREF;
}

export function resolveAdminAuditEventHref(item: { action?: string | null }): string {
  const action = item.action?.trim() ?? '';

  return findAdminHref('', action) ?? (action
    ? `${SECURITY_AUDIT_HREF}?action=${encodeURIComponent(action)}`
    : SECURITY_AUDIT_HREF);
}
