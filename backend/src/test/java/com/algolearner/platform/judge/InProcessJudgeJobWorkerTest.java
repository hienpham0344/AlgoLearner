package com.algolearner.platform.judge;

import static com.algolearner.platform.judge.JudgeGateway.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class InProcessJudgeJobWorkerTest {
    private static final String DIGEST = "a".repeat(64);
    private static final String PINNED_JAVA = "eclipse-temurin@sha256:" + DIGEST;
    private static final String PINNED_PYTHON = "python@sha256:" + "b".repeat(64);

    @Test
    void resolvePinnedImageKeepsDigestAndResolvesUnpinnedTagsViaInspector() throws Exception {
        AtomicInteger inspections = new AtomicInteger();
        String alreadyPinned = InProcessJudgeJobWorker.resolvePinnedImage(PINNED_JAVA, image -> {
            inspections.incrementAndGet();
            return image;
        });
        assertThat(alreadyPinned).isEqualTo(PINNED_JAVA);
        assertThat(inspections.get()).isZero();

        String resolved = InProcessJudgeJobWorker.resolvePinnedImage(
                "eclipse-temurin:21-alpine",
                image -> {
                    assertThat(image).isEqualTo("eclipse-temurin:21-alpine");
                    inspections.incrementAndGet();
                    return PINNED_JAVA + "\n";
                });
        assertThat(resolved).isEqualTo(PINNED_JAVA);
        assertThat(inspections.get()).isEqualTo(1);

        assertThatThrownBy(() -> InProcessJudgeJobWorker.resolvePinnedImage("python:3.11-alpine", image -> "python:3.11-alpine"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> InProcessJudgeJobWorker.resolvePinnedImage("  ", image -> PINNED_PYTHON))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void pollDrainsAllAvailableLeasesAndCompletesEvaluations() {
        JdbcJudgeGateway gateway = mock(JdbcJudgeGateway.class);
        CodeEvaluationRequest req1 = sampleRequest("key-1");
        CodeEvaluationRequest req2 = sampleRequest("key-2");
        JdbcJudgeGateway.Lease lease1 = new JdbcJudgeGateway.Lease(UUID.randomUUID(), UUID.randomUUID(), 1, req1);
        JdbcJudgeGateway.Lease lease2 = new JdbcJudgeGateway.Lease(UUID.randomUUID(), UUID.randomUUID(), 1, req2);

        when(gateway.claim())
                .thenReturn(Optional.of(lease1))
                .thenReturn(Optional.of(lease2))
                .thenReturn(Optional.empty());

        InProcessJudgeJobWorker worker = new InProcessJudgeJobWorker(
                gateway,
                (jobId, request) -> new EvaluationResult(jobId, request.generation(), Verdict.ACCEPTED, 1, 1, List.of()),
                Runnable::run,
                2);

        worker.poll();

        verify(gateway).complete(eq(lease1), argThat(r -> r.jobId().equals(lease1.id()) && r.verdict() == Verdict.ACCEPTED));
        verify(gateway).complete(eq(lease2), argThat(r -> r.jobId().equals(lease2.id()) && r.verdict() == Verdict.ACCEPTED));
        verify(gateway, never()).infrastructureFailure(any());
    }

    @Test
    void pollMarksInfrastructureFailureWhenSandboxThrows() {
        JdbcJudgeGateway gateway = mock(JdbcJudgeGateway.class);
        JdbcJudgeGateway.Lease lease = new JdbcJudgeGateway.Lease(
                UUID.randomUUID(), UUID.randomUUID(), 1, sampleRequest("key-err"));

        when(gateway.claim())
                .thenReturn(Optional.of(lease))
                .thenReturn(Optional.empty());

        InProcessJudgeJobWorker worker = new InProcessJudgeJobWorker(
                gateway,
                (jobId, request) -> {
                    throw new IllegalStateException("sandbox unavailable");
                },
                Runnable::run,
                1);

        worker.poll();

        verify(gateway).infrastructureFailure(lease);
        verify(gateway, never()).complete(any(), any());
    }

    @Test
    void conditionalBeanRegistersOnlyWhenDockerProviderOutsideTestProfileEvenBeforeGatewayBean() {
        ApplicationContextRunner runner = new ApplicationContextRunner()
                .withUserConfiguration(InProcessJudgeJobWorker.class)
                .withBean("judgeTaskExecutor", java.util.concurrent.Executor.class, () -> Runnable::run)
                .withBean(com.algolearner.platform.admin.CodeLanguagePolicyService.class,
                        () -> mock(com.algolearner.platform.admin.CodeLanguagePolicyService.class))
                .withBean(JdbcJudgeGateway.class, () -> mock(JdbcJudgeGateway.class));

        runner.withPropertyValues("app.judge.provider=docker")
                .run(ctx -> assertThat(ctx).hasSingleBean(InProcessJudgeJobWorker.class));

        runner.withPropertyValues("app.judge.provider=docker", "app.judge.worker.in-process-enabled=false")
                .run(ctx -> assertThat(ctx).doesNotHaveBean(InProcessJudgeJobWorker.class));

        runner.withPropertyValues("app.judge.provider=unavailable")
                .run(ctx -> assertThat(ctx).doesNotHaveBean(InProcessJudgeJobWorker.class));

        runner.withPropertyValues("spring.profiles.active=test", "app.judge.provider=docker")
                .run(ctx -> assertThat(ctx).doesNotHaveBean(InProcessJudgeJobWorker.class));
    }

    private static CodeEvaluationRequest sampleRequest(String requestKey) {
        return new CodeEvaluationRequest(
                UUID.randomUUID(),
                null,
                null,
                "print(1)",
                Language.PYTHON,
                List.of(new TestCaseSnapshot("1", "1", true, false)),
                requestKey,
                0,
                Feedback.FULL_DETAILS,
                SubmissionScope.PUBLIC_PROBLEM,
                UUID.randomUUID(),
                UUID.randomUUID(),
                new Limits(10, 2000, 65536));
    }
}
