import { useSyncExternalStore } from 'react';
import { BACKEND_FILE_KINDS, MAX_BACKEND_FILE_POLICY_BYTES, isUploadSizeValid, uploadPolicyMimeTypes, uploadPolicyReasonError } from '../utils/uploadPolicy';
import type { CreateAdminAccountRequest } from '../api/adminAccountsApi';
import type {
  AccountViolationRecord,
  AdminAccountRecord,
  AdminAtRiskStudent,
  AdminClassAnalyticsFallbackMeta,
  AdminClassAnalyticsSnapshot,
  AdminClassAssessmentCompletion,
  AdminCourseItem,
  AdminExportHistoryItem,
  AdminMockState,
  AdminMutationResult,
  AdminProblemItem,
  AdminReportTemplate,
  AuditLogEntry,
  ConfirmViolationInput,
  ConfirmViolationResult,
  FileUploadPolicyConfig,
  ProblemReportItem,
  PublicationUpdateInput,
  ReasonOnlyInput,
  RecordExportInput,
  ReviewContentInput,
  RevokeViolationInput,
  RevokeViolationResult,
  SupportedCodeLanguageConfig,
  SuspendAccountInput,
  TechnicalLogEntry,
  SystemLogService,
  UpdateFileUploadPolicyInput,
  UpdateProblemReportInput,
} from '../types/admin';

export const ADMIN_MOCK_STORAGE_KEY = 'algolearner_admin_mock_v1';

export interface UpdateProblemJudgeConstraintsInput {
  timeLimitMs: number;
  memoryLimitMb: number;
  reason: string;
}

const MIN_PROBLEM_TIME_LIMIT_MS = 100;
const MAX_PROBLEM_TIME_LIMIT_MS = 30000;
const MIN_PROBLEM_MEMORY_LIMIT_MB = 16;
const MAX_PROBLEM_MEMORY_LIMIT_MB = 2048;

type AdminMockStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

interface AdminMockStoreOptions {
  storage?: AdminMockStorage | null;
  now?: () => Date;
  initialState?: AdminMockState;
}

const ACTOR_ID = 'admin-demo';
const DAY_MS = 86_400_000;

function offsetDate(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString();
}

type AccountSeed = Pick<AdminAccountRecord, 'id' | 'username' | 'fullName' | 'role' | 'status'>;

function seedAccounts(seededAt: string): AdminAccountRecord[] {
  const people: AccountSeed[] = [
    { id: 'student-1', username: 'alex_chen', fullName: 'Alex Chen', role: 'STUDENT', status: 'ACTIVE' },
    { id: 'student-2', username: 'maria_garcia', fullName: 'Maria Garcia', role: 'STUDENT', status: 'ACTIVE' },
    { id: 'student-3', username: 'david_kim', fullName: 'David Kim', role: 'STUDENT', status: 'TEMPORARILY_LOCKED' },
    { id: 'student-4', username: 'linh_nguyen', fullName: 'Linh Nguyen', role: 'STUDENT', status: 'PENDING_VERIFICATION' },
    { id: 'student-5', username: 'kenji_sato', fullName: 'Kenji Sato', role: 'STUDENT', status: 'DEACTIVATED' },
    { id: 'teacher-1', username: 'alex_rivers', fullName: 'Alex Rivers', role: 'TEACHER', status: 'ACTIVE' },
    { id: 'teacher-2', username: 'elena_rostova', fullName: 'Elena Rostova', role: 'TEACHER', status: 'ACTIVE' },
    { id: 'teacher-3', username: 'marcus_vance', fullName: 'Marcus Vance', role: 'TEACHER', status: 'SUSPENDED' },
  ];
  const violations: AccountViolationRecord[] = [
    {
      id: 'violation-demo-1', accountId: 'teacher-3', requestId: 'REQ-MOD-0147',
      reason: 'Published an assessment answer key in an open classroom channel.',
      confirmedAt: offsetDate(seededAt, -2), revokedAt: null, revokeReason: null,
    },
    {
      id: 'violation-demo-2', accountId: 'student-2', requestId: 'REQ-MOD-0112',
      reason: 'Flagged for submitting code similar to another entry.',
      confirmedAt: offsetDate(seededAt, -21), revokedAt: offsetDate(seededAt, -19),
      revokeReason: 'Review confirmed both submissions used the starter implementation.',
    },
  ];

  return people.map((person, index) => {
    const { status } = person;
    return {
      ...person,
      email: `${person.username.replace(/_/g, '.')}@${person.role === 'STUDENT' ? 'student.' : ''}algolearn.example`,
      emailVerified: status !== 'PENDING_VERIFICATION',
      loginLockedUntil: status === 'TEMPORARILY_LOCKED' ? new Date(Date.parse(seededAt) + 900_000).toISOString() : null,
      suspensionReason: status === 'SUSPENDED' ? violations[0].reason : null,
      suspensionEndsAt: status === 'SUSPENDED' ? offsetDate(seededAt, 5) : null,
      deactivatedAt: status === 'DEACTIVATED' ? offsetDate(seededAt, -32) : null,
      lastLoginAt: status === 'PENDING_VERIFICATION' ? null : offsetDate(seededAt, status === 'DEACTIVATED' ? -35 : -1 - index % 3),
      createdAt: offsetDate(seededAt, status === 'PENDING_VERIFICATION' ? -1 : -120 - index * 11),
      updatedAt: offsetDate(seededAt, status === 'DEACTIVATED' ? -32 : -index % 3),
      violations: violations.filter(({ accountId }) => accountId === person.id),
    };
  });
}

function seedCourses(seededAt: string): AdminCourseItem[] {
  return [
    {
      id: 'course-graph', title: 'Graph Algorithms in Practice', slug: 'graph-algorithms-in-practice',
      authorUsername: 'alex_rivers', revisionNumber: 3, lessonCount: 12, linkedProblemCount: 14, enrolledCount: 0,
      summary: 'Explore graph traversal, shortest paths, and network flow with guided exercises.',
      changeSummary: 'Added a worked example for Dijkstra and revised two edge-case exercises.',
      reviewStatus: 'PENDING_REVIEW', publicationStatus: 'DRAFT', updatedAt: offsetDate(seededAt, -1),
    },
    {
      id: 'course-python', title: 'Python for Problem Solving', slug: 'python-for-problem-solving',
      authorUsername: 'elena_rostova', revisionNumber: 5, lessonCount: 16, linkedProblemCount: 20, enrolledCount: 186,
      summary: 'Build fluency with Python collections, iteration, and algorithmic patterns.',
      changeSummary: 'Introduced an optional practice set on dictionary frequency counts.',
      reviewStatus: 'APPROVED', publicationStatus: 'PUBLISHED', updatedAt: offsetDate(seededAt, -5),
      reviewReason: 'Lessons and linked exercises passed the editorial review.',
    },
    {
      id: 'course-java', title: 'Java Collections Workshop', slug: 'java-collections-workshop',
      authorUsername: 'alex_rivers', revisionNumber: 1, lessonCount: 7, linkedProblemCount: 8, enrolledCount: 0,
      summary: 'Choose and use common Java collections with measurable performance trade-offs.',
      changeSummary: 'Initial contribution with exercises for lists, maps, and priority queues.',
      reviewStatus: 'APPROVED', publicationStatus: 'DRAFT', updatedAt: offsetDate(seededAt, -3),
      reviewReason: 'Approved for the next publishing cycle.',
    },
    {
      id: 'course-os', title: 'Concurrency Fundamentals', slug: 'concurrency-fundamentals',
      authorUsername: 'marcus_vance', revisionNumber: 2, lessonCount: 9, linkedProblemCount: 5, enrolledCount: 0,
      summary: 'Follow the execution of threads and coordinate work using shared state.',
      changeSummary: 'Split the shared-memory lesson into two shorter modules.',
      reviewStatus: 'CHANGES_REQUESTED', publicationStatus: 'DRAFT', updatedAt: offsetDate(seededAt, -4),
      reviewReason: 'Clarify the input constraints and expected output in the race-condition exercise.',
    },
  ];
}

type ProblemSeed = Omit<AdminProblemItem, 'languages' | 'timeLimitMs' | 'memoryLimitMb' | 'updatedAt'>;

