import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, RotateCcw } from 'lucide-react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useApiSource } from '@/components/BackendStatusBanner';
import { ClassroomLayout } from '@/features/classroom/components/ClassroomLayout';
import { ConfirmationModal } from '@/features/classroom/components/ConfirmationModal';
import { classroomApi, classroomKeys } from '@/features/classroom/api/classroomApi';
import { lessonApi, lessonKeys } from '@/features/classroom/lessons/api/lessonApi';
import { useAuth } from '@/hooks/useAuth';
import { resolveDemoFlags } from '@/services/apiSource';
import { classifyTeacherPracticeError, teacherPracticeApi } from '../api/teacherPracticeApi';
import { teacherPracticeKeys } from '../api/teacherPracticeKeys';
import { AuthoringLivePreview } from '../components/AuthoringLivePreview';
import { FocusCommandHeader } from '../components/focus/FocusCommandHeader';
import { FocusSectionNav } from '../components/focus/FocusSectionNav';
import { FocusSplitPane } from '../components/focus/FocusSplitPane';
import { FocusTestcasesSection } from '../components/focus/FocusTestcasesSection';
import { MarkdownStatementEditor } from '../components/focus/MarkdownStatementEditor';
import {
  computeFocusSaveStatus,
  computeFocusValidationSummary,
  resolveFirstInvalidSection,
  type FocusPreviewMode,
  type FocusSectionId,
} from '../components/focus/focusWorkspaceTypes';
import { LazyStarterEditor } from '../components/LazyStarterEditor';
import { FloatingPortalPopover } from '../components/studio/FloatingPortalPopover';
import type { PracticeLanguage, PracticeProblemType, TestcaseInput } from '../types';
import {
  formatCompactDateTimeUtc7,
  formatLanguageLabel,
  formatPracticeStatusLabel,
  formatProblemTypeLabel,
  runViewTransition,
} from '../utils/practiceFormatters';
import {
  buildCreatePracticePayload,
  buildUpdatePracticePayload,
  defaultStarterTemplate,
  evaluatePublishReadiness,
  MEMORY_LIMIT_MAX,
  MEMORY_LIMIT_MIN,
  STARTER_CODE_MAX,
  TIME_LIMIT_MAX,
  TIME_LIMIT_MIN,
  TITLE_MAX,
  validatePracticeForm,
  type PracticeFormErrors,
  type PracticeFormValues,
} from '../utils/practiceValidation';
import 'katex/dist/katex.min.css';
import '../styles/teacher-practice.css';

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
  const valueId = useId();
  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      const idx = Math.max(
        0,
        options.findIndex(opt => opt.value === value),
      );
      optionRefs.current[idx]?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, options, value]);

  const currentLabel = options.find(opt => opt.value === value)?.label ?? '';

  return (
    <div className="ps-field">
      <span id={labelId}>{labelText}</span>
      <div className="ps-popover-anchor ps-field-anchor">
        <button
          ref={triggerRef}
          type="button"
          className="ps-field-select-btn"
          aria-labelledby={`${labelId} ${valueId}`}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          disabled={disabled}
          onClick={() => setOpen(prev => !prev)}
        >
          <span id={valueId}>{currentLabel}</span>
          <ChevronDown size={14} aria-hidden="true" />
        </button>

        <FloatingPortalPopover
          id={listboxId}
          role="listbox"
          ariaLabelledBy={labelId}
          open={open}
          anchorEl={triggerRef.current}
          matchWidth
          maxHeight={260}
          onClose={() => setOpen(false)}
        >
          {options.map((opt, idx) => {
            const selected = opt.value === value;
            return (
              <button
                key={opt.value}
                ref={el => {
                  optionRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                aria-selected={selected}
                className="ps-portal-menu-item"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                onKeyDown={event => {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    optionRefs.current[(idx + 1) % options.length]?.focus();
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    optionRefs.current[(idx - 1 + options.length) % options.length]?.focus();
                  } else if (event.key === 'Home') {
                    event.preventDefault();
                    optionRefs.current[0]?.focus();
                  } else if (event.key === 'End') {
                    event.preventDefault();
                    optionRefs.current[options.length - 1]?.focus();
                  }
                }}
              >
                <span>{opt.label}</span>
                {selected && <Check size={14} aria-hidden="true" />}
              </button>
            );
          })}
        </FloatingPortalPopover>
      </div>
    </div>
  );
}

