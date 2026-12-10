import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useIsFetching } from '@tanstack/react-query';
import { BookOpen, ClipboardCheck, FileText, Plus, Search } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useElasticInk, useTabSlideDirection } from '@/hooks/useElasticInk';
import { useIsDemoMode } from '@/components/BackendStatusBanner';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { Button } from '@/components/ui/Button';
import { ElasticProgressBar } from '@/components/ui/ElasticProgressBar';
import { Select } from '@/components/ui/Select';
import { classroomError } from '../../api/classroomApi';
import { demoTeacherAssessments } from '../../teacher/teacherAssessmentDemo';
import { AssessmentSummaryStrip } from '../../teacher/components/AssessmentSummaryStrip';
import { QuizStatusAction } from '../../quizzes/components/teacher/QuizStatusAction';
import { AssignmentPendingValue } from '../components/shared/AssignmentPendingValue';
import { AssignmentStatusAction } from '../components/teacher/AssignmentStatusAction';
import { AssessmentClassroomPicker } from '../components/teacher/AssessmentClassroomPicker';
import { HubAssignmentForm } from '../components/teacher/HubAssignmentForm';
import { useTeacherAssessmentHub, type AssessmentKind, type AssessmentHubRow } from '../hooks/useTeacherAssessmentHub';
import type { AssignmentStatus } from '../types';
import { formatVietnamDateTime } from '../utils/timeUtils';
import '../../styles/classroom.css';

const PAGE_SIZE = 20;
const ASSESSMENT_KINDS: readonly AssessmentKind[] = ['assignments', 'quizzes'];

