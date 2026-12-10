import React, { useState } from 'react';
import { useParams, Link, Navigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  Settings,
  Award,
  Users,
  AlertCircle,
  Eye,
} from 'lucide-react';
import { AssignmentPendingBadge, AssignmentPendingValue } from '../components/shared/AssignmentPendingValue';
import { Button } from '@/components/ui/Button';
import { ClassroomShell } from '@/features/classroom/components/ClassroomShell';
import type { ClassroomShellModel } from '@/features/classroom/hooks/useClassroomShellData';
import { useClassroomSource } from '@/features/classroom/context/ClassroomSourceContext';
import { useAuth } from '@/hooks/useAuth';
import {
  useAssignmentDetail,
  useUpdateAssignment,
  usePublishGrades,
} from '../hooks/useAssignments';
import { useAssignmentQuestions } from '../hooks/useAssignmentQuestions';
import type { AddQuestionRequest, QuestionView, UpdateAssignmentRequest } from '../types';
import { MarkdownRenderer } from '../components/shared/MarkdownRenderer';
import { QuestionCard } from '../components/teacher/QuestionCard';
import { QuestionAuthoringModal } from '../components/teacher/QuestionAuthoringModal';
import { AssignmentFormModal } from '../components/teacher/AssignmentFormModal';
import { assignmentError } from '../api/assignmentApi';
import { AssignmentPreview } from '../components/teacher/AssignmentPreview';
import { AssignmentStatusAction } from '../components/teacher/AssignmentStatusAction';

export const TeacherAssignmentDetailPage: React.FC = () => {
  const { id: classId = '', assignmentId = '' } = useParams<{ id: string; assignmentId: string }>();
  const { user } = useAuth();
  const { data: assignment } = useAssignmentDetail(classId, assignmentId, { enabled: false });
  if (user && user.role !== 'TEACHER') return <Navigate to="/dashboard" replace />;
  return <ClassroomShell classId={classId} role="TEACHER" level="detail" section="assignments" breadcrumbChild={assignment?.title ?? 'Assignment'}>
    {model => <TeacherAssignmentDetailContent model={model} />}
  </ClassroomShell>;
};

