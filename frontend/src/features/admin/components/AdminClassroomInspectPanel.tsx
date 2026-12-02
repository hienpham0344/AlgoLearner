import { useId, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { classroomError } from '@/features/classroom/api/classroomApi';
import {
  adminClassroomInspectApi as api,
  adminClassroomInspectKeys as keys,
  createAdminClassroomInspectDemo,
  type AdminAssignmentQuestionSummary,
  type AdminAssignmentSummary,
  type AdminClassroomInspectDemo,
  type AdminClassroomPracticeSummary,
  type AdminEvaluationRecord,
  type AdminSubmissionSummary,
  type RejudgeTarget,
} from '../api/adminClassroomInspectApi';
import { adminAuditKeys } from '../api/adminAuditApi';
import { formatUtcToVn } from '../utils/adminFormatters';
import { AdminSlideDrawer, AdminStatusPill } from './AdminEditorialPrimitives';
import './admin-classroom-inspect.css';

export interface AdminClassroomInspectPanelProps {
  mode: 'backend' | 'demo';
  classroomId: string;
  classroomStatus: 'ACTIVE' | 'ARCHIVED';
  classroomName?: string;
}

type Operation = { kind: 'rejudge' } | { kind: 'weights'; question: AdminAssignmentQuestionSummary };
type OperationInput = { kind: 'rejudge'; reason: string; target: RejudgeTarget }
  | { kind: 'weights'; reason: string; questionId: string; weights: number[] };

const practicePageSize = 20;
const secondaryButton = 'admin-btn admin-btn-secondary';
const weightFormat = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 12 });
const getCodeQuestions = (assignment: AdminAssignmentSummary) =>
  assignment.questions.filter(question => question.codeCaseWeights !== null || question.questionType === 'CODE');

function ResourceState({ resource, loading, error, retry }: {
  resource: string; loading: boolean; error: unknown; retry: () => void;
}) {
  if (error) return <div role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
    <p>Could not load {resource}. {classroomError(error)}</p>
    <button type="button" className="mt-2 underline" onClick={retry}>Retry</button>
  </div>;
  if (loading) return <div role="status" aria-busy="true" className="space-y-2">
    <span className="sr-only">Loading {resource}…</span>
    <div className="h-5 w-2/3 animate-pulse rounded bg-slate-200" />
    <div className="h-5 w-1/2 animate-pulse rounded bg-slate-200" />
  </div>;
  return <p className="text-sm text-slate-600">No {resource} found.</p>;
}

function Status({ value }: { value: string }) {
  const tone = ['ACTIVE', 'PUBLISHED', 'GRADED', 'COMPLETE', 'AVAILABLE'].includes(value) ? 'sage'
    : ['ARCHIVED', 'PENDING', 'SUBMITTED', 'REJUDGING', 'LATE'].includes(value) ? 'amber' : 'neutral';
  return <AdminStatusPill tone={tone}>{value.replace(/_/g, ' ')}</AdminStatusPill>;
}

function applyDemoOperation(data: AdminClassroomInspectDemo, assignmentId: string, input: OperationInput): AdminClassroomInspectDemo {
  if (input.kind === 'weights') return {
    ...data,
    assignments: data.assignments.map(assignment => assignment.assignmentId !== assignmentId ? assignment : {
      ...assignment,
      questions: assignment.questions.map(question => question.questionId !== input.questionId ? question : {
        ...question, codeCaseWeights: input.weights,
      }),
    }),
  };

  const evaluations = { ...data.evaluations };
  const submissions = (data.submissions[assignmentId] ?? []).map(submission => {
    const history = evaluations[submission.attemptId] ?? [];
    const id = `${submission.attemptId}-rejudge-${history.length + 1}`;
    evaluations[submission.attemptId] = [...history, {
      id, kind: 'REJUDGE', complete: false, reason: input.reason,
      autoScore: null, manualScore: null, overriddenScore: null, finalScore: null,
      parts: JSON.stringify({ target: input.target, state: 'Queued' }),
    }];
    return { ...submission, status: 'REJUDGING', currentEvaluationId: id, evaluationCount: history.length + 1 };
  });
  return { ...data, evaluations, submissions: { ...data.submissions, [assignmentId]: submissions } };
}