export const TeacherAssignmentsHubPage: React.FC = () => {
  const { user } = useAuth();
  const isDemo = useIsDemoMode();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const latestParams = useRef(params);
  useEffect(() => { latestParams.current = params; }, [params]);
  const kind: AssessmentKind = params.get('type') === 'quizzes' ? 'quizzes' : 'assignments';
  const classroomId = params.get('classroom') ?? '';
  const search = params.get('q') ?? '';
  const sort = params.get('sort') === 'title' ? 'title' : 'deadline';
  const statuses: ('ALL' | AssignmentStatus)[] = kind === 'assignments'
    ? ['ALL', 'DRAFT', 'SCHEDULED', 'PUBLISHED', 'CLOSED']
    : ['ALL', 'DRAFT', 'PUBLISHED', 'CLOSED'];
  const requestedStatus = params.get('status') ?? 'ALL';
  const status = statuses.find(value => value === requestedStatus) ?? 'ALL';
  const page = Math.max(0, Math.floor(Number(params.get('page')) || 0));
  const noun = kind === 'assignments' ? 'assignment' : 'quiz';
  const plural = kind === 'assignments' ? 'Assignments' : 'Quizzes';
  const createLabel = kind === 'assignments' ? 'Create Assignment' : 'Create Quiz';
  const [pickerOpen, setPickerOpen] = useState(false);
  const [createClassroomId, setCreateClassroomId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const closePicker = useCallback(() => setPickerOpen(false), []);
  const hub = useTeacherAssessmentHub(user?.id ?? '', kind, classroomId, user?.role === 'TEACHER' && !isDemo, sort);
  const demo = isDemo ? demoTeacherAssessments() : undefined;
  const classrooms = demo?.classrooms ?? hub.classrooms;
  const rows = demo
    ? demo[kind].filter(row => !classroomId || row.classroom.id === classroomId).sort((a, b) =>
        (sort === 'deadline' ? (a.assessment.deadline ?? '').localeCompare(b.assessment.deadline ?? '') : 0) ||
        a.assessment.title.localeCompare(b.assessment.title))
    : hub.rows;
  const hasErrors = !isDemo && (hub.classroomsQuery.isError || hub.failedClassrooms.length > 0);
  const showCounts = !hub.isPending && !hasErrors;
  const hubFetchingCount = useIsFetching({
    predicate: (query) => {
      const root = query.queryKey[0];
      if (root === 'classrooms' && query.queryKey[1] === 'assessment-hub') return true;
      if (kind === 'assignments' && root === 'assignments' && query.queryKey[1] === 'list') return true;
      if (kind === 'quizzes' && root === 'quizzes' && query.queryKey[1] === 'list') return true;
      return false;
    },
  });
  const isHubLoading = !isDemo && (hub.isPending || hub.classroomsQuery.isFetching || hubFetchingCount > 0);
  const kindInk = useElasticInk<HTMLElement>({
    activeKey: kind,
    layoutKey: `${kind}:${showCounts ? rows.length : 'pending'}`,
  });
  const kindDirection = useTabSlideDirection(kind, ASSESSMENT_KINDS);

  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'TEACHER') return <Navigate to="/dashboard" replace />;

  const activeClassrooms = classrooms.filter(classroom => classroom.status === 'ACTIVE');
  const createDisabled = isDemo || hub.classroomsQuery.isPending || hub.classroomsQuery.isError || !activeClassrooms.length;
  const unavailableClassroom = Boolean(classroomId && !hub.isPending && !hasErrors && !classrooms.some(classroom => classroom.id === classroomId));
  const filtered = rows.filter(({ assessment }) =>
    (status === 'ALL' || assessment.status === status) && assessment.title.toLowerCase().includes(search.trim().toLowerCase())
  );
  const pageCount = Math.ceil(filtered.length / PAGE_SIZE);
  const currentPage = Math.min(page, Math.max(0, pageCount - 1));
  const visibleRows = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

  function updateFilter(key: string, value: string) {
    // Router search updates do not queue like setState. Merge rapid filter
    // changes with the latest requested URL rather than an older render.
    const next = new URLSearchParams(latestParams.current);
    if (value && value !== 'ALL' && !(key === 'sort' && value === 'deadline')) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    latestParams.current = next;
    setParams(next, { replace: key === 'q' });
    setActionError(null);
  }

  function tabUrl(value: AssessmentKind) {
    const next = new URLSearchParams();
    next.set('type', value);
    if (classroomId) next.set('classroom', classroomId);
    if (sort === 'title') next.set('sort', sort);
    return `/teacher/assessments?${next}`;
  }

  function continueCreation(id: string) {
    setPickerOpen(false);
    if (kind === 'quizzes') navigate(`/teacher/classrooms/${encodeURIComponent(id)}/quizzes/new`);
    else setCreateClassroomId(id);
  }

  function renderRow(row: AssessmentHubRow) {
    const { classroom, assessment } = row;
    const classUrl = `/teacher/classrooms/${encodeURIComponent(classroom.id)}`;
    const resourceUrl = `${classUrl}/${row.kind}/${encodeURIComponent(assessment.id)}`;
    const durationLabel = row.kind === 'assignments'
      ? (row.assessment.durationMinutes != null && row.assessment.durationMinutes > 0 ? `${row.assessment.durationMinutes} min` : null)
      : row.assessment.timeLimitSeconds != null && row.assessment.timeLimitSeconds > 0
        ? (row.assessment.timeLimitSeconds % 60 === 0
          ? `${row.assessment.timeLimitSeconds / 60} min`
          : row.assessment.timeLimitSeconds >= 60
            ? `${Math.floor(row.assessment.timeLimitSeconds / 60)}m ${row.assessment.timeLimitSeconds % 60}s`
            : `${row.assessment.timeLimitSeconds}s`)
        : null;
    const reviewLabel = row.kind === 'assignments' ? 'Submissions' : 'Results';
    const actionClassName = 'inline-flex h-8 items-center justify-center rounded-xl border border-slate-300 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100';
    return <tr key={`${classroom.id}/${assessment.id}`} className="border-t border-slate-100 align-middle transition-colors hover:bg-slate-50/80">
      <td className="min-w-44 px-4 py-4">
        {isDemo ? <strong className="text-sm text-slate-900">{assessment.title}</strong> :
          <Link to={resourceUrl} className="text-sm font-bold text-slate-900 hover:text-slate-700 hover:underline">{assessment.title}</Link>}
        <p className="mt-1 text-xs text-slate-600">
          {(row.kind === 'assignments' ? row.assessment.type : row.assessment.kind) === 'GRADED' ? 'Graded' : 'Ungraded'} {noun}
          {durationLabel && ` · ${durationLabel}`}
          {` · ${assessment.maxAttempts === 0 ? 'Unlimited attempts' : `${assessment.maxAttempts} ${assessment.maxAttempts === 1 ? 'attempt' : 'attempts'}`}`}
        </p>
      </td>
      <td className="px-4 py-4">
        <Link to={classUrl} className="inline-block rounded-md bg-slate-100/80 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200/70 hover:text-slate-900">{classroom.name}</Link>
        {classroom.status === 'ARCHIVED' && <span className="mt-1 block text-xs text-slate-600">Archived classroom</span>}
      </td>
      <td className="px-4 py-4">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              row.assessment.status === 'PUBLISHED'
                ? 'bg-emerald-500'
                : row.assessment.status === 'CLOSED'
                  ? 'bg-slate-400'
                  : 'bg-amber-500'
            }`}
            aria-hidden="true"
          />
          {row.assessment.status === 'PUBLISHED' ? 'Published' : row.assessment.status === 'CLOSED' ? 'Closed' : 'Draft'}
        </span>
      </td>
      <td className="px-4 py-4 text-xs text-slate-600">{assessment.deadline ? <time dateTime={assessment.deadline}>{formatVietnamDateTime(assessment.deadline)}</time> : 'No deadline'}</td>
      <td className="px-4 py-4">
        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
          {isDemo ? <Link to={classUrl} aria-label={`Open classroom for ${assessment.title}`} className={actionClassName}>Open classroom</Link> : <>
          <Link to={resourceUrl} aria-label={`Manage ${noun} ${assessment.title}`}
            className={actionClassName}>Manage</Link>
          <Link to={`${resourceUrl}/${row.kind === 'assignments' ? 'submissions' : 'results'}`}
            aria-label={`${reviewLabel} for ${noun} ${assessment.title}`} className={actionClassName}>{reviewLabel}</Link>
          {classroom.status === 'ACTIVE' && (row.kind === 'assignments'
            ? <AssignmentStatusAction classId={classroom.id} assignment={row.assessment} onError={setActionError} />
            : <QuizStatusAction classroomId={classroom.id} quiz={row.assessment} onError={setActionError} />)}
          </>}
        </div>
      </td>
    </tr>;
  }

  return <WorkspaceLayout role="TEACHER" mainClassName="classroom-workspace classroom-content">
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <span className="classroom-eyebrow">INSTRUCTOR WORKSPACE</span>
          <h1 className="classroom-title">Assessments</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">Create, schedule, and review assignments and quizzes across your classrooms.</p>
        </div>
        <Button size="sm" aria-label={createLabel} className="h-10 rounded-xl border-slate-900 bg-slate-900 px-4 text-xs font-semibold text-white shadow-xs shadow-slate-900/10 hover:bg-slate-800 hover:shadow-slate-900/10 focus-visible:ring-slate-800 focus-visible:ring-offset-white" disabled={createDisabled} onClick={() => setPickerOpen(true)}><Plus size={15} aria-hidden="true" />{createLabel}</Button>
      </div>
      <AssessmentSummaryStrip items={[
        { label: plural, value: showCounts ? rows.length : null },
        { label: 'Published', value: showCounts ? rows.filter(row => row.assessment.status === 'PUBLISHED').length : null },
        { label: 'Active classrooms', value: showCounts ? activeClassrooms.length : null },
      ]} />
      <div className="elastic-tab-wrap">
        <nav
          ref={kindInk.containerRef}
          aria-label="Assessment types"
          data-elastic-ink={kindInk.ready ? 'true' : undefined}
          className="elastic-tab-track flex gap-3 border-b border-slate-200"
        >
          {(['assignments', 'quizzes'] as const).map(value => <Link key={value} ref={kindInk.registerItem(value)} to={tabUrl(value)}
            aria-current={kind === value ? 'page' : undefined}
            data-active={kind === value ? 'true' : undefined}
            className={`elastic-tab-item elastic-tab-underline-item inline-flex items-center gap-1.5 border-b-2 pb-3 text-xs font-semibold ${kind === value ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-600 hover:text-slate-900'}`}>
            {value === 'assignments' ? <FileText size={15} aria-hidden="true" /> : <ClipboardCheck size={15} aria-hidden="true" />}
            <span>{value === 'assignments' ? 'Assignments' : 'Quizzes'}</span>
            <span aria-hidden="true" className="inline-flex min-w-[26px] items-center justify-center">
              {kind === value && showCounts && (
                <span className="classroom-subnav-badge min-w-[26px] text-center tabular-nums">{rows.length}</span>
              )}
            </span>
          </Link>)}
          <span className="elastic-ink-underline" aria-hidden="true" style={kindInk.style} />
        </nav>
        <ElasticProgressBar loading={isHubLoading} />
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
        <div className="w-full shrink-0 sm:w-48">
          <label htmlFor="assessment-classroom" className="sr-only">Classroom</label>
          <Select id="assessment-classroom" size="sm" value={classroomId} onValueChange={value => updateFilter('classroom', value)} disabled={!isDemo && hub.classroomsQuery.isPending}>
            <option value="">All classes</option>
            {classrooms.map(classroom => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}
          </Select>
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by status">
          {statuses.map(value => <button key={value} type="button" onClick={() => updateFilter('status', value)} aria-pressed={status === value}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${status === value ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
            <span>{value === 'ALL' ? 'All' : value.charAt(0) + value.slice(1).toLowerCase()}</span>{' '}
            <span className="inline-block min-w-[1.5ch] text-center text-[10px] tabular-nums">
              {showCounts ? (value === 'ALL' ? rows.length : rows.filter(row => row.assessment.status === value).length) : ''}
            </span>
          </button>)}
        </div>
        <div className="relative w-full sm:ml-auto sm:min-w-44 sm:flex-1">
          <Search size={14} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input type="search" aria-label={`Search ${noun} title`} placeholder={`Search ${noun} title...`} value={search}
            onChange={event => updateFilter('q', event.target.value)}
            className="h-9 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-500 focus:border-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-800" />
        </div>
        <div className="w-full shrink-0 sm:w-48">
          <label htmlFor="assessment-sort" className="sr-only">Sort assessments</label>
          <Select id="assessment-sort" size="sm" value={sort} onValueChange={value => updateFilter('sort', value)}>
            <option value="deadline">Deadline (soonest first)</option>
            <option value="title">Title (A–Z)</option>
          </Select>
        </div>
      </div>
      <div
        key={kindDirection === 'none' ? 'initial' : kind}
        className={
          kindDirection === 'right'
            ? 'space-y-6 elastic-pane-enter-right'
            : kindDirection === 'left'
              ? 'space-y-6 elastic-pane-enter-left'
              : 'space-y-6'
        }
      >
        {actionError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{actionError}</div>}
        {hasErrors && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          <p>{hub.classroomsQuery.isError ? classroomError(hub.classroomsQuery.error) : `Could not load ${kind} for ${hub.failedClassrooms.map(classroom => classroom.name).join(', ')}. The list may be incomplete.`}</p>
          <Button variant="outline" size="sm" onClick={hub.retry}>Retry</Button>
        </div>}
        {unavailableClassroom && <p role="alert" className="text-xs text-slate-700">This classroom is unavailable. Select All classes to continue.</p>}
        {(visibleRows.length > 0 || hub.isPending) && <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white" aria-busy={hub.isPending}>
          {hub.isPending && <span role="status" className="sr-only">Loading {kind}…</span>}
          <table className="w-full text-left">
            <caption className="sr-only">{plural} across your classrooms. Deadlines are shown in Vietnam time (UTC+7).</caption>
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600"><tr>
              <th scope="col" className="px-4 py-3">{kind === 'assignments' ? 'Assignment' : 'Quiz'}</th>
              <th scope="col" className="px-4 py-3">Classroom</th><th scope="col" className="px-4 py-3">Status</th>
              <th scope="col" className="px-4 py-3">Deadline (UTC+7)</th><th scope="col" className="px-4 py-3 text-right">Actions</th>
            </tr></thead>
            <tbody>{visibleRows.map(renderRow)}
              {hub.isPending && !visibleRows.length && [0, 1, 2].map(index => <tr key={index} aria-hidden="true" className="border-t border-slate-100">
                {[0, 1, 2, 3, 4].map(cell => <td key={cell} className="px-4 py-5"><AssignmentPendingValue /></td>)}
              </tr>)}
            </tbody>
          </table>
        </div>}
        {!hub.isPending && !hasErrors && !unavailableClassroom && !filtered.length && <div className="space-y-3 rounded-3xl border border-dashed border-slate-300 p-12 text-center">
          <FileText size={32} aria-hidden="true" className="mx-auto text-slate-400" />
          <h2 className="text-sm font-bold text-slate-900">{classrooms.length ? `No ${kind} found` : 'No classrooms yet'}</h2>
          <p className="text-xs text-slate-600">{!classrooms.length ? 'Create a classroom to start adding assignments and quizzes.'
            : search.trim() || status !== 'ALL' ? 'Try another title or status filter.' : isDemo ? `There are no demo ${kind} in this classroom.` : `Get started by creating your first ${noun}.`}</p>
          {!classrooms.length ? <Link to="/teacher/classrooms" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:underline"><BookOpen size={14} />Manage Classrooms</Link>
            : <Button size="sm" aria-label={createLabel} className="h-10 rounded-xl border-slate-900 bg-slate-900 px-4 text-xs font-semibold text-white shadow-xs shadow-slate-900/10 hover:bg-slate-800 hover:shadow-slate-900/10 focus-visible:ring-slate-800 focus-visible:ring-offset-white" disabled={createDisabled} onClick={() => setPickerOpen(true)}><Plus size={14} />{createLabel}</Button>}
        </div>}
        {pageCount > 1 && <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <span>Page {currentPage + 1} of {pageCount} · {filtered.length} {kind}</span>
          <div className="flex gap-2"><Button size="sm" variant="outline" disabled={currentPage === 0} onClick={() => updateFilter('page', String(currentPage - 1))}>Previous</Button>
            <Button size="sm" variant="outline" disabled={currentPage + 1 >= pageCount} onClick={() => updateFilter('page', String(currentPage + 1))}>Next</Button></div>
        </div>}
      </div>
      {pickerOpen && <AssessmentClassroomPicker kind={kind} classrooms={hub.classrooms} initialClassroomId={activeClassrooms.some(classroom => classroom.id === classroomId) ? classroomId : ''}
        onClose={closePicker} onContinue={continueCreation} />}
      {createClassroomId && <HubAssignmentForm classroomId={createClassroomId}
        classroomName={hub.classrooms.find(classroom => classroom.id === createClassroomId)?.name ?? ''}
        onCreated={() => {
          setParams({ type: 'assignments', classroom: createClassroomId });
          setCreateClassroomId(null);
        }}
        onClose={() => setCreateClassroomId(null)} />}
    </div>
  </WorkspaceLayout>;
};
