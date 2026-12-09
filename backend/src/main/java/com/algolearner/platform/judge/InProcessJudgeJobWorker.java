package com.algolearner.platform.judge;

import com.algolearner.platform.judge.JudgeGateway.CodeEvaluationRequest;
import com.algolearner.platform.judge.JudgeGateway.EvaluationResult;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Executor;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import com.algolearner.platform.audit.diagnostic.SystemDiagnosticLogService;
import com.algolearner.platform.audit.diagnostic.SystemLogItem.Level;
import static com.algolearner.platform.audit.diagnostic.SystemLogItem.Service.JUDGE_SANDBOX;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Drains persisted {@code tbl_judge_job} entries in-process when {@code app.judge.provider=docker}
 * so public practice and assignment {@code RUN}/{@code SUBMIT} requests reach terminal verdicts
 * without requiring a separate {@link JudgeWorkerMain} JVM.
 */
@Component
@Profile("!mock & !test")
@ConditionalOnProperty(name = "app.judge.provider", havingValue = "docker")
@ConditionalOnProperty(name = "app.judge.worker.in-process-enabled", havingValue = "true", matchIfMissing = true)
public class InProcessJudgeJobWorker {
    private static final Logger LOG = LoggerFactory.getLogger(InProcessJudgeJobWorker.class);
    private static final String PINNED_IMAGE_PATTERN = "[a-zA-Z0-9][a-zA-Z0-9._/:\\-]*@sha256:[a-f0-9]{64}";

    @FunctionalInterface
    interface JobEvaluator {
        EvaluationResult evaluate(UUID jobId, CodeEvaluationRequest request) throws Exception;
    }

    @FunctionalInterface
    interface DigestInspector {
        String inspectRepoDigest(String imageReference) throws IOException, InterruptedException;
    }

    private final JdbcJudgeGateway gateway;
    private final Executor executor;
    private final int maxConcurrency;
    private final AtomicInteger inFlight = new AtomicInteger(0);
    private final Object sandboxMonitor = new Object();
    private final String configuredJavaImage;
    private final String configuredPythonImage;
    private final Path workRoot;
    private final DigestInspector digestInspector;
    private volatile JobEvaluator evaluator;
    private SystemDiagnosticLogService diagnostics;

    @Autowired(required = false)
    void useDiagnostics(SystemDiagnosticLogService diagnostics) {
        this.diagnostics = diagnostics;
    }

    @Autowired
    public InProcessJudgeJobWorker(
            JdbcJudgeGateway gateway,
            @Qualifier("judgeTaskExecutor") Executor executor,
            @Value("${app.judge.docker.image-java:eclipse-temurin:21-alpine}") String javaImage,
            @Value("${app.judge.docker.image-python:python:3.11-alpine}") String pythonImage,
            @Value("${app.judge.docker.work-dir:${java.io.tmpdir}/algolearner-judge}") String workDir,
            @Value("${app.judge.worker.core-pool-size:2}") int maxConcurrency) {
        this.gateway = Objects.requireNonNull(gateway);
        this.executor = Objects.requireNonNull(executor);
        this.configuredJavaImage = Objects.requireNonNull(javaImage);
        this.configuredPythonImage = Objects.requireNonNull(pythonImage);
        this.workRoot = Path.of(Objects.requireNonNull(workDir));
        this.maxConcurrency = Math.max(1, maxConcurrency);
        this.digestInspector = InProcessJudgeJobWorker::inspectDockerRepoDigest;
    }

    InProcessJudgeJobWorker(
            JdbcJudgeGateway gateway,
            JobEvaluator evaluator,
            Executor executor,
            int maxConcurrency) {
        this.gateway = Objects.requireNonNull(gateway);
        this.evaluator = Objects.requireNonNull(evaluator);
        this.executor = Objects.requireNonNull(executor);
        this.configuredJavaImage = "";
        this.configuredPythonImage = "";
        this.workRoot = Path.of(System.getProperty("java.io.tmpdir"), "algolearner-judge-test");
        this.maxConcurrency = Math.max(1, maxConcurrency);
        this.digestInspector = image -> image;
    }

    @Scheduled(fixedDelayString = "${app.judge.worker.poll-interval-ms:250}")
    public void poll() {
        while (true) {
            int current = inFlight.get();
            if (current >= maxConcurrency) {
                return;
            }
            if (!inFlight.compareAndSet(current, current + 1)) {
                continue;
            }
            Optional<JdbcJudgeGateway.Lease> claimed;
            try {
                claimed = gateway.claim();
            } catch (RuntimeException ex) {
                inFlight.decrementAndGet();
                LOG.error("JUDGE_QUEUE_CLAIM_FAILED");
                diagnostic(Level.ERROR, "JUDGE_QUEUE_CLAIM_FAILED", "Judge queue claim failed", null);
                return;
            }
            if (claimed.isEmpty()) {
                inFlight.decrementAndGet();
                return;
            }
            JdbcJudgeGateway.Lease firstLease = claimed.get();
            try {
                executor.execute(() -> drainWorkerLoop(firstLease));
            } catch (RejectedExecutionException rejected) {
                drainWorkerLoop(firstLease);
            }
        }
    }