export function AdminClassroomInspectPanel(props: AdminClassroomInspectPanelProps) {
  return <InspectWorkspace key={`${props.mode}:${props.classroomId}`} {...props} />;
}

function InspectWorkspace({ mode, classroomId, classroomStatus, classroomName }: AdminClassroomInspectPanelProps) {
  const [section, setSection] = useState<'assignments' | 'practices'>('assignments');
  const [selection, setSelection] = useState('');
  const [practicePage, setPracticePage] = useState(0);
  const [viewedAttempt, setViewedAttempt] = useState<AdminSubmissionSummary>();
  const [operation, setOperation] = useState<Operation>();
  const [notice, setNotice] = useState('');
  const client = useQueryClient();
  const live = mode === 'backend';
  const archived = classroomStatus === 'ARCHIVED';
  const demoKey = [...keys.all, 'demo', classroomId] as const;
  const demo = useQuery({
    queryKey: demoKey,
    queryFn: () => createAdminClassroomInspectDemo(classroomId),
    initialData: live ? undefined : () => createAdminClassroomInspectDemo(classroomId),
    enabled: !live,
    staleTime: Infinity,
  });
  const assignmentsQuery = useQuery({
    queryKey: keys.assignments(classroomId),
    queryFn: ({ signal }) => api.assignments(classroomId, signal),
    enabled: live && section === 'assignments',
    retry: false,
  });
  const assignments = (live ? assignmentsQuery.data : demo.data?.assignments) ?? [];
  const assignment = assignments.find(item => item.assignmentId === selection) ?? assignments[0];
  const assignmentId = assignment?.assignmentId ?? '';
  const attemptId = viewedAttempt?.attemptId ?? '';
  const submissionsQuery = useQuery({
    queryKey: keys.submissions(classroomId, assignmentId),
    queryFn: ({ signal }) => api.submissions(classroomId, assignmentId, signal),
    enabled: live && section === 'assignments' && Boolean(assignmentId),
    retry: false,
  });
  const evaluationsQuery = useQuery({
    queryKey: keys.evaluations(classroomId, assignmentId, attemptId),
    queryFn: ({ signal }) => api.evaluations(classroomId, assignmentId, attemptId, signal),
    enabled: live && Boolean(assignmentId && attemptId),
    retry: false,
  });
  const practicesQuery = useQuery({
    queryKey: keys.practices(classroomId, practicePage, practicePageSize),
    queryFn: ({ signal }) => api.practices(classroomId, practicePage, practicePageSize, signal),
    enabled: live && section === 'practices',
    retry: false,
  });
  const submissions = (live ? submissionsQuery.data : demo.data?.submissions[assignmentId]) ?? [];
  const evaluations = (live ? evaluationsQuery.data : demo.data?.evaluations[attemptId]) ?? [];
  const practicesPage = practicesQuery.data?.data;
  const practices = (live ? practicesPage?.items : demo.data?.practices) ?? [];
  const mutation = useMutation({
    mutationFn: async ({ id, input }: { id: string; input: OperationInput }) => {
      if (archived) throw new Error('Unarchive this classroom to make changes.');
      if (!live) {
        client.setQueryData<AdminClassroomInspectDemo>(demoKey, current =>
          applyDemoOperation(current ?? createAdminClassroomInspectDemo(classroomId), id, input));
      } else if (input.kind === 'rejudge') {
        await api.rejudge(classroomId, id, { reason: input.reason, target: input.target });
      } else {
        const { questionId, weights, reason } = input;
        await api.updateCodeCaseWeights(classroomId, id, questionId, { weights, reason });
      }
    },
    onSuccess: (_, { id, input }) => {
      setOperation(undefined);
      setNotice(input.kind === 'rejudge' ? 'Assignment rejudge requested.' : 'Testcase weights updated.');
      if (!live) return;
      void client.invalidateQueries({ queryKey: keys.assignments(classroomId) });
      if (input.kind === 'rejudge') {
        void client.invalidateQueries({ queryKey: keys.submissions(classroomId, id) });
        void client.invalidateQueries({ queryKey: [...keys.all, 'evaluations', classroomId, id] });
      }
      void client.invalidateQueries({ queryKey: adminAuditKeys.all });
    },
  });

  function begin(next: Operation) {
    mutation.reset();
    setNotice('');
    setOperation(next);
  }

  const writePolicy = 'This classroom is archived. Unarchive it to run judge operations.';
  const policyId = useId();
  return (
    <section className="admin-card min-w-0 space-y-4" aria-label={classroomName ? `Inspect & Judge Ops for ${classroomName}` : 'Inspect & Judge Ops'}>
      <div className="admin-tabs" role="group" aria-label="Inspection sections">
        <button type="button" className={`admin-tab ${section === 'assignments' ? 'is-active' : ''}`}
          aria-pressed={section === 'assignments'} onClick={() => setSection('assignments')}>Assignments &amp; Judge Ops</button>
        <button type="button" className={`admin-tab ${section === 'practices' ? 'is-active' : ''}`}
          aria-pressed={section === 'practices'} onClick={() => setSection('practices')}>Classroom Practices (Read-Only)</button>
      </div>
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
      {section === 'assignments' ? <>
        <h2 className="admin-card-title">Classroom assignments</h2>
        {assignments.length > 0 ? <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(13rem,1fr)_minmax(0,3fr)]">
          <ul className="space-y-2" aria-label="Classroom assignments">
            {assignments.map(item => <li key={item.assignmentId}>
              <button type="button" aria-pressed={assignmentId === item.assignmentId} onClick={() => setSelection(item.assignmentId)}
                className="admin-inspect-assignment-card w-full rounded-lg border border-slate-200 p-3 text-left text-sm hover:bg-slate-50 aria-pressed:border-emerald-700 aria-pressed:bg-emerald-50">
                <span className="block font-bold">{item.title}</span>
                <span className="admin-inspect-assignment-meta mt-1 flex flex-wrap items-center gap-2 text-xs"><span>{item.type}</span><Status value={item.status} /></span>
                <span className="mt-2 block text-xs text-slate-700">Deadline {formatUtcToVn(item.deadline)}</span>
                <span className="block text-xs text-slate-700">{item.submittedAttemptCount} submitted · {item.gradedAttemptCount} graded · {getCodeQuestions(item).length} code questions</span>
              </button>
            </li>)}
          </ul>
          {assignment && <div className="min-w-0 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <h3 className="font-bold">{assignment.title}</h3>
              <button type="button" className="admin-btn admin-btn-primary" disabled={archived}
                title={archived ? writePolicy : undefined} aria-describedby={archived ? policyId : undefined}
                onClick={() => begin({ kind: 'rejudge' })}>Rejudge Assignment</button>
            </div>
            {archived && <p id={policyId} className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{writePolicy}</p>}
            <TestcaseWeights assignment={assignment} archived={archived} policyId={policyId}
              onEdit={question => begin({ kind: 'weights', question })} />
            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold">Official submissions</h3>
                {live && submissionsQuery.data && <button type="button" className={secondaryButton}
                  disabled={submissionsQuery.isFetching} onClick={() => void submissionsQuery.refetch()}>Refresh submissions</button>}
              </div>
              {submissions.length ? <SubmissionsTable submissions={submissions} onView={setViewedAttempt} /> :
                <ResourceState resource="submissions" loading={live && submissionsQuery.isPending} error={submissionsQuery.error}
                  retry={() => void submissionsQuery.refetch()} />}
            </section>
          </div>}
        </div> : <ResourceState resource="assignments" loading={live && assignmentsQuery.isPending} error={assignmentsQuery.error}
          retry={() => void assignmentsQuery.refetch()} />}
      </> : <>
        <h2 className="admin-card-title">Classroom practices</h2>
        <p className="text-sm text-slate-700"><strong>Read-only.</strong> Admins inspect practices. Teachers author them.</p>
        {practices.length ? <PracticesTable practices={practices} /> :
          <ResourceState resource="practices" loading={live && practicesQuery.isPending} error={practicesQuery.error}
            retry={() => void practicesQuery.refetch()} />}
        {(practicePage > 0 || (practicesPage?.pagination.totalPages ?? 0) > 1) &&
          <nav aria-label="Practice pages" className="flex flex-wrap items-center gap-3 text-sm">
            <button type="button" className={secondaryButton} disabled={practicePage === 0}
              onClick={() => setPracticePage(page => page - 1)}>Previous</button>
            <span>Page {practicePage + 1}</span>
            <button type="button" className={secondaryButton} disabled={!practicesPage || practicesPage.pagination.isLast}
              onClick={() => setPracticePage(page => page + 1)}>Next</button>
          </nav>}
      </>}
      {operation && assignment && <JudgeOperationDrawer operation={operation} assignment={assignment} archived={archived}
        pending={mutation.isPending} error={mutation.error} onClose={() => setOperation(undefined)}
        onSubmit={input => mutation.mutate({ id: assignmentId, input })} />}
      {viewedAttempt && <AdminSlideDrawer open onClose={() => setViewedAttempt(undefined)} title="Evaluation History"
        subtitle={`${viewedAttempt.studentFullName || viewedAttempt.studentEmail} · Attempt #${viewedAttempt.attemptNumber}`}>
        {evaluations.length ? <ol className="space-y-3">
          {evaluations.map(record => <EvaluationCard key={record.id} record={record} />)}
        </ol> : <ResourceState resource="evaluation records" loading={live && evaluationsQuery.isPending}
          error={evaluationsQuery.error} retry={() => void evaluationsQuery.refetch()} />}
      </AdminSlideDrawer>}
    </section>
  );
}

