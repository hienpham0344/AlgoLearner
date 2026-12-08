package com.algolearner.platform.practice;

import com.algolearner.platform.common.exception.JudgeServiceUnavailableException;
import com.algolearner.platform.judge.JudgeExecutionPort;
import com.algolearner.platform.judge.JudgeProviderException;
import com.algolearner.platform.judge.JudgeTypes.JudgeLanguage;
import com.algolearner.platform.judge.JudgeTypes.JudgeProblemFormat;
import com.algolearner.platform.judge.JudgeTypes.JudgeStatus;
import com.algolearner.platform.judge.JudgeTypes.TestCaseVisibility;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBean;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Adapts Classroom Practice (4.8) {@link PracticeJudgePort} calls onto the isolated Code Judge (4.9)
 * {@link JudgeExecutionPort}. Fails closed with {@link JudgeServiceUnavailableException} (HTTP 503) on
 * any provider/internal error or inconsistent judge response.
 */
@Component
@ConditionalOnBean(JudgeExecutionPort.class)
public class PracticeJudgeAdapter implements PracticeJudgePort {

    private static final int MAX_DETAILS_CHARS = 4096;
    private static final Pattern HOST_SANDBOX_PATH = Pattern.compile("(?:[A-Za-z]:)?(?:/|\\\\)[^\\s:\"']*algolearner-(?:sandbox|judge)[^\\s:\"'/\\\\]*");
    private static final Pattern CONTROL_CHARS = Pattern.compile("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]");

    private final JudgeExecutionPort judgeExecutionPort;

    public PracticeJudgeAdapter(JudgeExecutionPort judgeExecutionPort) {
        this.judgeExecutionPort = Objects.requireNonNull(judgeExecutionPort, "judgeExecutionPort must not be null");
    }

    @Override
    public RunResult run(RunRequest request) {
        if (request == null || request.testcases() == null || request.testcases().isEmpty()) {
            throw new JudgeServiceUnavailableException("Code judge received an empty run request");
        }

        List<JudgeExecutionPort.TestCase> judgeCases = new ArrayList<>(request.testcases().size());
        Map<Integer, Integer> ordinalToIndex = new HashMap<>(request.testcases().size());
        for (JudgeCase tc : request.testcases()) {
            int ordinal = tc.index() + 1;
            ordinalToIndex.put(ordinal, tc.index());
            judgeCases.add(new JudgeExecutionPort.TestCase(
                    ordinal,
                    TestCaseVisibility.SAMPLE,
                    tc.input(),
                    tc.expectedOutput()
            ));
        }

        JudgeExecutionPort.ExecutionResult execution = executeSafe(new JudgeExecutionPort.ExecutionRequest(
                mapLanguage(request.language()),
                mapProblemType(request.problemType()),
                request.sourceCode(),
                "",
                request.timeLimitMs(),
                request.memoryLimitMb(),
                false,
                judgeCases, request.functionSpec()
        ));

        PracticeVerdict topVerdict = mapVerdictOrFail(execution.status());
        List<JudgeExecutionPort.CaseResult> executionCases = execution.cases();
        if (executionCases.isEmpty()) {
            if (topVerdict == PracticeVerdict.ACCEPTED) {
                throw new JudgeServiceUnavailableException("Code judge returned no testcase results for run");
            }
            String stdout = nonNull(execution.stdout());
            String stderr = sanitizeErrorText(execution.compilerOutput());
            Integer runtimeMs = toNullableInt(execution.executionTimeMs());
            List<CaseResult> synthesized = request.testcases().stream()
                    .map(tc -> new CaseResult(tc.index(), topVerdict, stdout, stderr, runtimeMs))
                    .toList();
            return new RunResult(synthesized);
        }

        List<CaseResult> mapped = new ArrayList<>(executionCases.size());
        for (JudgeExecutionPort.CaseResult c : executionCases) {
            if (c == null) {
                throw new JudgeServiceUnavailableException("Code judge returned a null case result");
            }
            PracticeVerdict caseVerdict = mapVerdictOrFail(c.status());
            int index = ordinalToIndex.getOrDefault(c.ordinalNumber(), c.ordinalNumber() - 1);
            String stdout = nonNull(c.actualOutput());
            String rawStderr = (c.stderrOutput() != null && !c.stderrOutput().isBlank())
                    ? c.stderrOutput()
                    : (caseVerdict == PracticeVerdict.COMPILATION_ERROR ? execution.compilerOutput() : "");
            mapped.add(new CaseResult(
                    index,
                    caseVerdict,
                    stdout,
                    sanitizeErrorText(rawStderr),
                    toNullableInt(c.executionTimeMs())
            ));
        }
        return new RunResult(mapped);
    }

