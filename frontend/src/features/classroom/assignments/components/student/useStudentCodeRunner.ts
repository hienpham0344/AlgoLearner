import { useEffect, useRef, useState } from 'react';
import { isExecutingStatus } from '@/features/judge/utils/judgeUtils';
import { apiClient } from '@/services/apiClient';
import type { ApiResponse } from '@/types/api';
import { assignmentApi, assignmentError } from '../../api/assignmentApi';
import type { EvaluationResult } from '../../types';

export type StudentCodeRunStatus = 'IDLE' | 'RUNNING' | 'POLLING' | 'SUCCESS' | 'ERROR';
export type StudentCodeRunResult = EvaluationResult & { runtimeMs?: number | null };

const MAX_POLLS = 15;
const POLL_INTERVAL_MS = 2000;

export function useStudentCodeRunner(classId: string, assignmentId: string, attemptId: string) {
  const [status, setStatus] = useState<StudentCodeRunStatus>('IDLE');
  const [result, setResult] = useState<StudentCodeRunResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [runInput, setRunInput] = useState<string | undefined>();
  const runId = useRef(0);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const request = useRef<AbortController | undefined>(undefined);

  useEffect(() => () => {
    runId.current += 1;
    clearTimeout(timeout.current);
    request.current?.abort();
    request.current = undefined;
  }, [classId, assignmentId, attemptId]);

  const run = async (questionId: string, source: string, customInput?: string) => {
    if (request.current) return;

    const id = ++runId.current;
    const controller = new AbortController();
    request.current = controller;
    setStatus('RUNNING');
    setResult(null);
    setErrorMessage(null);
    setRunInput(customInput);

    const fail = (error: unknown) => {
      if (id !== runId.current) return;
      request.current = undefined;
      setStatus('ERROR');
      setErrorMessage(assignmentError(error));
    };

    try {
      const { data } = await apiClient.post<ApiResponse<string>>(
        `/classrooms/${encodeURIComponent(classId)}/assignments/${encodeURIComponent(assignmentId)}/attempts/${encodeURIComponent(attemptId)}/runs`,
        { questionId, source, ...(customInput !== undefined ? { customInput } : {}) },
        { signal: controller.signal },
      );
      if (id !== runId.current) return;
      setStatus('POLLING');

      const poll = async (attempt: number) => {
        try {
          const evaluation = await assignmentApi.getJobResult(classId, assignmentId, attemptId, data.data, controller.signal);
          if (id !== runId.current) return;
          if (!isExecutingStatus(evaluation.verdict)) {
            request.current = undefined;
            setResult(evaluation);
            setStatus('SUCCESS');
            return;
          }
          if (attempt === MAX_POLLS) {
            fail(new Error('Code evaluation is still in progress. Please run again.'));
            return;
          }
        } catch (error) {
          if (id !== runId.current) return;
          if (attempt === MAX_POLLS) {
            fail(error);
            return;
          }
        }

        timeout.current = setTimeout(() => void poll(attempt + 1), POLL_INTERVAL_MS);
      };

      timeout.current = setTimeout(() => void poll(1), POLL_INTERVAL_MS);
    } catch (error) {
      fail(error);
    }
  };

  return { status, result, errorMessage, runInput, run };
}
