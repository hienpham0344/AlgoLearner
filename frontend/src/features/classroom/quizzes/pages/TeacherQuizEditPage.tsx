import { LoadingValue } from '@/components/ui/LoadingScreen';
import { QuizQuestionLoading } from '../components/shared/QuizLoading';
import React, { useState, useEffect } from 'react';
import { useParams, Navigate, useSearchParams } from 'react-router-dom';
import { Plus, Settings, Save, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ClassroomShell } from '@/features/classroom/components/ClassroomShell';
import type { ClassroomShellModel } from '@/features/classroom/hooks/useClassroomShellData';
import { useClassroomSource } from '@/features/classroom/context/ClassroomSourceContext';
import { useAuth } from '@/hooks/useAuth';
import { useQuizDetail } from '../hooks/useQuizDetail';
import { useUpdateQuiz } from '../hooks/useQuizzes';
import { useQuizAttemptList } from '../hooks/useQuizResult';
import type { QuizConfig, QuizQuestion } from '../types';
import { QuestionCard } from '../components/teacher/QuestionCard';
import { QuestionAuthoringModal } from '../components/teacher/QuestionAuthoringModal';
import { QuizFormModal } from '../components/teacher/QuizFormModal';
import { validateQuizConfig } from '../utils/quizValidation';
import { quizError } from '../api/quizApi';

export const TeacherQuizEditPage: React.FC = () => {
  const { id: classId = '', quizId = '' } = useParams<{ id: string; quizId: string }>();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  if (searchParams.get('preview') === 'student') {
    return <Navigate to={`/teacher/classrooms/${encodeURIComponent(classId)}/quizzes/${encodeURIComponent(quizId)}?preview=student`} replace />;
  }
  if (user && user.role !== 'TEACHER') {
    return (
      <Navigate
        to={
          user.role === 'STUDENT' && classId
            ? `/student/classrooms/${encodeURIComponent(classId)}/quizzes`
            : '/dashboard'
        }
        replace
      />
    );
  }
  return <ClassroomShell classId={classId} role="TEACHER" level="detail" section="quizzes" breadcrumbChild="Edit Quiz">
    {model => <TeacherQuizEditContent model={model} />}
  </ClassroomShell>;
};

