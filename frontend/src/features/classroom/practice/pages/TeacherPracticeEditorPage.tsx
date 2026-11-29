import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { ClassroomLayout } from '@/features/classroom/components/ClassroomLayout';
import { classroomApi, classroomKeys } from '@/features/classroom/api/classroomApi';
import { lessonApi, lessonKeys } from '@/features/classroom/lessons/api/lessonApi';
import { useAuth } from '@/hooks/useAuth';
import { classifyTeacherPracticeError, teacherPracticeApi } from '../api/teacherPracticeApi';
import { teacherPracticeKeys } from '../api/teacherPracticeKeys';
import { AuthoringLivePreview } from '../components/AuthoringLivePreview';
import { LazyStarterEditor } from '../components/LazyStarterEditor';
import { PracticeHeader } from '../components/studio/PracticeHeader';
import type { PracticeLanguage, PracticeProblemType, TestcaseInput } from '../types';
import { formatLanguageLabel, runViewTransition } from '../utils/practiceFormatters';
import {
  buildCreatePracticePayload,
  buildUpdatePracticePayload,
  defaultStarterTemplate,
  evaluatePublishReadiness,
  MEMORY_LIMIT_MAX,
  MEMORY_LIMIT_MIN,
  TIME_LIMIT_MAX,
  TIME_LIMIT_MIN,
  validatePracticeForm,
  type PracticeFormErrors,
  type PracticeFormValues,
} from '../utils/practiceValidation';
import 'katex/dist/katex.min.css';
import '../styles/teacher-practice.css';

const MATH_SNIPPETS: Array<{ label: string; snippet: string }> = [
  { label: 'Inline $n$', snippet: '$n$' },
  { label: 'Range $1..10^5$', snippet: '$1 \\le n \\le 10^5$' },
  { label: 'Block $$', snippet: '\n$$\nx^2 + y^2 = z^2\n$$\n' },
  { label: 'Constraints', snippet: '\n### Constraints\n- $1 \\le n \\le 10^5$\n' },
];

interface FieldDropdownProps<T extends string> {
  labelText: string;
  value: T;
  disabled?: boolean;
  options: Array<{ value: T; label: string }>;
  onChange: (next: T) => void;
}

