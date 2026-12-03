import { useId, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Terminal } from 'lucide-react';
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

function CountPill({ count, label }: { count: number; label: string }) {
  return <AdminStatusPill tone="neutral" mono>{count} {label}{count === 1 ? '' : 's'}</AdminStatusPill>;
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
    <section className="admin-inspect" aria-label={classroomName ? `Inspect & Judge Ops for ${classroomName}` : 'Inspect & Judge Ops'}>
      <header className="admin-inspect-header-strip">
        <div className="admin-inspect-intro">
          <span className="admin-inspect-icon"><Terminal size={18} aria-hidden="true" /></span>
          <div>
            <h2 className="admin-card-title">Judge Operations &amp; Inspection</h2>
            <p className="admin-inspect-helper">Rejudge official submissions, audit evaluation history, and adjust working testcase weights.</p>
          </div>
        </div>
        <div className="admin-inspect-switcher" role="group" aria-label="Inspection sections">
          <button type="button" className="admin-btn" aria-pressed={section === 'assignments'}
            onClick={() => setSection('assignments')}>Assignments &amp; Judge Ops</button>
          <button type="button" className="admin-btn" aria-pressed={section === 'practices'}
            onClick={() => setSection('practices')}>Classroom Practices (Read-Only)</button>
        </div>
      </header>
      {notice && <p role="status" className="admin-inspect-notice">{notice}</p>}
      {section === 'assignments' ? <>
        <section className="admin-card">
          <header className="admin-card-header admin-inspect-card-header">
            <h3 className="admin-card-title">Classroom assignments</h3>
            {(!live || assignmentsQuery.data) && <CountPill count={assignments.length} label="assignment" />}
          </header>
          {assignments.length > 0 ? <ul className="admin-inspect-assignment-grid" aria-label="Classroom assignments">
            {assignments.map(item => <li key={item.assignmentId}>
              <button type="button" className="admin-inspect-assignment-card" aria-pressed={assignmentId === item.assignmentId}
                onClick={() => setSelection(item.assignmentId)}>
                <span className="admin-inspect-assignment-heading">
                  <strong>{item.title}</strong><Status value={item.status} />
                </span>
                <span className="admin-inspect-assignment-meta">
                  <AdminStatusPill tone="neutral" mono>{item.type}</AdminStatusPill>
                  {item.deadline ? `Due ${formatUtcToVn(item.deadline)}` : 'No deadline'}
                </span>
                <span className="admin-inspect-assignment-stats">
                  {item.submittedAttemptCount} submitted · {item.gradedAttemptCount} graded · {getCodeQuestions(item).length} <abbr title="code questions">code Q</abbr>
                </span>
              </button>
            </li>)}
          </ul> : <ResourceState resource="assignments" loading={live && assignmentsQuery.isPending} error={assignmentsQuery.error}
            retry={() => void assignmentsQuery.refetch()} />}
        </section>
        {assignment && <>
          <section className="admin-card">
            <header className="admin-inspect-selected-header">
              <div>
                <h3 className="admin-inspect-title">{assignment.title}</h3>
                <div className="admin-inspect-assignment-meta">
                  <AdminStatusPill tone="neutral" mono>{assignment.type}</AdminStatusPill>
                  <Status value={assignment.status} />
                  <span>{assignment.deadline ? `Deadline ${formatUtcToVn(assignment.deadline)}` : 'No deadline'}</span>
                  <span>{assignment.submittedAttemptCount} submitted · {assignment.gradedAttemptCount} graded</span>
                </div>
              </div>
              <div className="admin-inspect-actions">
                {live && submissionsQuery.data && <button type="button" className={secondaryButton}
                  disabled={submissionsQuery.isFetching} onClick={() => void submissionsQuery.refetch()}>Refresh submissions</button>}
                <button type="button" className="admin-btn admin-btn-primary" disabled={archived}
                  title={archived ? writePolicy : undefined} aria-describedby={archived ? policyId : undefined}
                  onClick={() => begin({ kind: 'rejudge' })}>Rejudge Assignment</button>
              </div>
            </header>
            {archived && <p id={policyId} className="admin-inspect-notice admin-inspect-notice--archived">{writePolicy}</p>}
            <div className="admin-card-header admin-inspect-card-header">
              <h4 className="admin-card-title">Official submissions</h4>
              {(!live || submissionsQuery.data) && <CountPill count={submissions.length} label="submission" />}
            </div>
            {submissions.length ? <SubmissionsTable submissions={submissions} onView={setViewedAttempt} /> :
              <ResourceState resource="submissions" loading={live && submissionsQuery.isPending} error={submissionsQuery.error}
                retry={() => void submissionsQuery.refetch()} />}
          </section>
          <TestcaseWeights assignment={assignment} archived={archived} policyId={policyId}
            onEdit={question => begin({ kind: 'weights', question })} />
        </>}
      </> : <section className="admin-card">
        <header className="admin-card-header admin-inspect-card-header">
          <div>
            <h3 className="admin-card-title">Classroom practices</h3>
            <p className="admin-inspect-helper"><AdminStatusPill tone="neutral">Read-only</AdminStatusPill> Admins inspect practices. Teachers author them.</p>
          </div>
          {(!live || practicesPage) && <CountPill count={practicesPage?.pagination.totalElements ?? practices.length} label="practice" />}
        </header>
        {practices.length ? <PracticesTable practices={practices} /> :
          <ResourceState resource="practices" loading={live && practicesQuery.isPending} error={practicesQuery.error}
            retry={() => void practicesQuery.refetch()} />}
        {(practicePage > 0 || (practicesPage?.pagination.totalPages ?? 0) > 1) &&
          <nav aria-label="Practice pages" className="admin-inspect-pagination">
            <button type="button" className={secondaryButton} disabled={practicePage === 0}
              onClick={() => setPracticePage(page => page - 1)}>Previous</button>
            <span>Page {practicePage + 1}</span>
            <button type="button" className={secondaryButton} disabled={!practicesPage || practicesPage.pagination.isLast}
              onClick={() => setPracticePage(page => page + 1)}>Next</button>
          </nav>}
      </section>}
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
  return <section className="admin-card">
    <header className="admin-card-header admin-inspect-card-header">
      <div>
        <h3 className="admin-card-title">Testcase Weights</h3>
        <p className="admin-inspect-helper">Updates working question weights. The teacher must publish a new revision for future attempts.</p>
      </div>
      <CountPill count={questions.length} label="code question" />
    </header>
    {questions.length === 0 ? <p className="admin-inspect-muted">This assignment has no code questions.</p> :
      <ul className="admin-inspect-weight-list">
        {questions.map(question => {
          const weights = question.codeCaseWeights ?? [];
          const hasTestcases = (question.codeTestcaseCount ?? weights.length) > 0;
          const blocked = !question.canEditCodeCaseWeights || !hasTestcases;
          return <li key={question.questionId} className="admin-inspect-weight-row">
            <div>
              <strong>{question.title}</strong>
              {weights.length ? <dl className="admin-inspect-weight-chips">
                {weights.map((weight, index) => <div key={index}>
                  <dt>TC #{index + 1}</dt><dd>{weight}</dd>
                </div>)}
                <div className="admin-inspect-weight-total"><dt>Total</dt>
                  <dd>{weightFormat.format(weights.reduce((total, value) => total + value, 0))}</dd>
                </div>
              </dl> : <p className="admin-inspect-helper">No explicit testcase weights.</p>}
              {blocked && <p className="admin-inspect-helper">Testcase weights are unavailable for this question.</p>}
            </div>
            <button type="button" className={secondaryButton} aria-label={`Edit Weights for ${question.title}`}
              disabled={archived || blocked} aria-describedby={archived ? policyId : undefined}
              title={blocked ? 'Testcase weights are unavailable for this question.' : undefined}
              onClick={() => onEdit(question)}>Edit Weights</button>
          </li>;
        })}
      </ul>}
  </section>;
}

