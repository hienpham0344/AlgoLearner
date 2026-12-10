import { useState, useRef, useCallback, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { judgeApi } from '../api/judgeApi';
import { judgeKeys } from '../api/judgeKeys';
import type {
  JudgePipelineState,
  JudgeProviderError,
  JudgeSubmissionResponse,
  JudgeSubmitRequest,
} from '../types/judge';
import {
  isExecutingStatus,
  isTerminalStatus,
  parseJudgeError,
} from '../utils/judgeUtils';

interface UseJudgeSubmitOptions {
  onSuccess?: (submission: JudgeSubmissionResponse) => void;
  onError?: (error: JudgeProviderError) => void;
  onTerminal?: (submission: JudgeSubmissionResponse) => void;
}

export function useJudgeSubmit(options: UseJudgeSubmitOptions = {}) {
  const queryClient = useQueryClient();

  const [pipelineState, setPipelineState] = useState<JudgePipelineState>('idle');
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [submission, setSubmission] = useState<JudgeSubmissionResponse | null>(null);
  const [error, setError] = useState<JudgeProviderError | null>(null);

  // Concurrency and duplicate click locks
  const isSubmittingRef = useRef<boolean>(false);
  const lastSubmitTimeRef = useRef<number>(0);
  const lastSubmittedSignatureRef = useRef<string>('');
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isMountedRef = useRef<boolean>(true);

  const cleanupPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cleanupPolling();
    };
  }, [cleanupPolling]);

  const pollSubmission = useCallback(
    (id: string, problemId: string) => {
      cleanupPolling();

      let attempts = 0;
      const maxAttempts = 60; // 60 seconds max

      pollTimerRef.current = setInterval(async () => {
        attempts++;

        try {
          const res = await judgeApi.getSubmission(id);
          if (!isMountedRef.current) {
            cleanupPolling();
            return;
          }

          const current = res.data;
          setSubmission(current);

          // Update query cache for this submission
          queryClient.setQueryData(judgeKeys.submission(id), current);

          if (isExecutingStatus(current.status)) {
            setPipelineState(current.status === 'JUDGING' || current.status === 'RUNNING' ? 'running' : 'queued');
          } else if (isTerminalStatus(current.status)) {
            cleanupPolling();
            isSubmittingRef.current = false;

            if (current.status === 'TIME_LIMIT_EXCEEDED') {
              setPipelineState('timeout');
            } else if (
              current.status === 'SANDBOX_ERROR' ||
              current.status === 'INTERNAL_ERROR' ||
              current.status === 'JUDGE_ERROR'
            ) {
              setPipelineState('error');
            } else {
              setPipelineState('completed');
            }

            // Invalidate submission history for problem and classroom context
            queryClient.invalidateQueries({ queryKey: judgeKeys.submissionHistory(problemId) });
            queryClient.invalidateQueries({ queryKey: judgeKeys.submissions() });

            options.onTerminal?.(current);
          }

          if (attempts >= maxAttempts) {
            cleanupPolling();
            isSubmittingRef.current = false;
            if (!isTerminalStatus(current.status)) {
              setPipelineState('timeout');
            }
          }
        } catch (err) {
          if (!isMountedRef.current) return;
          // In case of transient network error during polling, keep polling up to maxAttempts
          if (attempts >= maxAttempts) {
            cleanupPolling();
            isSubmittingRef.current = false;
            const parsedErr = parseJudgeError(err);
            setError(parsedErr);
            setPipelineState('error');
            options.onError?.(parsedErr);
          }
        }
      }, 1000);
    },
    [cleanupPolling, options, queryClient]
  );

  const submitCode = useCallback(
    async (request: JudgeSubmitRequest): Promise<JudgeSubmissionResponse | null> => {
      const now = Date.now();
      const signature = `${request.problemId}:${request.sourceCode}`;

      // 1. Double-click & in-flight lock prevention
      if (isSubmittingRef.current) {
        return null;
      }
      if (now - lastSubmitTimeRef.current < 1000) {
        return null;
      }
      // Rapid identical submission debounce
      if (signature === lastSubmittedSignatureRef.current && now - lastSubmitTimeRef.current < 3000) {
        return null;
      }

      // Acquire lock
      isSubmittingRef.current = true;
      lastSubmitTimeRef.current = now;
      lastSubmittedSignatureRef.current = signature;

      // Clear previous submission state to avoid stale UI
      cleanupPolling();
      setSubmission(null);
      setError(null);
      setPipelineState('queued');

      try {
        const response = await judgeApi.submitCode(request);

        if (!isMountedRef.current) return null;

        const initialSubmission = response.data;
        setSubmissionId(initialSubmission.id);
        setSubmission(initialSubmission);

        queryClient.setQueryData(judgeKeys.submission(initialSubmission.id), initialSubmission);
        options.onSuccess?.(initialSubmission);

        // Start polling until terminal status
        pollSubmission(initialSubmission.id, request.problemId);

        return initialSubmission;
      } catch (err) {
        isSubmittingRef.current = false;
        cleanupPolling();

        if (!isMountedRef.current) return null;

        const parsedError = parseJudgeError(err);
        setError(parsedError);
        setPipelineState(parsedError.isTimeout ? 'timeout' : 'error');
        options.onError?.(parsedError);
        return null;
      }
    },
    [cleanupPolling, options, pollSubmission, queryClient]
  );

  const reset = useCallback(() => {
    cleanupPolling();
    isSubmittingRef.current = false;
    setPipelineState('idle');
    setSubmissionId(null);
    setSubmission(null);
    setError(null);
  }, [cleanupPolling]);

  return {
    pipelineState,
    submissionId,
    submission,
    error,
    isSubmitting: pipelineState === 'queued' || pipelineState === 'running',
    isTerminal: Boolean(submission && isTerminalStatus(submission.status)),
    submitCode,
    reset,
  };
}
