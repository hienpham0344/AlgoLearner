import { useQuery } from '@tanstack/react-query';
import { judgeApi } from '../api/judgeApi';
import { judgeKeys } from '../api/judgeKeys';
import type { JudgeSubmissionResponse } from '../types/judge';
import { getJudgeErrorStatus, isExecutingStatus } from '../utils/judgeUtils';

interface UseJudgeSubmissionOptions {
  pollingIntervalMs?: number;
  enabled?: boolean;
}

export function useJudgeSubmission(
  submissionId: string | null | undefined,
  options: UseJudgeSubmissionOptions = {}
) {
  const { pollingIntervalMs = 1000, enabled = true } = options;

  return useQuery({
    queryKey: judgeKeys.submission(submissionId || ''),
    queryFn: async () => {
      if (!submissionId) throw new Error('Submission ID is required');
      const res = await judgeApi.getSubmission(submissionId);
      return res.data;
    },
    enabled: Boolean(submissionId) && enabled,
    refetchInterval: query => {
      const data = query.state.data as JudgeSubmissionResponse | undefined;
      if (!data) return false;
      // Stop polling when terminal status is reached
      return isExecutingStatus(data.status) ? pollingIntervalMs : false;
    },
    refetchOnWindowFocus: false,
    retry: (failureCount, error) => {
      // Do not retry on 401 or 403 or 404
      const status = getJudgeErrorStatus(error);
      if (status === 401 || status === 403 || status === 404) return false;
      return failureCount < 3;
    },
  });
}
