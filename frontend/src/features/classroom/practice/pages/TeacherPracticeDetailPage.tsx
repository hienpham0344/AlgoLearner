import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { ClassroomLayout } from '@/features/classroom/components/ClassroomLayout';
import { ConfirmationModal } from '@/features/classroom/components/ConfirmationModal';
import { classroomApi, classroomKeys } from '@/features/classroom/api/classroomApi';
import { lessonApi, lessonKeys } from '@/features/classroom/lessons/api/lessonApi';
import { useAuth } from '@/hooks/useAuth';
import { classifyTeacherPracticeError, teacherPracticeApi } from '../api/teacherPracticeApi';
import { teacherPracticeKeys } from '../api/teacherPracticeKeys';
import { PracticeDetailHeader } from '../components/studio/PracticeDetailHeader';
import { PracticeEmptyState } from '../components/studio/PracticeEmptyState';
import { PracticeTabs, type PracticeDetailTab } from '../components/studio/PracticeTabs';
import { ProblemStatement } from '../components/studio/ProblemStatement';
import { StudentProgress } from '../components/studio/StudentProgress';
import { SubmissionTable } from '../components/studio/SubmissionTable';
import { TestcaseWorkspace } from '../components/studio/TestcaseWorkspace';
import type { PracticeStatus, TestcaseInput } from '../types';
import { runViewTransition } from '../utils/practiceFormatters';
import { isPracticeEditable } from '../utils/practiceValidation';
import 'katex/dist/katex.min.css';
import '../styles/teacher-practice.css';

type DetailConfirmAction = 'publish' | 'archive' | 'delete' | null;

const RECENT_KEY = (classroomId: string) => `ps-recent-practices:${classroomId}`;
const LIBRARY_STATE_KEY = (classroomId: string) => `ps-library-search:${classroomId}`;

/**
 * Screen B — Practice Detail Workspace
 * Single-document layout hosting PracticeDetailHeader, sticky PracticeTabs,
 * Overview (Screen C), Testcases (Screen D), Student Progress (Screen E),
 * and Submissions + Slide-over Inspector (Screen F / Section 11).
 */
