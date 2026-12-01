import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, ChevronDown, ChevronLeft, ChevronRight, Columns3, Download, Search, Settings2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { ClassroomLayout } from '@/features/classroom/components/ClassroomLayout';
import { classroomApi, classroomError, classroomKeys } from '@/features/classroom/api/classroomApi';
import { assignmentApi } from '@/features/classroom/assignments/api/assignmentApi';
import { assignmentKeys } from '@/features/classroom/assignments/api/assignmentKeys';
import { quizApi } from '@/features/classroom/quizzes/api/quizApi';
import { quizKeys } from '@/features/classroom/quizzes/api/quizKeys';
import { gradebookApi, gradebookError } from '../api/gradebookApi';
import { gradebookKeys } from '../api/gradebookKeys';
import { formatPercentage, gradeItemKey } from '../gradebookUtils';
import { DEFAULT_COLUMNS, readColumnVisibility, type ColumnVisibility, type GradebookSelection, type GradebookView, type OptionalColumn } from '../workspaceModel';
import type { GradeItemOption, GradeSourceType } from '../types';
import { GradebookInspector } from './GradebookInspector';
import { GradebookPopover } from './GradebookPopover';
import { GradebookMobileList, AcademicLedgerTable, PerformanceMatrix } from './GradebookViews';
import { SchemeEditor } from './SchemeEditor';
import '../styles/gradebook.css';
import '../styles/gradebook-workspace.css';

type SourceFilter = 'ALL' | GradeSourceType;
const columnOptions: { id: OptionalColumn; label: string }[] = [
  { id: 'current', label: 'Current grade' }, { id: 'final', label: 'Final grade' },
  { id: 'submissions', label: 'Official submissions' }, { id: 'late', label: 'Late submissions' },
];

