import { useQuery } from '@tanstack/react-query';
import { judgeApi } from '../api/judgeApi';
import { judgeKeys } from '../api/judgeKeys';
import type { JudgeContextType } from '../types/judge';

export function useJudgeProblemByContext(
  contextType: JudgeContextType | null | undefined,
  contextId: string | null | undefined
) {
  return useQuery({
    queryKey: judgeKeys.problemByContext(contextType || '', contextId || ''),
    queryFn: async () => {
      if (!contextType || !contextId) throw new Error('Context type and ID are required');
      const res = await judgeApi.getProblemByContext(contextType, contextId);
      return res.data;
    },
    enabled: Boolean(contextType && contextId),
    staleTime: 5 * 60 * 1000,
  });
}

export function useJudgeSampleTestCases(problemId: string | null | undefined) {
  return useQuery({
    queryKey: judgeKeys.sampleTestCases(problemId || ''),
    queryFn: async () => {
      if (!problemId) throw new Error('Problem ID is required');
      const res = await judgeApi.getSampleTestCases(problemId);
      return res.data;
    },
    enabled: Boolean(problemId),
    staleTime: 5 * 60 * 1000,
  });
}