function FieldDropdown<T extends string>({
  labelText,
  value,
  disabled,
  options,
  onChange,
}: FieldDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const labelId = useId();
  const listboxId = useId();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const currentLabel = options.find(opt => opt.value === value)?.label ?? '';

  return (
    <div className="ps-field" ref={wrapRef}>
      <span id={labelId}>{labelText}</span>
      <div className="ps-popover-anchor">
        <button
          ref={triggerRef}
          type="button"
          className="ps-field-select-btn"
          aria-labelledby={labelId}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          disabled={disabled}
          onClick={() => setOpen(prev => !prev)}
        >
          <span>{currentLabel}</span>
          <ChevronDown size={14} aria-hidden="true" />
        </button>

        {open && (
          <div
            id={listboxId}
            role="listbox"
            aria-labelledby={labelId}
            className="ps-select-popover ps-field-popover"
          >
            {options.map(opt => {
              const selected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className="ps-select-option"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                >
                  <span>{opt.label}</span>
                  {selected && <Check size={14} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Create & Edit Exercise Studio
 * Typography-led authoring form with subtle section dividers and live student KaTeX preview.
 */
export const TeacherPracticeEditorPage: React.FC = () => {
  const { id: classroomId = '', practiceId } = useParams<{ id: string; practiceId?: string }>();
  const isEditing = Boolean(practiceId);
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [values, setValues] = useState<PracticeFormValues>(() => ({
    title: '',
    description: '',
    problemType: 'STANDARD_IO',
    lessonId: '',
    allowedLanguages: ['JAVA', 'PYTHON'],
    starterCode: {
      JAVA: defaultStarterTemplate('JAVA', 'STANDARD_IO'),
      PYTHON: defaultStarterTemplate('PYTHON', 'STANDARD_IO'),
    },
    timeLimitMs: 2000,
    memoryLimitMb: 256,
  }));
  const [initialTestcases, setInitialTestcases] = useState<TestcaseInput[]>([
    { input: '', expectedOutput: '', sample: true, orderIndex: 0 },
    { input: '', expectedOutput: '', sample: false, orderIndex: 1 },
  ]);
  const [starterTab, setStarterTab] = useState<PracticeLanguage>('JAVA');
  const [errors, setErrors] = useState<PracticeFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [hydrated, setHydrated] = useState(!isEditing);

  const isTeacherRole = !user || user.role === 'TEACHER';

  const persona = {
    id: user?.id || '',
    username: user?.username || '',
    email: user?.email || '',
    fullName: user?.fullName || user?.username || 'Teacher',
    role: 'TEACHER' as const,
  };

  const classroomQuery = useQuery({
    queryKey: classroomKeys.detail(classroomId),
    queryFn: () => classroomApi.get(classroomId),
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
    queryKey: teacherPracticeKeys.detail(classroomId, practiceId ?? ''),
    queryFn: ({ signal }) => teacherPracticeApi.get(classroomId, practiceId!, signal),
    enabled: Boolean(classroomId && isEditing && practiceId && isTeacherRole),
    retry: false,
  });

  const testcasesQuery = useQuery({
    queryKey: teacherPracticeKeys.testcases(classroomId, practiceId ?? ''),
    queryFn: ({ signal }) => teacherPracticeApi.listTestcases(classroomId, practiceId!, signal),
    enabled: Boolean(classroomId && isEditing && practiceId && isTeacherRole),
    retry: false,
  });

  useEffect(() => {
    if (!isEditing || hydrated || !detailQuery.data) return;
    const d = detailQuery.data;
    setValues({
      title: d.title,
      description: d.description ?? '',
      problemType: d.problemType,
      lessonId: d.lessonId ?? '',
      allowedLanguages: d.allowedLanguages,
      starterCode: d.starterCode ?? {},
      timeLimitMs: d.timeLimitMs,
      memoryLimitMb: d.memoryLimitMb,
    });
    if (d.allowedLanguages.length > 0) {
      setStarterTab(d.allowedLanguages[0]);
    }
    setHydrated(true);
  }, [isEditing, hydrated, detailQuery.data]);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const updateField = <K extends keyof PracticeFormValues>(key: K, value: PracticeFormValues[K]) => {
    setIsDirty(true);
    setValues(prev => ({ ...prev, [key]: value }));
  };

  const toggleLanguage = (lang: PracticeLanguage) => {
    setIsDirty(true);
    setValues(prev => {
      const exists = prev.allowedLanguages.includes(lang);
      const nextLanguages = exists
        ? prev.allowedLanguages.filter(l => l !== lang)
        : [...prev.allowedLanguages, lang];
      const nextStarter = { ...prev.starterCode };
      if (!exists && !nextStarter[lang]) {
        nextStarter[lang] = defaultStarterTemplate(lang, prev.problemType);
      }
      if (nextLanguages.length > 0 && !nextLanguages.includes(starterTab)) {
        setStarterTab(nextLanguages[0]);
      }
      return { ...prev, allowedLanguages: nextLanguages, starterCode: nextStarter };
    });
  };

  const changeProblemType = (nextType: PracticeProblemType) => {
    setIsDirty(true);
    setValues(prev => {
      const updatedStarter = { ...prev.starterCode };
      for (const lang of prev.allowedLanguages) {
        const currentCode = (prev.starterCode[lang] ?? '').trim();
        const prevDefault = defaultStarterTemplate(lang, prev.problemType).trim();
        if (!currentCode || currentCode === prevDefault) {
          updatedStarter[lang] = defaultStarterTemplate(lang, nextType);
        }
      }
      return { ...prev, problemType: nextType, starterCode: updatedStarter };
    });
  };

  const createMutation = useMutation({
    mutationFn: ({ publish }: { publish: boolean }) =>
      teacherPracticeApi.create(
        classroomId,
        buildCreatePracticePayload(values, publish, initialTestcases),
      ),
    onSuccess: async created => {
      setIsDirty(false);
      await queryClient.invalidateQueries({ queryKey: teacherPracticeKeys.all });
      runViewTransition(() =>
        navigate(
          `/teacher/classrooms/${encodeURIComponent(classroomId)}/practice/${encodeURIComponent(created.id)}`,
        ),
      );
    },
    onError: error => setSubmitError(classifyTeacherPracticeError(error).message),
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      teacherPracticeApi.update(
        classroomId,
        practiceId!,
        buildUpdatePracticePayload(values, detailQuery.data?.lessonId ?? null),
      ),
    onSuccess: async updated => {
      setIsDirty(false);
      await queryClient.invalidateQueries({ queryKey: teacherPracticeKeys.all });
      runViewTransition(() =>
        navigate(
          `/teacher/classrooms/${encodeURIComponent(classroomId)}/practice/${encodeURIComponent(updated.id)}`,
        ),
      );
    },
    onError: error => setSubmitError(classifyTeacherPracticeError(error).message),
  });

  const lessons = useMemo(() => lessonsQuery.data?.items ?? [], [lessonsQuery.data]);
  const selectedLessonTitle = lessons.find(l => l.id === values.lessonId)?.title ?? null;
  const activeStarterLang = values.allowedLanguages.includes(starterTab)
    ? starterTab
    : (values.allowedLanguages[0] ?? 'JAVA');

  const readiness = evaluatePublishReadiness(initialTestcases);
  const previewCases: TestcaseInput[] = isEditing
    ? (testcasesQuery.data ?? []).map(tc => ({
        input: tc.input,
        expectedOutput: tc.expectedOutput,
        sample: tc.sample,
        orderIndex: tc.orderIndex,
      }))
    : initialTestcases;

  const isArchivedLocked =
    classroomQuery.data?.status === 'ARCHIVED' || detailQuery.data?.status === 'ARCHIVED';
  const isSaving = createMutation.isPending || updateMutation.isPending;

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

  const handleSave = async (publishImmediately: boolean) => {
    setSubmitError(null);
    const nextErrors = validatePracticeForm(values, isEditing ? undefined : initialTestcases);
    if (publishImmediately && !isEditing && !readiness.ready) {
      nextErrors.testcases = readiness.missingReasons.join(' ');
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    if (isEditing) {
      await updateMutation.mutateAsync();
    } else {
      await createMutation.mutateAsync({ publish: publishImmediately });
    }
  };

  if (isEditing && detailQuery.isPending) {
    return (
      <ClassroomLayout role="TEACHER" persona={persona} breadcrumbChild="Edit exercise">
        <div className="ps-studio">
          <div className="ps-skeleton-list" role="status">
            <div className="ps-skeleton-strip" />
            <div className="ps-skeleton-row" />
            <div className="ps-skeleton-block" />
            <span className="sr-only">Loading exercise configuration…</span>
          </div>
        </div>
      </ClassroomLayout>
    );
  }

  const libraryUrl = `/teacher/classrooms/${encodeURIComponent(classroomId)}/practice`;
  const detailUrl = practiceId ? `${libraryUrl}/${encodeURIComponent(practiceId)}` : libraryUrl;

  const lessonOptions = [
    { value: '', label: 'Independent exercise (no lesson link)' },
    ...lessons.map(l => ({ value: l.id, label: `${l.title} (${l.status})` })),
  ];

  return (
    <ClassroomLayout
      role="TEACHER"
      persona={persona}
      breadcrumbChild={isEditing ? 'Edit exercise' : 'New exercise'}
    >
      <div className="ps-studio">
        <PracticeHeader
          breadcrumbs={[
            { label: 'Practice Studio', to: libraryUrl },
            ...(isEditing && detailQuery.data
              ? [{ label: detailQuery.data.title, to: detailUrl }]
              : []),
          ]}
          title={isEditing ? 'Edit exercise' : 'New exercise'}
          description="Configure statement, sandbox execution limits, and starter code with live Student preview."
          actions={
            isEditing ? (
              <button
                type="button"
                className="ps-btn-primary"
                disabled={isSaving || isArchivedLocked}
                onClick={() => void handleSave(false)}
              >
                {isSaving ? 'Saving…' : 'Save changes'}
              </button>
            ) : (
              <div className="ps-detail-actions">
                <button
                  type="button"
                  className="ps-btn-secondary"
                  disabled={isSaving || isArchivedLocked}
                  onClick={() => void handleSave(false)}
                >
                  {isSaving ? 'Creating…' : 'Save as Draft'}
                </button>
                <button
                  type="button"
                  className="ps-btn-primary"
                  disabled={isSaving || isArchivedLocked || !readiness.ready}
                  title={
                    readiness.ready
                      ? 'Create and publish immediately'
                      : readiness.missingReasons.join(' ')
                  }
                  onClick={() => void handleSave(true)}
                >
                  Create & Publish
                </button>
              </div>
            )
          }
        />

        {isArchivedLocked && (
          <div className="ps-notice-strip" role="alert">
            Archived exercises or archived classrooms are read-only and cannot be edited.
          </div>
        )}

        {submitError && (
          <div role="alert" className="ps-inline-alert">
            {submitError}
          </div>
        )}

        <div className="ps-author-split">
          <form
            className="ps-author-form"
            onSubmit={event => {
              event.preventDefault();
              void handleSave(false);
            }}
          >
            <section className="ps-author-section">
              <h2 className="ps-author-heading">Identity & Lesson</h2>

              <label className="ps-field">
                <span>Exercise title *</span>
                <input
                  type="text"
                  maxLength={255}
                  disabled={isArchivedLocked}
                  value={values.title}
                  onChange={event => updateField('title', event.target.value)}
                  placeholder="e.g. Disjoint Interval Consolidation"
                />
                {errors.title && <small className="ps-field-error">{errors.title}</small>}
              </label>

              <div className="ps-form-row-2">
                <FieldDropdown
                  labelText="Problem format"
                  value={values.problemType}
                  disabled={isArchivedLocked}
                  options={[
                    { value: 'STANDARD_IO', label: 'Standard I/O (stdin / stdout)' },
                    { value: 'FUNCTION_METHOD', label: 'Function / Method signature' },
                  ]}
                  onChange={next => changeProblemType(next as PracticeProblemType)}
                />

                <FieldDropdown
                  labelText="Linked lesson (optional)"
                  value={values.lessonId}
                  disabled={isArchivedLocked}
                  options={lessonOptions}
                  onChange={next => updateField('lessonId', next)}
                />
              </div>
            </section>

            <section className="ps-author-section">
              <div className="ps-author-head-row">
                <h2 className="ps-author-heading">Problem statement</h2>
                <div className="ps-snippet-strip">
                  {MATH_SNIPPETS.map(item => (
                    <button
                      key={item.label}
                      type="button"
                      className="ps-snippet-btn"
                      disabled={isArchivedLocked}
                      onClick={() => updateField('description', `${values.description}${item.snippet}`)}
                    >
                      + {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="ps-field">
                <span className="sr-only">Problem statement Markdown</span>
                <textarea
                  rows={10}
                  disabled={isArchivedLocked}
                  value={values.description}
                  onChange={event => updateField('description', event.target.value)}
                  placeholder="Write problem statement in Markdown with $1 \le n \le 10^5$ KaTeX formulas…"
                />
                {errors.description && <small className="ps-field-error">{errors.description}</small>}
              </label>
            </section>

            <section className="ps-author-section">
              <h2 className="ps-author-heading">Sandbox & Starter code</h2>

              <div className="ps-lang-toggle-group" role="group" aria-label="Allowed programming languages">
                {(['JAVA', 'PYTHON'] as const).map(lang => {
                  const selected = values.allowedLanguages.includes(lang);
                  return (
                    <button
                      key={lang}
                      type="button"
                      className="ps-choice-btn"
                      disabled={isArchivedLocked}
                      aria-pressed={selected}
                      onClick={() => toggleLanguage(lang)}
                    >
                      {formatLanguageLabel(lang)}
                    </button>
                  );
                })}
              </div>
              {errors.allowedLanguages && (
                <small className="ps-field-error">{errors.allowedLanguages}</small>
              )}

              <div className="ps-form-row-2">
                <label className="ps-field">
                  <span>
                    Time limit ({TIME_LIMIT_MIN}–{TIME_LIMIT_MAX} ms)
                  </span>
                  <input
                    type="number"
                    min={TIME_LIMIT_MIN}
                    max={TIME_LIMIT_MAX}
                    disabled={isArchivedLocked}
                    value={values.timeLimitMs}
                    onChange={event => updateField('timeLimitMs', Number(event.target.value) || 0)}
                  />
                  {errors.timeLimitMs && <small className="ps-field-error">{errors.timeLimitMs}</small>}
                </label>

                <label className="ps-field">
                  <span>
                    Memory limit ({MEMORY_LIMIT_MIN}–{MEMORY_LIMIT_MAX} MB)
                  </span>
                  <input
                    type="number"
                    min={MEMORY_LIMIT_MIN}
                    max={MEMORY_LIMIT_MAX}
                    disabled={isArchivedLocked}
                    value={values.memoryLimitMb}
                    onChange={event => updateField('memoryLimitMb', Number(event.target.value) || 0)}
                  />
                  {errors.memoryLimitMb && (
                    <small className="ps-field-error">{errors.memoryLimitMb}</small>
                  )}
                </label>
              </div>

              {values.allowedLanguages.length > 0 && (
                <div className="ps-starter-editor-block">
                  <div className="ps-author-head-row">
                    <div className="ps-inline-lang-tabs" role="tablist" aria-label="Starter template language">
                      {values.allowedLanguages.map(lang => (
                        <button
                          key={lang}
                          type="button"
                          role="tab"
                          aria-selected={activeStarterLang === lang}
                          className="ps-lang-link"
                          data-active={activeStarterLang === lang ? 'true' : 'false'}
                          onClick={() => setStarterTab(lang)}
                        >
                          {formatLanguageLabel(lang)}
                        </button>
                      ))}
                    </div>

                    {!isArchivedLocked && (
                      <button
                        type="button"
                        className="ps-inline-reset"
                        onClick={() =>
                          updateField('starterCode', {
                            ...values.starterCode,
                            [activeStarterLang]: defaultStarterTemplate(
                              activeStarterLang,
                              values.problemType,
                            ),
                          })
                        }
                      >
                        <RotateCcw size={12} aria-hidden="true" />
                        <span>Reset template</span>
                      </button>
                    )}
                  </div>

                  <LazyStarterEditor
                    language={activeStarterLang}
                    value={values.starterCode[activeStarterLang] ?? ''}
                    readOnly={isArchivedLocked}
                    height={250}
                    onChange={code =>
                      updateField('starterCode', {
                        ...values.starterCode,
                        [activeStarterLang]: code,
                      })
                    }
                  />
                  {errors.starterCode && <small className="ps-field-error">{errors.starterCode}</small>}
                </div>
              )}
            </section>

            {!isEditing && (
              <section className="ps-author-section">
                <div className="ps-author-head-row">
                  <div>
                    <h2 className="ps-author-heading">Initial testcases ({initialTestcases.length})</h2>
                    <p className="ps-section-subtitle">
                      At least 1 visible sample + 1 hidden judge testcase are required to publish.
                    </p>
                  </div>
                  <div className="ps-detail-actions">
                    <button
                      type="button"
                      className="ps-btn-secondary ps-btn-sm"
                      onClick={() =>
                        setInitialTestcases(prev => [
                          ...prev,
                          { input: '', expectedOutput: '', sample: true, orderIndex: prev.length },
                        ])
                      }
                    >
                      <Plus size={13} aria-hidden="true" />
                      <span>Sample</span>
                    </button>
                    <button
                      type="button"
                      className="ps-btn-secondary ps-btn-sm"
                      onClick={() =>
                        setInitialTestcases(prev => [
                          ...prev,
                          { input: '', expectedOutput: '', sample: false, orderIndex: prev.length },
                        ])
                      }
                    >
                      <Plus size={13} aria-hidden="true" />
                      <span>Hidden</span>
                    </button>
                  </div>
                </div>

                {errors.testcases && <small className="ps-field-error">{errors.testcases}</small>}

                <div className="ps-init-tc-stack">
                  {initialTestcases.map((tc, index) => (
                    <div key={index} className="ps-init-tc-item">
                      <div className="ps-init-tc-head">
                        <span className="ps-mono-val">Case {index + 1}</span>
                        <div className="ps-init-tc-controls">
                          <button
                            type="button"
                            className="ps-choice-btn ps-choice-sm"
                            aria-pressed={tc.sample}
                            onClick={() =>
                              setInitialTestcases(prev =>
                                prev.map((row, i) =>
                                  i === index ? { ...row, sample: !row.sample } : row,
                                ),
                              )
                            }
                          >
                            {tc.sample ? 'Visible (Sample)' : 'Hidden (Judge)'}
                          </button>
                          <button
                            type="button"
                            className="ps-icon-btn ps-icon-danger"
                            aria-label={`Remove testcase ${index + 1}`}
                            onClick={() =>
                              setInitialTestcases(prev => prev.filter((_, i) => i !== index))
                            }
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <div className="ps-form-row-2">
                        <label className="ps-field">
                          <span>Input</span>
                          <textarea
                            rows={3}
                            className="ps-mono-textarea"
                            value={tc.input}
                            onChange={event =>
                              setInitialTestcases(prev =>
                                prev.map((row, i) =>
                                  i === index ? { ...row, input: event.target.value } : row,
                                ),
                              )
                            }
                          />
                        </label>
                        <label className="ps-field">
                          <span>Expected Output</span>
                          <textarea
                            rows={3}
                            className="ps-mono-textarea"
                            value={tc.expectedOutput}
                            onChange={event =>
                              setInitialTestcases(prev =>
                                prev.map((row, i) =>
                                  i === index ? { ...row, expectedOutput: event.target.value } : row,
                                ),
                              )
                            }
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </form>

          <AuthoringLivePreview
            title={values.title}
            description={values.description}
            problemType={values.problemType}
            allowedLanguages={values.allowedLanguages}
            starterCode={values.starterCode}
            timeLimitMs={values.timeLimitMs}
            memoryLimitMb={values.memoryLimitMb}
            lessonTitle={selectedLessonTitle}
            testcases={previewCases}
          />
        </div>
      </div>
    </ClassroomLayout>
  );
};
