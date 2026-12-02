import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { apiClient } from '@/services/apiClient';
import { assignmentApi, assignmentError } from '@/features/classroom/assignments/api/assignmentApi';
import { assignmentKeys } from '@/features/classroom/assignments/api/assignmentKeys';
import { quizApi, quizError } from '@/features/classroom/quizzes/api/quizApi';
import { quizKeys } from '@/features/classroom/quizzes/api/quizKeys';
import type { ApiErrorResponse, ApiResponse } from '@/types/api';
import { gradebookKeys } from './gradebookKeys';
import type {
  AssignmentEvaluationRecord,
  OverrideAuditEntry,
  UnifiedOverrideTarget,
} from '../types';

export interface UnifiedOverrideInput {
  target: UnifiedOverrideTarget;
  attemptId?: string | null;
  score: number;
  reason: string;
}

export async function fetchAssignmentEvaluations(
  classId: string,
  assignmentId: string,
  attemptId: string,
  signal?: AbortSignal,
): Promise<AssignmentEvaluationRecord[]> {
  const response = await apiClient.get<ApiResponse<AssignmentEvaluationRecord[]>>(
    `/classrooms/${encodeURIComponent(classId)}/assignments/${encodeURIComponent(assignmentId)}/submissions/${encodeURIComponent(attemptId)}/evaluations`,
    { signal },
  );
  return response.data.data || [];
}

export async function fetchOverrideAuditTrail(
  target: UnifiedOverrideTarget,
  selectedAttemptId?: string | null,
  signal?: AbortSignal,
): Promise<OverrideAuditEntry[]> {
  if (target.sourceType === 'QUIZ') {
    const page = await quizApi.listGradeOverrides(
      target.classId,
      target.sourceId,
      target.studentId,
      0,
      50,
      signal,
    );
    return page.items.map(item => ({
      id: item.id,
      kind: 'OVERRIDE',
      actorId: item.actorId,
      previousScore: item.originalScore,
      newScore: item.finalScore,
      scaleUnit: '%',
      reason: item.reason,
      createdAt: item.createdAt,
    }));
  }

  const attemptId = selectedAttemptId ?? target.attemptId;
  if (!attemptId) return [];

  const evaluations = await fetchAssignmentEvaluations(
    target.classId,
    target.sourceId,
    attemptId,
    signal,
  );

  // Order newest generation first so recent overrides appear at the top.
  return [...evaluations].reverse().map((ev, index, list) => {
    const prev = list[index + 1];
    return {
      id: ev.id,
      kind: ev.kind,
      actorId: ev.actorId ?? null,
      previousScore: prev ? prev.finalScore : null,
      newScore: ev.finalScore,
      scaleUnit: 'pts',
      reason: ev.reason ?? null,
      createdAt: ev.createdAt ?? null,
      complete: ev.complete,
    };
  });
}

export function formatOverrideError(
  error: unknown,
  sourceType: UnifiedOverrideTarget['sourceType'],
): string {
  if (isAxiosError<ApiErrorResponse>(error)) {
    const code = error.response?.data?.errorCode;
    if (code === 'QUIZ_NO_GRADED_RESULT') {
      return 'This student has no submitted quiz attempt to override yet.';
    }
    if (code === 'CLASSROOM_ARCHIVED') {
      return 'This classroom is archived; grades are read-only.';
    }
  }
  return sourceType === 'ASSIGNMENT' ? assignmentError(error) : quizError(error);
}

export function useUnifiedGradeOverride(classId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ target, attemptId, score, reason }: UnifiedOverrideInput) => {
      if (target.sourceType === 'ASSIGNMENT') {
        const resolvedAttemptId = attemptId ?? target.attemptId;
        if (!resolvedAttemptId) {
          throw new Error('Select a submitted attempt before overriding an assignment score.');
        }
        await assignmentApi.overrideGrade(classId, target.sourceId, resolvedAttemptId, {
          overriddenScore: score,
          reason: reason.trim(),
        });
        return { sourceType: 'ASSIGNMENT' as const, attemptId: resolvedAttemptId };
      }

      const change = await quizApi.overrideGrade(classId, target.sourceId, target.studentId, {
        score,
        reason: reason.trim(),
      });
      return { sourceType: 'QUIZ' as const, change };
    },
    onSuccess: async (_result, variables) => {
      const { target, attemptId } = variables;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: gradebookKeys.classroom(classId) }),
        ...(target.sourceType === 'ASSIGNMENT'
          ? [
              queryClient.invalidateQueries({
                queryKey: assignmentKeys.submissions(classId, target.sourceId),
              }),
              queryClient.invalidateQueries({
                queryKey: assignmentKeys.detail(classId, target.sourceId),
              }),
              queryClient.invalidateQueries({
                queryKey: assignmentKeys.evaluations(
                  classId,
                  target.sourceId,
                  attemptId ?? target.attemptId ?? '',
                ),
              }),
            ]
          : [
              queryClient.invalidateQueries({
                queryKey: quizKeys.result(classId, target.sourceId, target.studentId),
              }),
              queryClient.invalidateQueries({
                queryKey: quizKeys.attemptList(classId, target.sourceId),
              }),
              queryClient.invalidateQueries({
                queryKey: quizKeys.gradeOverrides(classId, target.sourceId, target.studentId),
              }),
            ]),
      ]);
    },
  });
}

