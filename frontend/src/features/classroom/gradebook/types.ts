export type GradeSourceType = 'ASSIGNMENT' | 'QUIZ';
export type GradeStatus = 'GRADED' | 'UNGRADED' | 'PENDING' | 'NOT_SUBMITTED';
export type GradeMode = 'RAW' | 'WEIGHTED';

export interface GradeTotals {
  earnedPoints: number | null;
  possiblePoints: number | null;
  percentage: number | null;
}

export interface OverallGrade {
  current: GradeTotals | null;
  finalGrade: GradeTotals | null;
}

export interface GradeProgress {
  completed: boolean;
  submissionCount: number;
  lateSubmissionCount: number;
}

export interface GradeProvenance {
  attemptId: string | null;
  evaluationId: string | null;
  quizOverrideId: number | null;
  assignmentRevisionId: string | null;
  snapshotKind: 'ASSIGNMENT_ATTEMPT' | 'QUIZ_ATTEMPT' | 'LEGACY_MISSING' | null;
}

export interface TeacherGradeCell {
  sourceType: GradeSourceType;
  sourceId: string;
  earnedPoints: number | null;
  possiblePoints: number | null;
  status: GradeStatus;
  published: boolean;
  rejudgePending: boolean;
  provenance: GradeProvenance | null;
  progress: GradeProgress;
}

export interface TeacherGradebookRow {
  student: { studentId: string; username: string };
  grades: TeacherGradeCell[];
  overall: OverallGrade | null;
}

export interface GradebookSummary {
  students: number;
  items: number;
  gradedCells: number;
  completedCells: number;
  submissions: number;
  lateSubmissions: number;
  averageCurrentPercentage: number | null;
}

export interface GradeItemReference {
  sourceType: GradeSourceType;
  sourceId: string;
}

export interface GradeSchemeItem extends GradeItemReference {
  weight: number | null;
  required: boolean;
}

export interface GradeScheme {
  revisionId: string | null;
  revisionNumber: number | null;
  mode: GradeMode | null;
  version: number;
  items: GradeSchemeItem[];
  reason: string | null;
  createdBy: string | null;
  createdAt: string | null;
}

export interface GradeSchemeApply {
  mode: GradeMode;
  expectedVersion: number;
  items: GradeSchemeItem[];
  reason: string | null;
}

export interface GradeSubmissionAnswer {
  questionId: string;
  selectedOptionIds: unknown;
  essay: string | null;
  fileUrl: string | null;
  code: string | null;
}

export interface TeacherSubmission {
  attemptId: string;
  studentId: string;
  submittedAt: string;
  late: boolean;
  status: string;
  answers: GradeSubmissionAnswer[];
}

export interface GradeItemOption extends GradeItemReference {
  title: string;
  graded: boolean;
  status: string;
}

// --- Module 4.10 Student View, Visibility, Publication, History & Grade Override (#97) ---

export interface StudentGradeItem {
  sourceType: GradeSourceType;
  sourceId: string;
  title: string;
  earnedPoints: number | null;
  possiblePoints: number | null;
}

export type OverallStatus = 'UPDATING' | null;

export interface MyGradebookResponse {
  items: StudentGradeItem[];
  overall: OverallGrade | null;
  overallStatus?: OverallStatus;
}

export interface VisibilityRequest {
  showOverall: boolean;
  expectedVersion: number;
}

export interface VisibilityView {
  showOverall: boolean;
  version: number;
}

export type PublicationScope = 'STUDENT' | 'CLASS';

export interface GradePublicationRequest {
  scope: PublicationScope;
  studentId?: string | null;
  expectedVersion: number;
}

export interface GradePublicationResponse {
  publicationId: string;
  schemeRevisionId: string;
  version: number;
  publishedCount: number;
  ineligibleCount: number;
  publishedAt: string;
}

export type GradebookHistoryAction =
  | 'SCHEME_APPLIED'
  | 'SCHEME_RECALCULATED'
  | 'SOURCE_RECALCULATED'
  | string;

export interface GradebookHistoryEntry {
  id: number;
  studentId: string | null;
  actorId: string | null;
  schemeRevisionId: string;
  action: GradebookHistoryAction;
  reason: string | null;
  previousValue: unknown;
  currentValue: unknown;
  occurredAt: string;
}

export interface AssignmentEvaluationRecord {
  id: string;
  kind: 'AUTO' | 'MANUAL' | 'OVERRIDE' | 'REJUDGE' | string;
  autoScore: number | null;
  manualScore: number | null;
  overriddenScore: number | null;
  finalScore: number | null;
  complete: boolean;
  reason: string | null;
  parts: string | null;
  actorId?: string | null;
  createdAt?: string | null;
}

export interface AssignmentAttemptChoice {
  attemptId: string;
  attemptNumber?: number;
  submittedAt: string | null;
  late?: boolean;
  status: string;
  finalScore?: number | null;
  overriddenScore?: number | null;
}

export type UnifiedOverrideTarget =
  | {
      sourceType: 'ASSIGNMENT';
      classId: string;
      sourceId: string;
      title: string;
      studentId: string;
      studentName: string;
      attemptId: string | null;
      attempts?: AssignmentAttemptChoice[];
      currentEarned: number | null;
      possiblePoints: number | null;
      published?: boolean;
      rejudgePending?: boolean;
    }
  | {
      sourceType: 'QUIZ';
      classId: string;
      sourceId: string;
      title: string;
      studentId: string;
      studentName: string;
      attemptId?: string | null;
      hasSubmittedAttempt: boolean;
      currentEarned: number | null;
      possiblePoints: number | null;
      published?: boolean;
    };

export interface OverrideAuditEntry {
  id: string;
  kind: string;
  actorId: string | null;
  previousScore: number | null;
  newScore: number | null;
  scaleUnit: 'pts' | '%';
  reason: string | null;
  createdAt: string | null;
  complete?: boolean;
}