function seedProblems(seededAt: string): AdminProblemItem[] {
  const problems: ProblemSeed[] = [
    {
      id: 'problem-pair-sum', title: 'Pair Sum', slug: 'pair-sum', authorUsername: 'alex_rivers', difficulty: 'EASY',
      tags: ['Arrays', 'Hash Map'], sampleCaseCount: 3, hiddenCaseCount: 12, submissionCount: 1428,
      statementPreview: 'Return the zero-based indices of two distinct numbers that sum to the target.',
      sampleInput: '4 9\n2 7 11 15', sampleOutput: '0 1', reviewStatus: 'APPROVED', publicationStatus: 'PUBLISHED',
    },
    {
      id: 'problem-delivery', title: 'Shortest Delivery Route', slug: 'shortest-delivery-route',
      authorUsername: 'elena_rostova', difficulty: 'MEDIUM', tags: ['Graphs', 'Shortest Path'],
      sampleCaseCount: 2, hiddenCaseCount: 16, submissionCount: 587,
      statementPreview: 'Find the shortest route from the warehouse to the destination, or report that it is unreachable.',
      sampleInput: '3 3\n1 2 4\n2 3 3\n1 3 9', sampleOutput: '7', reviewStatus: 'APPROVED', publicationStatus: 'PUBLISHED',
    },
    {
      id: 'problem-flow', title: 'Maximum Network Flow', slug: 'maximum-network-flow', authorUsername: 'alex_rivers',
      difficulty: 'HARD', tags: ['Graphs', 'Network Flow'], sampleCaseCount: 2, hiddenCaseCount: 20, submissionCount: 0,
      statementPreview: 'Find the maximum flow from the first vertex to the last vertex in a directed network.',
      sampleInput: '4 4\n1 2 3\n1 3 2\n2 4 3\n3 4 2', sampleOutput: '5',
      reviewStatus: 'PENDING_REVIEW', publicationStatus: 'DRAFT',
    },
    {
      id: 'problem-windows', title: 'Distinct Window Count', slug: 'distinct-window-count', authorUsername: 'marcus_vance',
      difficulty: 'MEDIUM', tags: ['Sliding Window', 'Hash Map'], sampleCaseCount: 2, hiddenCaseCount: 10, submissionCount: 0,
      statementPreview: 'Count the distinct values in every contiguous window of length k.',
      sampleInput: '5 3\n1 2 1 3 2', sampleOutput: '2 3 3', reviewStatus: 'CHANGES_REQUESTED', publicationStatus: 'DRAFT',
      reviewReason: 'State that the window length is bounded by the array length.',
    },
    {
      id: 'problem-brackets', title: 'Balanced Brackets', slug: 'balanced-brackets', authorUsername: 'elena_rostova',
      difficulty: 'EASY', tags: ['Stack', 'Strings'], sampleCaseCount: 3, hiddenCaseCount: 11, submissionCount: 904,
      statementPreview: 'Decide whether all opening and closing brackets in a string are properly matched.',
      sampleInput: '[{()}]', sampleOutput: 'YES', reviewStatus: 'APPROVED', publicationStatus: 'UNPUBLISHED',
      unpublishPolicy: 'HIDE_FOR_ALL',
    },
  ];

  return problems.map((problem, index) => ({
    ...problem,
    languages: ['Java', 'Python'],
    timeLimitMs: problem.difficulty === 'HARD' ? 2500 : 1500,
    memoryLimitMb: 256,
    updatedAt: offsetDate(seededAt, -1 - index),
  }));
}

