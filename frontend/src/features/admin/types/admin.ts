import type { BackendFileKind } from '../utils/uploadPolicy';
// Timestamps in the mock state are serialized as ISO-8601 UTC.
export type AdminAccountStatus =
  | 'PENDING_VERIFICATION'
  | 'ACTIVE'
  | 'TEMPORARILY_LOCKED'
  | 'SUSPENDED'
  | 'DEACTIVATED';

export type AdminAccountRole = 'STUDENT' | 'TEACHER';

export interface AccountViolationRecord {
  id: string;
  accountId: string;
  requestId: string;
  reason: string;
  confirmedAt: string;
  revokedAt: string | null;
  revokeReason: string | null;
}

export interface AdminAccountRecord {
  id: string;
  username: string;
  fullName: string;
  email: string;
  role: AdminAccountRole;
  status: AdminAccountStatus;
  emailVerified: boolean;
  loginLockedUntil: string | null;
  suspensionReason: string | null;
  suspensionEndsAt: string | null;
  deactivatedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  violations: AccountViolationRecord[];
}

export type ReviewDecision = 'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED';
export type ReviewStatus = 'PENDING_REVIEW' | ReviewDecision;
export type PublicationStatus = 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';
export type UnpublishPolicy = 'KEEP_ENROLLED_ACCESS' | 'HIDE_FOR_ALL';
export type PublicationAction = 'PUBLISH' | 'UNPUBLISH' | 'ARCHIVE' | 'DELETE';

export interface AdminCourseItem {
  id: string;
  title: string;
  slug: string;
  authorUsername: string;
  revisionNumber: number;
  lessonCount: number;
  linkedProblemCount: number;
  enrolledCount: number;
  summary: string;
  changeSummary: string;
  reviewStatus: ReviewStatus;
  publicationStatus: PublicationStatus;
  unpublishPolicy?: UnpublishPolicy | null;
  updatedAt: string;
  reviewReason?: string | null;
}

export type AdminProblemDifficulty = 'EASY' | 'MEDIUM' | 'HARD';

export interface AdminProblemItem {
  id: string;
  title: string;
  slug: string;
  authorUsername: string;
  difficulty: AdminProblemDifficulty;
  tags: string[];
  languages: string[];
  timeLimitMs: number;
  memoryLimitMb: number;
  sampleCaseCount: number;
  hiddenCaseCount: number;
  submissionCount: number;
  statementPreview: string;
  sampleInput: string;
  sampleOutput: string;
  reviewStatus: ReviewStatus;
  publicationStatus: PublicationStatus;
  unpublishPolicy?: UnpublishPolicy | null;
  updatedAt: string;
  reviewReason?: string | null;
}

export type ProblemReportStatus = 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'REJECTED';

