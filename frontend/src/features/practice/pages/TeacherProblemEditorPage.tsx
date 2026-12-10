import { useId, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { classifyPracticeError, practiceKeys, teacherProblemApi } from '../api/practiceApi';
import { ProblemReviewBadge } from '../components/proposals/ProblemReviewBadge';
import { PracticeMarkdown } from '../components/shared/PracticeMarkdown';
import type {
  PracticeLanguage,
  ProblemFeedbackMode,
  ProblemPublicationStatus,
  PublicProblemDifficulty,
  TeacherProblemContent,
  TeacherProblemContribution,
  TeacherProblemLimits,
  TeacherProblemTestCase,
} from '../types';
import '../styles/practice.css';

const control = 'block w-full rounded-lg border border-slate-400 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700';
const label = 'mb-1 block text-sm font-semibold text-slate-800';
const panel = 'space-y-4 rounded-xl border border-slate-300 bg-white p-4 sm:p-5 text-slate-900';
const MAX_CASES = 100;

const limitFields: { key: keyof TeacherProblemLimits; label: string; min: number; max: number }[] = [
  { key: 'runtimeMillis', label: 'Time limit (ms)', min: 100, max: 5000 },
  { key: 'memoryLimitMb', label: 'Memory limit (MB)', min: 16, max: 512 },
  { key: 'compileSeconds', label: 'Compile timeout (s)', min: 1, max: 10 },
  { key: 'outputBytes', label: 'Max output (bytes)', min: 1024, max: 65536 },
];
const feedbackOptions: Record<ProblemFeedbackMode, string> = {
  FULL_DETAILS: 'Full details',
  TESTCASE_STATUS: 'Testcase status',
  PASS_FAIL: 'Pass/fail',
};
const publicationLabels: Record<ProblemPublicationStatus, string> = {
  DRAFT: 'Draft', PUBLISHED: 'Published', UNPUBLISHED: 'Unpublished', ARCHIVED: 'Archived',
};
const editableStatuses = new Set(['DRAFT', 'REJECTED', 'CHANGES_REQUESTED']);
const languages: PracticeLanguage[] = ['PYTHON', 'JAVA'];
const difficulties: PublicProblemDifficulty[] = ['EASY', 'MEDIUM', 'HARD'];

function emptyCase(sample: boolean): TeacherProblemTestCase {
  return { input: '', expectedOutput: '', sample, allowDetails: sample };
}

const defaultContent: TeacherProblemContent = {
  title: '',
  statement: '',
  languages,
  testCases: [emptyCase(true), emptyCase(false)],
  limits: { runtimeMillis: 2000, memoryLimitMb: 256, compileSeconds: 5, outputBytes: 16384 },
  feedback: 'FULL_DETAILS',
  difficulty: 'EASY',
  tags: [],
  editorial: null,
  functionSpec: null,
};

function validate(content: TeacherProblemContent): string | null {
  if (!content.title.trim() || content.title.length > 255) return 'Enter a title of up to 255 characters.';
  if (!content.statement.trim()) return 'Enter a problem statement.';
  if (content.languages.length === 0) return 'Select at least one supported language.';
  if (content.tags.length > 30 || content.tags.some(tag => tag.length > 80)) {
    return 'Use up to 30 tags with at most 80 characters per tag.';
  }
  for (const field of limitFields) {
    const value = content.limits[field.key];
    if (!Number.isInteger(value) || value < field.min || value > field.max) {
      return `${field.label} must be a whole number between ${field.min} and ${field.max}.`;
    }
  }
  if (!content.testCases.some(test => test.sample)) return 'Add at least one sample testcase.';
  if (content.testCases.length > MAX_CASES) return 'Use at most 100 testcases in total.';
  const encoder = new TextEncoder();
  let total = 0;
  for (const test of content.testCases) {
    const input = encoder.encode(test.input).length;
    const output = encoder.encode(test.expectedOutput).length;
    if (input > 65536 || output > 65536) return 'Each testcase input and expected output must fit within 64 KiB.';
    total += input + output;
  }
  return total > 1048576 ? 'The combined testcase input and output must fit within 1 MiB.' : null;
}

function MarkdownField({
  name, value, onChange, required, readOnly,
}: {
  name: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  readOnly: boolean;
}) {
  const id = useId();
  const [preview, setPreview] = useState(false);
  const showPreview = readOnly || preview;

  return (
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {showPreview ? <h2 className="font-semibold">{name}</h2> : <label htmlFor={id} className="font-semibold">{name}</label>}
        {!readOnly && (
          <div className="flex gap-2" role="group" aria-label={`${name} mode`}>
            <button type="button" aria-label="Write" aria-pressed={!preview} className={preview ? 'practice-btn-secondary' : 'practice-btn-primary'} onClick={() => setPreview(false)}>Write</button>
            <button type="button" aria-label="Preview" aria-pressed={preview} className={preview ? 'practice-btn-primary' : 'practice-btn-secondary'} onClick={() => setPreview(true)}>Preview</button>
          </div>
        )}
      </div>
      {showPreview ? (
        <div className="min-h-20 rounded-lg bg-slate-50 p-3">
          {value.trim() ? <PracticeMarkdown content={value} /> : <p className="text-sm text-slate-600">No content yet.</p>}
        </div>
      ) : (
        <textarea id={id} className={control} rows={6} maxLength={100000} required={required} value={value} onChange={event => onChange(event.target.value)} />
      )}
    </section>
  );
}

type EditableTestCase = TeacherProblemTestCase & { rowId: number };

function TestcaseGroup({
  cases, sample, readOnly, canAdd, onAdd, onEdit, onRemove,
}: {
  cases: EditableTestCase[];
  sample: boolean;
  readOnly: boolean;
  canAdd: boolean;
  onAdd: () => void;
  onEdit: (id: number, patch: Partial<TeacherProblemTestCase>) => void;
  onRemove: (id: number) => void;
}) {
  const id = useId();
  const name = sample ? 'Sample' : 'Hidden';
  return (
    <section className={panel} aria-labelledby={id}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="font-semibold">{sample ? 'Sample Testcases' : 'Hidden Evaluation Testcases'}</h2>
        {!readOnly && (
          <button type="button" aria-label={`Add ${name.toLowerCase()} testcase`} className="practice-btn-secondary disabled:opacity-70" disabled={!canAdd} onClick={onAdd}>
            <Plus size={14} aria-hidden="true" /> Add {name.toLowerCase()}
          </button>
        )}
      </div>
      {cases.length === 0 && <p className="text-sm text-slate-600">No {name.toLowerCase()} testcases.</p>}
      {cases.map((test, index) => {
        const row = `${id}-${test.rowId}`;
        return (
          <fieldset key={test.rowId} className="space-y-3 rounded-lg border border-slate-300 px-3 pb-3">
            <legend className="px-1 text-sm font-semibold text-slate-800">{name} {index + 1}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor={`${row}-input`} className={label}>Input</label>
                <textarea id={`${row}-input`} rows={3} className={`${control} font-mono`} value={test.input} readOnly={readOnly} onChange={event => onEdit(test.rowId, { input: event.target.value })} />
              </div>
              <div>
                <label htmlFor={`${row}-output`} className={label}>Expected output</label>
                <textarea id={`${row}-output`} rows={3} className={`${control} font-mono`} value={test.expectedOutput} readOnly={readOnly} onChange={event => onEdit(test.rowId, { expectedOutput: event.target.value })} />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-3">
              {!sample && (
                <div className="mr-auto flex items-center gap-2">
                  <input type="checkbox" id={`${row}-details`} checked={test.allowDetails} disabled={readOnly} onChange={event => onEdit(test.rowId, { allowDetails: event.target.checked })} />
                  <label htmlFor={`${row}-details`} className="text-sm text-slate-800">Allow testcase details</label>
                </div>
              )}
              {!readOnly && (
                <button type="button" aria-label={`Remove ${name.toLowerCase()} testcase ${index + 1}`} className="practice-btn-secondary" onClick={() => onRemove(test.rowId)}>
                  Remove {name.toLowerCase()}
                </button>
              )}
            </div>
          </fieldset>
        );
      })}
    </section>
  );
}

function ProblemEditorForm({ proposal }: { proposal?: TeacherProblemContribution }) {
  const persisted: TeacherProblemContribution['content'] = proposal?.content ?? defaultContent;
  const { revisionId: _revisionId, ...initial } = persisted;
  const [content, setContent] = useState<TeacherProblemContent>(initial);
  const [tags, setTags] = useState(initial.tags.join(', '));
  const [cases, setCases] = useState<EditableTestCase[]>(() => initial.testCases.map((test, rowId) => ({ ...test, rowId })));
  const nextRowId = useRef(cases.length);
  const location = useLocation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [notice, setNotice] = useState<string | null>(() => location.state?.saved ? 'Draft saved.' : null);
  const [error, setError] = useState<string | null>(() => location.state?.reviewError ?? null);
  const readOnly = Boolean(proposal && (proposal.publicationStatus !== 'DRAFT' || !editableStatuses.has(proposal.status)));

  const save = useMutation({
    mutationFn: async ({ draft, forReview }: { draft: TeacherProblemContent; forReview: boolean }) => {
      const id = proposal?.id ?? await teacherProblemApi.create(draft);
      if (proposal) {
        await teacherProblemApi.edit(id, draft);
        client.setQueryData<TeacherProblemContribution>(practiceKeys.teacherContribution(id), previous => previous && ({
          ...previous,
          status: 'DRAFT',
          reviewReason: null,
          content: draft,
        }));
      }

      if (forReview) {
        try {
          await teacherProblemApi.submitReview(id);
        } catch (failure) {
          return { id, submitted: false, reviewError: `Draft saved. Review request failed. ${classifyPracticeError(failure).message}` };
        }
      }
      return { id, submitted: forReview, reviewError: null };
    },
    onSuccess: async ({ id, submitted, reviewError }) => {
      await client.invalidateQueries({ queryKey: practiceKeys.teacherContributions() });
      if (submitted) {
        navigate('/teacher/problems', { state: { submitted: true } });
      } else if (!proposal) {
        navigate(`/teacher/problems/${encodeURIComponent(id)}/edit`, {
          replace: true,
          state: { saved: !reviewError, reviewError },
        });
      } else if (reviewError) {
        setError(reviewError);
      } else {
        setNotice('Draft saved.');
      }
    },
    onError: failure => setError(classifyPracticeError(failure).message),
  });

  const edit = <K extends keyof TeacherProblemContent>(key: K, value: TeacherProblemContent[K]) =>
    setContent(previous => ({ ...previous, [key]: value }));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (readOnly || save.isPending) return;

    const forReview = event.nativeEvent instanceof SubmitEvent
      && event.nativeEvent.submitter?.getAttribute('value') === 'review';
    const draft: TeacherProblemContent = {
      ...content,
      title: content.title.trim(),
      tags: tags === initial.tags.join(', ')
        ? initial.tags
        : [...new Set(tags.split(',').map(tag => tag.trim()).filter(Boolean))],
      testCases: cases.map(({ input, expectedOutput, sample, allowDetails }) => ({
        input, expectedOutput, sample, allowDetails: sample || allowDetails,
      })),
      editorial: content.editorial?.trim() ? content.editorial : null,
    };
    const invalid = validate(draft);
    setError(invalid);
    setNotice(null);
    if (!invalid) save.mutate({ draft, forReview });
  };

  function addCase(sample: boolean) {
    const rowId = nextRowId.current++;
    setCases(previous => [...previous, { ...emptyCase(sample), rowId }]);
  }

  return (
    <>
      {proposal && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <ProblemReviewBadge status={proposal.status} />
          <span className="rounded-full bg-slate-200 px-3 py-1 font-semibold text-slate-900">Publication · {publicationLabels[proposal.publicationStatus]}</span>
          {readOnly && <span className="text-slate-700">Read-only</span>}
        </div>
      )}
      {proposal?.reviewReason?.trim() && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-100 p-4 text-amber-900">
          <h2 className="font-semibold">Moderation feedback</h2>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm">{proposal.reviewReason}</p>
        </div>
      )}
      {error && <p role="alert" className="rounded-lg bg-rose-100 p-3 text-sm text-rose-900">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-100 p-3 text-sm text-emerald-900">{notice}</p>}

      <form noValidate onSubmit={submit}>
        <fieldset disabled={save.isPending} className="min-w-0 space-y-4">
          <section className={panel} aria-labelledby="proposal-details">
            <h2 id="proposal-details" className="font-semibold">Problem details</h2>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <div>
                <label htmlFor="proposal-title" className={label}>Title</label>
                <input id="proposal-title" className={control} required maxLength={255} readOnly={readOnly} value={content.title} onChange={event => edit('title', event.target.value)} />
              </div>
              <div>
                <label htmlFor="proposal-difficulty" className={label}>Difficulty</label>
                <select id="proposal-difficulty" className={control} disabled={readOnly} value={content.difficulty} onChange={event => edit('difficulty', event.target.value as PublicProblemDifficulty)}>
                  {difficulties.map(difficulty => <option key={difficulty} value={difficulty}>{difficulty[0] + difficulty.slice(1).toLowerCase()}</option>)}
                </select>
              </div>
            </div>
            <fieldset>
              <legend className={label}>Supported languages</legend>
              <div className="flex flex-wrap gap-4">
                {languages.map(language => (
                  <div key={language} className="flex items-center gap-2">
                    <input
                      type="checkbox" id={`proposal-language-${language}`} disabled={readOnly}
                      checked={content.languages.includes(language)}
                      onChange={event => edit('languages', event.target.checked
                        ? [...content.languages, language]
                        : content.languages.filter(selected => selected !== language))}
                    />
                    <label htmlFor={`proposal-language-${language}`} className="text-sm text-slate-800">{language === 'PYTHON' ? 'Python' : 'Java'}</label>
                  </div>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor="proposal-tags" className={label}>Tags (comma-separated)</label>
              <input id="proposal-tags" className={control} value={tags} readOnly={readOnly} onChange={event => setTags(event.target.value)} />
            </div>
          </section>

          <MarkdownField name="Problem Statement" required value={content.statement} readOnly={readOnly} onChange={value => edit('statement', value)} />

          <section className={panel} aria-labelledby="proposal-limits">
            <h2 id="proposal-limits" className="font-semibold">Execution limits &amp; feedback</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {limitFields.map(field => (
                <div key={field.key}>
                  <label htmlFor={`proposal-${field.key}`} className={label}>{field.label}</label>
                  <input
                    id={`proposal-${field.key}`} className={control} type="number" required
                    min={field.min} max={field.max} step={1} readOnly={readOnly}
                    value={Number.isNaN(content.limits[field.key]) ? '' : content.limits[field.key]}
                    onChange={event => edit('limits', { ...content.limits, [field.key]: event.target.valueAsNumber })}
                  />
                </div>
              ))}
              <div>
                <label htmlFor="proposal-feedback" className={label}>Feedback mode</label>
                <select id="proposal-feedback" className={control} disabled={readOnly} value={content.feedback} onChange={event => edit('feedback', event.target.value as ProblemFeedbackMode)}>
                  {Object.entries(feedbackOptions).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                </select>
              </div>
            </div>
          </section>

          {[true, false].map(sample => (
            <TestcaseGroup
              key={String(sample)}
              cases={cases.filter(test => test.sample === sample)}
              sample={sample}
              readOnly={readOnly}
              canAdd={cases.length < MAX_CASES}
              onAdd={() => addCase(sample)}
              onEdit={(id, patch) => setCases(previous => previous.map(test => test.rowId === id ? { ...test, ...patch } : test))}
              onRemove={id => setCases(previous => previous.filter(test => test.rowId !== id))}
            />
          ))}

          <MarkdownField name="Editorial" value={content.editorial ?? ''} readOnly={readOnly} onChange={value => edit('editorial', value)} />

          {!readOnly && (
            <div className="flex flex-wrap justify-end gap-2">
              <button type="submit" aria-label="Save draft" className="practice-btn-secondary">{save.isPending && !save.variables?.forReview ? 'Saving…' : 'Save draft'}</button>
              <button type="submit" value="review" aria-label="Submit for review" className="practice-btn-primary">{save.isPending && save.variables?.forReview ? 'Submitting…' : 'Submit for review'}</button>
            </div>
          )}
        </fieldset>
      </form>
    </>
  );
}

export function TeacherProblemEditorPage() {
  const { problemId } = useParams<{ problemId: string }>();
  const proposal = useQuery({
    queryKey: practiceKeys.teacherContribution(problemId ?? ''),
    queryFn: ({ signal }) => teacherProblemApi.detail(problemId!, signal),
    enabled: Boolean(problemId),
  });

  return (
    <WorkspaceLayout role="TEACHER" mainClassName="practice-page">
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-6 sm:px-8">
        <Link to="/teacher/problems" className="practice-btn-secondary"><ArrowLeft size={16} aria-hidden="true" /> My proposals</Link>
        <header className="atelier-page-head border-b border-slate-300">
          <div><h1>{problemId ? 'Problem proposal' : 'Propose a public problem'}</h1></div>
        </header>
        {problemId && proposal.isPending ? (
          <div role="status" aria-label="Loading problem proposal" className="space-y-3 motion-safe:animate-pulse">
            {[1, 2].map(row => <div key={row} aria-hidden="true" className="h-32 rounded-xl bg-slate-200" />)}
          </div>
        ) : problemId && !proposal.data && proposal.isError ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-rose-100 p-4 text-sm text-rose-900">
            <p>{classifyPracticeError(proposal.error).message}</p>
            <button type="button" aria-label="Retry" className="practice-btn-secondary" onClick={() => void proposal.refetch()}>Retry</button>
          </div>
        ) : (
          <ProblemEditorForm key={problemId ?? 'new'} proposal={proposal.data} />
        )}
      </div>
    </WorkspaceLayout>
  );
}
