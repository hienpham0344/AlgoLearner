import {
  MEMORY_LIMIT_MAX,
  MEMORY_LIMIT_MIN,
  TIME_LIMIT_MAX,
  TIME_LIMIT_MIN,
  type PracticeFormErrors,
  type PracticeFormValues,
  type PublishReadiness,
} from '../../utils/practiceValidation';
import type { PracticeStatus } from '../../types';

export type FocusSectionId =
  | 'overview'
  | 'statement'
  | 'configuration'
  | 'testcases'
  | 'starter';

export type FocusPreviewMode = 'split' | 'editor' | 'preview';

export type SectionValidationStatus = 'not-started' | 'incomplete' | 'valid' | 'error';

export interface FocusSectionMeta {
  id: FocusSectionId;
  label: string;
  optional: boolean;
}

export const FOCUS_SECTIONS: FocusSectionMeta[] = [
  { id: 'overview', label: 'Overview', optional: false },
  { id: 'statement', label: 'Statement', optional: true },
  { id: 'configuration', label: 'Configuration', optional: false },
  { id: 'testcases', label: 'Test cases', optional: false },
  { id: 'starter', label: 'Starter code', optional: true },
];

export interface ComputedSectionStatuses {
  statuses: Record<FocusSectionId, SectionValidationStatus>;
  readinessCompleted: number;
  readinessTotal: number;
  readyToPublish: boolean;
  readinessSummary: string;
}

/**
 * Derive honest per-section validation states and real publishing progress strictly
 * from actual field values, validation errors, and PracticeService testcase readiness rules.
 */
export function computeFocusValidationSummary(
  values: PracticeFormValues,
  errors: PracticeFormErrors,
  readiness: PublishReadiness,
  totalTestcases: number,
  isEditing: boolean,
): ComputedSectionStatuses {
  const trimmedTitle = values.title.trim();

  const overview: SectionValidationStatus = errors.title
    ? 'error'
    : trimmedTitle.length > 0
      ? 'valid'
      : 'not-started';

  // Statement is optional; empty remains 'not-started' rather than error/incomplete.
  const statement: SectionValidationStatus = errors.description
    ? 'error'
    : values.description.trim().length > 0
      ? 'valid'
      : 'not-started';

  const limitsValid =
    Number.isInteger(values.timeLimitMs) &&
    values.timeLimitMs >= TIME_LIMIT_MIN &&
    values.timeLimitMs <= TIME_LIMIT_MAX &&
    Number.isInteger(values.memoryLimitMb) &&
    values.memoryLimitMb >= MEMORY_LIMIT_MIN &&
    values.memoryLimitMb <= MEMORY_LIMIT_MAX;

  const configuration: SectionValidationStatus =
    errors.allowedLanguages || errors.timeLimitMs || errors.memoryLimitMb
      ? 'error'
      : values.allowedLanguages.length > 0 && limitsValid
        ? 'valid'
        : 'incomplete';

  const testcases: SectionValidationStatus = errors.testcases
    ? 'error'
    : totalTestcases === 0
      ? 'not-started'
      : readiness.ready
        ? 'valid'
        : 'incomplete';

  // Starter code auto-populates for selected languages; empty remains 'not-started' (optional).
  const hasAnyStarter = values.allowedLanguages.some(
    lang => (values.starterCode[lang] ?? '').trim().length > 0,
  );
  const starter: SectionValidationStatus = errors.starterCode
    ? 'error'
    : hasAnyStarter
      ? 'valid'
      : 'not-started';

  const checks = [
    trimmedTitle.length > 0 && !errors.title,
    values.allowedLanguages.length > 0 && limitsValid && !errors.allowedLanguages && !errors.timeLimitMs && !errors.memoryLimitMb,
    readiness.sampleCount >= 1,
    readiness.hiddenCount >= 1,
  ];
  const readinessCompleted = checks.filter(Boolean).length;
  const readinessTotal = checks.length;
  const readyToPublish = readinessCompleted === readinessTotal && !errors.description && !errors.starterCode && !errors.testcases;

  let readinessSummary: string;
  if (readyToPublish) {
    readinessSummary = isEditing ? 'All publish requirements met' : 'Ready to publish';
  } else {
    const missing: string[] = [];
    if (!trimmedTitle) missing.push('title');
    if (readiness.sampleCount < 1) missing.push('1 sample case');
    if (readiness.hiddenCount < 1) missing.push('1 hidden case');
    if (values.allowedLanguages.length === 0) missing.push('1 language');
    readinessSummary = missing.length > 0 ? `Missing ${missing.join(', ')}` : 'Check field validation';
  }

  return {
    statuses: { overview, statement, configuration, testcases, starter },
    readinessCompleted,
    readinessTotal,
    readyToPublish,
    readinessSummary,
  };
}

/** Map validation errors deterministically to the first section needing attention. */
export function resolveFirstInvalidSection(errors: PracticeFormErrors): FocusSectionId | null {
  if (errors.title) return 'overview';
  if (errors.description) return 'statement';
  if (errors.allowedLanguages || errors.timeLimitMs || errors.memoryLimitMb) return 'configuration';
  if (errors.testcases) return 'testcases';
  if (errors.starterCode) return 'starter';
  return null;
}

export type FocusSaveStatusTone = 'neutral' | 'dirty' | 'saving' | 'saved' | 'published' | 'error' | 'locked';

export interface FocusSaveStatus {
  label: string;
  tone: FocusSaveStatusTone;
  demoNote: string | null;
}

/**
 * Resolve truthful persistence state for the command header.
 * Never claims "Draft saved" before an entity actually exists or while changes are unsaved.
 */
export function computeFocusSaveStatus(params: {
  isEditing: boolean;
  isDirty: boolean;
  isSaving: boolean;
  hasSaveError: boolean;
  isArchivedLocked: boolean;
  persistedStatus?: PracticeStatus;
  isDemoMode: boolean;
}): FocusSaveStatus {
  const {
    isEditing,
    isDirty,
    isSaving,
    hasSaveError,
    isArchivedLocked,
    persistedStatus,
    isDemoMode,
  } = params;

  const demoNote = isDemoMode ? 'Demo mode (local session)' : null;

  if (isArchivedLocked) {
    return { label: 'Read-only archived', tone: 'locked', demoNote };
  }
  if (isSaving) {
    return { label: 'Saving…', tone: 'saving', demoNote };
  }
  if (hasSaveError) {
    return { label: 'Save failed', tone: 'error', demoNote };
  }
  if (isDirty) {
    return { label: 'Unsaved changes', tone: 'dirty', demoNote };
  }
  if (isEditing) {
    if (persistedStatus === 'PUBLISHED') {
      return { label: 'Published', tone: 'published', demoNote };
    }
    return { label: 'Draft saved', tone: 'saved', demoNote };
  }
  return { label: 'Unsaved draft', tone: 'neutral', demoNote };
}

