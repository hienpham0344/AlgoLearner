import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { judgeApi } from '../api/judgeApi';
import { judgeKeys } from '../api/judgeKeys';
import type { JudgeProviderError, JudgeRejudgeRequest, JudgeRejudgeResponse } from '../types/judge';
import { parseJudgeError } from '../utils/judgeUtils';

interface UseJudgeRejudgeOptions {
  onSuccess?: (response: JudgeRejudgeResponse) => void;
  onError?: (error: JudgeProviderError) => void;
}

export function useJudgeRejudge(options: UseJudgeRejudgeOptions = {}) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const isAuthorized = user?.role === 'TEACHER' || user?.role === 'ADMIN';

  const mutation = useMutation<
    JudgeRejudgeResponse,
    JudgeProviderError,
    { submissionId: string; request?: JudgeRejudgeRequest }
  >({
    mutationFn: async ({ submissionId, request }) => {
      if (!isAuthorized) {
        const forbiddenErr: JudgeProviderError = {
          isProviderError: false,
          isTimeout: false,
          isRateLimit: false,
          isSandboxUnavailable: false,
          errorCode: 'FORBIDDEN_OPERATION',
          userMessage: 'Insufficient permissions: Only classroom teachers and system administrators can rejudge submissions.',
          status: 403,
        };
        throw forbiddenErr;
      }

      try {
        const res = await judgeApi.rejudgeSubmission(submissionId, request);
        return res.data;
      } catch (err: any) {
        throw parseJudgeError(err);
      }
    },
    onSuccess: (data, variables) => {
      // Invalidate relevant queries to fetch fresh rejudged status
      queryClient.invalidateQueries({ queryKey: judgeKeys.submission(variables.submissionId) });
      queryClient.invalidateQueries({ queryKey: judgeKeys.submissions() });
      options.onSuccess?.(data);
    },
    onError: err => {
      options.onError?.(err);
    },
  });

  return {
    rejudge: mutation.mutate,
    rejudgeAsync: mutation.mutateAsync,
    isRejudging: mutation.isPending,
    isAuthorized,
    error: mutation.error,
    reset: mutation.reset,
  };
}
