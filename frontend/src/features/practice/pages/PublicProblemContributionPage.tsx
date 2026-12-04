import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { classifyPracticeError, practiceKeys, publicPracticeApi } from '../api/practiceApi';
import type { PublicProblemContent, PublicProblemContribution, PublicProblemContributionSummary } from '../types';
import { formatVietnamDateTime } from '../utils/practiceFormatters';
import '../styles/public-problem-contribution.css';

type Case = PublicProblemContent['testCases'][number];
type ProposalStatus = PublicProblemContributionSummary['status'];
const statusLabels: Record<ProposalStatus, string> = {
  DRAFT: 'Draft', PENDING_REVIEW: 'Pending review', APPROVED: 'Approved',
  CHANGES_REQUESTED: 'Changes requested', REJECTED: 'Rejected',
};
const actionLabels: Record<ProposalStatus, string> = {
  DRAFT: 'Edit proposal', PENDING_REVIEW: 'View proposal', APPROVED: 'View proposal',
  CHANGES_REQUESTED: 'Review changes', REJECTED: 'Edit proposal',
};
const emptyCase = (sample: boolean): Case => ({ input: '', expectedOutput: '', sample, allowDetails: sample });
const defaultContent = (): PublicProblemContent => ({
  title: '', statement: '', languages: ['JAVA', 'PYTHON'],
  testCases: [emptyCase(true), emptyCase(false)],
  limits: { compileSeconds: 10, runtimeMillis: 2000, outputBytes: 65536 },
  feedback: 'TESTCASE_STATUS', difficulty: 'EASY', tags: [], editorial: null,
});

function validationMessage(content: PublicProblemContent): string | null {
  if (!content.title.trim() || !content.statement.trim()) return 'Title and statement are required.';
  if (content.title.length > 255 || content.statement.length > 100000) return 'Title or statement exceeds the allowed length.';
  if (content.languages.length === 0) return 'Select at least one programming language.';
  if (content.testCases.length < 2 || !content.testCases.some(test => test.sample) || !content.testCases.some(test => !test.sample)) {
    return 'Add at least one sample and one hidden test case.';
  }
  if (content.testCases.length > 100) return 'At most 100 test cases are allowed.';
  if (content.tags.length > 30 || content.tags.some(tag => tag.length > 80)) {
    return 'Use at most 30 tags, with no more than 80 characters per tag.';
  }
  if (content.limits.compileSeconds < 1 || content.limits.compileSeconds > 10 || content.limits.runtimeMillis < 1 || content.limits.runtimeMillis > 5000 || content.limits.outputBytes < 1 || content.limits.outputBytes > 65536) {
    return 'Judge limits are outside the allowed range.';
  }
  return null;
}

export function PublicProblemContributionListPage() {
  const { user } = useAuth();
  const [page, setPage] = useState(0);
  const contributions = useQuery({
    queryKey: practiceKeys.contributions(page),
    queryFn: () => publicPracticeApi.contributions(page), retry: false,
  });
  return <WorkspaceLayout role="TEACHER" mainClassName="public-problem-authoring">
    <header className="public-problem-page-head">
      <div><span className="practice-kicker">PUBLIC PRACTICE / AUTHOR WORKSPACE</span><h1>My proposals.</h1><p>Draft coding challenges and follow their review status.</p></div>
      <Link className="public-problem-primary-action" to="/teacher/public-problems/new"><span aria-hidden="true">+</span> New proposal</Link>
    </header>
    <nav className="public-problem-back" aria-label="Page navigation"><Link to="/practice?scope=public">← Public catalog</Link></nav>
    {user?.role !== 'TEACHER' ? <p role="alert">Teacher access required.</p> : contributions.isPending ? <p role="status">Loading proposals…</p> : contributions.isError ? (
      <div role="alert"><p>{classifyPracticeError(contributions.error).message}</p><button onClick={() => void contributions.refetch()}>Retry</button></div>
    ) : contributions.data?.items.length ? <>
      <div className="public-problem-list-heading"><h2>Proposal index</h2><span>{contributions.data.pagination.totalElements} {contributions.data.pagination.totalElements === 1 ? 'proposal' : 'proposals'}</span></div>
      <ul className="public-problem-proposal-list">
        {contributions.data.items.map((item, index) => <li key={item.id}>
          <span className="public-problem-row-number" aria-hidden="true">{String(contributions.data.pagination.page * contributions.data.pagination.size + index + 1).padStart(2, '0')}</span>
          <div className="public-problem-proposal-detail"><Link className="public-problem-proposal-title" to={`/teacher/public-problems/${encodeURIComponent(item.id)}`}>{item.title}</Link><span className="public-problem-proposal-date">Created <time dateTime={item.createdAt}>{formatVietnamDateTime(item.createdAt)} (UTC+7)</time></span></div>
          <div className="public-problem-row-review" data-status={item.status}>
            <span className="public-problem-row-caption">REVIEW STATUS</span>
            <span className="public-problem-status" data-status={item.status}>{statusLabels[item.status]}</span>
            <Link className="public-problem-row-action" to={`/teacher/public-problems/${encodeURIComponent(item.id)}`}>{actionLabels[item.status]} <span aria-hidden="true">↗</span></Link>
          </div>
        </li>)}
      </ul>
      {contributions.data.pagination.totalPages > 1 && <div className="public-problem-pagination">
        <button type="button" disabled={contributions.data.pagination.isFirst} onClick={() => setPage(value => value - 1)}>Previous</button>
        <span>Page {page + 1} of {Math.max(1, contributions.data.pagination.totalPages)}</span>
        <button type="button" disabled={contributions.data.pagination.isLast} onClick={() => setPage(value => value + 1)}>Next</button>
      </div>}
    </> : <div className="public-problem-empty"><h2>No proposals yet.</h2><p>Start with a problem statement and a sample test case.</p><Link to="/teacher/public-problems/new">Create a proposal →</Link></div>}
  </WorkspaceLayout>;
}