    @Override
    public SubmitResult submit(SubmitRequest request) {
        if (request == null || request.testcases() == null || request.testcases().isEmpty()) {
            throw new JudgeServiceUnavailableException("Code judge received an empty submit request");
        }

        List<JudgeExecutionPort.TestCase> judgeCases = new ArrayList<>(request.testcases().size());
        for (JudgeCase tc : request.testcases()) {
            judgeCases.add(new JudgeExecutionPort.TestCase(
                    tc.index() + 1,
                    TestCaseVisibility.HIDDEN,
                    tc.input(),
                    tc.expectedOutput()
            ));
        }

        JudgeExecutionPort.ExecutionResult execution = executeSafe(new JudgeExecutionPort.ExecutionRequest(
                mapLanguage(request.language()),
                mapProblemType(request.problemType()),
                request.sourceCode(),
                "",
                request.timeLimitMs(),
                request.memoryLimitMb(),
                true,
                judgeCases, request.functionSpec()
        ));

        PracticeVerdict topVerdict = mapVerdictOrFail(execution.status());
        List<JudgeExecutionPort.CaseResult> executionCases = execution.cases();

        if (executionCases.isEmpty()) {
            if (topVerdict == PracticeVerdict.ACCEPTED) {
                throw new JudgeServiceUnavailableException("Code judge returned ACCEPTED without testcase results");
            }
            String details = sanitizeDetails(execution.compilerOutput(), List.of());
            return new SubmitResult(
                    topVerdict,
                    0,
                    toNullableInt(execution.executionTimeMs()),
                    toNullableInt(execution.memoryUsedKb()),
                    details
            );
        }

        int testsPassed = 0;
        PracticeVerdict aggregate = PracticeVerdict.ACCEPTED;
        long sumRuntimeMs = 0L;
        Long maxMemoryKb = execution.memoryUsedKb();
        List<String> stderrOutputs = new ArrayList<>();
        Set<Integer> seenOrdinals = new HashSet<>(executionCases.size());

        for (JudgeExecutionPort.CaseResult c : executionCases) {
            if (c == null || !seenOrdinals.add(c.ordinalNumber())) {
                throw new JudgeServiceUnavailableException("Code judge returned invalid or duplicate testcase results");
            }
            PracticeVerdict caseVerdict = mapVerdictOrFail(c.status());
            if (caseVerdict == PracticeVerdict.ACCEPTED) {
                testsPassed++;
            }
            aggregate = higherPriority(aggregate, caseVerdict);
            sumRuntimeMs += Math.max(0L, c.executionTimeMs());
            if (c.memoryUsedKb() != null) {
                maxMemoryKb = maxMemoryKb == null ? c.memoryUsedKb() : Math.max(maxMemoryKb, c.memoryUsedKb());
            }
            if (c.stderrOutput() != null && !c.stderrOutput().isBlank()) {
                stderrOutputs.add(c.stderrOutput());
            }
        }

        aggregate = higherPriority(aggregate, topVerdict);

        int total = request.testcases().size();
        if (testsPassed > total || (aggregate == PracticeVerdict.ACCEPTED && executionCases.size() != total)) {
            throw new JudgeServiceUnavailableException("Code judge returned incomplete testcase results");
        }

        long effectiveRuntimeMs = execution.executionTimeMs() > 0 ? execution.executionTimeMs() : sumRuntimeMs;
        String details = sanitizeDetails(execution.compilerOutput(), stderrOutputs);
        return new SubmitResult(
                aggregate,
                testsPassed,
                toNullableInt(effectiveRuntimeMs),
                toNullableInt(maxMemoryKb),
                details
        );
    }

    private JudgeExecutionPort.ExecutionResult executeSafe(JudgeExecutionPort.ExecutionRequest request) {
        try {
            JudgeExecutionPort.ExecutionResult result = judgeExecutionPort.execute(request);
            if (result == null) {
                throw new JudgeServiceUnavailableException("Code judge returned no execution result");
            }
            return result;
        } catch (JudgeServiceUnavailableException e) {
            throw e;
        } catch (JudgeProviderException e) {
            throw new JudgeServiceUnavailableException("Code judge provider unavailable: " + sanitizeErrorText(e.getMessage()), e);
        } catch (RuntimeException e) {
            throw new JudgeServiceUnavailableException("Code judge execution failed: " + e.getClass().getSimpleName(), e);
        }
    }

