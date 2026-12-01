import type {
  CreatePracticeInput,
  PracticeLanguage,
  PracticeProblemType,
  PracticeStatus,
  TeacherTestcase,
  TestcaseInput,
  UpdatePracticeInput,
} from '../types';

export const TIME_LIMIT_MIN = 100;
export const TIME_LIMIT_MAX = 5000;
export const MEMORY_LIMIT_MIN = 16;
export const MEMORY_LIMIT_MAX = 512;
export const TITLE_MAX = 255;
export const DESCRIPTION_MAX = 10_000;
export const STARTER_CODE_MAX = 20_000;
export const TESTCASE_IO_MAX = 100_000;

export interface PracticeFormValues {
  title: string;
  description: string;
  problemType: PracticeProblemType;
  lessonId: string;
  allowedLanguages: PracticeLanguage[];
  starterCode: Partial<Record<PracticeLanguage, string>>;
  timeLimitMs: number;
  memoryLimitMb: number;
}

export interface PracticeFormErrors {
  title?: string;
  description?: string;
  allowedLanguages?: string;
  timeLimitMs?: string;
  memoryLimitMb?: string;
  starterCode?: string;
  testcases?: string;
}

export interface PublishReadiness {
  ready: boolean;
  sampleCount: number;
  hiddenCount: number;
  missingReasons: string[];
}

export function defaultStarterTemplate(
  language: PracticeLanguage,
  problemType: PracticeProblemType,
): string {
  if (language === 'JAVA') {
    if (problemType === 'FUNCTION_METHOD') {
      return [
        'class Solution {',
        '    public int solve(int[] nums) {',
        '        // Write your solution here',
        '        return 0;',
        '    }',
        '}',
        '',
      ].join('\n');
    }
    return [
      'import java.io.*;',
      'import java.util.*;',
      '',
      'public class Main {',
      '    public static void main(String[] args) throws Exception {',
      '        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));',
      '        // Write your solution here',
      '    }',
      '}',
      '',
    ].join('\n');
  }

  if (problemType === 'FUNCTION_METHOD') {
    return [
      'def solve(nums: list[int]) -> int:',
      '    # Write your solution here',
      '    return 0',
      '',
    ].join('\n');
  }

  return [
    'import sys',
    '',
    'def main() -> None:',
    '    data = sys.stdin.read().strip()',
    '    # Write your solution here',
    '',
    'if __name__ == "__main__":',
    '    main()',
    '',
  ].join('\n');
}

/** Keep starter code only for selected languages so updates mirror PracticeService sanitization. */
export function pruneStarterCode(
  starterCode: Partial<Record<PracticeLanguage, string>>,
  allowedLanguages: PracticeLanguage[],
): Partial<Record<PracticeLanguage, string>> {
  const allowed = new Set<PracticeLanguage>(allowedLanguages);
  const pruned: Partial<Record<PracticeLanguage, string>> = {};
  for (const lang of allowed) {
    const code = starterCode[lang];
    if (typeof code === 'string') {
      pruned[lang] = code;
    }
  }
  return pruned;
}

export function validatePracticeForm(
  values: PracticeFormValues,
  initialTestcases?: TestcaseInput[],
): PracticeFormErrors {
  const errors: PracticeFormErrors = {};
  const trimmedTitle = values.title.trim();

  if (!trimmedTitle) {
    errors.title = 'Title is required.';
  } else if (trimmedTitle.length > TITLE_MAX) {
    errors.title = `Title cannot exceed ${TITLE_MAX} characters.`;
  }

  if (values.description.length > DESCRIPTION_MAX) {
    errors.description = `Statement cannot exceed ${DESCRIPTION_MAX.toLocaleString()} characters.`;
  }

  if (values.allowedLanguages.length === 0) {
    errors.allowedLanguages = 'Select at least one allowed programming language.';
  }

  if (
    !Number.isInteger(values.timeLimitMs) ||
    values.timeLimitMs < TIME_LIMIT_MIN ||
    values.timeLimitMs > TIME_LIMIT_MAX
  ) {
    errors.timeLimitMs = `Time limit must be an integer between ${TIME_LIMIT_MIN} and ${TIME_LIMIT_MAX} ms.`;
  }

  if (
    !Number.isInteger(values.memoryLimitMb) ||
    values.memoryLimitMb < MEMORY_LIMIT_MIN ||
    values.memoryLimitMb > MEMORY_LIMIT_MAX
  ) {
    errors.memoryLimitMb = `Memory limit must be an integer between ${MEMORY_LIMIT_MIN} and ${MEMORY_LIMIT_MAX} MB.`;
  }

  for (const lang of values.allowedLanguages) {
    const code = values.starterCode[lang] ?? '';
    if (code.length > STARTER_CODE_MAX) {
      errors.starterCode = `Starter code for ${lang} exceeds ${STARTER_CODE_MAX.toLocaleString()} characters.`;
      break;
    }
  }

  if (initialTestcases) {
    if (initialTestcases.length > 100) {
      errors.testcases = 'A practice can define at most 100 testcases at creation time.';
    } else {
      for (const tc of initialTestcases) {
        if (tc.input.length > TESTCASE_IO_MAX || tc.expectedOutput.length > TESTCASE_IO_MAX) {
          errors.testcases = `Each testcase input and expected output must be ${TESTCASE_IO_MAX.toLocaleString()} characters or fewer.`;
          break;
        }
      }
    }
  }

  return errors;
}