function reportScreenshot(title: string, verdict: string, detail: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="400" viewBox="0 0 760 400" role="img" aria-label="Judge evidence">
  <rect width="760" height="400" rx="16" fill="#f6f6f4"/>
  <rect x="24" y="24" width="712" height="352" rx="12" fill="#fff" stroke="#e7e7e5"/>
  <path d="M25 80h710M456 81v294" stroke="#e7e7e5"/>
  <g font-family="system-ui, sans-serif" fill="#222427">
    <text x="46" y="60" font-size="19" font-weight="700">${title}</text>
    <text x="46" y="118" font-size="15" font-weight="600">Source preview</text>
    <text x="477" y="118" font-size="15" font-weight="600">Testcase review</text>
  </g>
  <rect x="46" y="138" width="386" height="204" rx="8" fill="#f6f6f4" stroke="#e7e7e5"/>
  <rect x="477" y="138" width="237" height="44" rx="8" fill="#eaf0e5"/>
  <rect x="477" y="199" width="237" height="143" rx="8" fill="#f6f6f4" stroke="#e7e7e5"/>
  <g font-family="monospace" font-size="14">
    <text x="64" y="172" fill="#315641">01  def solve(data):</text>
    <text x="64" y="200" fill="#222427">02      result = evaluate(data)</text>
    <text x="64" y="228" fill="#222427">03      return result</text>
    <text x="64" y="284" fill="#575b61">04  print(solve(input()))</text>
    <text x="493" y="165" fill="#315641" font-weight="700">${verdict}</text>
    <text x="493" y="232" fill="#222427">Sample case 02</text>
    <text x="493" y="264" fill="#575b61">${detail}</text>
    <text x="493" y="295" fill="#575b61">Runtime 18 ms</text>
  </g></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function seedProblemReports(seededAt: string): ProblemReportItem[] {
  return [
    {
      id: 'report-104', code: 'PR-0104', problemId: 'problem-delivery', problemTitle: 'Shortest Delivery Route',
      reporterUsername: 'david_kim', reporterRole: 'STUDENT', reason: 'Ambiguous statement',
      description: 'The statement does not specify whether parallel edges are allowed.',
      status: 'OPEN', imageUrl: reportScreenshot('Shortest Delivery Route', 'NEEDS REVIEW', 'Parallel edges'),
      createdAt: offsetDate(seededAt, -1), updatedAt: offsetDate(seededAt, -1),
    },
    {
      id: 'report-103', code: 'PR-0103', problemId: 'problem-pair-sum', problemTitle: 'Pair Sum',
      reporterUsername: 'elena_rostova', reporterRole: 'TEACHER', reason: 'Output mismatch',
      description: 'A correct pair appears to receive Wrong Answer when its indices are reversed.',
      status: 'IN_REVIEW', imageUrl: reportScreenshot('Pair Sum', 'WRONG ANSWER', 'Expected 0 1'),
      createdAt: offsetDate(seededAt, -4), updatedAt: offsetDate(seededAt, -2),
    },
    {
      id: 'report-102', code: 'PR-0102', problemId: 'problem-brackets', problemTitle: 'Balanced Brackets',
      reporterUsername: 'maria_garcia', reporterRole: 'STUDENT', reason: 'Sample formatting',
      description: 'The expected output contains a trailing space in the problem preview.',
      status: 'RESOLVED', imageUrl: reportScreenshot('Balanced Brackets', 'ACCEPTED', 'Output YES'),
      resolutionNote: 'Removed the trailing space from the displayed sample output.',
      createdAt: offsetDate(seededAt, -9), updatedAt: offsetDate(seededAt, -5),
    },
    {
      id: 'report-101', code: 'PR-0101', problemId: 'problem-delivery', problemTitle: 'Shortest Delivery Route',
      reporterUsername: 'alex_chen', reporterRole: 'STUDENT', reason: 'Time limit',
      description: 'A route search timed out on the largest input in Python.',
      status: 'REJECTED', imageUrl: reportScreenshot('Shortest Delivery Route', 'TIME LIMIT', 'Runtime 1500 ms'),
      resolutionNote: 'The reference implementation passes at the documented limits.',
      createdAt: offsetDate(seededAt, -14), updatedAt: offsetDate(seededAt, -9),
    },
  ];
}

function seedReports(seededAt: string): AdminReportTemplate[] {
  const weeks = ['Week 1', 'Week 2', 'Week 3', 'Week 4', 'Week 5', 'Week 6'];
  function series(values: number[], secondary: number[]) {
    return values.map((value, index) => ({
      label: weeks[index], value, secondaryValue: secondary[index], date: offsetDate(seededAt, (index - 5) * 7),
    }));
  }

  return [
    {
      key: 'USERS', title: 'User Growth & Accounts', subtitle: 'New sign-ups vs. total active accounts',
      description: 'Weekly new account sign-ups (columns) compared with total active accounts (trend line).',
      metricLabel: 'Total active accounts', metricValue: '1,284', deltaLabel: '+63 new sign-ups this week (+8.4%)',
      series: series([884, 936, 1018, 1097, 1185, 1284], [34, 46, 42, 57, 52, 63]),
      columns: [{ key: 'role', label: 'Role' }, { key: 'active', label: 'Active accounts' }, { key: 'new', label: 'New sign-ups (this week)' }],
      rows: [{ role: 'Student', active: 1196, new: 59 }, { role: 'Teacher', active: 88, new: 4 }],
    },
    {
      key: 'CLASSROOMS', title: 'Classroom Engagement', subtitle: 'Active learners vs. completion rate',
      description: 'Weekly active classroom learners (columns) compared with average completion % (trend line).',
      metricLabel: 'Avg. completion rate', metricValue: '81%', deltaLabel: '+4% vs. prior week (64 active learners)',
      series: series([62, 67, 74, 72, 77, 81], [48, 51, 53, 58, 61, 64]),
      columns: [{ key: 'classroom', label: 'Classroom' }, { key: 'members', label: 'Enrolled learners' }, { key: 'completion', label: 'Completion rate' }],
      rows: [
        { classroom: 'Data Structures & Advanced Algorithms', members: 3, completion: '83%' },
        { classroom: 'Competitive Programming Laboratory', members: 2, completion: '75%' },
        { classroom: 'Full-Stack Software Engineering', members: 2, completion: '88%' },
      ],
    },
    {
      key: 'CONTENT', title: 'Content & Moderation', subtitle: 'Reviewed items vs. published content',
      description: 'Weekly reviewed contributions (columns) compared with newly published courses & problems (trend line).',
      metricLabel: 'Reviewed this week', metricValue: '18', deltaLabel: '11 published · +3 reviewed vs. prior week',
      series: series([7, 12, 10, 14, 15, 18], [4, 6, 6, 9, 8, 11]),
      columns: [{ key: 'type', label: 'Content type' }, { key: 'reviewed', label: 'Reviewed' }, { key: 'published', label: 'Published' }],
      rows: [{ type: 'Public course', reviewed: 6, published: 4 }, { type: 'Public problem', reviewed: 12, published: 7 }],
    },
    {
      key: 'JUDGE', title: 'Code Judge Activity', subtitle: 'Total submissions vs. accepted verdicts',
      description: 'Weekly official code submissions (columns) compared with accepted solutions (trend line).',
      metricLabel: 'Weekly submissions', metricValue: '4,256', deltaLabel: '2,511 accepted (59%) · +11.6% volume',
      series: series([2720, 2960, 3198, 3484, 3814, 4256], [1480, 1690, 1918, 1998, 2216, 2511]),
      columns: [{ key: 'language', label: 'Language' }, { key: 'submissions', label: 'Submissions' }, { key: 'accepted', label: 'Accepted verdicts' }],
      rows: [{ language: 'Java 21', submissions: 1542, accepted: 933 }, { language: 'Python 3.12', submissions: 2714, accepted: 1578 }],
    },
  ];
}

type AnalyticsStudent = Pick<AdminAtRiskStudent, 'studentId' | 'username' | 'fullName'>;
type ClassroomMeta = Required<Omit<AdminClassAnalyticsFallbackMeta, 'studentCount'>>;

function buildClassAnalytics(
  classroomId: string,
  meta: ClassroomMeta,
  studentCount: number,
  updatedAt: string,
  students: AnalyticsStudent[] = [],
): AdminClassAnalyticsSnapshot {
  const hash = Array.from(classroomId).reduce((value, char) => Math.imul(value, 31) + (char.codePointAt(0) ?? 0), 0) >>> 0;
  const numberInRange = (index: number, salt: number, range: number) =>
    ((Math.imul(hash ^ Math.imul(index + 1, 0x9e3779b1) ^ salt, 0x85ebca6b) >>> 8) % range);
  const round = (value: number) => Math.round(value * 10) / 10;
  const percent = (part: number, total: number) => total ? round(part / total * 100) : 0;
  const assessments: { title: string; type: AdminClassAssessmentCompletion['type']; daysAgo: number }[] = [
    { title: 'Tracing a worked example', type: 'LESSON', daysAgo: 0 },
    { title: 'Implementation exercise', type: 'ASSIGNMENT', daysAgo: 12 },
    { title: 'Complexity and edge cases', type: 'QUIZ', daysAgo: 8 },
    { title: 'Weekly judge practice', type: 'PRACTICE', daysAgo: 5 },
  ];
  const assessmentTotals = assessments.map(() => ({ completed: 0, score: 0 }));
  const scores: number[] = [];
  const atRiskStudents: AdminAtRiskStudent[] = [];
  let totalSubmissions = 0;
  let lateSubmissions = 0;

  for (let index = 0; index < studentCount; index += 1) {
    const score = round(3.7 + numberInRange(index, 77, 62) / 10);
    const missedIndex = numberInRange(index, 31, assessments.length);
    const misses = score < 5 ? 2 : score < 7 ? 1 : 0;
    let late = 0;
    scores.push(score);

    assessments.forEach(({ type }, assessmentIndex) => {
      if ((assessmentIndex - missedIndex + assessments.length) % assessments.length < misses) return;
      assessmentTotals[assessmentIndex].completed += 1;
      assessmentTotals[assessmentIndex].score += score;
      if (type === 'LESSON') return;
      totalSubmissions += 1;
      if (numberInRange(index, 109 + assessmentIndex, 7) === 0) late += 1;
    });
    lateSubmissions += late;

    if (misses === 2 || late >= 2) {
      const student = students[index] ?? {
        studentId: `${classroomId}-student-${index + 1}`,
        username: `demo_student_${index + 1}`,
        fullName: `Demo Student ${index + 1}`,
      };
      atRiskStudents.push({
        ...student, completionRate: percent(assessments.length - misses, assessments.length),
        averageScore: score, lateSubmissions: late, missedCount: misses,
        riskReason: misses === 2 ? 'Low average score and missed activities' : 'Multiple late submissions',
      });
    }
  }

  scores.sort((a, b) => a - b);
  const buckets = [
    { label: 'Needs support', range: '0–<5', min: 0, max: 5 },
    { label: 'Developing', range: '5–<7', min: 5, max: 7 },
    { label: 'Proficient', range: '7–<8.5', min: 7, max: 8.5 },
    { label: 'Advanced', range: '8.5–10', min: 8.5, max: 11 },
  ];
  return {
    classroomId, ...meta, studentCount,
    completionRate: percent(assessmentTotals.reduce((sum, item) => sum + item.completed, 0), studentCount * assessments.length),
    averageScore: studentCount ? round(scores.reduce((sum, score) => sum + score, 0) / studentCount) : 0,
    medianScore: studentCount ? round((scores[Math.floor((studentCount - 1) / 2)] + scores[Math.floor(studentCount / 2)]) / 2) : 0,
    totalSubmissions, lateSubmissions, onTimeRate: percent(totalSubmissions - lateSubmissions, totalSubmissions),
    scoreDistribution: buckets.map(({ label, range, min, max }) => {
      const count = scores.filter((score) => score >= min && score < max).length;
      return { label, range, count, percentage: percent(count, studentCount) };
    }),
    assessmentCompletion: assessments.map(({ title, type, daysAgo }, index) => {
      const { completed, score } = assessmentTotals[index];
      return {
        id: `${classroomId}-assessment-${index + 1}`, title, type,
        completedCount: completed, totalCount: studentCount, completionRate: percent(completed, studentCount),
        averageScore: type !== 'LESSON' && completed ? round(score / completed) : null,
        dueAt: daysAgo ? offsetDate(updatedAt, -daysAgo) : null,
      };
    }),
    atRiskStudents,
    updatedAt,
  };
}

function seedClassAnalytics(seededAt: string, accounts: AdminAccountRecord[]): AdminMockState['classAnalyticsById'] {
  // Mirrors the IDs and active rosters in INITIAL_MOCK_CLASSROOMS.
  const classrooms = [
    ['cls-algo-2026', 'Data Structures & Advanced Algorithms', 'ALGO2026', 'Prof. Alex Rivers', ['student-1', 'student-2', 'student-3']],
    ['cls-cp-lab', 'Competitive Programming Laboratory', 'CPLAB26X', 'Dr. Elena Rostova', ['student-2', 'student-3']],
    ['cls-web-eng', 'Full-Stack Software Engineering', 'FULLSTK1', 'Prof. Alex Rivers', ['student-1', 'student-4']],
    ['cls-locked-code', 'Operating Systems & Concurrency', 'OSKERN99', 'Marcus Vance', ['student-3']],
    ['cls-expired-code', 'Foundations of Computer Vision', 'CVIS2025', 'Dr. Elena Rostova', []],
    ['cls-archived-py', 'Introduction to Python & Scripting (Spring 2025)', 'PYTH2025', 'Prof. Alex Rivers', ['student-1', 'student-2']],
  ] as const;

  return Object.fromEntries(classrooms.map(([id, classroomName, classroomCode, teacherName, roster]) => {
    const ids = new Set<string>(roster);
    const students = accounts.filter(({ id }) => ids.has(id)).map(({ id, username, fullName }) => ({
      studentId: id, username, fullName,
    }));
    return [id, buildClassAnalytics(id, { classroomName, classroomCode, teacherName }, students.length, seededAt, students)];
  }));
}

type AuditSeed = Pick<AuditLogEntry, 'category' | 'action' | 'targetType' | 'targetId' | 'beforeState' | 'afterState' | 'reason'>
  & Partial<Pick<AuditLogEntry, 'actorId' | 'actorRole' | 'classroomId' | 'outcome' | 'metadata'>>;

function seedAuditLogs(seededAt: string): AuditLogEntry[] {
  const events: AuditSeed[] = [
    { category: 'REPORT', action: 'EXPORT_SYSTEM_REPORT', targetType: 'REPORT_TEMPLATE', targetId: 'USERS',
      beforeState: null, afterState: { rowCount: 2, format: 'csv' }, reason: 'Weekly operations summary' },
    { category: 'ACCOUNT', action: 'SUSPEND_ACCOUNT', targetType: 'ACCOUNT', targetId: 'teacher-3',
      beforeState: { status: 'ACTIVE' }, afterState: { status: 'SUSPENDED' }, reason: 'Classroom moderation review' },
    { category: 'ACCOUNT', action: 'CONFIRM_VIOLATION', targetType: 'ACCOUNT', targetId: 'teacher-3',
      beforeState: { violationCount: 0 }, afterState: { violationCount: 1 }, reason: 'Shared assessment answers in a public channel',
      metadata: { requestId: 'REQ-MOD-0147' } },
    { category: 'AUTH', action: 'SIGN_IN', targetType: 'ACCOUNT', targetId: 'student-3',
      actorId: 'student-3', actorRole: 'STUDENT', outcome: 'FAILURE', beforeState: { status: 'ACTIVE' },
      afterState: { status: 'TEMPORARILY_LOCKED' }, reason: 'Failed sign-in threshold reached',
      metadata: { failureCount: 5 } },
    { category: 'GRADING', action: 'OVERRIDE_GRADE', targetType: 'GRADE', targetId: 'grade-210',
      classroomId: 'cls-algo-2026', actorId: 'teacher-1', actorRole: 'TEACHER', beforeState: { score: 7.5 },
      afterState: { score: 8.5 }, reason: 'Regraded after correcting the scoring rubric' },
    { category: 'PUBLICATION', action: 'PUBLISH_COURSE', targetType: 'COURSE', targetId: 'course-python',
      beforeState: { publicationStatus: 'DRAFT' }, afterState: { publicationStatus: 'PUBLISHED' },
      reason: 'Approved revision was ready for the catalog' },
    { category: 'REPORT', action: 'EXPORT_SYSTEM_REPORT', targetType: 'REPORT_TEMPLATE', targetId: 'JUDGE',
      beforeState: null, afterState: { rowCount: 2, format: 'xlsx' }, reason: 'Worker throughput review' },
    { category: 'CONFIG', action: 'TOGGLE_CODE_LANGUAGE', targetType: 'CODE_LANGUAGE', targetId: 'cpp',
      outcome: 'FAILURE', beforeState: { enabled: false }, afterState: { enabled: false }, reason: 'Requested C++ pilot',
      metadata: { error: 'No judge runtime available', requestedEnabled: true } },
    { category: 'CLASSROOM', action: 'UPDATE_JOIN_MODE', targetType: 'CLASSROOM', targetId: 'cls-cp-lab',
      classroomId: 'cls-cp-lab', actorId: 'teacher-2', actorRole: 'TEACHER', beforeState: { joinMode: 'AUTO_JOIN' },
      afterState: { joinMode: 'REQUIRE_APPROVAL' }, reason: 'Review algorithm prerequisites before enrollment' },
    { category: 'REPORT', action: 'EXPORT_SYSTEM_REPORT', targetType: 'REPORT_TEMPLATE', targetId: 'CLASSROOMS',
      beforeState: null, afterState: { rowCount: 3, format: 'csv' }, reason: 'Classroom participation review' },
    { category: 'CONFIG', action: 'UPDATE_FILE_UPLOAD_POLICY', targetType: 'FILE_UPLOAD_POLICY', targetId: 'default',
      beforeState: { maxBytes: 5 * 1024 * 1024 }, afterState: { maxBytes: 10 * 1024 * 1024 },
      reason: 'Allow bundled exercise attachments' },
    { category: 'AUTH', action: 'SIGN_IN', targetType: 'ACCOUNT', targetId: 'teacher-2', actorId: 'teacher-2', actorRole: 'TEACHER',
      beforeState: null, afterState: { authenticated: true }, reason: 'Verified teacher sign-in' },
  ];
  const daysAgo = [1, 2, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

  return events.map((event, index) => ({
    id: `audit-demo-${12 - index}`, actorId: ACTOR_ID, actorRole: 'ADMIN', outcome: 'SUCCESS',
    correlationId: `corr-demo-${12 - index}`, clientIp: `192.0.2.${30 + index}`,
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0.0.0',
    createdAt: new Date(Date.parse(offsetDate(seededAt, -daysAgo[index])) - index * 60_000).toISOString(),
    ...event, metadata: { source: 'demo', ...event.metadata },
  }));
}

function seedTechnicalLogs(seededAt: string): TechnicalLogEntry[] {
  const seeds: Array<Pick<TechnicalLogEntry, 'level' | 'service' | 'event' | 'module' | 'message'> &
    Partial<Pick<TechnicalLogEntry, 'httpMethod' | 'path' | 'statusCode' | 'durationMs' | 'actorUsername'>>> = [
    { level: 'INFO', service: 'API_GATEWAY', event: 'REPORT_GENERATED', module: 'report', message: 'System report generation completed.', httpMethod: 'GET', path: '/api/v1/admin/reports', statusCode: 200, durationMs: 184, actorUsername: 'demo-admin' },
    { level: 'WARN', service: 'JUDGE_SANDBOX', event: 'QUEUE_THRESHOLD_EXCEEDED', module: 'judge', message: 'Worker queue exceeded 40 pending submissions.' },
    { level: 'ERROR', service: 'SCHEDULER', event: 'MAIL_DELIVERY_TIMEOUT', module: 'notification', message: 'Email delivery timed out. Retry scheduled.' },
    { level: 'INFO', service: 'CLASSROOM_LMS', event: 'INVITATION_EXPIRY_SWEEP', module: 'classroom', message: 'Expired invitations were removed from the active queue.' },
    { level: 'ERROR', service: 'STORAGE_ENGINE', event: 'PREVIEW_FAILED', module: 'storage', message: 'Attachment preview could not be generated for an invalid PDF.' },
    { level: 'WARN', service: 'AUTH_SERVICE', event: 'SIGN_IN_THROTTLED', module: 'auth', message: 'Sign-in rate limit exceeded for a demo client.', httpMethod: 'POST', path: '/api/v1/auth/login', statusCode: 429, durationMs: 12 },
  ];
  return seeds.map((row, index) => {
    const correlationId = `req-demo-${106 - index}`;
    const timestamp = offsetDate(seededAt, -index - 1);
    return {
      id: `technical-demo-${index + 1}`, ...row,
      timestamp, createdAt: timestamp, correlationId, requestId: correlationId,
      httpMethod: row.httpMethod ?? null, path: row.path ?? null, statusCode: row.statusCode ?? null,
      durationMs: row.durationMs ?? null, actorUsername: row.actorUsername ?? null,
    };
  });
}

function createSeed(seededAt: string): AdminMockState {
  const accounts = seedAccounts(seededAt);
  const classAnalyticsById = seedClassAnalytics(seededAt, accounts);
  const reportTemplates = seedReports(seededAt);
  const classroomReport = reportTemplates.find(({ key }) => key === 'CLASSROOMS');
  if (classroomReport) {
    classroomReport.rows = ['cls-algo-2026', 'cls-cp-lab', 'cls-web-eng'].map((id) => {
      const { classroomName, studentCount, completionRate } = classAnalyticsById[id];
      return { classroom: classroomName, members: studentCount, completion: `${completionRate}%` };
    });
  }
  const exports: [AdminExportHistoryItem['templateKey'], AdminExportHistoryItem['format'], string, number][] = [
    ['USERS', 'csv', 'user-activity.csv', 1],
    ['JUDGE', 'xlsx', 'judge-activity.xls', 6],
    ['CLASSROOMS', 'csv', 'classroom-activity.csv', 9],
  ];
  const exportHistory = exports.map(([templateKey, format, filename, daysAgo], index) => {
    const template = reportTemplates.find(({ key }) => key === templateKey);
    return {
      id: `export-demo-${3 - index}`, templateKey, templateTitle: template?.title ?? templateKey, format, filename,
      rowCount: template?.rows.length ?? 0, fromDate: offsetDate(seededAt, -daysAgo - 6),
      toDate: offsetDate(seededAt, -daysAgo), exportedBy: ACTOR_ID,
      exportedAt: offsetDate(seededAt, -daysAgo), filtersSummary: 'Last 7 days · All records',
    };
  });
  const configUpdatedAt = offsetDate(seededAt, -10);
  return {
    accounts, courses: seedCourses(seededAt), problems: seedProblems(seededAt),
    problemReports: seedProblemReports(seededAt), reportTemplates, exportHistory, classAnalyticsById,
    auditLogs: seedAuditLogs(seededAt), technicalLogs: seedTechnicalLogs(seededAt),
    codeLanguages: [
      { id: 'java', name: 'Java', version: '21', enabled: true, judgeSupported: true, defaultTimeLimitMs: 2000,
        defaultMemoryLimitMb: 256, notes: 'OpenJDK long-term support runtime.', updatedAt: configUpdatedAt, updatedBy: ACTOR_ID },
      { id: 'python', name: 'Python', version: '3.12', enabled: true, judgeSupported: true, defaultTimeLimitMs: 2500,
        defaultMemoryLimitMb: 256, notes: 'Standard CPython interpreter with the standard library.', updatedAt: configUpdatedAt, updatedBy: ACTOR_ID },
      { id: 'cpp', name: 'C++', version: '20', enabled: false, judgeSupported: false, defaultTimeLimitMs: 1500,
        defaultMemoryLimitMb: 256, notes: 'The demo judge does not provide a C++ runner.', updatedAt: configUpdatedAt, updatedBy: ACTOR_ID },
    ],
    fileUploadPolicy: {
      maxBytes: 10 * 1024 * 1024, allowedKinds: [...BACKEND_FILE_KINDS],
      allowedMimeTypes: uploadPolicyMimeTypes(BACKEND_FILE_KINDS),
      updatedAt: configUpdatedAt, updatedBy: ACTOR_ID, reason: null,
    },
    seededAt,
  };
}

function getBrowserStorage(): AdminMockStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeUtcTimestamp(value: string): string | null {
  const iso = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(iso)) return null;

  const date = new Date(iso);
  const day = new Date(`${iso.slice(0, 10)}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && Number.isFinite(day.getTime()) &&
    day.toISOString().slice(0, 10) === iso.slice(0, 10) ? date.toISOString() : null;
}

function isPersistedState(value: unknown): value is AdminMockState {
  if (!isRecord(value) || typeof value.seededAt !== 'string' || !value.seededAt.endsWith('Z') ||
      !normalizeUtcTimestamp(value.seededAt)) return false;

  const requiredArrays = [
    'accounts', 'courses', 'problems', 'problemReports', 'reportTemplates', 'exportHistory',
    'auditLogs', 'technicalLogs', 'codeLanguages',
  ];
  if (!requiredArrays.every((key) => {
    const entries = value[key];
    return Array.isArray(entries) && entries.every(isRecord);
  })) return false;

  const { accounts, reportTemplates, classAnalyticsById, fileUploadPolicy } = value;
  return Array.isArray(accounts) && accounts.every((account: unknown) => isRecord(account) &&
    Array.isArray(account.violations) && account.violations.every(isRecord)) &&
    Array.isArray(reportTemplates) && reportTemplates.every((template: unknown) => isRecord(template) &&
      Array.isArray(template.columns) && Array.isArray(template.series) && Array.isArray(template.rows)) &&
    isRecord(classAnalyticsById) && Object.values(classAnalyticsById).every((snapshot) => isRecord(snapshot) &&
      Array.isArray(snapshot.scoreDistribution) && Array.isArray(snapshot.assessmentCompletion) && Array.isArray(snapshot.atRiskStudents)) &&
    isRecord(fileUploadPolicy) && typeof fileUploadPolicy.maxBytes === 'number' &&
    Array.isArray(fileUploadPolicy.allowedKinds) && fileUploadPolicy.allowedKinds.every((kind: unknown) => typeof kind === 'string');
}

function loadState(storage: AdminMockStorage | null): AdminMockState | null {
  try {
    const raw = storage?.getItem(ADMIN_MOCK_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!isPersistedState(parsed)) return null;
    const demoLogsById = new Map(seedTechnicalLogs(parsed.seededAt).map(log => [log.id, log]));
    const technicalLogs = parsed.technicalLogs.map(log => {
      const seed = demoLogsById.get(log.id);
      const serviceByModule: Record<string, SystemLogService> = {
        report: 'API_GATEWAY', auth: 'AUTH_SERVICE', judge: 'JUDGE_SANDBOX',
        classroom: 'CLASSROOM_LMS', storage: 'STORAGE_ENGINE', notification: 'SCHEDULER',
      };
      return {
        ...log,
        timestamp: log.timestamp ?? log.createdAt,
        correlationId: log.correlationId ?? log.requestId,
        service: log.service ?? serviceByModule[log.module] ?? log.module,
        event: log.event ?? seed?.event ?? 'RUNTIME_EVENT',
        httpMethod: log.httpMethod ?? seed?.httpMethod ?? null,
        path: log.path ?? seed?.path ?? null,
        statusCode: log.statusCode ?? seed?.statusCode ?? null,
        durationMs: log.durationMs ?? seed?.durationMs ?? null,
        actorUsername: log.actorUsername ?? seed?.actorUsername ?? null,
      };
    });
    const oldPolicy = parsed.fileUploadPolicy;
    const migratedKinds = BACKEND_FILE_KINDS.filter(kind => oldPolicy.allowedKinds.includes(kind) ||
      (kind === 'IMAGE' && ['PNG', 'JPG', 'WEBP'].some(image => (oldPolicy.allowedKinds as string[]).includes(image))));
    const allowedKinds = migratedKinds.length ? migratedKinds : [...BACKEND_FILE_KINDS];
    return {
      ...parsed,
      technicalLogs,
      fileUploadPolicy: {
        ...oldPolicy,
        allowedKinds,
        maxBytes: Math.min(MAX_BACKEND_FILE_POLICY_BYTES, Math.max(1, Math.round(oldPolicy.maxBytes))),
        allowedMimeTypes: uploadPolicyMimeTypes(allowedKinds),
        reason: oldPolicy.reason ?? null,
      },
      reportTemplates: seedReports(parsed.seededAt),
    };
  } catch {
    return null;
  }
}

function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

function succeed<T>(data: T): { ok: true; data: T } {
  return { ok: true, data };
}

function replaceById<T extends { id: string }>(items: T[], updated: T): T[] {
  return items.map((item) => item.id === updated.id ? updated : item);
}

function updateAccountViolations(account: AdminAccountRecord, violations: AccountViolationRecord[], updatedAt: string) {
  return {
    ...account, updatedAt, violations,
    ...('activeViolationCount' in account && {
      activeViolationCount: violations.filter(({ revokedAt }) => revokedAt === null).length,
    }),
  };
}

type Content = AdminCourseItem | AdminProblemItem;

interface ContentCollection<T extends Content> {
  items: T[];
  targetType: 'COURSE' | 'PROBLEM';
  patch: (items: T[]) => Partial<AdminMockState>;
}

const REASON_REQUIRED = 'A reason is required.';

export type AdminAccountField = keyof CreateAdminAccountRequest;
export type AdminAccountFieldErrors = Partial<Record<AdminAccountField, string>>;

type CreatedDemoAccount = AdminAccountRecord & { lastActiveAt: null; activeViolationCount: number };
type DemoAccountCreationResult =
  | { ok: true; account: CreatedDemoAccount }
  | { ok: false; field?: AdminAccountField; error: string };

export function validateAdminAccountCreation(input: CreateAdminAccountRequest): AdminAccountFieldErrors {
  const errors: AdminAccountFieldErrors = {};
  const username = input.username.trim();
  const email = input.email.trim();
  const [localPart, domain, extra] = email.split('@');
  const { password } = input;

  if (input.role !== 'STUDENT' && input.role !== 'TEACHER') {
    errors.role = 'Select Student or Teacher.';
  }
  const trimmedFullName = input.fullName?.trim() ?? '';
  if (trimmedFullName.length > 150 || /[\u0000-\u001f\u007f-\u009f]/u.test(trimmedFullName)) {
    errors.fullName = 'Full name must be 150 characters or fewer without control characters.';
  }
  if (/[@\u0000-\u001f\u007f-\u009f]/u.test(input.username)) {
    errors.username = 'Username cannot contain @ or control characters.';
  } else if (username.length < 3 || username.length > 50) {
    errors.username = 'Username must be 3–50 characters.';
  }
  const emailLocalPart = /^[a-z\d!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z\d!#$%&'*+/=?^_`{|}~-]+)*$/i;
  const emailDomain = /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?)+$/i;
  if (email.length > 254 || !domain || extra !== undefined ||
      localPart.length > 64 || !emailLocalPart.test(localPart) || !emailDomain.test(domain)) {
    errors.email = 'Enter a valid email address (up to 254 characters).';
  }
  if (password.length < 8 || password.length > 72 || !/[a-z]/i.test(password) || !/[0-9]/.test(password)) {
    errors.password = 'Use 8–72 characters with at least one ASCII letter and one ASCII digit.';
  } else if (new TextEncoder().encode(password).length > 72) {
    errors.password = 'Password must be 72 UTF-8 bytes or fewer.';
  }
  return errors;
}