export interface ProblemReportItem {
  id: string;
  code: string;
  problemId: string;
  problemTitle: string;
  reporterUsername: string;
  reporterRole: AdminAccountRole | 'ADMIN';
  reason: string;
  description: string;
  status: ProblemReportStatus;
  imageUrl?: string;
  resolutionNote?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AdminReportTemplateKey = 'USERS' | 'CLASSROOMS' | 'CONTENT' | 'JUDGE';

export interface AdminReportSeriesPoint {
  label: string;
  value: number;
  secondaryValue?: number;
  date?: string;
}

export interface AdminReportColumn {
  key: string;
  label: string;
}

export type AdminReportRow = Record<string, string | number | boolean | null>;

export interface AdminReportTemplate {
  key: AdminReportTemplateKey;
  title: string;
  subtitle: string;
  description: string;
  metricLabel: string;
  metricValue: string;
  deltaLabel: string;
  series: AdminReportSeriesPoint[];
  columns: AdminReportColumn[];
  rows: AdminReportRow[];
}

export type AdminExportFormat = 'csv' | 'xlsx';

export interface AdminExportHistoryItem {
  id: string;
  templateKey: AdminReportTemplateKey;
  templateTitle: string;
  format: AdminExportFormat;
  filename: string;
  rowCount: number;
  fromDate: string | null;
  toDate: string | null;
  exportedBy: string;
  exportedAt: string;
  filtersSummary: string;
}

export interface AdminClassScoreBucket {
  label: string;
  range: string;
  count: number;
  percentage: number;
}

export interface AdminClassAssessmentCompletion {
  id: string;
  title: string;
  type: 'LESSON' | 'ASSIGNMENT' | 'QUIZ' | 'PRACTICE';
  completedCount: number;
  totalCount: number;
  completionRate: number;
  averageScore: number | null;
  dueAt: string | null;
}

export interface AdminAtRiskStudent {
  studentId: string;
  username: string;
  fullName: string;
  completionRate: number;
  averageScore: number;
  lateSubmissions: number;
  missedCount: number;
  riskReason: string;
}

export interface AdminClassAnalyticsSnapshot {
  classroomId: string;
  classroomName: string;
  classroomCode: string;
  teacherName: string;
  studentCount: number;
  completionRate: number;
  averageScore: number;
  medianScore: number;
  totalSubmissions: number;
  lateSubmissions: number;
  onTimeRate: number;
  scoreDistribution: AdminClassScoreBucket[];
  assessmentCompletion: AdminClassAssessmentCompletion[];
  atRiskStudents: AdminAtRiskStudent[];
  updatedAt: string;
}

export type AdminClassAnalyticsFallbackMeta = Partial<
  Pick<AdminClassAnalyticsSnapshot, 'classroomName' | 'classroomCode' | 'teacherName' | 'studentCount'>
>;

export type AuditCategory = 'AUTH' | 'GRADING' | 'ACCOUNT' | 'CLASSROOM' | 'PUBLICATION' | 'CONFIG' | 'REPORT';
export type AuditOutcome = 'SUCCESS' | 'FAILURE';

export interface AuditLogEntry {
  id: string;
  outcome: AuditOutcome;
  actorId: string;
  actorRole: string;
  targetType: string;
  targetId: string;
  classroomId?: string | null;
  action: string;
  category: AuditCategory;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  reason: string;
  correlationId: string;
  clientIp: string;
  userAgent: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export type TechnicalLogLevel = 'INFO' | 'WARN' | 'ERROR';

export const SYSTEM_LOG_SERVICES = [
  'API_GATEWAY', 'AUTH_SERVICE', 'JUDGE_SANDBOX', 'CLASSROOM_LMS', 'STORAGE_ENGINE', 'SCHEDULER',
] as const;

export type SystemLogService = typeof SYSTEM_LOG_SERVICES[number];

export interface SystemLogItem {
  id: string;
  timestamp: string;
  level: TechnicalLogLevel;
  service: SystemLogService | string;
  event: string;
  message: string;
  correlationId: string;
  httpMethod: string | null;
  path: string | null;
  statusCode: number | null;
  durationMs: number | null;
  actorUsername: string | null;
}

export interface TechnicalLogEntry extends SystemLogItem {
  module: string;
  requestId: string;
  createdAt: string;
}

export interface SupportedCodeLanguageConfig {
  id: string;
  name: string;
  version: string;
  enabled: boolean;
  judgeSupported: boolean;
  defaultTimeLimitMs: number;
  defaultMemoryLimitMb: number;
  notes: string;
  updatedAt: string;
  updatedBy: string;
}

export interface FileUploadPolicyConfig {
  maxBytes: number;
  allowedKinds: BackendFileKind[];
  allowedMimeTypes: string[];
  updatedAt: string | null;
  updatedBy: string | null;
  reason: string | null;
}

export interface AdminMockState {
  accounts: AdminAccountRecord[];
  courses: AdminCourseItem[];
  problems: AdminProblemItem[];
  problemReports: ProblemReportItem[];
  reportTemplates: AdminReportTemplate[];
  exportHistory: AdminExportHistoryItem[];
  classAnalyticsById: Record<string, AdminClassAnalyticsSnapshot>;
  auditLogs: AuditLogEntry[];
  technicalLogs: TechnicalLogEntry[];
  codeLanguages: SupportedCodeLanguageConfig[];
  fileUploadPolicy: FileUploadPolicyConfig;
  seededAt: string;
}

export type AdminMutationResult<T> = { ok: true; data: T } | { ok: false; error: string };

export interface ReasonOnlyInput {
  reason: string;
}

export interface ConfirmViolationInput extends ReasonOnlyInput {
  requestId: string;
}

export type RevokeViolationInput = ReasonOnlyInput;

export interface SuspendAccountInput extends ReasonOnlyInput {
  endsAt: string | null;
}

export interface ReviewContentInput extends ReasonOnlyInput {
  decision: ReviewDecision;
  publish: boolean;
}

export interface PublicationUpdateInput extends ReasonOnlyInput {
  action: PublicationAction;
  unpublishPolicy?: UnpublishPolicy | null;
}

export interface UpdateProblemReportInput {
  status: ProblemReportStatus;
  resolutionNote?: string | null;
}

export interface RecordExportInput {
  templateKey: AdminReportTemplateKey;
  format: AdminExportFormat;
  filename: string;
  rowCount: number;
  fromDate?: string | null;
  toDate?: string | null;
  exportedBy?: string;
  filtersSummary?: string;
}

export interface UpdateFileUploadPolicyInput extends ReasonOnlyInput {
  maxBytes: number;
  allowedKinds: string[];
}

export interface ConfirmViolationResult {
  violation: AccountViolationRecord;
  account: AdminAccountRecord;
  deduplicated: boolean;
}

export interface RevokeViolationResult {
  violation: AccountViolationRecord;
  account: AdminAccountRecord;
}
