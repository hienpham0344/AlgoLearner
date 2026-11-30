import { useState, useRef, useCallback, useEffect } from 'react';
import { judgeApi } from '../api/judgeApi';
import type {
  JudgePipelineState,
  JudgeProviderError,
  JudgeRunRequest,
  JudgeRunResponse,
} from '../types/judge';
import { parseJudgeError } from '../utils/judgeUtils';

interface UseJudgeRunOptions {
  onSuccess?: (response: JudgeRunResponse) => void;
  onError?: (error: JudgeProviderError) => void;
}

export function useJudgeRun(options: UseJudgeRunOptions = {}) {
  const [pipelineState, setPipelineState] = useState<JudgePipelineState>('idle');
  const [result, setResult] = useState<JudgeRunResponse | null>(null);
  const [error, setError] = useState<JudgeProviderError | null>(null);

  // Concurrency & duplicate execution lock
  const isExecutingRef = useRef<boolean>(false);
  const lastRunTimestampRef = useRef<number>(0);
  const runTimestampsRef = useRef<number[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const runCode = useCallback(
    async (request: JudgeRunRequest): Promise<JudgeRunResponse | null> => {
      const now = Date.now();

      // 1. Guard against double-click / rapid concurrent invocations
      if (isExecutingRef.current) {
        return null;
      }
      if (now - lastRunTimestampRef.current < 400) {
        return null;
      }

      // 2. Client-side fair use rate limit check: max 5 runs per 60 seconds
      runTimestampsRef.current = runTimestampsRef.current.filter(ts => now - ts < 60_000);
      if (runTimestampsRef.current.length >= 5) {
        const rateLimitErr: JudgeProviderError = {
          isProviderError: false,
          isTimeout: false,
          isRateLimit: true,
          isSandboxUnavailable: false,
          errorCode: 'RATE_LIMIT_EXCEEDED',
          userMessage: 'Rate limit exceeded: You can run code at most 5 times per minute. Please wait a moment.',
          status: 429,
        };
        setError(rateLimitErr);
        setPipelineState('error');
        options.onError?.(rateLimitErr);
        return null;
      }

      // Acquire execution lock
      isExecutingRef.current = true;
      lastRunTimestampRef.current = now;
      runTimestampsRef.current.push(now);

      // Reset previous execution results to avoid displaying stale data
      setResult(null);
      setError(null);
      setPipelineState('queued');

      abortControllerRef.current = new AbortController();

      try {
        if (isMountedRef.current) {
          setPipelineState('running');
        }

        const response = await judgeApi.runCode(request);

        if (!isMountedRef.current) return null;

        const data = response.data;
        setResult(data);
        setError(null);

        if (data.status === 'TIME_LIMIT_EXCEEDED') {
          setPipelineState('timeout');
        } else if (
          data.status === 'SANDBOX_ERROR' ||
          data.status === 'INTERNAL_ERROR' ||
          data.status === 'JUDGE_ERROR'
        ) {
          setPipelineState('error');
        } else {
          setPipelineState('completed');
        }

        options.onSuccess?.(data);
        return data;
      } catch (err: any) {
        if (!isMountedRef.current) return null;

        const parsedError = parseJudgeError(err);
        setError(parsedError);
        setPipelineState(parsedError.isTimeout ? 'timeout' : 'error');
        options.onError?.(parsedError);
        return null;
      } finally {
        isExecutingRef.current = false;
        abortControllerRef.current = null;
      }
    },
    [options]
  );

  const reset = useCallback(() => {
    isExecutingRef.current = false;
    setPipelineState('idle');
    setResult(null);
    setError(null);
  }, []);

  return {
    pipelineState,
    result,
    error,
    isExecuting: pipelineState === 'queued' || pipelineState === 'running',
    runCode,
    reset,
  };
}
