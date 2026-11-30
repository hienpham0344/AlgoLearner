export const judgeKeys = {
  all: ['judge'] as const,
  submissions: () => [...judgeKeys.all, 'submissions'] as const,
  submission: (id: string) => [...judgeKeys.submissions(), id] as const,
  problems: () => [...judgeKeys.all, 'problems'] as const,
  problem: (id: string) => [...judgeKeys.problems(), id] as const,
  problemByContext: (contextType: string, contextId: string) =>
    [...judgeKeys.problems(), 'context', contextType, contextId] as const,
  sampleTestCases: (problemId: string) =>
    [...judgeKeys.problem(problemId), 'sample-test-cases'] as const,
};
