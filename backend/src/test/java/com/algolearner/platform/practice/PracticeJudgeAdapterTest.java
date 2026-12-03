package com.algolearner.platform.practice;

import com.algolearner.platform.common.exception.JudgeServiceUnavailableException;
import com.algolearner.platform.judge.JudgeExecutionConfiguration;
import com.algolearner.platform.judge.JudgeExecutionPort;
import com.algolearner.platform.judge.JudgeProviderException;
import com.algolearner.platform.judge.MockJudgeExecutionPort;
import com.algolearner.platform.judge.JudgeTypes.JudgeLanguage;
import com.algolearner.platform.judge.JudgeTypes.JudgeProblemFormat;
import com.algolearner.platform.judge.JudgeTypes.JudgeStatus;
import com.algolearner.platform.judge.JudgeTypes.TestCaseVisibility;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.FilterType;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PracticeJudgeAdapterTest {

    private final JudgeExecutionPort executionPort = mock(JudgeExecutionPort.class);
    private final PracticeJudgeAdapter adapter = new PracticeJudgeAdapter(executionPort);

    @Test
    void runMapsZeroBasedCasesLanguagesFormatsAndCustomInput() {
        when(executionPort.execute(any())).thenReturn(new JudgeExecutionPort.ExecutionResult(
                JudgeStatus.ACCEPTED,
                "3\n",
                null,
                14L,
                256L,
                List.of(
                        new JudgeExecutionPort.CaseResult(1, JudgeStatus.ACCEPTED, 6L, 256L, "3\n", ""),
                        new JudgeExecutionPort.CaseResult(2, JudgeStatus.WRONG_ANSWER, 8L, 256L, "10\n", "")
                ),
                "docker"
        ));

        var request = new PracticeJudgePort.RunRequest(
                UUID.randomUUID(),
                PracticeProblemType.FUNCTION_METHOD,
                PracticeLanguage.PYTHON,
                "print(3)",
                1500,
                128,
                List.of(
                        new PracticeJudgePort.JudgeCase(0, "1 2", "3"),
                        new PracticeJudgePort.JudgeCase(1, "4 5", null)
                )
        );

        var result = adapter.run(request);

        var captor = ArgumentCaptor.forClass(JudgeExecutionPort.ExecutionRequest.class);
        verify(executionPort).execute(captor.capture());
        var sent = captor.getValue();
        assertThat(sent.language()).isEqualTo(JudgeLanguage.PYTHON);
        assertThat(sent.format()).isEqualTo(JudgeProblemFormat.FUNCTION_METHOD);
        assertThat(sent.official()).isFalse();
        assertThat(sent.timeLimitMs()).isEqualTo(1500);
        assertThat(sent.memoryLimitMb()).isEqualTo(128);
        assertThat(sent.testCases()).containsExactly(
                new JudgeExecutionPort.TestCase(1, TestCaseVisibility.SAMPLE, "1 2", "3"),
                new JudgeExecutionPort.TestCase(2, TestCaseVisibility.SAMPLE, "4 5", null)
        );

        assertThat(result.cases()).containsExactly(
                new PracticeJudgePort.CaseResult(0, PracticeVerdict.ACCEPTED, "3\n", "", 6),
                new PracticeJudgePort.CaseResult(1, PracticeVerdict.WRONG_ANSWER, "10\n", "", 8)
        );
    }

    @Test
    void runSynthesizesPerCaseCompilationErrorsWhenProviderReturnsEmptyCases() {
        when(executionPort.execute(any())).thenReturn(new JudgeExecutionPort.ExecutionResult(
                JudgeStatus.COMPILATION_ERROR,
                "",
                "/tmp/algolearner-sandbox-123/Main.java:1: error: ';' expected\u0000",
                45L,
                null,
                List.of(),
                "docker"
        ));

        var request = new PracticeJudgePort.RunRequest(
                UUID.randomUUID(),
                PracticeProblemType.STANDARD_IO,
                PracticeLanguage.JAVA,
                "class Main { }",
                2000,
                256,
                List.of(
                        new PracticeJudgePort.JudgeCase(0, "1 2", "3"),
                        new PracticeJudgePort.JudgeCase(1, "4 5", "9")
                )
        );

        var result = adapter.run(request);

        assertThat(result.cases()).hasSize(2);
        assertThat(result.cases()).extracting(PracticeJudgePort.CaseResult::index).containsExactly(0, 1);
        assertThat(result.cases()).allSatisfy(c -> {
            assertThat(c.verdict()).isEqualTo(PracticeVerdict.COMPILATION_ERROR);
            assertThat(c.stderr()).isEqualTo("/sandbox/Main.java:1: error: ';' expected");
            assertThat(c.runtimeMs()).isEqualTo(45);
        });
    }

    @Test
    void submitAppliesVerdictPriorityCountsPassedAndSanitizesDetailsWithoutLeakingHiddenIo() {
        when(executionPort.execute(any())).thenReturn(new JudgeExecutionPort.ExecutionResult(
                JudgeStatus.WRONG_ANSWER,
                "SECRET_ACTUAL_STDOUT",
                null,
                120L,
                null,
                List.of(
                        new JudgeExecutionPort.CaseResult(1, JudgeStatus.ACCEPTED, 10L, 512L, "ok", null),
                        new JudgeExecutionPort.CaseResult(2, JudgeStatus.WRONG_ANSWER, 20L, 1024L, "SECRET_ACTUAL_2", null),
                        new JudgeExecutionPort.CaseResult(3, JudgeStatus.TIME_LIMIT_EXCEEDED, 40L, 768L, "", null),
                        new JudgeExecutionPort.CaseResult(4, JudgeStatus.MEMORY_LIMIT_EXCEEDED, 25L, 4096L, "", null),
                        new JudgeExecutionPort.CaseResult(5, JudgeStatus.RUNTIME_ERROR, 25L, 2048L, "",
                                "Traceback at /tmp/algolearner-sandbox-999/solution.py: line 2\u0007")
                ),
                "docker"
        ));

        var request = new PracticeJudgePort.SubmitRequest(
                UUID.randomUUID(),
                PracticeProblemType.STANDARD_IO,
                PracticeLanguage.PYTHON,
                "print(1)",
                2000,
                256,
                2,
                List.of(
                        new PracticeJudgePort.JudgeCase(0, "H1", "E1"),
                        new PracticeJudgePort.JudgeCase(1, "H2", "E2"),
                        new PracticeJudgePort.JudgeCase(2, "H3", "E3"),
                        new PracticeJudgePort.JudgeCase(3, "H4", "E4"),
                        new PracticeJudgePort.JudgeCase(4, "H5", "E5")
                )
        );

        var result = adapter.submit(request);

        var captor = ArgumentCaptor.forClass(JudgeExecutionPort.ExecutionRequest.class);
        verify(executionPort).execute(captor.capture());
        assertThat(captor.getValue().official()).isTrue();
        assertThat(captor.getValue().testCases()).allMatch(tc -> tc.visibility() == TestCaseVisibility.HIDDEN);

        assertThat(result.verdict()).isEqualTo(PracticeVerdict.RUNTIME_ERROR);
        assertThat(result.testsPassed()).isEqualTo(1);
        assertThat(result.runtimeMs()).isEqualTo(120);
        assertThat(result.memoryKb()).isEqualTo(4096);
        assertThat(result.details()).contains("/sandbox/solution.py: line 2");
        assertThat(result.details()).doesNotContain("algolearner-sandbox-999")
                .doesNotContain("SECRET_ACTUAL")
                .doesNotContain("H1")
                .doesNotContain("E1");
    }

    @Test
    void higherPriorityEnforcesExactOrder() {
        assertThat(PracticeJudgeAdapter.higherPriority(PracticeVerdict.ACCEPTED, PracticeVerdict.WRONG_ANSWER))
                .isEqualTo(PracticeVerdict.WRONG_ANSWER);
        assertThat(PracticeJudgeAdapter.higherPriority(PracticeVerdict.WRONG_ANSWER, PracticeVerdict.TIME_LIMIT_EXCEEDED))
                .isEqualTo(PracticeVerdict.TIME_LIMIT_EXCEEDED);
        assertThat(PracticeJudgeAdapter.higherPriority(PracticeVerdict.TIME_LIMIT_EXCEEDED, PracticeVerdict.MEMORY_LIMIT_EXCEEDED))
                .isEqualTo(PracticeVerdict.MEMORY_LIMIT_EXCEEDED);
        assertThat(PracticeJudgeAdapter.higherPriority(PracticeVerdict.MEMORY_LIMIT_EXCEEDED, PracticeVerdict.RUNTIME_ERROR))
                .isEqualTo(PracticeVerdict.RUNTIME_ERROR);
        assertThat(PracticeJudgeAdapter.higherPriority(PracticeVerdict.RUNTIME_ERROR, PracticeVerdict.COMPILATION_ERROR))
                .isEqualTo(PracticeVerdict.COMPILATION_ERROR);
    }

    @Test
    void providerAndInternalErrorsFailClosedWithJudgeServiceUnavailableException() {
        var submitReq = new PracticeJudgePort.SubmitRequest(
                UUID.randomUUID(), PracticeProblemType.STANDARD_IO, PracticeLanguage.JAVA,
                "class Main {}", 2000, 256, 1,
                List.of(new PracticeJudgePort.JudgeCase(0, "1", "1"))
        );
        var runReq = new PracticeJudgePort.RunRequest(
                UUID.randomUUID(), PracticeProblemType.STANDARD_IO, PracticeLanguage.JAVA,
                "class Main {}", 2000, 256,
                List.of(new PracticeJudgePort.JudgeCase(0, "1", "1"))
        );

        doThrow(new JudgeProviderException("Docker daemon unreachable")).when(executionPort).execute(any());
        assertThatThrownBy(() -> adapter.submit(submitReq)).isInstanceOf(JudgeServiceUnavailableException.class);
        assertThatThrownBy(() -> adapter.run(runReq)).isInstanceOf(JudgeServiceUnavailableException.class);

        for (JudgeStatus unavailable : List.of(JudgeStatus.JUDGE_ERROR, JudgeStatus.CANCELLED,
                JudgeStatus.PENDING, JudgeStatus.QUEUED, JudgeStatus.JUDGING)) {
            doReturn(new JudgeExecutionPort.ExecutionResult(
                    unavailable, "", "err", 0L, null, List.of(), "docker"
            )).when(executionPort).execute(any());
            assertThatThrownBy(() -> adapter.submit(submitReq)).isInstanceOf(JudgeServiceUnavailableException.class);
            assertThatThrownBy(() -> adapter.run(runReq)).isInstanceOf(JudgeServiceUnavailableException.class);
        }

        // ACCEPTED with empty cases is inconsistent -> fail closed
        doReturn(new JudgeExecutionPort.ExecutionResult(
                JudgeStatus.ACCEPTED, "", null, 5L, null, List.of(), "docker"
        )).when(executionPort).execute(any());
        assertThatThrownBy(() -> adapter.submit(submitReq)).isInstanceOf(JudgeServiceUnavailableException.class);
        assertThatThrownBy(() -> adapter.run(runReq)).isInstanceOf(JudgeServiceUnavailableException.class);
    }

    @Configuration
    @ComponentScan(
            basePackages = {"com.algolearner.platform.judge", "com.algolearner.platform.practice"},
            useDefaultFilters = false,
            includeFilters = @ComponentScan.Filter(
                    type = FilterType.ASSIGNABLE_TYPE,
                    classes = {JudgeExecutionConfiguration.class, PracticeJudgeConfiguration.class, PracticeJudgeAdapter.class}
            )
    )
    static class ComponentScanWiringConfig {}

    @Configuration
    @ComponentScan(
            basePackages = {"com.algolearner.platform.practice"},
            useDefaultFilters = false,
            includeFilters = @ComponentScan.Filter(
                    type = FilterType.ASSIGNABLE_TYPE,
                    classes = {PracticeJudgeConfiguration.class, PracticeJudgeAdapter.class}
            )
    )
    static class NoJudgeProviderWiringConfig {}

    @Test
    void springContextWiresPracticeJudgeAdapterAndOverridesFallbackWhenJudgeExecutionPortExists() {
        new ApplicationContextRunner()
                .withPropertyValues("app.judge.provider=mock")
                .withUserConfiguration(ComponentScanWiringConfig.class)
                .run(ctx -> {
                    assertThat(ctx).hasSingleBean(PracticeJudgePort.class);
                    assertThat(ctx.getBean(PracticeJudgePort.class)).isInstanceOf(PracticeJudgeAdapter.class);
                });

        new ApplicationContextRunner()
                .withPropertyValues("app.judge.provider=docker")
                .withUserConfiguration(ComponentScanWiringConfig.class)
                .run(ctx -> {
                    assertThat(ctx).hasSingleBean(PracticeJudgePort.class);
                    assertThat(ctx.getBean(PracticeJudgePort.class)).isInstanceOf(PracticeJudgeAdapter.class);
                });

        new ApplicationContextRunner()
                .withPropertyValues("spring.profiles.active=mock", "app.judge.provider=mock")
                .withUserConfiguration(ComponentScanWiringConfig.class)
                .run(ctx -> {
                    assertThat(ctx).hasSingleBean(JudgeExecutionPort.class);
                    assertThat(ctx.getBean(JudgeExecutionPort.class)).isInstanceOf(MockJudgeExecutionPort.class);
                    assertThat(ctx).hasSingleBean(PracticeJudgePort.class);
                    assertThat(ctx.getBean(PracticeJudgePort.class)).isInstanceOf(PracticeJudgeAdapter.class);
                });

        new ApplicationContextRunner()
                .withPropertyValues("spring.profiles.active=mock", "app.judge.provider=docker")
                .withUserConfiguration(ComponentScanWiringConfig.class)
                .run(ctx -> {
                    assertThat(ctx).hasSingleBean(JudgeExecutionPort.class);
                    assertThat(ctx.getBean(JudgeExecutionPort.class)).isInstanceOf(MockJudgeExecutionPort.class);
                    assertThat(ctx).hasSingleBean(PracticeJudgePort.class);
                    assertThat(ctx.getBean(PracticeJudgePort.class)).isInstanceOf(PracticeJudgeAdapter.class);
                });
    }

    @Test
    void springContextFallsBackToUnavailablePracticeJudgeWhenNoJudgeExecutionPortExists() {
        new ApplicationContextRunner()
                .withUserConfiguration(NoJudgeProviderWiringConfig.class)
                .run(ctx -> {
                    assertThat(ctx).hasSingleBean(PracticeJudgePort.class);
                    PracticeJudgePort port = ctx.getBean(PracticeJudgePort.class);
                    assertThat(port).isNotInstanceOf(PracticeJudgeAdapter.class);
                    assertThatThrownBy(() -> port.run(null)).isInstanceOf(JudgeServiceUnavailableException.class);
                });
    }
}