    private void drainWorkerLoop(JdbcJudgeGateway.Lease initialLease) {
        JdbcJudgeGateway.Lease current = initialLease;
        try {
            while (current != null && !Thread.currentThread().isInterrupted()) {
                executeLease(current);
                Optional<JdbcJudgeGateway.Lease> next = gateway.claim();
                current = next.orElse(null);
            }
        } catch (RuntimeException ex) {
            LOG.error("JUDGE_QUEUE_DRAIN_FAILED");
            diagnostic(Level.ERROR, "JUDGE_QUEUE_DRAIN_FAILED", "Judge queue processing failed", null);
        } finally {
            inFlight.decrementAndGet();
        }
    }

    private void executeLease(JdbcJudgeGateway.Lease lease) {
        try {
            EvaluationResult result = resolveEvaluator().evaluate(lease.id(), lease.request());
            gateway.complete(lease, result);
            Level level = result.verdict() == JudgeGateway.Verdict.INFRASTRUCTURE_ERROR ? Level.ERROR : Level.INFO;
            diagnostic(level, "JUDGE_EXECUTION_COMPLETED", "Sandbox verdict: " + result.verdict(), lease.id());
        } catch (InterruptedException interrupted) {
            diagnostic(Level.WARN, "JUDGE_EXECUTION_INTERRUPTED", "Sandbox execution was interrupted", lease.id());
            gateway.infrastructureFailure(lease);
            Thread.currentThread().interrupt();
        } catch (Exception ex) {
            // Never log learner source, testcase I/O, or credentials.
            LOG.error("JUDGE_INFRASTRUCTURE_FAILURE job={}", lease.id());
            diagnostic(Level.ERROR, "JUDGE_INFRASTRUCTURE_FAILURE", "Sandbox infrastructure failed", lease.id());
            gateway.infrastructureFailure(lease);
        }
    }

    private void diagnostic(Level level, String event, String message, UUID jobId) {
        if (diagnostics == null) return;
        if (jobId == null) diagnostics.record(level, JUDGE_SANDBOX, event, message);
        else diagnostics.record(level, JUDGE_SANDBOX, event, message, jobId.toString());
    }

    private JobEvaluator resolveEvaluator() throws IOException, InterruptedException {
        JobEvaluator active = this.evaluator;
        if (active != null) {
            return active;
        }
        synchronized (sandboxMonitor) {
            if (this.evaluator == null) {
                String pinnedJava = resolvePinnedImage(configuredJavaImage, digestInspector);
                String pinnedPython = resolvePinnedImage(configuredPythonImage, digestInspector);
                DockerSandbox sandbox = new DockerSandbox(pinnedJava, pinnedPython, workRoot);
                this.evaluator = sandbox::evaluate;
            }
            return this.evaluator;
        }
    }

    static String resolvePinnedImage(String configuredImage, DigestInspector inspector)
            throws IOException, InterruptedException {
        if (configuredImage == null || configuredImage.isBlank()) {
            throw new IllegalArgumentException("Judge Docker image reference must not be blank");
        }
        String trimmed = configuredImage.trim();
        if (trimmed.matches(PINNED_IMAGE_PATTERN)) {
            return DockerSandbox.requirePinnedImage(trimmed);
        }
        String inspected = inspector.inspectRepoDigest(trimmed);
        if (inspected == null || inspected.isBlank()) {
            throw new IllegalStateException("Unable to resolve immutable sha256 digest for judge image");
        }
        return DockerSandbox.requirePinnedImage(inspected.trim());
    }

    private static String inspectDockerRepoDigest(String imageReference) throws IOException, InterruptedException {
        Process process = new ProcessBuilder(
                "docker", "image", "inspect", "--format", "{{index .RepoDigests 0}}", imageReference)
                .redirectErrorStream(true)
                .start();
        boolean finished = process.waitFor(5, TimeUnit.SECONDS);
        if (!finished) {
            process.destroyForcibly();
            throw new IOException("Timed out inspecting Docker image digest");
        }
        String output = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim();
        if (process.exitValue() != 0) {
            throw new IOException("Docker image inspect failed with exit=" + process.exitValue());
        }
        return output;
    }
}
