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
