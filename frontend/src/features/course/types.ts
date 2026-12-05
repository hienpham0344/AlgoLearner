export type CourseLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
export type PublicationStatus = 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';
export type UnpublishPolicy = 'ENROLLED_CONTINUE' | 'LOCK_ALL';
export type ReviewStatus = 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED';
export type ReviewDecision = 'APPROVE' | 'CHANGES_REQUESTED' | 'REJECT';
export type PublicationAction = 'PUBLISH' | 'UNPUBLISH' | 'ARCHIVE';
export type ProgressStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
export type BlockType = 'TEXT' | 'CODE' | 'IMAGE' | 'QUIZ' | 'PRACTICE_LINK';
export type QuestionType = 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE' | 'TRUE_FALSE';
export type CompletionRule = 'SUBMIT' | 'PASSING_SCORE';
export type AnswerVisibility = 'NEVER' | 'AFTER_SUBMIT' | 'AFTER_PASSED';
export type AttemptStatus = 'IN_PROGRESS' | 'SUBMITTED';

export interface CreateCourseRequest {
  title: string;
  description?: string;
  level?: CourseLevel;
  topic?: string;
  estimatedMinutes?: number;
}

export interface CourseBlock {
  type: BlockType;
  text?: string | null;
  code?: string | null;
  language?: string | null;
  imageUrl?: string | null;
  alt?: string | null;
  problemId?: string | null;
  quizId?: string | null;
}

export interface LessonContent {
  id?: string;
  title: string;
  estimatedMinutes?: number | null;
  prerequisiteNote?: string | null;
  preview: boolean;
  blocks: CourseBlock[];
}

export interface OptionContent {
  id?: string;
  text: string;
  correct: boolean;
}

export interface QuestionContent {
  id?: string;
  prompt: string;
  type: QuestionType;
  points: number;
  explanation?: string | null;
  options: OptionContent[];
}

export interface QuizContent {
  id?: string;
  lessonId?: string | null;
  title: string;
  mandatory: boolean;
  completionRule: CompletionRule;
  passingScore?: number | null;
  maxAttempts?: number | null;
  timeLimitSeconds?: number | null;
  answerVisibility: AnswerVisibility;
  questions: QuestionContent[];
}

export interface CourseContent {
  title: string;
  description?: string | null;
  level?: CourseLevel | null;
  topic?: string | null;
  estimatedMinutes?: number | null;
  lessons: LessonContent[];
  quizzes: QuizContent[];
}

export interface CourseSummary {
  id: string;
  authorId: string | null;
  authorName: string | null;
  title: string;
  description: string | null;
  level: CourseLevel | null;
  topic: string | null;
  estimatedMinutes: number | null;
  status: PublicationStatus;
  unpublishPolicy: UnpublishPolicy | null;
  lessonCount: number;
  quizCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CatalogItem {
  course: CourseSummary;
  enrollmentStatus: ProgressStatus | null;
}

export interface LessonOutline {
  id: string;
  title: string;
  displayOrder: number;
  estimatedMinutes: number | null;
  prerequisiteNote: string | null;
  preview: boolean;
  completed: boolean;
}

export interface QuizOutline {
  id: string;
  lessonId: string | null;
  title: string;
  mandatory: boolean;
  completionRule: CompletionRule;
  passingScore: number | null;
  maxAttempts: number | null;
  timeLimitSeconds: number | null;
  questionCount: number;
  completed: boolean;
}

export interface CourseProgress {
  courseId: string;
  accountId: string;
  status: ProgressStatus;
  completedUnits: number;
  totalUnits: number;
  completedMandatoryQuizzes: number;
  totalMandatoryQuizzes: number;
  progressPercent: number;
  completedLessonIds: string[];
  completedQuizIds: string[];
  enrolledAt: string;
  startedAt: string | null;
  completedAt: string | null;
  hasUpdate: boolean;
  contentLocked: boolean;
}

export interface CourseDetail {
  course: CourseSummary;
  lessons: LessonOutline[];
  quizzes: QuizOutline[];
  progress: CourseProgress | null;
  contentAccessible: boolean;
}

export interface CourseLesson {
  id: string;
  courseId: string;
  title: string;
  displayOrder: number;
  estimatedMinutes: number | null;
  prerequisiteNote: string | null;
  preview: boolean;
  blocks: CourseBlock[];
  completed: boolean;
}

export interface EnrollmentHistory {
  course: CourseSummary;
  progress: CourseProgress;
}

export interface AnswerRequest {
  questionId: string;
  optionIds: string[];
}

export interface SaveAnswersRequest {
  answers: AnswerRequest[];
}

export interface AttemptOption {
  id: string;
  text: string;
  correct: boolean | null;
}

export interface AttemptQuestion {
  id: string;
  prompt: string;
  type: QuestionType;
  points: number;
  options: AttemptOption[];
  selectedOptionIds: string[];
  correct: boolean | null;
  explanation: string | null;
}

export interface QuizAttempt {
  id: string;
  quizId: string;
  attemptNo: number;
  status: AttemptStatus;
  startedAt: string;
  deadlineAt: string | null;
  submittedAt: string | null;
  score: number | null;
  passed: boolean | null;
  answersRevealed: boolean;
  questions: AttemptQuestion[];
  serverTime: string;
}

export interface QuizStatus {
  quiz: QuizOutline;
  attemptsUsed: number;
  attemptsRemaining: number | null;
  officialScore: number | null;
  inProgressAttemptId: string | null;
  attempts: QuizAttempt[];
}

export interface ContributionSummary {
  revisionId: string;
  courseId: string;
  authorId: string;
  authorName: string | null;
  revisionNo: number;
  title: string;
  status: ReviewStatus;
  reason: string | null;
  publicationStatus: PublicationStatus;
  submittedAt: string | null;
  reviewedAt: string | null;
  updatedAt: string;
}

export interface Contribution {
  summary: ContributionSummary;
  content: CourseContent;
}

export interface ReviewRequest {
  decision: ReviewDecision;
  reason?: string;
  publish?: boolean;
}

export interface PublicationChangeRequest {
  action: PublicationAction;
  unpublishPolicy?: UnpublishPolicy;
  reason?: string;
}

export interface AdminCourseDetail {
  course: CourseSummary;
  content: CourseContent;
  openContribution: ContributionSummary | null;
  enrollmentCount: number;
}

export interface CatalogFilters {
  q?: string;
  level?: CourseLevel | '';
  topic?: string;
  page?: number;
  size?: number;
}

export interface AdminCourseFilters {
  status?: PublicationStatus | '';
  q?: string;
  page?: number;
  size?: number;
}
