import { apiClient } from '@/services/apiClient';
import type { ApiResponse } from '@/types/api';
import type { JudgeRunRequest, JudgeRunResponse, SampleTestCase } from '../types/judge';

export const judgeApi = {
  /**
   * Run solution in sandbox against sample test cases or custom input
   * Endpoint: POST /api/v1/judge/run
   */
  runCode: async (request: JudgeRunRequest): Promise<ApiResponse<JudgeRunResponse>> => {
    const res = await apiClient.post<ApiResponse<JudgeRunResponse>>('/api/v1/judge/run', request);
    return res.data;
  },

  /**
   * Retrieve sample test cases for a given problem
   * Endpoint: GET /api/v1/judge/problems/{problemId}/sample-test-cases
   */
  getSampleTestCases: async (problemId: string): Promise<ApiResponse<SampleTestCase[]>> => {
    const res = await apiClient.get<ApiResponse<SampleTestCase[]>>(
      `/api/v1/judge/problems/${encodeURIComponent(problemId)}/sample-test-cases`
    );
    return res.data;
  },
};