export function createAdminMockStore(options: AdminMockStoreOptions = {}) {
  const storage = options.storage === undefined ? getBrowserStorage() : options.storage;
  const now = options.now ?? (() => new Date());
  const listeners = new Set<() => void>();
  let state = options.initialState ? structuredClone(options.initialState) :
    loadState(storage) ?? createSeed(now().toISOString());
  let sequence = 0;

  function nextStamp(createdAt: string): string {
    let stamp: string;
    do {
      stamp = `${createdAt}-${++sequence}`;
    } while (state.auditLogs.some(({ id, correlationId }) => id === `audit-${stamp}` || correlationId === `corr-${stamp}`));
    return stamp;
  }

  function replaceState(next: AdminMockState, reset = false) {
    state = next;
    try {
      if (reset) storage?.removeItem(ADMIN_MOCK_STORAGE_KEY);
      else storage?.setItem(ADMIN_MOCK_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Browser storage may be blocked or full. Keep the current session usable.
    }
    for (const listener of [...listeners]) listener();
  }

  function appendAuditLog(
    patch: Partial<AdminMockState>,
    event: AuditSeed,
    createdAt: string,
    stamp = nextStamp(createdAt),
  ) {
    const entry: AuditLogEntry = {
      id: `audit-${stamp}`, correlationId: `corr-${stamp}`, outcome: 'SUCCESS',
      actorId: ACTOR_ID, actorRole: 'ADMIN', clientIp: '192.0.2.10',
      userAgent: typeof navigator === 'undefined' ? 'AlgoLearner Admin Mock' : navigator.userAgent,
      ...event,
      beforeState: structuredClone(event.beforeState),
      afterState: structuredClone(event.afterState),
      metadata: { source: 'admin-mock', ...event.metadata },
      createdAt,
    };
    replaceState({ ...state, ...patch, auditLogs: [entry, ...state.auditLogs] });
  }

  function getAdminMockSnapshot() {
    return state;
  }

  function subscribeAdminMockStore(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }

  function resetAdminMockStore() {
    replaceState(createSeed(now().toISOString()), true);
  }

  function createDemoAdminAccount(input: CreateAdminAccountRequest): DemoAccountCreationResult {
    const errors = validateAdminAccountCreation(input);
    const firstError = Object.entries(errors)[0] as [AdminAccountField, string] | undefined;
    if (firstError) {
      const [field, error] = firstError;
      return { ok: false, field, error };
    }

    const username = input.username.trim();
    const email = input.email.trim();
    const identities = new Set(state.accounts.flatMap((account) => [
      account.username.trim().toLowerCase(), account.email.trim().toLowerCase(),
    ]));
    if (identities.has(username.toLowerCase())) {
      return { ok: false, field: 'username', error: 'An account already uses this username.' };
    }
    if (identities.has(email.toLowerCase())) {
      return { ok: false, field: 'email', error: 'An account already uses this email address.' };
    }

    const createdAt = now().toISOString();
    let id: string;
    do {
      id = `demo-account-${nextStamp(createdAt)}`;
    } while (state.accounts.some((account) => account.id === id));

    const account = {
      id, username, email, fullName: input.fullName?.trim() ?? '', role: input.role,
      status: 'ACTIVE', emailVerified: true, loginLockedUntil: null, suspensionReason: null,
      suspensionEndsAt: null, deactivatedAt: null, lastLoginAt: null, lastActiveAt: null,
      createdAt, updatedAt: createdAt, activeViolationCount: 0, violations: [],
    } satisfies CreatedDemoAccount;
    appendAuditLog({ accounts: [account, ...state.accounts] }, {
      action: 'CREATE', category: 'ACCOUNT', targetType: 'ACCOUNT', targetId: account.id,
      beforeState: null, afterState: { ...account }, reason: `Created ${input.role} account`,
    }, createdAt);
    return { ok: true, account };
  }

  function updateAccount(
    accountId: string,
    input: ReasonOnlyInput,
    action: string,
    getUpdate: (account: AdminAccountRecord, updatedAt: string) => AdminMutationResult<Partial<AdminAccountRecord>>,
  ): AdminMutationResult<AdminAccountRecord> {
    const reason = input.reason.trim();
    if (!reason) return fail(REASON_REQUIRED);
    const account = state.accounts.find(({ id }) => id === accountId);
    if (!account) return fail('Account not found.');

    const updatedAt = now().toISOString();
    const update = getUpdate(account, updatedAt);
    if (!update.ok) return update;

    const updated = { ...account, ...update.data, updatedAt };
    appendAuditLog({ accounts: replaceById(state.accounts, updated) }, {
      action, category: 'ACCOUNT', targetType: 'ACCOUNT', targetId: accountId,
      beforeState: { ...account }, afterState: { ...updated }, reason,
    }, updatedAt);
    return succeed(updated);
  }

  function restoreAccount(account: AdminAccountRecord) {
    return succeed<Partial<AdminAccountRecord>>({
      status: account.emailVerified ? 'ACTIVE' : 'PENDING_VERIFICATION',
      loginLockedUntil: null, suspensionReason: null, suspensionEndsAt: null, deactivatedAt: null,
    });
  }

  function suspendAccount(accountId: string, input: SuspendAccountInput) {
    return updateAccount(accountId, input, 'SUSPEND_ACCOUNT', (account, updatedAt) => {
      if (account.status !== 'ACTIVE' && account.status !== 'TEMPORARILY_LOCKED') {
        return fail('Only active or temporarily locked accounts can be suspended.');
      }
      const endsAt = input.endsAt === null ? null : normalizeUtcTimestamp(input.endsAt);
      if (input.endsAt !== null && (!endsAt || Date.parse(endsAt) <= Date.parse(updatedAt))) {
        return fail('Suspension must end at a valid future time.');
      }
      return succeed({
        status: 'SUSPENDED', suspensionReason: input.reason.trim(), suspensionEndsAt: endsAt, loginLockedUntil: null,
      });
    });
  }

  function unsuspendAccount(accountId: string, input: ReasonOnlyInput) {
    return updateAccount(accountId, input, 'UNSUSPEND_ACCOUNT', (account) =>
      account.status === 'SUSPENDED' ? restoreAccount(account) : fail('Account is not suspended.'));
  }

  function unlockAccount(accountId: string, input: ReasonOnlyInput) {
    return updateAccount(accountId, input, 'UNLOCK_ACCOUNT', (account) =>
      account.status === 'TEMPORARILY_LOCKED' ? restoreAccount(account) : fail('Account is not temporarily locked.'));
  }

  function deactivateAccount(accountId: string, input: ReasonOnlyInput) {
    return updateAccount(accountId, input, 'DEACTIVATE_ACCOUNT', (account, updatedAt) =>
      account.status === 'DEACTIVATED' ? fail('Account is already deactivated.') : succeed({
        status: 'DEACTIVATED', deactivatedAt: updatedAt, loginLockedUntil: null, suspensionReason: null, suspensionEndsAt: null,
      }));
  }

  function reactivateAccount(accountId: string, input: ReasonOnlyInput) {
    return updateAccount(accountId, input, 'REACTIVATE_ACCOUNT', (account) =>
      account.status === 'DEACTIVATED' ? restoreAccount(account) : fail('Account is not deactivated.'));
  }

  function confirmViolation(accountId: string, input: ConfirmViolationInput): AdminMutationResult<ConfirmViolationResult> {
    const requestId = input.requestId.trim();
    if (!requestId) return fail('A request ID is required.');

    for (const account of state.accounts) {
      const existing = account.violations.find((violation) => violation.requestId === requestId);
      if (existing) {
        if (existing.accountId !== accountId) {
          return fail('Violation requestId already belongs to another account.');
        }
        return succeed({ violation: existing, account, deduplicated: true });
      }
    }

    const reason = input.reason.trim();
    if (!reason) return fail(REASON_REQUIRED);
    const account = state.accounts.find(({ id }) => id === accountId);
    if (!account) return fail('Account not found.');

    const confirmedAt = now().toISOString();
    const stamp = nextStamp(confirmedAt);
    const violation: AccountViolationRecord = {
      id: `violation-${stamp}`, accountId, requestId, reason, confirmedAt, revokedAt: null, revokeReason: null,
    };
    const updated = updateAccountViolations(account, [violation, ...account.violations], confirmedAt);
    appendAuditLog({ accounts: replaceById(state.accounts, updated) }, {
      action: 'CONFIRM_VIOLATION', category: 'ACCOUNT', targetType: 'ACCOUNT', targetId: accountId,
      beforeState: { ...account }, afterState: { ...updated }, reason, metadata: { requestId, violationId: violation.id },
    }, confirmedAt, stamp);
    return succeed({ violation, account: updated, deduplicated: false });
  }

  function revokeViolation(
    accountId: string,
    violationId: string,
    input: RevokeViolationInput,
  ): AdminMutationResult<RevokeViolationResult> {
    const reason = input.reason.trim();
    if (!reason) return fail(REASON_REQUIRED);
    const account = state.accounts.find(({ id }) => id === accountId);
    if (!account) return fail('Account not found.');
    const existing = account.violations.find(({ id }) => id === violationId);
    if (!existing) return fail('Violation not found.');
    if (existing.revokedAt) return fail('Violation is already revoked.');

    const revokedAt = now().toISOString();
    const violation = { ...existing, revokedAt, revokeReason: reason };
    const updated = updateAccountViolations(account, replaceById(account.violations, violation), revokedAt);
    appendAuditLog({ accounts: replaceById(state.accounts, updated) }, {
      action: 'REVOKE_VIOLATION', category: 'ACCOUNT', targetType: 'ACCOUNT', targetId: accountId,
      beforeState: { ...account }, afterState: { ...updated }, reason, metadata: { requestId: existing.requestId, violationId },
    }, revokedAt);
    return succeed({ violation, account: updated });
  }

  function courseCollection(): ContentCollection<AdminCourseItem> {
    return { items: state.courses, targetType: 'COURSE', patch: (courses) => ({ courses }) };
  }

  function problemCollection(): ContentCollection<AdminProblemItem> {
    return { items: state.problems, targetType: 'PROBLEM', patch: (problems) => ({ problems }) };
  }

  function reviewContent<T extends Content>(
    { items, targetType, patch }: ContentCollection<T>,
    targetId: string,
    { decision, publish, reason: rawReason }: ReviewContentInput,
  ): AdminMutationResult<T> {
    const reason = rawReason.trim();
    if (!reason) return fail(REASON_REQUIRED);
    if (publish && decision !== 'APPROVED') return fail('Only approved content can be published.');
    const item = items.find(({ id }) => id === targetId);
    if (!item) return fail('Content not found.');

    const updatedAt = now().toISOString();
    const approvedStatus = publish || item.publicationStatus === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT';
    const updated: T = {
      ...item, reviewStatus: decision, reviewReason: reason, updatedAt,
      publicationStatus: decision === 'APPROVED' ? approvedStatus : item.publicationStatus,
      unpublishPolicy: decision === 'APPROVED' ? null : item.unpublishPolicy,
    };
    appendAuditLog(patch(replaceById(items, updated)), {
      action: `REVIEW_${targetType}`, category: 'PUBLICATION', targetType, targetId,
      beforeState: { ...item }, afterState: { ...updated }, reason, metadata: { decision, publish },
    }, updatedAt);
    return succeed(updated);
  }

  function updatePublication<T extends Content>(
    { items, targetType, patch }: ContentCollection<T>,
    targetId: string,
    { action, unpublishPolicy, reason: rawReason }: PublicationUpdateInput,
  ): AdminMutationResult<T | null> {
    const reason = rawReason.trim();
    if (!reason) return fail(REASON_REQUIRED);
    const item = items.find(({ id }) => id === targetId);
    if (!item) return fail('Content not found.');

    const enrolledCount = 'enrolledCount' in item ? item.enrolledCount : 0;
    const usageCount = 'submissionCount' in item ? item.submissionCount : enrolledCount;
    const policyIsValid = unpublishPolicy === 'KEEP_ENROLLED_ACCESS' || unpublishPolicy === 'HIDE_FOR_ALL';
    if (action === 'UNPUBLISH' && enrolledCount > 0 && !policyIsValid) {
      return fail('Select an access policy for enrolled students.');
    }
    if (action === 'PUBLISH' && item.reviewStatus !== 'APPROVED') {
      return fail('Only approved content can be published.');
    }

    const updatedAt = now().toISOString();
    const beforeState: Record<string, unknown> = { ...item };
    const baseEvent = {
      action: `${action}_${targetType}`, category: 'PUBLICATION' as const, targetType, targetId, beforeState, reason,
    };
    if (action === 'DELETE') {
      if (usageCount !== 0) {
        const error = 'Content with enrollments or submissions cannot be deleted.';
        appendAuditLog({}, {
          ...baseEvent, outcome: 'FAILURE', afterState: { ...item } as Record<string, unknown>, metadata: { error, usageCount },
        }, updatedAt);
        return fail(error);
      }
      appendAuditLog(patch(items.filter(({ id }) => id !== targetId)), {
        ...baseEvent, afterState: null, metadata: { usageCount },
      }, updatedAt);
      return succeed(null);
    }

    const statuses = { ARCHIVE: 'ARCHIVED', PUBLISH: 'PUBLISHED', UNPUBLISH: 'UNPUBLISHED' } as const;
    const updated: T = {
      ...item, updatedAt, publicationStatus: statuses[action],
      unpublishPolicy: action === 'UNPUBLISH' && policyIsValid ? unpublishPolicy : null,
    };
    appendAuditLog(patch(replaceById(items, updated)), {
      ...baseEvent, afterState: { ...updated } as Record<string, unknown>, metadata: { unpublishPolicy: updated.unpublishPolicy },
    }, updatedAt);
    return succeed(updated);
  }

  function reviewCourse(id: string, input: ReviewContentInput) {
    return reviewContent(courseCollection(), id, input);
  }

  function reviewProblem(id: string, input: ReviewContentInput) {
    return reviewContent(problemCollection(), id, input);
  }

  function updateCoursePublication(id: string, input: PublicationUpdateInput) {
    return updatePublication(courseCollection(), id, input);
  }

  function updateProblemPublication(id: string, input: PublicationUpdateInput) {
    return updatePublication(problemCollection(), id, input);
  }

  function updateProblemJudgeConstraints(
    problemId: string,
    input: UpdateProblemJudgeConstraintsInput,
  ): AdminMutationResult<AdminProblemItem> {
    if (
      !Number.isInteger(input.timeLimitMs) ||
      input.timeLimitMs < MIN_PROBLEM_TIME_LIMIT_MS ||
      input.timeLimitMs > MAX_PROBLEM_TIME_LIMIT_MS
    ) {
      return fail('Time limit must be a whole number between 100 ms and 30,000 ms.');
    }
    if (
      !Number.isInteger(input.memoryLimitMb) ||
      input.memoryLimitMb < MIN_PROBLEM_MEMORY_LIMIT_MB ||
      input.memoryLimitMb > MAX_PROBLEM_MEMORY_LIMIT_MB
    ) {
      return fail('Memory limit must be a whole number between 16 MB and 2,048 MB.');
    }
    const reason = input.reason.trim();
    if (!reason) return fail(REASON_REQUIRED);
    const problem = state.problems.find(({ id }) => id === problemId);
    if (!problem) return fail('Content not found.');

    const updatedAt = now().toISOString();
    const updated: AdminProblemItem = {
      ...problem,
      timeLimitMs: input.timeLimitMs,
      memoryLimitMb: input.memoryLimitMb,
      updatedAt,
    };
    appendAuditLog(
      { problems: replaceById(state.problems, updated) },
      {
        action: 'PROBLEM_JUDGE_CONSTRAINTS_UPDATED',
        category: 'PUBLICATION',
        targetType: 'PROBLEM',
        targetId: problemId,
        beforeState: {
          timeLimitMs: problem.timeLimitMs,
          memoryLimitMb: problem.memoryLimitMb,
        },
        afterState: {
          timeLimitMs: updated.timeLimitMs,
          memoryLimitMb: updated.memoryLimitMb,
        },
        reason,
        metadata: {
          previousTimeLimitMs: problem.timeLimitMs,
          previousMemoryLimitMb: problem.memoryLimitMb,
          timeLimitMs: updated.timeLimitMs,
          memoryLimitMb: updated.memoryLimitMb,
        },
      },
      updatedAt,
    );
    return succeed(updated);
  }

  function updateProblemReportStatus(id: string, input: UpdateProblemReportInput): AdminMutationResult<ProblemReportItem> {
    const report = state.problemReports.find((item) => item.id === id);
    if (!report) return fail('Problem report not found.');

    const createdAt = now().toISOString();
    const resolutionNote = input.resolutionNote === undefined ? report.resolutionNote ?? null : input.resolutionNote?.trim() || null;
    const updated = { ...report, status: input.status, resolutionNote, updatedAt: createdAt };
    appendAuditLog({ problemReports: replaceById(state.problemReports, updated) }, {
      action: 'UPDATE_PROBLEM_REPORT_STATUS', category: 'PUBLICATION', targetType: 'PROBLEM_REPORT', targetId: id,
      beforeState: { ...report }, afterState: { ...updated },
      reason: resolutionNote ?? `Report status changed to ${input.status}.`, metadata: { problemId: report.problemId },
    }, createdAt);
    return succeed(updated);
  }

  function toggleCodeLanguage(id: string, enabled: boolean, rawReason: string): AdminMutationResult<SupportedCodeLanguageConfig> {
    const reason = rawReason.trim();
    if (!reason) return fail(REASON_REQUIRED);
    const language = state.codeLanguages.find((item) => item.id === id);
    if (!language) return fail('Code language not found.');

    const createdAt = now().toISOString();
    const event = {
      action: 'TOGGLE_CODE_LANGUAGE', category: 'CONFIG' as const, targetType: 'CODE_LANGUAGE', targetId: id,
      beforeState: { ...language }, reason,
    };
    if (enabled && !language.judgeSupported) {
      const error = 'This language has no supported judge runtime.';
      appendAuditLog({}, {
        ...event, outcome: 'FAILURE', afterState: { ...language }, metadata: { error, requestedEnabled: enabled },
      }, createdAt);
      return fail(error);
    }

    const updated = { ...language, enabled, updatedAt: createdAt, updatedBy: ACTOR_ID };
    appendAuditLog({ codeLanguages: replaceById(state.codeLanguages, updated) }, {
      ...event, afterState: { ...updated }, metadata: { requestedEnabled: enabled },
    }, createdAt);
    return succeed(updated);
  }

  function updateFileUploadPolicy(input: UpdateFileUploadPolicyInput): AdminMutationResult<FileUploadPolicyConfig> {
    const reason = input.reason.trim();
    const reasonError = uploadPolicyReasonError(reason);
    if (reasonError) return fail(reasonError);
    if (!isUploadSizeValid(input.maxBytes)) return fail('Enter an upload size from 1 byte to 20 MiB.');
    const allowedKinds = BACKEND_FILE_KINDS.filter(kind => input.allowedKinds.includes(kind));
    if (!allowedKinds.length) return fail('Select at least one allowed file kind.');

    const updatedAt = now().toISOString();
    const policy = {
      maxBytes: input.maxBytes, allowedKinds, allowedMimeTypes: uploadPolicyMimeTypes(allowedKinds),
      updatedAt, updatedBy: ACTOR_ID, reason,
    };
    appendAuditLog({ fileUploadPolicy: policy }, {
      action: 'UPDATE_FILE_UPLOAD_POLICY', category: 'CONFIG', targetType: 'FILE_UPLOAD_POLICY', targetId: 'default',
      beforeState: { ...state.fileUploadPolicy }, afterState: { ...policy }, reason,
    }, updatedAt);
    return succeed(policy);
  }

  function normalizeReportDate(value: string | null | undefined, time: string): string | null {
    if (!value) return null;
    const date = value.trim();
    return normalizeUtcTimestamp(/^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T${time}+07:00` : date);
  }

  function recordReportExport(input: RecordExportInput): AdminMutationResult<AdminExportHistoryItem> {
    const template = state.reportTemplates.find(({ key }) => key === input.templateKey);
    if (!template) return fail('Report template not found.');
    const filename = input.filename.trim();
    if (!filename || !Number.isSafeInteger(input.rowCount) || input.rowCount < 0) {
      return fail('Provide an export filename and a valid row count.');
    }
    const fromDate = normalizeReportDate(input.fromDate, '00:00:00.000');
    const toDate = normalizeReportDate(input.toDate, '23:59:59.999');
    if ((input.fromDate && !fromDate) || (input.toDate && !toDate) ||
        (fromDate && toDate && Date.parse(fromDate) > Date.parse(toDate))) return fail('Provide a valid export date range.');

    const exportedAt = now().toISOString();
    const stamp = nextStamp(exportedAt);
    const item: AdminExportHistoryItem = {
      id: `export-${stamp}`, templateKey: template.key, templateTitle: template.title, format: input.format,
      filename, rowCount: input.rowCount, fromDate, toDate, exportedAt,
      exportedBy: input.exportedBy?.trim() || ACTOR_ID, filtersSummary: input.filtersSummary?.trim() || 'All records',
    };
    appendAuditLog({ exportHistory: [item, ...state.exportHistory] }, {
      action: 'EXPORT_SYSTEM_REPORT', category: 'REPORT', targetType: 'REPORT_TEMPLATE', targetId: template.key,
      beforeState: null, afterState: { ...item }, reason: 'System report exported.',
      actorId: item.exportedBy, metadata: { format: item.format, rowCount: item.rowCount },
    }, exportedAt, stamp);
    return succeed(item);
  }

  function getClassAnalyticsSnapshot(classroomId: string, fallbackMeta?: AdminClassAnalyticsFallbackMeta) {
    if (Object.prototype.hasOwnProperty.call(state.classAnalyticsById, classroomId)) return state.classAnalyticsById[classroomId];

    const studentCount = fallbackMeta?.studentCount;
    return buildClassAnalytics(classroomId, {
      classroomName: fallbackMeta?.classroomName ?? classroomId,
      classroomCode: fallbackMeta?.classroomCode ?? classroomId.toUpperCase(),
      teacherName: fallbackMeta?.teacherName ?? '—',
    }, typeof studentCount === 'number' && Number.isSafeInteger(studentCount) && studentCount >= 0 ? studentCount : 24, state.seededAt);
  }

  return {
    getAdminMockSnapshot, subscribeAdminMockStore, resetAdminMockStore, createDemoAdminAccount,
    suspendAccount, unsuspendAccount, unlockAccount, deactivateAccount, reactivateAccount,
    confirmViolation, revokeViolation, reviewCourse, reviewProblem,
    updateCoursePublication, updateProblemPublication, updateProblemJudgeConstraints, updateProblemReportStatus,
    toggleCodeLanguage, updateFileUploadPolicy, recordReportExport, getClassAnalyticsSnapshot,
  };
}

const defaultAdminMockStore = createAdminMockStore();

export const {
  getAdminMockSnapshot, subscribeAdminMockStore, resetAdminMockStore, createDemoAdminAccount,
  suspendAccount, unsuspendAccount, unlockAccount, deactivateAccount, reactivateAccount,
  confirmViolation, revokeViolation, reviewCourse, reviewProblem,
  updateCoursePublication, updateProblemPublication, updateProblemJudgeConstraints, updateProblemReportStatus,
  toggleCodeLanguage, updateFileUploadPolicy, recordReportExport, getClassAnalyticsSnapshot,
} = defaultAdminMockStore;

export function useAdminMockStore() {
  const snapshot = useSyncExternalStore(subscribeAdminMockStore, getAdminMockSnapshot, getAdminMockSnapshot);
  return { ...snapshot, ...defaultAdminMockStore };
}