export function PublicProblemContributionEditorPage({ admin = false }: { admin?: boolean }) {
  const { problemId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [content, setContent] = useState<PublicProblemContent>(defaultContent);
  const [tagsText, setTagsText] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [savedId, setSavedId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [selectedCaseIndex, setSelectedCaseIndex] = useState(0);
  const detail = useQuery({
    queryKey: [...practiceKeys.contribution(problemId ?? ''), admin ? 'admin' : 'teacher'],
    queryFn: () => admin ? publicPracticeApi.adminProblem(problemId!) : publicPracticeApi.contribution(problemId!),
    enabled: Boolean(problemId && problemId !== 'new'), retry: false, refetchOnWindowFocus: false,
  });
  useEffect(() => {
    if (!detail.data) return;
    const { revisionId: _revisionId, ...editable } = detail.data.content;
    setContent(editable);
    setTagsText(editable.tags.join(', '));
    setDirty(false);
    setSelectedCaseIndex(0);
  }, [detail.data]);

  const activeId = savedId ?? (problemId && problemId !== 'new' ? problemId : null);
  const canEdit = admin || !detail.data || (detail.data.publicationStatus === 'DRAFT' && ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'].includes(detail.data.status));
  const save = useMutation({
    mutationFn: async (payload: PublicProblemContent) => {
      if (admin && activeId) { await publicPracticeApi.updateAdminProblem(activeId, payload); return activeId; }
      if (admin) return publicPracticeApi.createAdminProblem(payload);
      if (activeId) { await publicPracticeApi.updateContribution(activeId, payload); return activeId; }
      return publicPracticeApi.createContribution(payload);
    },
    onSuccess: id => {
      setSavedId(id); setDirty(false); setError(''); setNotice(admin ? 'Problem draft created.' : 'Draft saved. Submit it for review when ready.');
      void queryClient.invalidateQueries({ queryKey: practiceKeys.contributions(0) });
      void queryClient.invalidateQueries({ queryKey: practiceKeys.contribution(id) });
      if (!admin) navigate(`/teacher/public-problems/${encodeURIComponent(id)}`, { replace: true });
      else navigate('/admin/submissions?tab=problems', { replace: true });
    },
    onError: failure => setError(classifyPracticeError(failure).message),
  });
  const submit = useMutation({
    mutationFn: () => publicPracticeApi.submitReview(activeId!),
    onSuccess: () => {
      setError(''); setNotice('Proposal submitted for Admin review.');
      void queryClient.invalidateQueries({ queryKey: practiceKeys.contribution(activeId!) });
      void queryClient.invalidateQueries({ queryKey: practiceKeys.contributions(0) });
    },
    onError: failure => setError(classifyPracticeError(failure).message),
  });
  const updateCase = (index: number, changes: Partial<Case>) => setContent(current => ({
    ...current,
    testCases: current.testCases.map((test, offset) => offset === index ? { ...test, ...changes } : test),
  }));
  const handleSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setNotice('');
    const payload = { ...content, title: content.title.trim(), statement: content.statement.trim(), tags: tagsText.split(',').map(value => value.trim()).filter(Boolean), editorial: content.editorial?.trim() || null };
    const invalid = validationMessage(payload);
    if (invalid) { setError(invalid); return; }
    setError(''); save.mutate(payload);
  };
  const contribution: PublicProblemContribution | undefined = detail.data;
  const selectedCase = content.testCases[selectedCaseIndex];
  return <WorkspaceLayout role={admin ? 'ADMIN' : 'TEACHER'} mainClassName="public-problem-authoring">
    <nav className="public-problem-back" aria-label="Page navigation"><Link to={admin ? '/admin/submissions?tab=problems' : '/teacher/public-problems'}>← Back to {admin ? 'moderation' : 'my proposals'}</Link></nav>
    <header className="public-problem-page-head public-problem-editor-head"><div><span className="practice-kicker">PUBLIC PRACTICE / {admin ? 'ADMIN WORKSPACE' : 'AUTHOR WORKSPACE'}</span><h1>{admin ? activeId ? 'Edit public problem.' : 'Create public problem.' : activeId ? 'Edit proposal.' : 'New proposal.'}</h1><p>Shape the challenge, configure the judge, and check each test case.</p></div></header>
    {detail.isPending && Boolean(problemId && problemId !== 'new') ? <p role="status">Loading problem…</p> : detail.isError ? <p role="alert">{classifyPracticeError(detail.error).message}</p> : <>
      <div className="public-problem-action-bar">
        <div className="public-problem-workflow">{contribution && <><span className="public-problem-status" data-status={contribution.status}>{statusLabels[contribution.status]}</span><span className="public-problem-publication">Publication: {contribution.publicationStatus.toLowerCase()}</span></>}</div>
        <div className="public-problem-actions">
          {!admin && activeId && canEdit && !save.isPending && <button type="button" className="public-problem-secondary-action" disabled={submit.isPending || dirty} onClick={() => submit.mutate()}>{submit.isPending ? 'Submitting…' : 'Submit for review'}</button>}
          {canEdit && <button className="public-problem-primary-action" form="public-problem-form" type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save draft'}</button>}
        </div>
      </div>
      {contribution?.reviewReason && ['CHANGES_REQUESTED', 'REJECTED'].includes(contribution.status) && <div role="note" className="public-problem-review-note"><strong>Reviewer feedback</strong><p>{contribution.reviewReason}</p></div>}
      {!canEdit && <p role="status" className="public-problem-readonly">This proposal is read only in its current state.</p>}
      {error && <p role="alert" className="public-problem-error">{error}</p>}
      {notice && <p role="status" className="public-problem-notice">{notice}</p>}
      {dirty && !admin && activeId && canEdit && <p role="status" className="public-problem-unsaved">Save your changes before submitting for review.</p>}
      <form id="public-problem-form" className="public-problem-form" onSubmit={handleSave} onChange={() => setDirty(true)}>
          <div className="public-problem-editor-layout">
            <div className="public-problem-editor-main">
              <section className="public-problem-section" aria-labelledby="problem-details-title"><div className="public-problem-section-heading"><span>01 / CONTENT</span><h2 id="problem-details-title">Problem details</h2></div>
                <fieldset disabled={!canEdit || save.isPending}>
                <label>Title<input value={content.title} maxLength={255} required placeholder="e.g. Two Sum" onChange={event => setContent(current => ({ ...current, title: event.target.value }))} /></label>
                <label>Problem statement<textarea value={content.statement} rows={7} maxLength={100000} required placeholder="Describe the task, input and expected output." onChange={event => setContent(current => ({ ...current, statement: event.target.value }))} /></label>
                <div className="public-problem-form-grid"><label>Difficulty<select value={content.difficulty} onChange={event => setContent(current => ({ ...current, difficulty: event.target.value as PublicProblemContent['difficulty'] }))}><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option></select></label><label>Tags, comma separated<input value={tagsText} placeholder="arrays, strings" onChange={event => setTagsText(event.target.value)} /></label></div>
                </fieldset>
              </section>
              <section className="public-problem-section" aria-labelledby="test-cases-title"><div className="public-problem-section-heading"><span>02 / VERIFICATION</span><h2 id="test-cases-title">Test cases</h2><p>Samples are visible to learners. Hidden cases stay private.</p></div>
                <div className="public-problem-case-toolbar"><div className="public-problem-case-tabs" role="group" aria-label="Choose test case">{content.testCases.map((test, index) => <button key={index} type="button" className="public-problem-case-tab" aria-pressed={selectedCaseIndex === index} onClick={() => setSelectedCaseIndex(index)}>Case {index + 1} <span>{test.sample ? 'Sample' : 'Hidden'}</span></button>)}</div><button type="button" className="public-problem-add-case" disabled={!canEdit || save.isPending || content.testCases.length >= 100} onClick={() => { setDirty(true); setSelectedCaseIndex(content.testCases.length); setContent(current => ({ ...current, testCases: [...current.testCases, emptyCase(false)] })); }}>+ Add test case</button></div>
                {selectedCase && <fieldset className="public-problem-case-editor" disabled={!canEdit || save.isPending}><div className="public-problem-case-editor-head"><span>CASE {selectedCaseIndex + 1} / {content.testCases.length}</span><button type="button" className="public-problem-remove-case" disabled={content.testCases.length <= 2} onClick={() => { setDirty(true); setSelectedCaseIndex(index => Math.min(index, content.testCases.length - 2)); setContent(current => ({ ...current, testCases: current.testCases.filter((_, offset) => offset !== selectedCaseIndex) })); }}>Remove case</button></div><label className="public-problem-sample-toggle"><input type="checkbox" checked={selectedCase.sample} onChange={event => updateCase(selectedCaseIndex, { sample: event.target.checked, allowDetails: event.target.checked })} /> Public sample</label><div className="public-problem-form-grid"><label>Input<textarea className="public-problem-code-field" value={selectedCase.input} rows={5} onChange={event => updateCase(selectedCaseIndex, { input: event.target.value })} /></label><label>Expected output<textarea className="public-problem-code-field" value={selectedCase.expectedOutput} rows={5} onChange={event => updateCase(selectedCaseIndex, { expectedOutput: event.target.value })} /></label></div></fieldset>}
              </section>
              <section className="public-problem-section" aria-labelledby="editorial-title"><div className="public-problem-section-heading"><span>03 / REFERENCE</span><h2 id="editorial-title">Official editorial <small>Optional</small></h2></div><fieldset disabled={!canEdit || save.isPending}><label>Editorial<textarea value={content.editorial ?? ''} rows={6} maxLength={100000} onChange={event => setContent(current => ({ ...current, editorial: event.target.value }))} /></label></fieldset></section>
            </div>
            <aside className="public-problem-settings" aria-labelledby="judge-settings-title"><div className="public-problem-section-heading"><span>JUDGE CONFIGURATION</span><h2 id="judge-settings-title">Judge settings</h2></div>
              <fieldset disabled={!canEdit || save.isPending}>
              <fieldset className="public-problem-language"><legend>Languages</legend>{(['JAVA', 'PYTHON'] as const).map(language => <label key={language}><input type="checkbox" checked={content.languages.includes(language)} onChange={event => setContent(current => ({ ...current, languages: event.target.checked ? [...current.languages, language] : current.languages.filter(value => value !== language) }))} />{language === 'JAVA' ? 'Java' : 'Python'}</label>)}</fieldset>
              <div className="public-problem-settings-fields"><label>Compile limit <span>seconds · 1–10</span><input type="number" min={1} max={10} value={content.limits.compileSeconds} onChange={event => setContent(current => ({ ...current, limits: { ...current.limits, compileSeconds: Number(event.target.value) } }))} /></label><label>Runtime limit <span>ms · 1–5000</span><input type="number" min={1} max={5000} value={content.limits.runtimeMillis} onChange={event => setContent(current => ({ ...current, limits: { ...current.limits, runtimeMillis: Number(event.target.value) } }))} /></label><label>Output limit <span>bytes · 1–65536</span><input type="number" min={1} max={65536} value={content.limits.outputBytes} onChange={event => setContent(current => ({ ...current, limits: { ...current.limits, outputBytes: Number(event.target.value) } }))} /></label><label>Judge feedback<select value={content.feedback} onChange={event => setContent(current => ({ ...current, feedback: event.target.value as PublicProblemContent['feedback'] }))}><option value="PASS_FAIL">Pass/fail</option><option value="TESTCASE_STATUS">Testcase status</option><option value="FULL_DETAILS">Full details</option></select></label></div>
              </fieldset>
            </aside>
          </div>
      </form>
    </>}
  </WorkspaceLayout>;
}