function SubmissionsTable({ submissions, onView }: {
  submissions: AdminSubmissionSummary[]; onView: (submission: AdminSubmissionSummary) => void;
}) {
  return <div className="admin-table-wrap admin-inspect-submissions-scroll" role="region" aria-label="Official submissions table" tabIndex={0}>
    <table className="admin-table admin-inspect-submissions">
      <thead><tr>
        <th scope="col">Student</th>
        <th scope="col">Status</th>
        <th scope="col">Score</th>
        <th scope="col">Submitted (UTC+7)</th>
        <th scope="col">Snapshot</th>
        <th scope="col" className="admin-table-number">Runs</th>
        <th scope="col" className="admin-table-number">Action</th>
      </tr></thead>
      <tbody>{submissions.map(row => <tr key={row.attemptId}>
        <th scope="row" className="font-semibold">{row.studentFullName || '—'}
          <span className="admin-inspect-table-secondary">{row.studentEmail}</span></th>
        <td>
          <span className="admin-inspect-attempt admin-inspect-mono">#{row.attemptNumber}</span>
          <div className="admin-inspect-pills"><Status value={row.status} />{row.late && <Status value="LATE" />}</div>
        </td>
        <td><strong>{row.score ?? '—'} / {row.maxScore ?? '—'}</strong>
          <span className="admin-inspect-table-secondary admin-inspect-mono">{row.gradeSource ?? '—'}</span></td>
        <td className="admin-inspect-mono">{formatUtcToVn(row.submittedAt)}
          {row.gradedAt !== null && <span className="admin-inspect-table-secondary">Graded {formatUtcToVn(row.gradedAt)}</span>}</td>
        <td className="admin-inspect-mono">{row.snapshotProvenance}</td>
        <td className="admin-table-number">{row.evaluationCount}</td>
        <td className="admin-table-number"><button type="button" className={secondaryButton}
          aria-label={`View Evaluations for ${row.studentFullName || row.studentEmail}, attempt ${row.attemptNumber}`}
          onClick={() => onView(row)}>View Evaluations</button></td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function PracticesTable({ practices }: { practices: AdminClassroomPracticeSummary[] }) {
  return <div className="admin-table-wrap" role="region" aria-label="Classroom practices table" tabIndex={0}>
    <table className="admin-table admin-inspect-practices">
      <thead><tr>{['Title', 'Problem type', 'Status & availability', 'Allowed languages', 'Limits', 'Updated At (UTC+7)']
        .map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{practices.map(practice => <tr key={practice.id}>
        <th scope="row" className="font-semibold">{practice.title}</th>
        <td>{practice.problemType}</td>
        <td><div className="admin-inspect-pills"><Status value={practice.status} /><Status value={practice.available ? 'AVAILABLE' : 'UNAVAILABLE'} /></div></td>
        <td><div className="admin-inspect-pills">{practice.allowedLanguages.map(language =>
          <AdminStatusPill key={language} tone="neutral" mono>{language}</AdminStatusPill>)}</div></td>
        <td>{practice.timeLimitMs} ms / {practice.memoryLimitMb} MB</td>
        <td className="admin-inspect-mono">{formatUtcToVn(practice.updatedAt)}</td>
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