function TestcaseWeights({ assignment, archived, policyId, onEdit }: {
  assignment: AdminAssignmentSummary; archived: boolean; policyId: string; onEdit: (question: AdminAssignmentQuestionSummary) => void;
}) {
  const questions = getCodeQuestions(assignment);
  return <section className="space-y-2">
    <h3 className="font-bold">Testcase Weights</h3>
    {questions.length === 0 ? <p className="text-sm text-slate-600">This assignment has no code questions.</p> : <>
      <p className="text-sm text-slate-700">Updates working question weights. The teacher must publish a new revision for future attempts.</p>
      <ul className="space-y-2">
        {questions.map(question => {
          const weights = question.codeCaseWeights ?? [];
          const hasTestcases = (question.codeTestcaseCount ?? weights.length) > 0;
          const blocked = !question.canEditCodeCaseWeights || !hasTestcases;
          return <li key={question.questionId} className="space-y-2 rounded-lg border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm">{question.title}</strong>
              <button type="button" className={secondaryButton} aria-label={`Edit Weights for ${question.title}`}
                disabled={archived || blocked} aria-describedby={archived ? policyId : undefined}
                title={blocked ? 'Testcase weights are unavailable for this question.' : undefined}
                onClick={() => onEdit(question)}>Edit Weights</button>
            </div>
            {weights.length ? <dl className="flex flex-wrap gap-2 text-xs">
              {weights.map((weight, index) => <div key={index} className="flex gap-1.5 rounded bg-slate-100 px-2 py-1">
                <dt>TC #{index + 1}</dt><dd className="font-semibold tabular-nums">{weight}</dd>
              </div>)}
              <div className="flex gap-1.5 rounded bg-slate-100 px-2 py-1"><dt>Total</dt>
                <dd className="font-semibold tabular-nums">{weightFormat.format(weights.reduce((total, value) => total + value, 0))}</dd>
              </div>
            </dl> : <p className="text-sm text-slate-600">No explicit testcase weights.</p>}
            {blocked && <p className="text-xs text-slate-700">Testcase weights are unavailable for this question.</p>}
          </li>;
        })}
      </ul>
    </>}
  </section>;
}