export function validateTestcaseInput(input: TestcaseInput): {
  input?: string;
  expectedOutput?: string;
} {
  const errors: { input?: string; expectedOutput?: string } = {};
  if (input.input.length > TESTCASE_IO_MAX) {
    errors.input = `Input cannot exceed ${TESTCASE_IO_MAX.toLocaleString()} characters.`;
  }
  if (input.expectedOutput.length > TESTCASE_IO_MAX) {
    errors.expectedOutput = `Expected output cannot exceed ${TESTCASE_IO_MAX.toLocaleString()} characters.`;
  }
  return errors;
}

/** PracticeService requires at least 1 sample testcase and 1 hidden testcase to publish. */
export function evaluatePublishReadiness(
  testcases: Array<Pick<TeacherTestcase, 'sample'> | Pick<TestcaseInput, 'sample'>>,
): PublishReadiness {
  const sampleCount = testcases.filter(tc => tc.sample).length;
  const hiddenCount = testcases.filter(tc => !tc.sample).length;
  const missingReasons: string[] = [];

  if (sampleCount < 1) {
    missingReasons.push('Add at least 1 sample testcase (visible in preview & RUN).');
  }
  if (hiddenCount < 1) {
    missingReasons.push('Add at least 1 hidden testcase (kept secret for official SUBMIT grading).');
  }

  return {
    ready: sampleCount >= 1 && hiddenCount >= 1,
    sampleCount,
    hiddenCount,
    missingReasons,
  };
}

export function isPracticeEditable(
  practiceStatus: PracticeStatus,
  classroomArchived: boolean,
): boolean {
  return practiceStatus !== 'ARCHIVED' && !classroomArchived;
}

export function buildCreatePracticePayload(
  values: PracticeFormValues,
  publishImmediately: boolean,
  testcases: TestcaseInput[],
): CreatePracticeInput {
  return {
    title: values.title.trim(),
    description: values.description.trim() || undefined,
    problemType: values.problemType,
    lessonId: values.lessonId.trim() || null,
    allowedLanguages: values.allowedLanguages,
    starterCode: pruneStarterCode(values.starterCode, values.allowedLanguages),
    timeLimitMs: values.timeLimitMs,
    memoryLimitMb: values.memoryLimitMb,
    status: publishImmediately ? 'PUBLISHED' : 'DRAFT',
    testcases: testcases.map((tc, index) => ({
      input: tc.input,
      expectedOutput: tc.expectedOutput,
      sample: tc.sample,
      orderIndex: tc.orderIndex ?? index,
    })),
  };
}

/** Build PATCH payload adhering strictly to PracticeService lessonId vs clearLessonId exclusion. */
export function buildUpdatePracticePayload(
  values: PracticeFormValues,
  previousLessonId: string | null,
): UpdatePracticeInput {
  const nextLessonId = values.lessonId.trim() || null;
  const payload: UpdatePracticeInput = {
    title: values.title.trim(),
    description: values.description,
    problemType: values.problemType,
    allowedLanguages: values.allowedLanguages,
    starterCode: pruneStarterCode(values.starterCode, values.allowedLanguages),
    timeLimitMs: values.timeLimitMs,
    memoryLimitMb: values.memoryLimitMb,
  };

  if (nextLessonId === null && previousLessonId !== null) {
    payload.clearLessonId = true;
  } else if (nextLessonId !== null) {
    payload.lessonId = nextLessonId;
  }

  return payload;
}

