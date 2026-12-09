import type { ReviewQueueItemView } from '../assignments/api/assignmentApi';
import type { AssessmentHubRow } from '../assignments/hooks/useTeacherAssessmentHub';
import { readStoredClassrooms, readStoredPersona } from '../mock/useClassroomStore';

const samples = [
  { classroomId: 'cls-algo-2026', assignment: 'Build a small sorting utility', quiz: 'Sorting and complexity', deadline: '2026-12-15T09:00:00Z' },
  { classroomId: 'cls-web-eng', assignment: 'Build an accessible form', quiz: 'HTTP and browser fundamentals', deadline: '2026-12-18T09:00:00Z' },
];

export function demoTeacherAssessments() {
  const ownerId = readStoredPersona('TEACHER').id;
  const classrooms = readStoredClassrooms().filter(classroom => classroom.ownerId === ownerId);
  const assignments: AssessmentHubRow[] = [];
  const quizzes: AssessmentHubRow[] = [];
  const reviews: ReviewQueueItemView[] = [];

  for (const sample of samples) {
    const classroom = classrooms.find(item => item.id === sample.classroomId);
    if (!classroom) continue;
    const assignmentId = `demo-assignment-${classroom.id}`;
    const status = classroom.status === 'ACTIVE' ? 'PUBLISHED' : 'CLOSED';
    assignments.push({
      kind: 'assignments', classroom,
      assessment: {
        id: assignmentId, classroomId: classroom.id, title: sample.assignment,
        type: 'GRADED', status, durationMinutes: 45, maxAttempts: 2, deadline: sample.deadline,
        createdAt: classroom.createdAt,
      },
    });
    quizzes.push({
      kind: 'quizzes', classroom,
      assessment: {
        id: `demo-quiz-${classroom.id}`, classroomId: classroom.id, title: sample.quiz,
        kind: 'GRADED', status, teacherConfiguration: null, maxAttempts: 1, startTime: null,
        deadline: sample.deadline, timeLimitSeconds: 900, questions: [],
      },
    });

    const student = classroom.members.find(member => member.status === 'ACTIVE');
    if (student && classroom.status === 'ACTIVE') reviews.push({
      attemptId: `demo-attempt-${classroom.id}`,
      classroomId: classroom.id, classroomName: classroom.name, assignmentId, assignmentTitle: sample.assignment,
      studentId: student.studentId, studentName: student.fullName, studentUsername: student.username,
      attemptNumber: 1, submittedAt: '2026-12-05T08:30:00Z', isLate: false, pendingEssayCount: 1,
    });
  }

  return { classrooms, assignments, quizzes, reviews };
}
