import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { classifyPracticeError, practiceKeys, publicPracticeApi } from '../api/practiceApi';
import type { PublicProblemContent, PublicProblemContribution } from '../types';
import { formatVietnamDateTime } from '../utils/practiceFormatters';
import '../styles/public-problem-contribution.css';

type Case = PublicProblemContent['testCases'][number];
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
      <div><span className="practice-kicker">PUBLIC PRACTICE</span><h1>My problem proposals</h1><p>Prepare a public challenge for Admin review.</p></div>
      <Link className="practice-btn-primary" to="/teacher/public-problems/new">New proposal</Link>
    </header>
    <p><Link to="/practice?scope=public">← Public catalog</Link></p>
    {user?.role !== 'TEACHER' ? <p role="alert">Teacher access required.</p> : contributions.isPending ? <p role="status">Loading proposals…</p> : contributions.isError ? (
      <div role="alert"><p>{classifyPracticeError(contributions.error).message}</p><button onClick={() => void contributions.refetch()}>Retry</button></div>
    ) : contributions.data?.items.length ? <>
      <ul className="public-problem-proposal-list">
        {contributions.data.items.map(item => <li key={item.id}>
          <Link to={`/teacher/public-problems/${encodeURIComponent(item.id)}`}><strong>{item.title}</strong><span>{item.status.replace(/_/g, ' ')}</span></Link>
          <time dateTime={item.createdAt}>{formatVietnamDateTime(item.createdAt)} (UTC+7)</time>
        </li>)}
      </ul>
      <div className="public-problem-pagination">
        <button type="button" disabled={contributions.data.pagination.isFirst} onClick={() => setPage(value => value - 1)}>Previous</button>
        <span>Page {page + 1} of {Math.max(1, contributions.data.pagination.totalPages)}</span>
        <button type="button" disabled={contributions.data.pagination.isLast} onClick={() => setPage(value => value + 1)}>Next</button>
      </div>
    </> : <p>No proposals yet. Create your first problem to begin.</p>}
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
  return <WorkspaceLayout role={admin ? 'ADMIN' : 'TEACHER'} mainClassName="public-problem-authoring">
    <header className="public-problem-page-head"><div><span className="practice-kicker">PUBLIC PRACTICE</span><h1>{admin ? activeId ? 'Edit public problem' : 'Create public problem' : activeId ? 'Edit proposal' : 'New proposal'}</h1><p>Write a clear statement, sample and hidden tests, then save the draft.</p></div></header>
    <p><Link to={admin ? '/admin/submissions?tab=problems' : '/teacher/public-problems'}>← Back to {admin ? 'moderation' : 'my proposals'}</Link></p>
    {detail.isPending && Boolean(problemId && problemId !== 'new') ? <p role="status">Loading problem…</p> : detail.isError ? <p role="alert">{classifyPracticeError(detail.error).message}</p> : <>
      {contribution?.reviewReason && <p role="note" className="public-problem-review-note">Admin review note: {contribution.reviewReason}</p>}
      {contribution && <p>Review: <strong>{contribution.status.replace(/_/g, ' ')}</strong> · Publication: <strong>{contribution.publicationStatus}</strong></p>}
      {!canEdit && <p role="status">This proposal is read only in its current state.</p>}
      <form className="public-problem-form" onSubmit={handleSave} onChange={() => setDirty(true)}>
        <fieldset disabled={!canEdit || save.isPending}>
          <label>Title<input value={content.title} maxLength={255} required onChange={event => setContent(current => ({ ...current, title: event.target.value }))} /></label>
          <label>Problem statement<textarea value={content.statement} rows={9} maxLength={100000} required onChange={event => setContent(current => ({ ...current, statement: event.target.value }))} /></label>
          <div className="public-problem-form-grid">
            <label>Difficulty<select value={content.difficulty} onChange={event => setContent(current => ({ ...current, difficulty: event.target.value as PublicProblemContent['difficulty'] }))}><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option></select></label>
            <label>Tags, comma separated<input value={tagsText} onChange={event => setTagsText(event.target.value)} /></label>
          </div>
          <fieldset className="public-problem-language"><legend>Languages</legend>{(['JAVA', 'PYTHON'] as const).map(language => <label key={language}><input type="checkbox" checked={content.languages.includes(language)} onChange={event => setContent(current => ({ ...current, languages: event.target.checked ? [...current.languages, language] : current.languages.filter(value => value !== language) }))} />{language === 'JAVA' ? 'Java' : 'Python'}</label>)}</fieldset>
          <div className="public-problem-form-grid">
            <label>Compile limit (seconds)<input type="number" min={1} max={10} value={content.limits.compileSeconds} onChange={event => setContent(current => ({ ...current, limits: { ...current.limits, compileSeconds: Number(event.target.value) } }))} /></label>
            <label>Runtime limit (ms)<input type="number" min={1} max={5000} value={content.limits.runtimeMillis} onChange={event => setContent(current => ({ ...current, limits: { ...current.limits, runtimeMillis: Number(event.target.value) } }))} /></label>
            <label>Output limit (bytes)<input type="number" min={1} max={65536} value={content.limits.outputBytes} onChange={event => setContent(current => ({ ...current, limits: { ...current.limits, outputBytes: Number(event.target.value) } }))} /></label>
            <label>Judge feedback<select value={content.feedback} onChange={event => setContent(current => ({ ...current, feedback: event.target.value as PublicProblemContent['feedback'] }))}><option value="PASS_FAIL">Pass/fail</option><option value="TESTCASE_STATUS">Testcase status</option><option value="FULL_DETAILS">Full details</option></select></label>
          </div>
          <section aria-label="Test cases"><h2>Test cases</h2><p>Hidden cases remain private to the author and Admin.</p>
            {content.testCases.map((test, index) => <fieldset className="public-problem-case" key={index}><legend>Case {index + 1} · {test.sample ? 'Sample' : 'Hidden'}</legend>
              <label><input type="checkbox" checked={test.sample} onChange={event => updateCase(index, { sample: event.target.checked, allowDetails: event.target.checked })} /> Public sample</label>
              <label>Input<textarea value={test.input} rows={3} onChange={event => updateCase(index, { input: event.target.value })} /></label>
              <label>Expected output<textarea value={test.expectedOutput} rows={3} onChange={event => updateCase(index, { expectedOutput: event.target.value })} /></label>
              <button type="button" disabled={content.testCases.length <= 2} onClick={() => { setDirty(true); setContent(current => ({ ...current, testCases: current.testCases.filter((_, offset) => offset !== index) })); }}>Remove case</button>
            </fieldset>)}
            <button type="button" onClick={() => { setDirty(true); setContent(current => ({ ...current, testCases: [...current.testCases, emptyCase(false)] })); }}>Add test case</button>
          </section>
          <label>Official editorial (optional)<textarea value={content.editorial ?? ''} rows={6} maxLength={100000} onChange={event => setContent(current => ({ ...current, editorial: event.target.value }))} /></label>
          <button className="practice-btn-primary" type="submit">{save.isPending ? 'Saving…' : 'Save draft'}</button>
        </fieldset>
      </form>
      {error && <p role="alert" className="public-problem-error">{error}</p>}
      {notice && <p role="status" className="public-problem-notice">{notice}</p>}
      {!admin && activeId && canEdit && !save.isPending && <><button type="button" className="practice-btn-secondary" disabled={submit.isPending || dirty} onClick={() => submit.mutate()}>{submit.isPending ? 'Submitting…' : 'Submit for review'}</button>{dirty && <p role="status">Save your changes before submitting for review.</p>}</>}
    </>}
  </WorkspaceLayout>;
}