function SubmissionsTable({ submissions, onView }: {
  submissions: AdminSubmissionSummary[]; onView: (submission: AdminSubmissionSummary) => void;
}) {
  return <div className="admin-table-wrap" role="region" aria-label="Official submissions table" tabIndex={0}>
    <table className="admin-table">
      <thead><tr>{['Student', 'Attempt #', 'Status', 'Score / Max', 'Submitted At (UTC+7)', 'Graded At (UTC+7)', 'Late',
        'Snapshot / Grade source', 'Evaluations', 'Actions'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{submissions.map(row => <tr key={row.attemptId}>
        <th scope="row" className="font-semibold"><span className="block">{row.studentFullName || '—'}</span>
          <span className="block font-normal text-slate-700">{row.studentEmail}</span></th>
        <td>{row.attemptNumber}</td><td><Status value={row.status} /></td>
        <td className="whitespace-nowrap">{row.score ?? '—'} / {row.maxScore ?? '—'}</td>
        <td className="whitespace-nowrap">{formatUtcToVn(row.submittedAt)}</td>
        <td className="whitespace-nowrap">{formatUtcToVn(row.gradedAt)}</td>
        <td>{row.late ? <Status value="LATE" /> : '—'}</td>
        <td>{row.snapshotProvenance}<span className="block text-xs text-slate-700">{row.gradeSource ?? '—'}</span></td>
        <td>{row.evaluationCount}</td>
        <td><button type="button" className={secondaryButton}
          aria-label={`View Evaluations for ${row.studentFullName || row.studentEmail}, attempt ${row.attemptNumber}`}
          onClick={() => onView(row)}>View Evaluations</button></td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function PracticesTable({ practices }: { practices: AdminClassroomPracticeSummary[] }) {
  return <div className="admin-table-wrap" role="region" aria-label="Classroom practices table" tabIndex={0}>
    <table className="admin-table">
      <thead><tr>{['Title', 'Problem type', 'Status & availability', 'Allowed languages', 'Limits', 'Updated At (UTC+7)']
        .map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{practices.map(practice => <tr key={practice.id}>
        <th scope="row" className="font-semibold">{practice.title}</th>
        <td>{practice.problemType}</td>
        <td><div className="flex flex-wrap gap-1"><Status value={practice.status} /><Status value={practice.available ? 'AVAILABLE' : 'UNAVAILABLE'} /></div></td>
        <td><div className="flex flex-wrap gap-1">{practice.allowedLanguages.map(language =>
          <AdminStatusPill key={language} tone="neutral" mono>{language}</AdminStatusPill>)}</div></td>
        <td className="whitespace-nowrap">{practice.timeLimitMs} ms / {practice.memoryLimitMb} MB</td>
        <td className="whitespace-nowrap">{formatUtcToVn(practice.updatedAt)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function formatParts(parts: string) {
  try {
    const parsed: unknown = JSON.parse(parts);
    return typeof parsed === 'string' ? parsed : JSON.stringify(parsed, null, 2);
  } catch {
    return parts;
  }
}

function EvaluationCard({ record }: { record: AdminEvaluationRecord }) {
  const scores = [
    ['Auto score', record.autoScore], ['Manual score', record.manualScore],
    ['Overridden score', record.overriddenScore], ['Final score', record.finalScore],
  ] as const;
  return <li className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-bold">{record.kind.replace(/_/g, ' ')}</h3>
      <Status value={record.complete ? 'COMPLETE' : 'PENDING'} />
    </div>
    <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
      {scores.map(([label, score]) => <div key={label}><dt className="text-slate-700">{label}</dt><dd className="font-semibold">{score ?? '—'}</dd></div>)}
    </dl>
    {record.reason && <p className="break-words text-sm"><strong>Reason</strong> {record.reason}</p>}
    {record.parts && <details open>
      <summary className="cursor-pointer text-sm font-semibold">Evaluation parts</summary>
      <pre className="mt-2 whitespace-pre-wrap break-words rounded bg-slate-100 p-2 text-xs">{formatParts(record.parts)}</pre>
    </details>}
  </li>;
}

function JudgeOperationDrawer({ operation, assignment, archived, pending, error, onClose, onSubmit }: {
  operation: Operation; assignment: AdminAssignmentSummary; archived: boolean; pending: boolean; error: unknown;
  onClose: () => void; onSubmit: (input: OperationInput) => void;
}) {
  const question = operation.kind === 'weights' ? operation.question : undefined;
  const [reason, setReason] = useState('');
  const [target, setTarget] = useState<RejudgeTarget>('ORIGINAL');
  const [values, setValues] = useState(() => Array.from({
    length: question?.codeTestcaseCount ?? question?.codeCaseWeights?.length ?? 0,
  }, (_, index) => String(question?.codeCaseWeights?.[index] ?? '')));
  const formId = useId();
  const reasonId = useId();
  const trimmed = reason.trim();
  const weights = values.map(Number);
  const weightSum = weights.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);
  const validWeights = !question || (values.length > 0 && values.every((value, index) =>
    value.trim() !== '' && Number.isFinite(weights[index]) && weights[index] >= 0) && weightSum > 0);
  const disabled = archived || pending || !trimmed || trimmed.length > 500 || !validWeights;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    onSubmit(question
      ? { kind: 'weights', questionId: question.questionId, reason: trimmed, weights }
      : { kind: 'rejudge', reason: trimmed, target });
  }

  return <AdminSlideDrawer open onClose={() => { if (!pending) onClose(); }}
    title={question ? 'Testcase Weights Editor' : 'Rejudge Assignment'} subtitle={question?.title ?? assignment.title}
    footer={<button className={`admin-btn ${question ? 'admin-btn-primary' : 'admin-btn-amber'}`} type="submit"
      form={formId} disabled={disabled}>{pending ? 'Submitting…' : question ? 'Save weights' : 'Confirm rejudge'}</button>}>
    <form id={formId} onSubmit={submit} className="space-y-4">
      {question ? <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Per-testcase weights</legend>
        <p className="text-sm text-slate-700">Use finite numbers greater than or equal to zero with a positive total sum.</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {values.map((value, index) => <label key={index} className="block text-sm font-semibold">TC #{index + 1}
            <input type="number" required min={0} step="any" className="admin-input mt-1 w-full"
              value={value} onChange={event => setValues(previous => previous.map((entry, i) => i === index ? event.target.value : entry))} />
          </label>)}
        </div>
      </fieldset> : <label className="block text-sm font-semibold">Rejudge target
        <select className="admin-select mt-1 w-full" value={target}
          onChange={event => setTarget(event.target.value === 'LATEST_PUBLISHED' ? 'LATEST_PUBLISHED' : 'ORIGINAL')}>
          <option value="ORIGINAL">Original submitted snapshot</option>
          <option value="LATEST_PUBLISHED">Latest published revision</option>
        </select>
      </label>}
      <label className="block text-sm font-semibold">Reason
        <textarea required maxLength={500} rows={4} value={reason} onChange={event => setReason(event.target.value)}
          className="admin-input mt-1 w-full" aria-describedby={reasonId} data-admin-initial-focus />
      </label>
      <p id={reasonId} className="text-xs text-slate-700">Required · {reason.length}/500 characters</p>
      <p className="rounded bg-amber-50 p-3 text-sm text-amber-900">Recorded in Audit Log under your Admin account.</p>
      {archived && <p role="status" className="text-sm text-amber-900">This classroom is archived. Unarchive it to make changes.</p>}
      {Boolean(error) && <p role="alert" className="text-sm text-rose-800">{classroomError(error)}</p>}
    </form>
  </AdminSlideDrawer>;
}