function TeacherQuizEditContent({ model }: { model: ClassroomShellModel }) {
  const source = useClassroomSource();
  const enabled = model.canAccess && source.assessmentSupported;
  const { id: classId = '', quizId = '' } = useParams<{ id: string; quizId: string }>();

  const { data: quiz, isLoading: detailLoading, isError, error } = useQuizDetail(classId, quizId, { enabled });
  const { data: attemptsData } = useQuizAttemptList(classId, quizId, 0, 1, { enabled });

  const [title, setTitle] = useState('');
  const [config, setConfig] = useState<QuizConfig | null>(null);

  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<{ index: number; question: QuizQuestion } | null>(null);
  const [isQuestionModalOpen, setIsQuestionModalOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const updateMutation = useUpdateQuiz(classId, quizId);

  const attemptsExist = Boolean(attemptsData && attemptsData.pagination.totalElements > 0);

  useEffect(() => {
    if (quiz) {
      setTitle(quiz.title);
      if (quiz.teacherConfiguration) {
        setConfig(quiz.teacherConfiguration);
      }
    }
  }, [quiz]);

  const handleSaveSettings = (newTitle: string, newConfig: Partial<QuizConfig>) => {
    setTitle(newTitle);
    setConfig((prev) => (prev ? { ...prev, ...newConfig } : null));
  };

  const handleSaveQuestion = (question: QuizQuestion) => {
    if (editingQuestion !== null) {
      setConfig((prev) => {
        if (!prev) return null;
        const nextQ = [...prev.questions];
        nextQ[editingQuestion.index] = question;
        return { ...prev, questions: nextQ };
      });
    } else {
      setConfig((prev) => (prev ? { ...prev, questions: [...prev.questions, question] } : null));
    }
  };

  const handleDeleteQuestion = (index: number) => {
    setConfig((prev) =>
      prev ? { ...prev, questions: prev.questions.filter((_, i) => i !== index) } : null
    );
  };

  const handleMoveQuestion = (index: number, direction: 'UP' | 'DOWN') => {
    setConfig((prev) => {
      if (!prev) return null;
      const nextQ = [...prev.questions];
      const targetIndex = direction === 'UP' ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= nextQ.length) return prev;
      const temp = nextQ[index];
      nextQ[index] = nextQ[targetIndex];
      nextQ[targetIndex] = temp;
      return { ...prev, questions: nextQ };
    });
  };

  const handleSaveQuiz = async () => {
    setActionError(null);
    setSuccessMessage(null);

    if (!config) return;
    const validation = validateQuizConfig(title, config);
    if (!validation.isValid) {
      const errorList = Object.values(validation.errors);
      setActionError(errorList.length > 0 ? errorList[0] : 'Quiz configuration is invalid.');
      return;
    }

    try {
      await updateMutation.mutateAsync({
        title: title.trim(),
        config,
      });
      setSuccessMessage('Quiz updated successfully.');
    } catch (err) {
      setActionError(quizError(err));
    }
  };

  const isLoading = model.isLoading || detailLoading;
  if (!source.assessmentSupported && !model.isLoading) return <p role="status" className="text-sm text-slate-600">Quizzes are unavailable in demo mode.</p>;

  return (
    <>
      {isError || (!isLoading && (!quiz || !quiz.teacherConfiguration)) ? (
        <div role="alert" className="p-8 text-center text-sm text-rose-800">
          Error loading quiz: {quizError(error)}
        </div>
      ) : (
      <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-8" aria-busy={isLoading}>
        {isLoading && <span className="sr-only" role="status">Loading quiz editor…</span>}
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Edit Quiz</h1>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isLoading || !config}
              onClick={() => setIsSettingsModalOpen(true)}
              className="flex items-center gap-1.5"
            >
              <Settings size={15} />
              Settings
            </Button>
            <Button
              type="button"
              disabled={isLoading || !config || updateMutation.isPending}
              onClick={handleSaveQuiz}
              className="flex items-center gap-1.5"
            >
              <Save size={16} />
              Save Changes
            </Button>
          </div>
        </div>

        {attemptsExist && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900"
          >
            <AlertTriangle size={18} className="shrink-0 text-amber-600 mt-0.5" />
            <div>
              <p className="font-bold">Configuration Frozen</p>
              <p className="mt-0.5">
                Students have already started or submitted attempts for this quiz. Question content and evaluation rules are locked to guarantee integrity. You may still update the title and visibility options.
              </p>
            </div>
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800"
          >
            {actionError}
          </div>
        )}

        {successMessage && (
          <div
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800"
          >
            {successMessage}
          </div>
        )}

        {/* Title Field */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div>
            <label htmlFor="edit-quiz-title" className="block text-xs font-bold text-slate-700 mb-1">
              Quiz Title *
            </label>
            <input
              id="edit-quiz-title"
              type="text"
              required
              maxLength={200}
              value={title}
              disabled={isLoading || !config}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-base font-semibold text-slate-900 focus:border-slate-800 focus:outline-hidden"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              {quiz ? (
                <>
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      quiz.status === 'PUBLISHED' ? 'bg-emerald-500' : quiz.status === 'CLOSED' ? 'bg-slate-400' : 'bg-amber-500'
                    }`}
                    aria-hidden="true"
                  />
                  {quiz.status === 'PUBLISHED' ? 'Published' : quiz.status === 'CLOSED' ? 'Closed' : 'Draft'}
                </>
              ) : (
                <LoadingValue width="7ch" />
              )}
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>{config ? (config.kind === 'GRADED' ? 'Graded' : 'Ungraded') : <LoadingValue width="8ch" />}</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>Max {config?.maxAttempts ?? <LoadingValue width="2ch" />} {config?.maxAttempts === 1 ? 'attempt' : 'attempts'}</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              {config ? config.timeLimitSeconds ? `${Math.round(config.timeLimitSeconds / 60)} min` : 'Untimed' : <LoadingValue width="8ch" />}
            </span>
            <button
              type="button"
              disabled={isLoading || !config}
              onClick={() => setIsSettingsModalOpen(true)}
              className="ml-auto rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              Configure settings →
            </button>
          </div>
        </div>

        {/* Questions Section */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-600">
              Questions ({config ? config.questions.length : <LoadingValue width="2ch" />}/200)
            </h2>
            {config && !attemptsExist && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEditingQuestion(null);
                  setIsQuestionModalOpen(true);
                }}
                className="flex items-center gap-1 font-bold"
              >
                <Plus size={15} /> Add Question
              </Button>
            )}
          </div>

          <div className="space-y-3">
            {config?.questions.map((q, idx) => (
              <QuestionCard
                key={q.id || idx}
                question={q}
                index={idx}
                totalQuestions={config.questions.length}
                scoringMode={config.scoring}
                readOnly={attemptsExist}
                onEdit={
                  !attemptsExist
                    ? () => {
                        setEditingQuestion({ index: idx, question: q });
                        setIsQuestionModalOpen(true);
                      }
                    : undefined
                }
                onDelete={!attemptsExist ? () => handleDeleteQuestion(idx) : undefined}
                onMoveUp={!attemptsExist ? () => handleMoveQuestion(idx, 'UP') : undefined}
                onMoveDown={!attemptsExist ? () => handleMoveQuestion(idx, 'DOWN') : undefined}
              />
            ))}
          </div>
        </div>

        {isLoading && <QuizQuestionLoading />}

        {/* Modals */}
        {config && <>
        <QuizFormModal
          isOpen={isSettingsModalOpen}
          initialTitle={title}
          initialConfig={config}
          isAssessmentFrozen={attemptsExist}
          onSave={handleSaveSettings}
          onClose={() => setIsSettingsModalOpen(false)}
        />

        <QuestionAuthoringModal
          isOpen={isQuestionModalOpen}
          scoringMode={config.scoring}
          question={editingQuestion?.question}
          onSave={handleSaveQuestion}
          onClose={() => setIsQuestionModalOpen(false)}
        />
        </>}
      </div>
      )}
    </>
  );
}