    static JudgeLanguage mapLanguage(PracticeLanguage language) {
        if (language == null) {
            throw new JudgeServiceUnavailableException("Unsupported practice language: null");
        }
        return switch (language) {
            case JAVA -> JudgeLanguage.JAVA;
            case PYTHON -> JudgeLanguage.PYTHON;
        };
    }

    static JudgeProblemFormat mapProblemType(PracticeProblemType problemType) {
        if (problemType == null) {
            return JudgeProblemFormat.STANDARD_IO;
        }
        return switch (problemType) {
            case STANDARD_IO -> JudgeProblemFormat.STANDARD_IO;
            case FUNCTION_METHOD -> JudgeProblemFormat.FUNCTION_METHOD;
        };
    }

    static PracticeVerdict mapVerdictOrFail(JudgeStatus status) {
        if (status == null) {
            throw new JudgeServiceUnavailableException("Code judge returned null status");
        }
        return switch (status) {
            case ACCEPTED -> PracticeVerdict.ACCEPTED;
            case WRONG_ANSWER -> PracticeVerdict.WRONG_ANSWER;
            case COMPILATION_ERROR -> PracticeVerdict.COMPILATION_ERROR;
            case RUNTIME_ERROR -> PracticeVerdict.RUNTIME_ERROR;
            case TIME_LIMIT_EXCEEDED -> PracticeVerdict.TIME_LIMIT_EXCEEDED;
            case MEMORY_LIMIT_EXCEEDED -> PracticeVerdict.MEMORY_LIMIT_EXCEEDED;
            case JUDGE_ERROR, CANCELLED, PENDING, QUEUED, JUDGING ->
                    throw new JudgeServiceUnavailableException("Code judge reported unavailable status: " + status);
        };
    }

    /**
     * Submit verdict priority:
     * COMPILATION_ERROR > RUNTIME_ERROR > MEMORY_LIMIT_EXCEEDED > TIME_LIMIT_EXCEEDED > WRONG_ANSWER > ACCEPTED.
     */
    static PracticeVerdict higherPriority(PracticeVerdict a, PracticeVerdict b) {
        return priority(b) > priority(a) ? b : a;
    }

    private static int priority(PracticeVerdict verdict) {
        return switch (verdict) {
            case ACCEPTED -> 0;
            case WRONG_ANSWER -> 1;
            case TIME_LIMIT_EXCEEDED -> 2;
            case MEMORY_LIMIT_EXCEEDED -> 3;
            case RUNTIME_ERROR -> 4;
            case COMPILATION_ERROR -> 5;
            case INTERNAL_ERROR -> 6;
        };
    }

    static String sanitizeDetails(String compilerOutput, List<String> stderrOutputs) {
        StringBuilder sb = new StringBuilder();
        String cleanedCompiler = sanitizeErrorText(compilerOutput);
        if (!cleanedCompiler.isBlank()) {
            sb.append(cleanedCompiler);
        }
        if (stderrOutputs != null) {
            for (String raw : stderrOutputs) {
                String cleaned = sanitizeErrorText(raw);
                if (cleaned.isBlank()) {
                    continue;
                }
                if (!sb.isEmpty()) {
                    sb.append("\n");
                }
                sb.append(cleaned);
                if (sb.length() >= MAX_DETAILS_CHARS) {
                    break;
                }
            }
        }
        if (sb.isEmpty()) {
            return null;
        }
        String result = sb.toString().strip();
        if (result.length() > MAX_DETAILS_CHARS) {
            return result.substring(0, MAX_DETAILS_CHARS);
        }
        return result.isEmpty() ? null : result;
    }

    private static String sanitizeErrorText(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        String cleaned = CONTROL_CHARS.matcher(raw).replaceAll("");
        cleaned = HOST_SANDBOX_PATH.matcher(cleaned).replaceAll("/sandbox");
        cleaned = cleaned.replace("\r\n", "\n").replace("\r", "\n").strip();
        if (cleaned.length() > MAX_DETAILS_CHARS) {
            return cleaned.substring(0, MAX_DETAILS_CHARS);
        }
        return cleaned;
    }

    private static String nonNull(String value) {
        return value == null ? "" : value;
    }

    private static Integer toNullableInt(long value) {
        if (value < 0) {
            return 0;
        }
        return value > Integer.MAX_VALUE ? Integer.MAX_VALUE : (int) value;
    }

    private static Integer toNullableInt(Long value) {
        if (value == null) {
            return null;
        }
        return toNullableInt(value.longValue());
    }
}