function TeacherAssignmentDetailContent({ model }: { model: ClassroomShellModel }) {
  const source = useClassroomSource();
  const enabled = model.canAccess && source.assessmentSupported;
  const { id: classId = '', assignmentId = '' } = useParams<{ id: string; assignmentId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const preview = searchParams.get('preview') === 'student';
  const setPreview = (enabled: boolean) => setSearchParams(previous => {
    const next = new URLSearchParams(previous);
    if (enabled) next.set('preview', 'student'); else next.delete('preview');
    return next;
  });

  const { data: assignment, isLoading: detailLoading, error } = useAssignmentDetail(classId, assignmentId, { enabled });

  const updateMutation = useUpdateAssignment(classId, assignmentId);
  const publishGradesMutation = usePublishGrades(classId, assignmentId);

  const { addQuestion, updateQuestion, deleteQuestion, reorderQuestions } =
    useAssignmentQuestions(classId, assignmentId);

  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isQuestionModalOpen, setIsQuestionModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<QuestionView | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const isLoading = model.isLoading || detailLoading;
  if (!source.assessmentSupported && !model.isLoading) return <p role="status" className="text-sm text-slate-600">Assignments are unavailable in demo mode.</p>;

  if (error || (!isLoading && !assignment)) {
    return <>
      <div role="alert" className="p-12 text-center text-rose-600 text-xs">Failed to load assignment details. {error ? assignmentError(error) : ''}</div>
    </>;
  }

  const questions = assignment?.questions || [];
  const totalPoints = questions.reduce((sum, q) => sum + (q.points || 0), 0);

  const handleSaveSettings = async (data: UpdateAssignmentRequest) => {
    if (preview) return;
    setActionError(null);
    try {
      await updateMutation.mutateAsync(data);
    } catch (err) {
      setActionError(assignmentError(err));
      throw err;
    }
  };

  const handleSaveQuestion = async (data: AddQuestionRequest) => {
    if (preview) return;
    setActionError(null);
    try {
      if (editingQuestion) {
        await updateQuestion.mutateAsync({
          questionId: editingQuestion.id,
          request: data,
        });
      } else {
        await addQuestion.mutateAsync(data);
      }
    } catch (err) {
      setActionError(assignmentError(err));
      throw err;
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    if (preview) return;
    if (window.confirm('Delete this question? If this assignment has published revisions, the question will be retired for future attempts.')) {
      setActionError(null);
      try {
        await deleteQuestion.mutateAsync(questionId);
      } catch (err) {
        setActionError(assignmentError(err));
      }
    }
  };

  const handleMoveQuestion = async (index: number, direction: 'UP' | 'DOWN') => {
    if (preview) return;
    const targetIndex = direction === 'UP' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= questions.length) return;

    const newOrder = [...questions];
    const [moved] = newOrder.splice(index, 1);
    newOrder.splice(targetIndex, 0, moved);

    setActionError(null);
    try {
      await reorderQuestions.mutateAsync(newOrder.map((q) => q.id));
    } catch (err) {
      setActionError(assignmentError(err));
    }
  };

  const handlePublishGrades = async () => {
    if (preview) return;
    if (window.confirm('Publish grades to students? Students will immediately be able to view their final scores.')) {
      setActionError(null);
      try {
        await publishGradesMutation.mutateAsync();
        alert('Grades published successfully.');
      } catch (err) {
        setActionError(assignmentError(err));
      }
    }
  };

  return (
    <>
      {preview ? assignment ? <AssignmentPreview key={assignment.id} assignment={assignment} showBanner={false} onExit={() => setPreview(false)} />
        : <p role="status" className="text-sm text-slate-600">Loading assignment…</p> :
      <div className="max-w-6xl mx-auto space-y-6" aria-busy={isLoading}>
        {/* Navigation & Actions Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="outline" size="sm" disabled={!assignment} onClick={() => setPreview(true)} className="gap-1.5 h-8 text-xs font-bold">
              <Eye size={14} aria-hidden="true" /> Preview as student
            </Button>
            <Link
              to={`/teacher/classrooms/${encodeURIComponent(classId)}/assignments/${encodeURIComponent(assignmentId)}/submissions`}
            >
              <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs font-bold">
                <Users size={14} /> Gradebook & Submissions
              </Button>
            </Link>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsSettingsModalOpen(true)}
              disabled={!assignment}
              className="gap-1.5 h-8 text-xs font-bold"
            >
              <Settings size={14} /> Edit Settings
            </Button>

            {assignment && <AssignmentStatusAction classId={classId} assignment={assignment} onError={setActionError} />}

            {assignment?.status === 'PUBLISHED' && (
              <>
                {!assignment.isGradePublished && (
                  <Button
                    size="sm"
                    onClick={handlePublishGrades}
                    disabled={publishGradesMutation.isPending}
                    className="gap-1.5 h-8 text-xs font-medium bg-[#d64527] hover:bg-[#b8381d] text-white"
                  >
                    <Award size={14} /> Publish Grades
                  </Button>
                )}
              </>
            )}
          </div>
        </div>

        {actionError && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-xl flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0 text-rose-600" />
            <span>{actionError}</span>
          </div>
        )}

        {/* Assignment Metadata Overview Card */}
        <div className="p-6 rounded-lg border border-slate-200 bg-white space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            {assignment ? (
              <>
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      assignment.status === 'PUBLISHED'
                        ? 'bg-emerald-500'
                        : assignment.status === 'CLOSED'
                          ? 'bg-slate-400'
                          : 'bg-amber-500'
                    }`}
                    aria-hidden="true"
                  />
                  {assignment.status === 'PUBLISHED' ? 'Published' : assignment.status === 'CLOSED' ? 'Closed' : 'Draft'}
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>{String(assignment.type).replace(/_/g, ' ')}</span>
                {assignment.deadline ? (
                  <>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span>Due {new Date(assignment.deadline).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</span>
                  </>
                ) : (
                  <>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span>No deadline</span>
                  </>
                )}
              </>
            ) : (
              <AssignmentPendingBadge className="w-48" />
            )}
          </div>

          <div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight" aria-hidden={!assignment || undefined}>{assignment ? assignment.title : <AssignmentPendingValue className="w-64" />}</h1>
            {(!assignment || assignment.description) && (
              <div className="mt-2 text-xs text-slate-600 leading-relaxed">
                {assignment ? <MarkdownRenderer content={assignment.description} /> : <AssignmentPendingValue className="w-full" />}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 text-xs text-slate-600">
            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Total Points</span>
              <strong className="text-slate-900 text-sm">{assignment ? `${totalPoints} pts` : <AssignmentPendingValue className="w-16" />}</strong>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Duration</span>
              <strong className="text-slate-900 text-sm">
                {!assignment ? <AssignmentPendingValue className="w-20" /> : assignment.durationMinutes ? `${assignment.durationMinutes} mins` : 'Untimed'}
              </strong>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Max Attempts</span>
              <strong className="text-slate-900 text-sm">
                {!assignment ? <AssignmentPendingValue className="w-16" /> : assignment.maxAttempts === 0 ? 'Unlimited' : assignment.maxAttempts}
              </strong>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Grade Release</span>
              <strong className="text-slate-900 text-sm">{assignment ? assignment.gradePublishMode : <AssignmentPendingValue className="w-20" />}</strong>
            </div>
          </div>
        </div>

        {/* Questions Section */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Assignment Questions ({assignment ? questions.length : <AssignmentPendingValue className="w-5" />})
              </h2>
              <p className="text-xs text-slate-500">
                Author code problems, multiple choice, and essay questions for this assignment.
              </p>
            </div>

            <Button
              size="sm"
              disabled={!assignment}
              onClick={() => {
                setEditingQuestion(null);
                setIsQuestionModalOpen(true);
              }}
              className="gap-1.5 h-8 text-xs font-medium"
            >
              <Plus size={14} /> Add Question
            </Button>
          </div>

          {!assignment ? <div role="status" className="p-5 rounded-2xl border border-slate-200 bg-white"><span className="sr-only">Loading assignment questions…</span><AssignmentPendingValue className="w-3/4" /></div> : questions.length === 0 ? (
            <div className="p-10 rounded-2xl border border-dashed border-slate-300 bg-white text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">No questions added yet</p>
              <p className="text-xs text-slate-500">
                Add code, multiple-choice, or essay questions to build this assessment.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {questions.map((q, idx) => (
                <QuestionCard
                  key={q.id || idx}
                  question={q}
                  index={idx}
                  total={questions.length}
                  onEdit={(quest) => {
                    setEditingQuestion(quest);
                    setIsQuestionModalOpen(true);
                  }}
                  onDelete={handleDeleteQuestion}
                  onMoveUp={() => handleMoveQuestion(idx, 'UP')}
                  onMoveDown={() => handleMoveQuestion(idx, 'DOWN')}
                />
              ))}
            </div>
          )}
        </div>

        {/* Settings Modal */}
        <AssignmentFormModal
          isOpen={isSettingsModalOpen}
          onClose={() => setIsSettingsModalOpen(false)}
          onSubmit={handleSaveSettings}
          initialData={assignment}
          isLoading={updateMutation.isPending}
        />

        {/* Question Modal */}
        <QuestionAuthoringModal
          isOpen={isQuestionModalOpen}
          onClose={() => {
            setIsQuestionModalOpen(false);
            setEditingQuestion(null);
          }}
          onSubmit={handleSaveQuestion}
          initialData={editingQuestion}
          isLoading={addQuestion.isPending || updateQuestion.isPending}
        />
      </div>}
    </>
  );
}