/**
 * AlgoLearn Focus Workspace — Dedicated IDE Authoring Environment
 * Unifies New Exercise & Edit Exercise into a persistent command header, secondary section
 * navigator, purpose-built Markdown/Code/Master-Detail Testcase editors, and resizable
 * live student document preview without nested scrolling or overlay clipping.
 */
export const TeacherPracticeEditorPage: React.FC = () => {
  const { id: classroomId = '', practiceId } = useParams<{ id: string; practiceId?: string }>();
  const isEditing = Boolean(practiceId);
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const apiSource = useApiSource();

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
  const [activeSection, setActiveSection] = useState<FocusSectionId>('overview');
  const [previewMode, setPreviewMode] = useState<FocusPreviewMode>('split');
  const [splitSupported, setSplitSupported] = useState(true);
  const [starterTab, setStarterTab] = useState<PracticeLanguage>('JAVA');
  const [errors, setErrors] = useState<PracticeFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [tcActionError, setTcActionError] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [hydrated, setHydrated] = useState(!isEditing);
  const [pendingLeaveUrl, setPendingLeaveUrl] = useState<string | null>(null);

  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const statementRef = useRef<HTMLTextAreaElement | null>(null);
  const timeInputRef = useRef<HTMLInputElement | null>(null);
  const memoryInputRef = useRef<HTMLInputElement | null>(null);
  const langGroupRef = useRef<HTMLDivElement | null>(null);

  const isTeacherRole = !user || user.role === 'TEACHER';

  const persona = {
    id: user?.id || '',
    username: user?.username || '',
    email: user?.email || '',
    fullName: user?.fullName || user?.username || 'Teacher',
    role: 'TEACHER' as const,
  };

  const token =
    typeof window !== 'undefined' ? window.localStorage.getItem('algolearner_token') : null;
  const { isDemoMode } = resolveDemoFlags({
    source: apiSource,
    mode: import.meta.env.MODE,
    token,
  });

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

  const submissionsPresenceQuery = useQuery({
    queryKey: teacherPracticeKeys.submissions(classroomId, practiceId ?? '', null, 0),
    queryFn: ({ signal }) =>
      teacherPracticeApi.classSubmissions(classroomId, practiceId!, { page: 0, size: 1 }, signal),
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
    setSubmitError(null);
    setValues(prev => ({ ...prev, [key]: value }));
    setErrors(prev => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key as keyof PracticeFormErrors];
      return next;
    });
  };

  const toggleLanguage = (lang: PracticeLanguage) => {
    setIsDirty(true);
    setSubmitError(null);
    setErrors(prev => ({ ...prev, allowedLanguages: undefined, starterCode: undefined }));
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
    setSubmitError(null);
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

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: teacherPracticeKeys.all });
  };

  const createMutation = useMutation({
    mutationFn: ({ publish }: { publish: boolean }) =>
      teacherPracticeApi.create(
        classroomId,
        buildCreatePracticePayload(values, publish, initialTestcases),
      ),
    onSuccess: async created => {
      setIsDirty(false);
      await invalidateAll();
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
      await invalidateAll();
      runViewTransition(() =>
        navigate(
          `/teacher/classrooms/${encodeURIComponent(classroomId)}/practice/${encodeURIComponent(updated.id)}`,
        ),
      );
    },
    onError: error => setSubmitError(classifyTeacherPracticeError(error).message),
  });

  const addTcMutation = useMutation({
    mutationFn: ({ input, rejudge }: { input: TestcaseInput; rejudge: boolean }) =>
      teacherPracticeApi.addTestcase(classroomId, practiceId!, input, rejudge),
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
    }) => teacherPracticeApi.updateTestcase(classroomId, practiceId!, testcaseId, input, rejudge),
    onSuccess: async () => {
      setTcActionError(null);
      await invalidateAll();
    },
    onError: error => setTcActionError(classifyTeacherPracticeError(error).message),
  });

  const deleteTcMutation = useMutation({
    mutationFn: ({ testcaseId, rejudge }: { testcaseId: string; rejudge: boolean }) =>
      teacherPracticeApi.deleteTestcase(classroomId, practiceId!, testcaseId, rejudge),
    onSuccess: async () => {
      setTcActionError(null);
      await invalidateAll();
    },
    onError: error => setTcActionError(classifyTeacherPracticeError(error).message),
  });

  const lessons = useMemo(() => lessonsQuery.data?.items ?? [], [lessonsQuery.data]);
  const selectedLessonTitle = lessons.find(l => l.id === values.lessonId)?.title ?? null;
  const activeStarterLang = values.allowedLanguages.includes(starterTab)
    ? starterTab
    : (values.allowedLanguages[0] ?? 'JAVA');

  const previewCases: TestcaseInput[] = useMemo(
    () =>
      isEditing
        ? (testcasesQuery.data ?? []).map(tc => ({
            input: tc.input,
            expectedOutput: tc.expectedOutput,
            sample: tc.sample,
            orderIndex: tc.orderIndex,
          }))
        : initialTestcases,
    [isEditing, testcasesQuery.data, initialTestcases],
  );

  const readiness = evaluatePublishReadiness(previewCases);
  const isArchivedLocked =
    classroomQuery.data?.status === 'ARCHIVED' || detailQuery.data?.status === 'ARCHIVED';
  const isSaving = createMutation.isPending || updateMutation.isPending;
  const isBusyServerTc =
    addTcMutation.isPending || updateTcMutation.isPending || deleteTcMutation.isPending;

  const validationSummary = useMemo(
    () =>
      computeFocusValidationSummary(
        values,
        errors,
        readiness,
        previewCases.length,
        isEditing,
      ),
    [values, errors, readiness, previewCases.length, isEditing],
  );

  const saveStatus = computeFocusSaveStatus({
    isEditing,
    isDirty,
    isSaving,
    hasSaveError: Boolean(submitError),
    isArchivedLocked,
    persistedStatus: detailQuery.data?.status,
    isDemoMode,
  });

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

  const focusInvalidField = (nextErrors: PracticeFormErrors, targetSection: FocusSectionId) => {
    setActiveSection(targetSection);
    if (previewMode === 'preview') {
      setPreviewMode(splitSupported ? 'split' : 'editor');
    }
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (nextErrors.title) titleInputRef.current?.focus();
        else if (nextErrors.description) statementRef.current?.focus();
        else if (nextErrors.timeLimitMs) timeInputRef.current?.focus();
        else if (nextErrors.memoryLimitMb) memoryInputRef.current?.focus();
        else if (nextErrors.allowedLanguages) langGroupRef.current?.focus();
      });
    });
  };

  const handleSave = async (publishImmediately: boolean) => {
    setSubmitError(null);
    const nextErrors = validatePracticeForm(values, isEditing ? undefined : initialTestcases);
    if (publishImmediately && !isEditing && !readiness.ready) {
      nextErrors.testcases = readiness.missingReasons.join(' ');
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const targetSection = resolveFirstInvalidSection(nextErrors) ?? 'overview';
      focusInvalidField(nextErrors, targetSection);
      return;
    }

    if (isEditing) {
      await updateMutation.mutateAsync();
    } else {
      await createMutation.mutateAsync({ publish: publishImmediately });
    }
  };

  const requestLeaveTo = (targetUrl: string) => {
    if (isDirty && !isSaving) {
      setPendingLeaveUrl(targetUrl);
      return;
    }
    runViewTransition(() => navigate(targetUrl));
  };

  if (isEditing && detailQuery.isPending) {
    return (
      <ClassroomLayout role="TEACHER" persona={persona} className="ps-focus-shell">
        <div className="ps-focus-studio ps-focus-loading">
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

  const activeEditorContent = (
    <div
      className="ps-focus-editor-scroll"
      role="tabpanel"
      id={`ps-focus-panel-${activeSection}`}
      aria-labelledby={`ps-focus-tab-${activeSection}`}
    >
      <div className="ps-focus-editor-inner" data-section={activeSection}>
        {isArchivedLocked && (
          <div className="ps-notice-strip" role="alert">
            Archived exercises or archived classrooms are read-only and cannot be modified.
          </div>
        )}

        {submitError && (
          <div role="alert" className="ps-inline-alert">
            {submitError}
          </div>
        )}

        {activeSection === 'overview' && (
          <div className="ps-focus-section-stack">
            <div className="ps-focus-title-doc">
              <div className="ps-focus-title-meta-row">
                <label htmlFor="ps-focus-title-input" className="ps-focus-field-kicker">
                  Exercise title *
                </label>
                <span className="ps-mono-val ps-focus-title-count">
                  {values.title.length} / {TITLE_MAX}
                </span>
              </div>
              <input
                ref={titleInputRef}
                id="ps-focus-title-input"
                type="text"
                className="ps-focus-doc-title-input"
                maxLength={TITLE_MAX}
                disabled={isArchivedLocked}
                value={values.title}
                onChange={event => updateField('title', event.target.value)}
                placeholder="Untitled exercise"
              />
              {errors.title && <small className="ps-field-error">{errors.title}</small>}
            </div>

            <div className="ps-focus-group-divider" />

            <div className="ps-focus-subsection">
              <h2 className="ps-focus-section-title">Organization & Execution Format</h2>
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
                  labelText="Linked lesson"
                  value={values.lessonId}
                  disabled={isArchivedLocked}
                  options={lessonOptions}
                  onChange={next => updateField('lessonId', next)}
                />
              </div>
            </div>

            {isEditing && detailQuery.data && (
              <>
                <div className="ps-focus-group-divider" />
                <dl className="ps-focus-record-facts" aria-label="Exercise metadata">
                  <div>
                    <dt>Lifecycle status</dt>
                    <dd>{formatPracticeStatusLabel(detailQuery.data.status)}</dd>
                  </div>
                  <div>
                    <dt>Testcase snapshot</dt>
                    <dd className="ps-mono-val">v{detailQuery.data.testcaseVersion}</dd>
                  </div>
                  <div>
                    <dt>Last saved</dt>
                    <dd>{formatCompactDateTimeUtc7(detailQuery.data.updatedAt)}</dd>
                  </div>
                </dl>
              </>
            )}
          </div>
        )}

        {activeSection === 'statement' && (
          <div className="ps-focus-section-stack ps-focus-statement-stack">
            <div className="ps-focus-section-top">
              <div>
                <h2 className="ps-focus-section-title">Problem statement</h2>
                <p className="ps-focus-section-subtitle">
                  Author in Markdown with live KaTeX rendering in Student preview.
                </p>
              </div>
            </div>

            <MarkdownStatementEditor
              textareaRef={statementRef}
              value={values.description}
              disabled={isArchivedLocked}
              error={errors.description}
              onChange={next => updateField('description', next)}
            />
          </div>
        )}

        {activeSection === 'configuration' && (
          <div className="ps-focus-section-stack">
            <div className="ps-focus-subsection">
              <h2 className="ps-focus-section-title">Supported programming languages</h2>
              <div
                ref={langGroupRef}
                tabIndex={-1}
                className="ps-lang-toggle-group"
                role="group"
                aria-label="Allowed programming languages"
              >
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
            </div>

            <div className="ps-focus-group-divider" />

            <div className="ps-focus-subsection">
              <h2 className="ps-focus-section-title">Sandbox execution limits</h2>
              <div className="ps-form-row-2">
                <label className="ps-field">
                  <span>
                    Time limit ({TIME_LIMIT_MIN}–{TIME_LIMIT_MAX})
                  </span>
                  <div className="ps-focus-unit-input">
                    <input
                      ref={timeInputRef}
                      id="ps-focus-time-input"
                      type="number"
                      inputMode="numeric"
                      min={TIME_LIMIT_MIN}
                      max={TIME_LIMIT_MAX}
                      disabled={isArchivedLocked}
                      value={values.timeLimitMs}
                      onWheel={event => event.currentTarget.blur()}
                      onChange={event =>
                        updateField(
                          'timeLimitMs',
                          event.target.value === '' ? 0 : Number(event.target.value),
                        )
                      }
                    />
                    <span className="ps-focus-unit-tag ps-mono-val" aria-hidden="true">
                      ms
                    </span>
                  </div>
                  {errors.timeLimitMs && (
                    <small className="ps-field-error">{errors.timeLimitMs}</small>
                  )}
                </label>

                <label className="ps-field">
                  <span>
                    Memory limit ({MEMORY_LIMIT_MIN}–{MEMORY_LIMIT_MAX})
                  </span>
                  <div className="ps-focus-unit-input">
                    <input
                      ref={memoryInputRef}
                      id="ps-focus-memory-input"
                      type="number"
                      inputMode="numeric"
                      min={MEMORY_LIMIT_MIN}
                      max={MEMORY_LIMIT_MAX}
                      disabled={isArchivedLocked}
                      value={values.memoryLimitMb}
                      onWheel={event => event.currentTarget.blur()}
                      onChange={event =>
                        updateField(
                          'memoryLimitMb',
                          event.target.value === '' ? 0 : Number(event.target.value),
                        )
                      }
                    />
                    <span className="ps-focus-unit-tag ps-mono-val" aria-hidden="true">
                      MB
                    </span>
                  </div>
                  {errors.memoryLimitMb && (
                    <small className="ps-field-error">{errors.memoryLimitMb}</small>
                  )}
                </label>
              </div>
            </div>

            <div className="ps-focus-group-divider" />

            <div className="ps-focus-subsection">
              <h2 className="ps-focus-section-title">Evaluation rules</h2>
              <dl className="ps-focus-record-facts" aria-label="Evaluation policy">
                <div>
                  <dt>Execution model</dt>
                  <dd>{formatProblemTypeLabel(values.problemType)}</dd>
                </div>
                <div>
                  <dt>Grading policy</dt>
                  <dd>Automated judge · Ungraded practice</dd>
                </div>
                <div>
                  <dt>Attempt limits</dt>
                  <dd>Unlimited student runs & submissions</dd>
                </div>
              </dl>
            </div>
          </div>
        )}

        {activeSection === 'testcases' && (
          <FocusTestcasesSection
            isEditing={isEditing}
            isArchivedLocked={isArchivedLocked}
            problemType={values.problemType}
            previewOpen={previewMode === 'split' && splitSupported}
            onCollapsePreview={() => setPreviewMode('editor')}
            initialTestcases={initialTestcases}
            initialError={errors.testcases}
            onChangeInitialTestcases={next => {
              setIsDirty(true);
              setErrors(prev => ({ ...prev, testcases: undefined }));
              setInitialTestcases(next);
            }}
            testcaseVersion={detailQuery.data?.testcaseVersion ?? 1}
            serverTestcases={testcasesQuery.data ?? []}
            hasExistingSubmissions={(submissionsPresenceQuery.data?.pagination.totalElements ?? 0) > 0}
            isBusyServer={isBusyServerTc}
            serverError={tcActionError}
            onAddServerTestcase={async (input, rejudge) => {
              await addTcMutation.mutateAsync({ input, rejudge });
            }}
            onUpdateServerTestcase={async (testcaseId, input, rejudge) => {
              await updateTcMutation.mutateAsync({ testcaseId, input, rejudge });
            }}
            onDeleteServerTestcase={async (testcaseId, rejudge) => {
              await deleteTcMutation.mutateAsync({ testcaseId, rejudge });
            }}
          />
        )}

        {activeSection === 'starter' && (
          <div id="ps-focus-starter-panel" className="ps-focus-section-stack ps-focus-starter-stack">
            <div className="ps-focus-section-top">
              <div>
                <h2 className="ps-focus-section-title">Starter code</h2>
                <p className="ps-focus-section-subtitle">
                  Each enabled language stores its own starter scaffold independently.
                </p>
              </div>
              {!isArchivedLocked && values.allowedLanguages.length > 0 && (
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
                  <span>Reset {formatLanguageLabel(activeStarterLang)}</span>
                </button>
              )}
            </div>

            {values.allowedLanguages.length === 0 ? (
              <div className="ps-focus-empty-box">
                <p className="ps-focus-empty-title">No programming language selected</p>
                <p className="ps-focus-empty-desc">
                  Enable at least one language in Configuration to edit starter code.
                </p>
                <button
                  type="button"
                  className="ps-btn-secondary ps-btn-sm"
                  onClick={() => setActiveSection('configuration')}
                >
                  Open Configuration
                </button>
              </div>
            ) : (
              <>
                <div className="ps-focus-starter-bar">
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
                  <span className="ps-mono-val ps-muted-cell">
                    {(values.starterCode[activeStarterLang] ?? '').length.toLocaleString()} /{' '}
                    {STARTER_CODE_MAX.toLocaleString()}
                  </span>
                </div>

                <div className="ps-focus-monaco-grow">
                  <LazyStarterEditor
                    language={activeStarterLang}
                    value={values.starterCode[activeStarterLang] ?? ''}
                    readOnly={isArchivedLocked}
                    height="380px"
                    wordWrap="off"
                    onChange={code =>
                      updateField('starterCode', {
                        ...values.starterCode,
                        [activeStarterLang]: code,
                      })
                    }
                  />
                </div>
                {errors.starterCode && <small className="ps-field-error">{errors.starterCode}</small>}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <ClassroomLayout
      role="TEACHER"
      persona={persona}
      className="ps-focus-shell"
    >
      <div className="ps-focus-studio">
        <FocusCommandHeader
          title={values.title}
          isEditing={isEditing}
          saveStatus={saveStatus}
          mode={previewMode}
          splitSupported={splitSupported}
          isSaving={isSaving}
          isArchivedLocked={isArchivedLocked}
          readiness={readiness}
          onBackToStudio={() => requestLeaveTo(libraryUrl)}
          onBackToDetail={isEditing ? () => requestLeaveTo(detailUrl) : undefined}
          onModeChange={setPreviewMode}
          onSaveDraftOrUpdate={() => void handleSave(false)}
          onCreateAndPublish={() => void handleSave(true)}
        />

        <div className="ps-focus-workbench">
          <FocusSectionNav
            activeSection={activeSection}
            validationSummary={validationSummary}
            testcaseCount={previewCases.length}
            isEditing={isEditing}
            onSelectSection={section => {
              setActiveSection(section);
              if (previewMode === 'preview' && !splitSupported) {
                setPreviewMode('editor');
              } else if (previewMode === 'preview') {
                setPreviewMode('split');
              }
            }}
          />

          <FocusSplitPane
            mode={previewMode}
            onSplitSupportChange={setSplitSupported}
            editor={activeEditorContent}
            preview={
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
                mode={previewMode}
                splitSupported={splitSupported}
                onModeChange={setPreviewMode}
              />
            }
          />
        </div>
      </div>

      <ConfirmationModal
        isOpen={pendingLeaveUrl !== null}
        title="Discard unsaved changes?"
        description="You have unsaved changes in Focus Workspace. Leaving now will discard edits not yet saved to the exercise."
        confirmLabel="Leave workspace"
        variant="warning"
        onCancel={() => setPendingLeaveUrl(null)}
        onConfirm={() => {
          const target = pendingLeaveUrl;
          setPendingLeaveUrl(null);
          setIsDirty(false);
          if (target) {
            runViewTransition(() => navigate(target));
          }
        }}
      />
    </ClassroomLayout>
  );
};