export function TeacherGradebookWorkspace() {
  const { id: classId = '' } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('ALL');
  const [itemSearch, setItemSearch] = useState('');
  const [view, setView] = useState<GradebookView>('table');
  const preferenceKey = `algolearner-gradebook-columns:${user?.id || 'teacher'}:${classId}`;
  const [columns, setColumns] = useState<ColumnVisibility>(() => readColumnVisibility(preferenceKey));
  const [schemeOpen, setSchemeOpen] = useState(false);
  const [selection, setSelection] = useState<GradebookSelection | null>(null);
  const [exportError, setExportError] = useState('');

  useEffect(() => { setColumns(readColumnVisibility(preferenceKey)); }, [preferenceKey]);
  useEffect(() => {
    const timeout = window.setTimeout(() => { setPage(0); setSearch(searchInput.trim()); }, 250);
    return () => window.clearTimeout(timeout);
  }, [searchInput]);

  const updateColumns = (next: ColumnVisibility) => {
    setColumns(next);
    try { localStorage.setItem(preferenceKey, JSON.stringify(next)); } catch { /* Local preference is optional. */ }
  };

  const classroom = useQuery({ queryKey: classroomKeys.detail(classId),
    queryFn: () => classroomApi.get(classId), enabled: Boolean(classId), retry: false });
  const roster = useQuery({ queryKey: gradebookKeys.roster(classId, page, search),
    queryFn: ({ signal }) => gradebookApi.roster(classId, page, search, signal), enabled: Boolean(classId), retry: false });
  const summary = useQuery({ queryKey: gradebookKeys.summary(classId),
    queryFn: ({ signal }) => gradebookApi.summary(classId, signal), enabled: Boolean(classId), retry: false });
  const scheme = useQuery({ queryKey: gradebookKeys.scheme(classId),
    queryFn: ({ signal }) => gradebookApi.scheme(classId, signal), enabled: Boolean(classId), retry: false });
  const assignments = useQuery({ queryKey: assignmentKeys.list(classId),
    queryFn: ({ signal }) => assignmentApi.list(classId, signal), enabled: Boolean(classId), retry: false });
  const quizzes = useQuery({ queryKey: quizKeys.list(classId, 0, 10000),
    queryFn: ({ signal }) => quizApi.list(classId, 0, 10000, signal), enabled: Boolean(classId), retry: false });

  const exportMutation = useMutation({ mutationFn: (format: 'csv' | 'xlsx') => gradebookApi.exportFile(classId, format),
    onSuccess: (blob, format) => {
      setExportError('');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `gradebook-${classId}.${format}`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    onError: error => setExportError(gradebookError(error)),
  });

  const options = useMemo<GradeItemOption[]>(() => {
    const byKey = new Map<string, GradeItemOption>();
    for (const item of assignments.data || []) byKey.set(gradeItemKey('ASSIGNMENT', item.id), {
      sourceType: 'ASSIGNMENT', sourceId: item.id, title: item.title,
      graded: item.type === 'GRADED', status: item.status,
    });
    for (const item of quizzes.data?.items || []) byKey.set(gradeItemKey('QUIZ', item.id), {
      sourceType: 'QUIZ', sourceId: item.id, title: item.title,
      graded: item.kind === 'GRADED', status: item.status,
    });
    for (const item of scheme.data?.items || []) {
      const key = gradeItemKey(item.sourceType, item.sourceId);
      if (!byKey.has(key)) byKey.set(key, { ...item, title: `Item ${item.sourceId.slice(0, 8)}`, graded: true, status: 'Configured' });
    }
    for (const row of roster.data?.items || []) for (const cell of row.grades) {
      const key = gradeItemKey(cell.sourceType, cell.sourceId);
      if (!byKey.has(key)) byKey.set(key, { sourceType: cell.sourceType, sourceId: cell.sourceId,
        title: `Item ${cell.sourceId.slice(0, 8)}`, graded: cell.status !== 'UNGRADED', status: 'Available' });
    }
    return [...byKey.values()].sort((a, b) => a.sourceType.localeCompare(b.sourceType) || a.title.localeCompare(b.title));
  }, [assignments.data, quizzes.data, scheme.data, roster.data]);
  const visibleOptions = options.filter(item => (sourceFilter === 'ALL' || item.sourceType === sourceFilter)
    && item.title.toLowerCase().includes(itemSearch.trim().toLowerCase()));
  const rosterRows = roster.data?.items || [];
  const studentCount = summary.data?.students ?? roster.data?.pagination.totalElements;
  const totalCells = summary.data ? summary.data.students * summary.data.items : 0;
  const completion = totalCells > 0 && summary.data ? summary.data.completedCells / totalCells * 100 : null;
  const isArchived = classroom.data?.status === 'ARCHIVED';
  const persona = { id: user?.id || '', username: user?.username || '', email: user?.email || '',
    fullName: user?.fullName || user?.username || 'Teacher', role: 'TEACHER' as const };
  const method = scheme.data?.mode === 'WEIGHTED' ? 'Weighted' : scheme.data?.mode === 'RAW' ? 'Raw total' : 'No scheme applied';
  const resetFilters = () => { setSearchInput(''); setSearch(''); setPage(0); setSourceFilter('ALL'); setItemSearch(''); };
  const activeFilters = Boolean(searchInput || itemSearch || sourceFilter !== 'ALL');

  return <ClassroomLayout role="TEACHER" persona={persona} breadcrumbChild="Gradebook" className="gb-workspace">
    <div className="gb-page">
      <Link className="gb-back" to={`/teacher/classrooms/${encodeURIComponent(classId)}`}><ArrowLeft size={15} /> Back to classroom</Link>
      <header className="gb-hero">
        <div><p className="gb-class-context">{classroom.data?.name || 'Classroom'}</p><h1>Gradebook</h1>
          <p className="gb-hero-description">Class performance and assessment results</p>
          <div className="gb-hero-meta"><span>{studentCount ?? '—'} {studentCount === 1 ? 'student' : 'students'}</span><span>{method}</span>
            {scheme.data?.revisionNumber && <span>Revision {scheme.data.revisionNumber}</span>}</div>
        </div>
        <div className="gb-hero-actions">
          <button className="gb-action-secondary" type="button" disabled={!scheme.data || isArchived} onClick={() => setSchemeOpen(true)}><Settings2 size={15} /> Settings</button>
          <div className="gb-export"><GradebookPopover label="Export" icon={<Download size={15} />} align="end">
            <button type="button" role="menuitem" data-close-popover disabled={exportMutation.isPending} onClick={() => exportMutation.mutate('csv')}>Download CSV</button>
            <button type="button" role="menuitem" data-close-popover disabled={exportMutation.isPending} onClick={() => exportMutation.mutate('xlsx')}>Download Excel</button>
          </GradebookPopover></div>
        </div>
      </header>
      {isArchived && <p className="gb-notice" role="status">This class is archived. Grades remain available to read and export; scheme changes are disabled.</p>}
      {classroom.isError && <p className="gb-error" role="alert">{classroomError(classroom.error)} <button type="button" onClick={() => void classroom.refetch()}>Retry</button></p>}
      {exportError && <p className="gb-error" role="alert">{exportError} <button type="button" onClick={() => setExportError('')}>Dismiss</button></p>}

      <section className="gb-summary" aria-label="Class gradebook summary">
        <div><span>Class average</span><strong>{formatPercentage(summary.data?.averageCurrentPercentage ?? null)}</strong><small>Mean of calculated current grades</small></div>
        <div><span>Completion</span><strong>{formatPercentage(completion)}</strong><small>{summary.data ? `${summary.data.completedCells} of ${totalCells} student × assessment cells` : 'Across the class'}</small></div>
        <div><span>Late submissions</span><strong>{summary.data?.lateSubmissions ?? '—'}</strong><small>{summary.data ? `${summary.data.submissions} official submissions` : 'Official submissions only'}</small></div>
      </section>
      {summary.isError && <p className="gb-inline-error" role="alert">Class statistics could not be loaded. <button type="button" onClick={() => void summary.refetch()}>Retry</button></p>}

      <section className="gb-ledger" aria-labelledby="gb-ledger-title">
        <div className="gb-ledger-head"><div><h2 id="gb-ledger-title">Student performance</h2><p>Grades and progress across class assessments</p></div>
          <span className="gb-row-count">{roster.data?.pagination.totalElements ?? '—'} matching</span></div>
        <div className="gb-toolbar">
          <label className="gb-roster-search"><Search size={15} aria-hidden="true" /><span className="sr-only">Search students in this class</span>
            <input value={searchInput} onChange={event => setSearchInput(event.target.value)} placeholder="Search students" /></label>
          <div className="gb-toolbar-tools">
            <GradebookPopover label={sourceFilter === 'ALL' ? 'All activities' : sourceFilter === 'QUIZ' ? 'Quizzes' : 'Assignments'} icon={<ChevronDown size={14} />}>
              {(['ALL', 'ASSIGNMENT', 'QUIZ'] as const).map(value => <button type="button" role="menuitemradio" aria-checked={sourceFilter === value}
                data-close-popover key={value} onClick={() => setSourceFilter(value)}>{value === 'ALL' ? 'All activities' : value === 'ASSIGNMENT' ? 'Assignments' : 'Quizzes'}
                {sourceFilter === value && <Check size={14} aria-hidden="true" />}</button>)}
            </GradebookPopover>
            <label className="gb-item-search"><span className="sr-only">Search assessment columns</span>
              <input value={itemSearch} onChange={event => setItemSearch(event.target.value)} placeholder="Find assessment" /></label>
            <GradebookPopover label="Columns" icon={<Columns3 size={15} />} align="end" className="gb-columns-trigger">
              <p className="gb-popover-heading">Visible columns</p><p className="gb-popover-caption">Student, Grade and Progress are always shown.</p>
              {columnOptions.map(option => <button type="button" role="menuitemcheckbox" aria-checked={columns[option.id]} key={option.id}
                onClick={() => updateColumns({ ...columns, [option.id]: !columns[option.id] })}>
                <span className="gb-column-check">{columns[option.id] && <Check size={13} />}</span>{option.label}</button>)}
              <button type="button" role="menuitem" className="gb-popover-reset" onClick={() => updateColumns({ ...DEFAULT_COLUMNS })}>Reset columns</button>
            </GradebookPopover>
            <div className="gb-view-switch" role="group" aria-label="Gradebook view">
              <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}>Table</button>
              <button type="button" aria-pressed={view === 'matrix'} onClick={() => setView('matrix')}>Matrix</button>
            </div>
          </div>
        </div>
        {activeFilters && <div className="gb-active-filters"><span>Filtering {searchInput ? 'students' : 'assessments'}</span>
          <button type="button" onClick={resetFilters}>Clear filters</button></div>}

        {roster.isPending && <div className="gb-skeleton" role="status" aria-label="Loading gradebook">
          <div className="gb-skeleton-head" />{[0, 1, 2, 3].map(index => <div className="gb-skeleton-row" key={index}><i /><i /><i /><i /></div>)}
        </div>}
        {roster.isError && <div className="gb-empty" role="alert"><strong>Gradebook unavailable</strong><p>{gradebookError(roster.error)}</p>
          <button type="button" onClick={() => void roster.refetch()}>Try again</button></div>}
        {roster.data && rosterRows.length === 0 && <div className="gb-empty"><strong>{search ? 'No matching students' : 'No students enrolled yet'}</strong>
          <p>{search ? 'Try another student name or clear the search.' : 'Student grades will appear when learners join this class.'}</p></div>}
        {rosterRows.length > 0 && <>
          {options.length === 0 && <p className="gb-inline-state">No assessments in this class yet. Student records remain available.</p>}
          {options.length > 0 && visibleOptions.length === 0 && <div className="gb-inline-state">No assessments match this filter.
            <button type="button" onClick={() => { setItemSearch(''); setSourceFilter('ALL'); }}>Show all assessments</button></div>}
          <div className="gb-desktop-view">{view === 'table'
            ? <AcademicLedgerTable rows={rosterRows} items={visibleOptions} columns={columns} selection={selection} onSelect={setSelection} />
            : <PerformanceMatrix rows={rosterRows} items={visibleOptions} columns={columns} selection={selection} onSelect={setSelection} />}</div>
          <GradebookMobileList rows={rosterRows} items={visibleOptions} onSelect={setSelection} />
        </>}
        {roster.data && roster.data.pagination.totalPages > 1 && <nav className="gb-pagination" aria-label="Gradebook pages">
          <button type="button" disabled={page === 0} onClick={() => setPage(value => value - 1)} aria-label="Previous gradebook page"><ChevronLeft size={17} /></button>
          <span>Page {page + 1} of {roster.data.pagination.totalPages}</span>
          <button type="button" disabled={roster.data.pagination.isLast} onClick={() => setPage(value => value + 1)} aria-label="Next gradebook page"><ChevronRight size={17} /></button>
        </nav>}
      </section>
      <div className="gb-footer-note"><span>Showing {rosterRows.length} of {roster.data?.pagination.totalElements ?? '—'} students · Grade totals come from the class scheme.</span>
        <Link to={`/teacher/classrooms/${encodeURIComponent(classId)}/assignments`}>Manage assignments</Link></div>
    </div>
    {selection && <GradebookInspector key={`${selection.kind}-${selection.student.studentId}-${selection.kind === 'assessment' ? gradeItemKey(selection.item.sourceType, selection.item.sourceId) : ''}`}
      classId={classId} selection={selection} options={options} scheme={scheme.data ?? null} onClose={() => setSelection(null)} onSelect={setSelection} />}
    {schemeOpen && scheme.data && <SchemeEditor classId={classId} scheme={scheme.data} options={options} onClose={() => setSchemeOpen(false)}
      onReload={() => { void scheme.refetch(); setSchemeOpen(false); }} />}
  </ClassroomLayout>;
}