export const TeacherPracticeDetailPage: React.FC = () => {
  const { id: classroomId = '', practiceId = '' } = useParams<{
    id: string;
    practiceId: string;
  }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [progressPage, setProgressPage] = useState(0);
  const [submissionsPage, setSubmissionsPage] = useState(0);
  const [confirmAction, setConfirmAction] = useState<DetailConfirmAction>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [tcActionError, setTcActionError] = useState<string | null>(null);
  const [recentIds, setRecentIds] = useState<string[]>([]);

  const rawTab = searchParams.get('tab');
  const activeTab: PracticeDetailTab =
    rawTab === 'testcases' || rawTab === 'progress' || rawTab === 'submissions'
      ? rawTab
      : rawTab === 'monitoring'
        ? 'progress'
        : 'overview';

  const selectedStudentId = searchParams.get('studentId');
  const inspectedSubmissionId = searchParams.get('sub');

  const isTeacherRole = !user || user.role === 'TEACHER';

  const persona = {
    id: user?.id || '',
    username: user?.username || '',
    email: user?.email || '',
    fullName: user?.fullName || user?.username || 'Teacher',
    role: 'TEACHER' as const,
  };

  useEffect(() => {
    if (!classroomId || !practiceId) return;
    try {
      const raw = sessionStorage.getItem(RECENT_KEY(classroomId));
      const existing = raw ? (JSON.parse(raw) as string[]) : [];
      const next = [practiceId, ...existing.filter(id => id !== practiceId)].slice(0, 5);
      sessionStorage.setItem(RECENT_KEY(classroomId), JSON.stringify(next));
      setRecentIds(next);
    } catch {
      setRecentIds([practiceId]);
    }
    setProgressPage(0);
    setSubmissionsPage(0);
    setTcActionError(null);
  }, [classroomId, practiceId]);

  const libraryBackTo = useMemo(() => {
    const stateSearch = (location.state as { librarySearch?: string } | null)?.librarySearch;
    let saved = stateSearch ?? '';
    if (!saved) {
      try {
        saved = sessionStorage.getItem(LIBRARY_STATE_KEY(classroomId)) ?? '';
      } catch {
        saved = '';
      }
    }
    const base = `/teacher/classrooms/${encodeURIComponent(classroomId)}/practice`;
    return saved ? `${base}?${saved}` : base;
  }, [classroomId, location.state]);

  const classroomQuery = useQuery({
    queryKey: classroomKeys.detail(classroomId),
    queryFn: () => classroomApi.get(classroomId),
    enabled: Boolean(classroomId && isTeacherRole),
    retry: false,
  });

  const listQuery = useQuery({
    queryKey: teacherPracticeKeys.classList(classroomId, 0),
    queryFn: ({ signal }) => teacherPracticeApi.list(classroomId, 0, 50, signal),
    enabled: Boolean(classroomId && isTeacherRole),
    retry: false,
  });

  const lessonsQuery = useQuery({
    queryKey: lessonKeys.list(user?.id || '', classroomId, 0),
    queryFn: ({ signal }) => lessonApi.list(classroomId, 0, signal),
    enabled: Boolean(classroomId && user?.id && isTeacherRole),
    retry: false,
  });

  const detailQuery = useQuery({
    queryKey: teacherPracticeKeys.detail(classroomId, practiceId),
    queryFn: ({ signal }) => teacherPracticeApi.get(classroomId, practiceId, signal),
    enabled: Boolean(classroomId && practiceId && isTeacherRole),
    retry: false,
  });

  const testcasesQuery = useQuery({
    queryKey: teacherPracticeKeys.testcases(classroomId, practiceId),
    queryFn: ({ signal }) => teacherPracticeApi.listTestcases(classroomId, practiceId, signal),
    enabled: Boolean(classroomId && practiceId && isTeacherRole),
    retry: false,
  });

  const progressQuery = useQuery({
    queryKey: teacherPracticeKeys.progress(classroomId, practiceId, progressPage),
    queryFn: ({ signal }) =>
      teacherPracticeApi.progress(classroomId, practiceId, progressPage, 20, signal),
    enabled: Boolean(
      classroomId &&
        practiceId &&
        (activeTab === 'progress' || activeTab === 'submissions') &&
        isTeacherRole,
    ),
    retry: false,
  });

  const submissionsQuery = useQuery({
    queryKey: teacherPracticeKeys.submissions(
      classroomId,
      practiceId,
      selectedStudentId,
      submissionsPage,
    ),
    queryFn: ({ signal }) =>
      teacherPracticeApi.classSubmissions(
        classroomId,
        practiceId,
        { studentId: selectedStudentId, page: submissionsPage, size: 20 },
        signal,
      ),
    enabled: Boolean(classroomId && practiceId && isTeacherRole),
    retry: false,
  });

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: teacherPracticeKeys.all });
  };

  const statusMutation = useMutation({
    mutationFn: (status: Exclude<PracticeStatus, 'DRAFT'>) =>
      teacherPracticeApi.changeStatus(classroomId, practiceId, status),
    onSuccess: async () => {
      setConfirmAction(null);
      setModalError(null);
      await invalidateAll();
    },
    onError: error => setModalError(classifyTeacherPracticeError(error).message),
  });

  const deleteMutation = useMutation({
    mutationFn: () => teacherPracticeApi.deleteDraft(classroomId, practiceId),
    onSuccess: async () => {
      setConfirmAction(null);
      setModalError(null);
      await invalidateAll();
      runViewTransition(() => navigate(libraryBackTo, { replace: true }));
    },
    onError: error => setModalError(classifyTeacherPracticeError(error).message),
  });

  const addTcMutation = useMutation({
    mutationFn: ({ input, rejudge }: { input: TestcaseInput; rejudge: boolean }) =>
      teacherPracticeApi.addTestcase(classroomId, practiceId, input, rejudge),
    onSuccess: async () => {
      setTcActionError(null);
      await invalidateAll();
    },
    onError: error => setTcActionError(classifyTeacherPracticeError(error).message),
  });

  const updateTcMutation = useMutation({
    mutationFn: ({
      testcaseId,
      input,
      rejudge,
    }: {
      testcaseId: string;
      input: TestcaseInput;
      rejudge: boolean;
    }) => teacherPracticeApi.updateTestcase(classroomId, practiceId, testcaseId, input, rejudge),
    onSuccess: async () => {
      setTcActionError(null);
      await invalidateAll();
    },
    onError: error => setTcActionError(classifyTeacherPracticeError(error).message),
  });

  const deleteTcMutation = useMutation({
    mutationFn: ({ testcaseId, rejudge }: { testcaseId: string; rejudge: boolean }) =>
      teacherPracticeApi.deleteTestcase(classroomId, practiceId, testcaseId, rejudge),
    onSuccess: async () => {
      setTcActionError(null);
      await invalidateAll();
    },
    onError: error => setTcActionError(classifyTeacherPracticeError(error).message),
  });

  const switchTab = (nextTab: PracticeDetailTab) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === 'overview') next.delete('tab');
    else next.set('tab', nextTab);
    if (nextTab !== 'submissions') next.delete('sub');
    setSearchParams(next);
  };

  const openStudentSubmissions = (studentId: string | null) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'submissions');
    if (studentId) next.set('studentId', studentId);
    else next.delete('studentId');
    next.delete('sub');
    setSubmissionsPage(0);
    setSearchParams(next);
  };

  const setInspectedSubmission = (submissionId: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (submissionId) next.set('sub', submissionId);
    else next.delete('sub');
    setSearchParams(next, { replace: true });
  };

  const switchExercise = (targetId: string) => {
    const next = new URLSearchParams();
    if (activeTab !== 'overview') next.set('tab', activeTab);
    const qs = next.toString();
    runViewTransition(() =>
      navigate(
        `/teacher/classrooms/${encodeURIComponent(classroomId)}/practice/${encodeURIComponent(targetId)}${qs ? `?${qs}` : ''}`,
      ),
    );
  };

  if (!isTeacherRole) {
    return (
      <Navigate
        to={
          user?.role === 'STUDENT' && classroomId
            ? `/student/classrooms/${encodeURIComponent(classroomId)}/practice`
            : '/dashboard'
        }
        replace
      />
    );
  }

  const classroom = classroomQuery.data;
  const classroomArchived = classroom?.status === 'ARCHIVED';
  const isOwnerConflict =
    (classroomQuery.error && classifyTeacherPracticeError(classroomQuery.error).status === 403) ||
    (detailQuery.error && classifyTeacherPracticeError(detailQuery.error).status === 403) ||
    Boolean(classroom && user?.id && classroom.ownerId !== user.id);

  if (isOwnerConflict) {
    return (
      <ClassroomLayout role="TEACHER" persona={persona} breadcrumbChild="Practice Detail">
        <div className="ps-studio">
          <div role="alert" className="ps-restricted-box">
            <ShieldAlert size={20} aria-hidden="true" />
            <h2>Classroom ownership required</h2>
            <p>
              Only the owning Teacher of this classroom can create, edit, publish, or inspect practice problems.
            </p>
            <Link to="/teacher/classrooms" className="ps-btn-primary">
              Back to My Classrooms
            </Link>
          </div>
        </div>
      </ClassroomLayout>
    );
  }

  const detail = detailQuery.data;
  const testcases = testcasesQuery.data ?? [];
  const lessonTitle =
    detail?.lessonId
      ? lessonsQuery.data?.items.find(l => l.id === detail.lessonId)?.title ?? null
      : null;

  const hasExistingSubmissions =
    (submissionsQuery.data?.pagination.totalElements ?? 0) > 0 ||
    (detail?.testcaseVersion ?? 1) > 1;

  return (
    <ClassroomLayout
      role="TEACHER"
      persona={persona}
      breadcrumbChild={detail?.title || 'Practice Detail'}
    >
      <div className="ps-studio ps-detail-studio">
        {classroomArchived && (
          <div className="ps-notice-strip" role="status">
            This classroom is archived (read-only). Existing exercise definitions, completion records, and submissions are preserved.
          </div>
        )}

        {detailQuery.isPending ? (
          <div className="ps-skeleton-list" role="status">
            <div className="ps-skeleton-strip" />
            <div className="ps-skeleton-row" />
            <div className="ps-skeleton-block" />
            <span className="sr-only">Loading exercise details…</span>
          </div>
        ) : detailQuery.isError || !detail ? (
          <PracticeEmptyState
            role="alert"
            title={classifyTeacherPracticeError(detailQuery.error).heading}
            description={classifyTeacherPracticeError(detailQuery.error).message}
            action={
              <div className="ps-empty-btn-row">
                {classifyTeacherPracticeError(detailQuery.error).canRetry && (
                  <button
                    type="button"
                    className="ps-btn-secondary"
                    onClick={() => void detailQuery.refetch()}
                  >
                    Retry
                  </button>
                )}
                <Link to={libraryBackTo} className="ps-btn-primary">
                  Back to Practice Library
                </Link>
              </div>
            }
          />
        ) : (
          <>
            <PracticeDetailHeader
              classroomId={classroomId}
              libraryBackTo={libraryBackTo}
              detail={detail}
              allPractices={listQuery.data?.items ?? []}
              recentPracticeIds={recentIds}
              testcases={testcases}
              loadingTestcases={testcasesQuery.isPending}
              classroomArchived={classroomArchived}
              isBusy={statusMutation.isPending || deleteMutation.isPending}
              onSwitchPractice={switchExercise}
              onGoToTestcases={() => switchTab('testcases')}
              onRequestPublish={() => {
                setModalError(null);
                setConfirmAction('publish');
              }}
              onRequestArchive={() => {
                setModalError(null);
                setConfirmAction('archive');
              }}
              onRequestDelete={() => {
                setModalError(null);
                setConfirmAction('delete');
              }}
            />

            {detail.status === 'ARCHIVED' && (
              <div className="ps-notice-strip" role="status">
                This exercise is archived (read-only). Completion records and historical submissions remain accessible for review.
              </div>
            )}

            <PracticeTabs
              activeTab={activeTab}
              testcaseCount={testcasesQuery.isSuccess ? testcases.length : undefined}
              onChangeTab={switchTab}
            />

            <div className="ps-detail-tabpanel" role="tabpanel">
              {activeTab === 'overview' && (
                <ProblemStatement
                  detail={detail}
                  lessonTitle={lessonTitle}
                  testcases={testcases}
                />
              )}

              {activeTab === 'testcases' && (
                <TestcaseWorkspace
                  testcaseVersion={detail.testcaseVersion}
                  problemType={detail.problemType}
                  testcases={testcases}
                  hasExistingSubmissions={hasExistingSubmissions}
                  editable={isPracticeEditable(detail.status, classroomArchived)}
                  isBusy={
                    addTcMutation.isPending ||
                    updateTcMutation.isPending ||
                    deleteTcMutation.isPending
                  }
                  errorMessage={tcActionError}
                  onAdd={async (input, rejudge) => {
                    await addTcMutation.mutateAsync({ input, rejudge });
                  }}
                  onUpdate={async (testcaseId, input, rejudge) => {
                    await updateTcMutation.mutateAsync({ testcaseId, input, rejudge });
                  }}
                  onDelete={async (testcaseId, rejudge) => {
                    await deleteTcMutation.mutateAsync({ testcaseId, rejudge });
                  }}
                />
              )}

              {activeTab === 'progress' && (
                <StudentProgress
                  progressData={progressQuery.data}
                  isPending={progressQuery.isPending}
                  error={progressQuery.error}
                  onRetry={() => void progressQuery.refetch()}
                  progressPage={progressPage}
                  onProgressPageChange={setProgressPage}
                  loadedSubmissions={submissionsQuery.data}
                  onSelectStudentForSubmissions={studentId => openStudentSubmissions(studentId)}
                />
              )}

              {activeTab === 'submissions' && (
                <SubmissionTable
                  submissionsData={submissionsQuery.data}
                  isPending={submissionsQuery.isPending}
                  error={submissionsQuery.error}
                  onRetry={() => void submissionsQuery.refetch()}
                  submissionsPage={submissionsPage}
                  onSubmissionsPageChange={setSubmissionsPage}
                  rosterStudents={progressQuery.data?.items ?? []}
                  allowedLanguages={detail.allowedLanguages}
                  selectedStudentId={selectedStudentId}
                  onChangeStudentFilter={studentId => openStudentSubmissions(studentId)}
                  inspectedSubmissionId={inspectedSubmissionId}
                  onInspectSubmission={setInspectedSubmission}
                />
              )}
            </div>
          </>
        )}
      </div>

      <ConfirmationModal
        isOpen={confirmAction !== null}
        title={
          confirmAction === 'publish'
            ? 'Publish Exercise?'
            : confirmAction === 'archive'
              ? 'Archive Exercise?'
              : 'Delete Draft Exercise?'
        }
        description={
          confirmAction === 'publish'
            ? 'Enrolled students will be able to read the statement, run sample cases, and submit code for automatic judging.'
            : confirmAction === 'archive'
              ? 'Archived exercises become read-only and hidden from new student runs while preserving all completion records and submission history.'
              : 'Permanently delete this draft exercise and all its testcases. This action cannot be undone.'
        }
        confirmLabel={
          confirmAction === 'publish'
            ? 'Publish exercise'
            : confirmAction === 'archive'
              ? 'Archive exercise'
              : 'Delete draft'
        }
        variant={
          confirmAction === 'delete'
            ? 'danger'
            : confirmAction === 'archive'
              ? 'warning'
              : 'default'
        }
        isConfirming={statusMutation.isPending || deleteMutation.isPending}
        errorMessage={modalError}
        onCancel={() => {
          setConfirmAction(null);
          setModalError(null);
        }}
        onConfirm={async () => {
          if (confirmAction === 'publish') {
            await statusMutation.mutateAsync('PUBLISHED');
          } else if (confirmAction === 'archive') {
            await statusMutation.mutateAsync('ARCHIVED');
          } else if (confirmAction === 'delete') {
            await deleteMutation.mutateAsync();
          }
        }}
      />
    </ClassroomLayout>
  );
};

