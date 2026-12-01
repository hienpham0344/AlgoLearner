import { apiClient } from '@/services/apiClient';
import type { ApiResponse } from '@/types/api';
import type {
  JudgeContextType,
  JudgeProblemResponse,
  JudgeRejudgeRequest,
  JudgeRejudgeResponse,
  JudgeRunRequest,
  JudgeRunResponse,
  JudgeSubmissionResponse,
  JudgeSubmitRequest,
  SampleTestCase,
} from '../types/judge';

export const judgeApi = {
  /**
   * Run solution in sandbox against sample test cases or custom input
   * Endpoint: POST /api/v1/judge/run
   */
  runCode: async (request: JudgeRunRequest): Promise<ApiResponse<JudgeRunResponse>> => {
    const payload = {
      problemId: request.problemId,
      language: typeof request.language === 'string' ? request.language.toUpperCase() : request.language,
      sourceCode: request.sourceCode || request.code || '',
      customInput: request.customInput || null,
    };
    const res = await apiClient.post<ApiResponse<JudgeRunResponse>>('/api/v1/judge/run', payload);
    return res.data;
  },

  /**
   * Submit official source code for queued evaluation against full test case version
   * Endpoint: POST /api/v1/judge/submit
   */
  submitCode: async (request: JudgeSubmitRequest): Promise<ApiResponse<JudgeSubmissionResponse>> => {
    const payload = {
      problemId: request.problemId,
      language: typeof request.language === 'string' ? request.language.toUpperCase() : request.language,
      sourceCode: request.sourceCode,
    };
    const res = await apiClient.post<ApiResponse<JudgeSubmissionResponse>>('/api/v1/judge/submit', payload);
    return res.data;
  },

  /**
   * Read authorized submission with feedback-policy filtering and current official verdict
   * Endpoint: GET /api/v1/judge/submissions/{submissionId}
   */
  getSubmission: async (submissionId: string): Promise<ApiResponse<JudgeSubmissionResponse>> => {
    const res = await apiClient.get<ApiResponse<JudgeSubmissionResponse>>(
      `/api/v1/judge/submissions/${encodeURIComponent(submissionId)}`
    );
    return res.data;
  },

  /**
   * Queue append-only rejudge for a submission (Teacher or Admin only)
   * Endpoint: POST /api/v1/judge/submissions/{submissionId}/rejudge
   */
  rejudgeSubmission: async (
    submissionId: string,
    request?: JudgeRejudgeRequest
  ): Promise<ApiResponse<JudgeRejudgeResponse>> => {
    const res = await apiClient.post<ApiResponse<JudgeRejudgeResponse>>(
      `/api/v1/judge/submissions/${encodeURIComponent(submissionId)}/rejudge`,
      request || {}
    );
    return res.data;
  },

  /**
   * Get Judge problem configuration by its context
   * Endpoint: GET /api/v1/judge/problems/context/{contextType}/{contextId}
   */
  getProblemByContext: async (
    contextType: JudgeContextType,
    contextId: string
  ): Promise<ApiResponse<JudgeProblemResponse>> => {
    const res = await apiClient.get<ApiResponse<JudgeProblemResponse>>(
      `/api/v1/judge/problems/context/${encodeURIComponent(contextType)}/${encodeURIComponent(contextId)}`
    );
    return res.data;
  },

  /**
   * Get Judge problem configuration by problem ID
   * Endpoint: GET /api/v1/judge/problems/{problemId}
   */
  getProblem: async (problemId: string): Promise<ApiResponse<JudgeProblemResponse>> => {
    const res = await apiClient.get<ApiResponse<JudgeProblemResponse>>(
      `/api/v1/judge/problems/${encodeURIComponent(problemId)}`
    );
    return res.data;
  },

  /**
   * Retrieve sample test cases visible to learners
   * Endpoint: GET /api/v1/judge/problems/{problemId}/sample-test-cases
   */
  getSampleTestCases: async (problemId: string): Promise<ApiResponse<SampleTestCase[]>> => {
    const res = await apiClient.get<ApiResponse<SampleTestCase[]>>(
      `/api/v1/judge/problems/${encodeURIComponent(problemId)}/sample-test-cases`
    );
    return res.data;
  },
};
