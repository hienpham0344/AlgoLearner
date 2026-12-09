package com.algolearner.platform.judge;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFileAttributeView;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

import static com.algolearner.platform.judge.JudgeExecutionPort.*;
import static com.algolearner.platform.judge.JudgeTypes.*;

/**
 * Executes untrusted Java and Python source code inside isolated, resource-constrained
 * Docker containers in strict compliance with AlgoLearner SRS 4.9 and Sandbox Security Rules:
 *  - No runtime image pulls (--pull=never by default)
 *  - Network isolated (--network none)
 *  - Memory and swap constrained (--memory Xm --memory-swap Xm)
 *  - CPU throttled (--cpus 1.0)
 *  - PID, file size, and file descriptor limited (--pids-limit 32, --ulimit fsize/nofile)
 *  - Capabilities dropped (--cap-drop=ALL) and no privilege escalation (--security-opt no-new-privileges:true)
 *  - Unprivileged execution (--user 65534:65534, --env HOME=/tmp)
 *  - Read-only root filesystem (--read-only) with bounded noexec /tmp tmpfs
 *  - Accurate OOM detection via `docker inspect --format {{.State.OOMKilled}}` on exit 137
 *  - Concurrent bounded stdout/stderr draining, end-to-end deadline, and explicit container cleanup
 */
public class DockerJudgeExecutionPort implements JudgeExecutionPort {
    private static final Logger LOG = LoggerFactory.getLogger(DockerJudgeExecutionPort.class);
    private static final int TIMEOUT_GRACE_MS = 1500;
    private static final int MAX_OUTPUT_BYTES = 256 * 1024;
    private static final int DOCKER_INFRASTRUCTURE_EXIT_CODE = 125;
    private static final int JAVA_COMPILE_MEMORY_MB = 256;
    private static final int PYTHON_COMPILE_MEMORY_MB = 128;
    private static final String SANDBOX_USER = "65534:65534";
    private static final String SANDBOX_TMPFS = "/tmp:rw,noexec,nosuid,nodev,size=32m";
    private static final String ULIMIT_FSIZE = "fsize=65536:65536";
    private static final String ULIMIT_NOFILE = "nofile=64:64";
    private static final String TRUNCATED_SUFFIX = "\n...[output truncated]";

    private final String imageJava;
    private final String imagePython;
    private final int commandTimeoutSeconds;
    private volatile boolean pullNever;

    public DockerJudgeExecutionPort(String imageJava, String imagePython, int commandTimeoutSeconds) {
        this(imageJava, imagePython, commandTimeoutSeconds, true);
    }

    public DockerJudgeExecutionPort(String imageJava, String imagePython, int commandTimeoutSeconds, boolean pullNever) {
        this.imageJava = imageJava != null && !imageJava.isBlank() ? imageJava : "eclipse-temurin:21-alpine";
        this.imagePython = imagePython != null && !imagePython.isBlank() ? imagePython : "python:3.11-alpine";
        this.commandTimeoutSeconds = commandTimeoutSeconds > 0 ? commandTimeoutSeconds : 15;
        this.pullNever = pullNever;
    }

    @Value("${app.judge.docker.pull-never:true}")
    void setPullNever(boolean pullNever) {
        this.pullNever = pullNever;
    }

    boolean isPullNever() {
        return pullNever;
    }

    @Override
    public ExecutionResult execute(ExecutionRequest request) {
        if (request.functionSpec() != null) {
            for (var test : request.testCases()) {
                request.functionSpec().validateInput(test.input());
                if (test.expectedOutput() != null) request.functionSpec().validateExpected(test.expectedOutput());
            }
        }
        verifyDockerAvailable();

        Path tempDir = null;
        try {
            tempDir = Files.createTempDirectory("algolearner-sandbox-");
            setPosixPermissions(tempDir, "rwxr-xr-x");
            String volumePath = toDockerPath(tempDir);

            if (request.language() == JudgeLanguage.JAVA) {
                return executeJava(request, tempDir, volumePath);
            } else if (request.language() == JudgeLanguage.PYTHON) {
                return executePython(request, tempDir, volumePath);
            } else {
                throw new JudgeProviderException("Unsupported language: " + request.language());
            }
        } catch (IOException e) {
            throw new JudgeProviderException("Failed to prepare sandbox directory: " + e.getMessage(), e);
        } finally {
            if (tempDir != null) {
                deleteRecursively(tempDir.toFile());
            }
        }
    }

    private ExecutionResult executeJava(ExecutionRequest request, Path tempDir, String volumePath) throws IOException {
        Path sourceFile = tempDir.resolve("Main.java");
        if (request.functionSpec() != null) FunctionHarness.writeJava(tempDir, request.sourceCode(), request.functionSpec());
        else Files.writeString(sourceFile, request.sourceCode(), StandardCharsets.UTF_8);
        setPosixPermissions(sourceFile, "r--r--r--");

        Path outDir = tempDir.resolve("out");
        Files.createDirectories(outDir);
        setPosixPermissions(outDir, "rwxrwxrwx");
        String outVolumePath = toDockerPath(outDir);

        String containerName = newContainerName();
        List<String> compileCommand = buildJavaCompileCommand(containerName, volumePath, outVolumePath);
        if (request.functionSpec() != null) compileCommand.add("/sandbox/Solution.java");

        ProcessOutput compileOut = runProcess(compileCommand, containerName, null, commandTimeoutSeconds * 1000L);
        checkDockerInfrastructureError(compileOut);
        if (compileOut.timedOut) {
            return new ExecutionResult(JudgeStatus.TIME_LIMIT_EXCEEDED, "", "Compilation timed out",
                    commandTimeoutSeconds * 1000L, null, List.of(), "docker");
        }
        if (compileOut.exitCode != 0) {
            String compilerError = (compileOut.stderr + "\n" + compileOut.stdout).trim();
            return new ExecutionResult(JudgeStatus.COMPILATION_ERROR, "", compilerError,
                    compileOut.durationMs, null, List.of(), "docker");
        }

        int effectiveMemoryMb = Math.max(16, request.memoryLimitMb());
        return runTestCases(request, volumePath, imageJava, List.of(
                "java", "-Xmx" + effectiveMemoryMb + "m", "-XX:ActiveProcessorCount=1",
                "-XX:+UseSerialGC", "-cp", "/sandbox/out", "Main"
        ));
    }

    private ExecutionResult executePython(ExecutionRequest request, Path tempDir, String volumePath) throws IOException {
        Path sourceFile = tempDir.resolve("solution.py");
        if (request.functionSpec() != null) FunctionHarness.writePython(tempDir, request.sourceCode(), request.functionSpec(), "/sandbox");
        else Files.writeString(sourceFile, request.sourceCode(), StandardCharsets.UTF_8);
        setPosixPermissions(sourceFile, "r--r--r--");

        String containerName = newContainerName();
        List<String> compileCommand = buildPythonCompileCommand(containerName, volumePath);

        ProcessOutput compileOut = runProcess(compileCommand, containerName, null, commandTimeoutSeconds * 1000L);
        checkDockerInfrastructureError(compileOut);
        if (compileOut.timedOut) {
            return new ExecutionResult(JudgeStatus.TIME_LIMIT_EXCEEDED, "", "Syntax check timed out",
                    commandTimeoutSeconds * 1000L, null, List.of(), "docker");
        }
        if (compileOut.exitCode != 0) {
            String compilerError = (compileOut.stderr + "\n" + compileOut.stdout).trim();
            return new ExecutionResult(JudgeStatus.COMPILATION_ERROR, "", compilerError,
                    compileOut.durationMs, null, List.of(), "docker");
        }

        return runTestCases(request, volumePath, imagePython, List.of("python3", "-I", "-B", request.functionSpec() == null ? "solution.py" : "main.py"));
    }

    List<String> buildJavaCompileCommand(String containerName, String volumePath, String outVolumePath) {
        List<String> cmd = baseHardenedRunCommand(containerName, JAVA_COMPILE_MEMORY_MB, true, false);
        cmd.addAll(List.of(
                "-v", volumePath + ":/sandbox:ro",
                "-v", outVolumePath + ":/sandbox/out:rw",
                "-w", "/sandbox",
                imageJava,
                "javac", "-proc:none", "-J-XX:ActiveProcessorCount=1", "-J-Xmx128m", "-J-XX:+UseSerialGC",
                "-d", "/sandbox/out", "/sandbox/Main.java"
        ));
        return cmd;
    }

    List<String> buildPythonCompileCommand(String containerName, String volumePath) {
        List<String> cmd = baseHardenedRunCommand(containerName, PYTHON_COMPILE_MEMORY_MB, true, false);
        cmd.addAll(List.of(
                "-v", volumePath + ":/sandbox:ro",
                "-w", "/sandbox",
                imagePython,
                "python3", "-I", "-B", "-c",
                "import py_compile; py_compile.compile('/sandbox/solution.py', cfile='/tmp/solution.pyc', doraise=True)"
        ));
        return cmd;
    }

    List<String> buildRunCommand(String containerName, int memoryLimitMb, String volumePath, String image,
                                 List<String> runnerArgs) {
        // Omit --rm so exit 137 can be inspected via `docker inspect --format {{.State.OOMKilled}}` before cleanup.
        List<String> cmd = baseHardenedRunCommand(containerName, memoryLimitMb, false, true);
        cmd.addAll(List.of(
                "-v", volumePath + ":/sandbox:ro",
                "-w", "/sandbox",
                image
        ));
        cmd.addAll(runnerArgs);
        return cmd;
    }

    private List<String> baseHardenedRunCommand(String containerName, int memoryLimitMb, boolean autoRemove,
                                                boolean interactive) {
        String memLimit = Math.max(16, memoryLimitMb) + "m";
        List<String> cmd = new ArrayList<>();
        cmd.add("docker");
        cmd.add("run");
        if (autoRemove) {
            cmd.add("--rm");
        }
        if (interactive) {
            cmd.add("-i");
        }
        cmd.add("--name");
        cmd.add(containerName);
        if (pullNever) {
            cmd.add("--pull=never");
        }
        cmd.addAll(List.of(
                "--network", "none",
                "--memory", memLimit,
                "--memory-swap", memLimit,
                "--cpus", "1.0",
                "--pids-limit", "32",
                "--cap-drop=ALL",
                "--security-opt", "no-new-privileges:true",
                "--user", SANDBOX_USER,
                "--ulimit", ULIMIT_FSIZE,
                "--ulimit", ULIMIT_NOFILE,
                "--env", "HOME=/tmp",
                "--read-only",
                "--tmpfs", SANDBOX_TMPFS
        ));
        return cmd;
    }

    private ExecutionResult runTestCases(ExecutionRequest request, String volumePath, String image,
            List<String> runnerArgs) {
        List<CaseResult> caseResults = new ArrayList<>();
        JudgeStatus aggregateStatus = JudgeStatus.ACCEPTED;
        long totalExecutionTime = 0;
        String firstStdout = "";

        for (TestCase tc : request.testCases()) {
            String containerName = newContainerName();
            List<String> runCommand = buildRunCommand(containerName, request.memoryLimitMb(), volumePath, image, runnerArgs);
            long timeoutMs = request.timeLimitMs() + TIMEOUT_GRACE_MS;

            boolean alreadyRemovedOnTimeout = false;
            try {
                ProcessOutput out = runProcess(runCommand, containerName, tc.input(), timeoutMs);
                alreadyRemovedOnTimeout = out.timedOut;
                checkDockerInfrastructureError(out);

                JudgeStatus caseStatus;
                if (out.timedOut) {
                    caseStatus = JudgeStatus.TIME_LIMIT_EXCEEDED;
                } else if (out.exitCode == 137 && isOomKilled(containerName)) {
                    caseStatus = JudgeStatus.MEMORY_LIMIT_EXCEEDED;
                } else if (out.durationMs > request.timeLimitMs()) {
                    caseStatus = JudgeStatus.TIME_LIMIT_EXCEEDED;
                } else if (out.exitCode != 0) {
                    caseStatus = JudgeStatus.RUNTIME_ERROR;
                } else if (tc.expectedOutput() != null && !(request.functionSpec() == null ? normalizeOutput(out.stdout).equals(normalizeOutput(tc.expectedOutput()))
                        : request.functionSpec().matches(tc.expectedOutput(), out.stdout))) {
                    caseStatus = JudgeStatus.WRONG_ANSWER;
                } else {
                    caseStatus = JudgeStatus.ACCEPTED;
                }

                if (caseResults.isEmpty()) {
                    firstStdout = out.stdout;
                }
                if (caseStatus != JudgeStatus.ACCEPTED && aggregateStatus == JudgeStatus.ACCEPTED) {
                    aggregateStatus = caseStatus;
                }

                totalExecutionTime += out.durationMs;
                caseResults.add(new CaseResult(tc.ordinalNumber(), caseStatus, out.durationMs,
                        null, out.stdout, out.stderr));
            } finally {
                if (!alreadyRemovedOnTimeout) {
                    removeContainer(containerName);
                }
            }
        }

        return new ExecutionResult(aggregateStatus, firstStdout, null,
                totalExecutionTime, null, caseResults, "docker");
    }

    protected void verifyDockerAvailable() {
        try {
            Process process = new ProcessBuilder("docker", "info")
                    .redirectOutput(ProcessBuilder.Redirect.DISCARD)
                    .redirectError(ProcessBuilder.Redirect.DISCARD)
                    .start();
            try {
                boolean finished = process.waitFor(5, TimeUnit.SECONDS);
                if (!finished) {
                    process.destroyForcibly();
                    throw new JudgeProviderException("Docker daemon check timed out");
                }
                if (process.exitValue() != 0) {
                    throw new JudgeProviderException("Docker daemon is not running or unreachable");
                }
            } finally {
                if (process.isAlive()) {
                    process.destroyForcibly();
                }
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new JudgeProviderException("Docker check interrupted", e);
        } catch (IOException e) {
            throw new JudgeProviderException("Docker CLI is not available on host system: " + e.getMessage(), e);
        }
    }

    protected boolean isOomKilled(String containerName) {
        if (containerName == null || containerName.isBlank()) {
            return false;
        }
        try {
            Process inspect = new ProcessBuilder("docker", "inspect", "--format", "{{.State.OOMKilled}}", containerName)
                    .redirectError(ProcessBuilder.Redirect.DISCARD)
                    .start();
            try {
                if (!inspect.waitFor(5, TimeUnit.SECONDS)) {
                    inspect.destroyForcibly();
                    throw new JudgeProviderException("Docker inspect timed out for container " + containerName);
                }
                String result = new String(inspect.getInputStream().readNBytes(32), StandardCharsets.UTF_8).strip();
                if (inspect.exitValue() != 0 || (!"true".equals(result) && !"false".equals(result))) {
                    throw new JudgeProviderException("Failed to inspect OOM state for container " + containerName);
                }
                return Boolean.parseBoolean(result);
            } finally {
                if (inspect.isAlive()) {
                    inspect.destroyForcibly();
                }
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new JudgeProviderException("Docker inspect interrupted", e);
        } catch (IOException e) {
            throw new JudgeProviderException("Docker inspect failed: " + e.getMessage(), e);
        }
    }

    /**
     * Runs a command with concurrent stdin writing, concurrent bounded stdout/stderr draining,
     * an end-to-end deadline covering stdin + execution, and forced Docker container cleanup on timeout/interrupt.
     */
    ProcessOutput runProcess(List<String> command, String containerName, String stdinInput, long timeoutMs) {
        long startNanos = System.nanoTime();
        long deadlineNanos = startNanos + TimeUnit.MILLISECONDS.toNanos(Math.max(1L, timeoutMs));
        Process process;
        try {
            process = new ProcessBuilder(command).start();
        } catch (IOException e) {
            LOG.error("Failed to start sandbox process: {}", command, e);
            throw new JudgeProviderException("Failed to run sandbox container: " + e.getMessage(), e);
        }

        try (ExecutorService ioExecutor = Executors.newVirtualThreadPerTaskExecutor()) {
            Future<?> stdinFuture = ioExecutor.submit(() -> writeStdin(process.getOutputStream(), stdinInput));
            Future<String> stdoutFuture = ioExecutor.submit(() -> drainBounded(process.getInputStream(), MAX_OUTPUT_BYTES));
            Future<String> stderrFuture = ioExecutor.submit(() -> drainBounded(process.getErrorStream(), MAX_OUTPUT_BYTES));

            long remainingMs = Math.max(1L, TimeUnit.NANOSECONDS.toMillis(deadlineNanos - System.nanoTime()));
            boolean finished = process.waitFor(remainingMs, TimeUnit.MILLISECONDS);
            long durationMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startNanos);

            if (!finished) {
                cleanupProcessAndContainer(process, containerName);
                cancelAndAwait(stdinFuture);
                String stdout = awaitStreamResult(stdoutFuture);
                String stderr = awaitStreamResult(stderrFuture);
                return new ProcessOutput(-1, stdout, stderr.isEmpty() ? "Process timed out" : stderr, durationMs, true);
            }

            // Ensure stdin writer doesn't linger if process exited early
            cancelAndAwait(stdinFuture);
            String stdout = awaitStreamResult(stdoutFuture);
            String stderr = awaitStreamResult(stderrFuture);
            return new ProcessOutput(process.exitValue(), stdout, stderr, durationMs, false);
        } catch (InterruptedException e) {
            cleanupProcessAndContainer(process, containerName);
            Thread.currentThread().interrupt();
            throw new JudgeProviderException("Sandbox execution interrupted", e);
        } finally {
            if (process.isAlive()) {
                cleanupProcessAndContainer(process, containerName);
            }
        }
    }

    protected void removeContainer(String containerName) {
        if (containerName == null || containerName.isBlank()) return;
        try {
            Process rm = new ProcessBuilder("docker", "rm", "-f", containerName)
                    .redirectOutput(ProcessBuilder.Redirect.DISCARD)
                    .redirectError(ProcessBuilder.Redirect.DISCARD)
                    .start();
            try {
                if (!rm.waitFor(5, TimeUnit.SECONDS)) {
                    rm.destroyForcibly();
                }
            } finally {
                if (rm.isAlive()) {
                    rm.destroyForcibly();
                }
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (IOException e) {
            LOG.debug("Ignoring container cleanup failure for {}: {}", containerName, e.getMessage());
        }
    }

    private void cleanupProcessAndContainer(Process process, String containerName) {
        process.destroyForcibly();
        removeContainer(containerName);
    }

    private static void writeStdin(OutputStream os, String stdinInput) {
        try (os) {
            if (stdinInput != null && !stdinInput.isEmpty()) {
                os.write(stdinInput.getBytes(StandardCharsets.UTF_8));
                os.flush();
            }
        } catch (IOException ignored) {
            // Child process may close stdin early (e.g. compilation error or early exit).
        }
    }

    private static String drainBounded(InputStream is, int maxBytes) {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream(Math.min(4096, maxBytes));
        AtomicBoolean truncated = new AtomicBoolean(false);
        byte[] chunk = new byte[4096];
        try (is) {
            int read;
            while ((read = is.read(chunk)) != -1) {
                int remaining = maxBytes - buffer.size();
                if (remaining > 0) {
                    int toWrite = Math.min(read, remaining);
                    buffer.write(chunk, 0, toWrite);
                    if (toWrite < read) {
                        truncated.set(true);
                    }
                } else {
                    truncated.set(true);
                }
            }
        } catch (IOException ignored) {
            // Stream closed when container/process terminates.
        }
        String text = buffer.toString(StandardCharsets.UTF_8);
        return truncated.get() ? text + TRUNCATED_SUFFIX : text;
    }

    private static void cancelAndAwait(Future<?> future) {
        future.cancel(true);
        try {
            future.get(500, TimeUnit.MILLISECONDS);
        } catch (Exception ignored) {
            // Best-effort wait for writer cancellation.
        }
    }

    private static String awaitStreamResult(Future<String> future) {
        try {
            return future.get(2, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return "";
        } catch (Exception e) {
            future.cancel(true);
            return "";
        }
    }

    private static void checkDockerInfrastructureError(ProcessOutput out) {
        if (out.timedOut) return;
        if (out.exitCode == DOCKER_INFRASTRUCTURE_EXIT_CODE || isDockerInfrastructureError(out.stderr)) {
            throw new JudgeProviderException("Docker sandbox infrastructure failure: " + out.stderr.trim());
        }
    }

    private static boolean isDockerInfrastructureError(String stderr) {
        if (stderr == null || stderr.isBlank()) return false;
        String lower = stderr.toLowerCase(Locale.ROOT);
        return lower.contains("failed to connect to the docker api")
                || lower.contains("cannot connect to the docker daemon")
                || lower.contains("error during connect")
                || lower.contains("daemon is not running")
                || lower.contains("unable to find image")
                || lower.contains("no such image")
                || lower.contains("error response from daemon")
                || lower.contains("pull access denied");
    }

    private static String newContainerName() {
        return "algolearner-judge-" + UUID.randomUUID();
    }

    private static String toDockerPath(Path path) {
        return path.toAbsolutePath().toString().replace('\\', '/');
    }

    private static void setPosixPermissions(Path path, String mode) throws IOException {
        if (Files.getFileAttributeView(path, PosixFileAttributeView.class) != null) {
            Files.setPosixFilePermissions(path, PosixFilePermissions.fromString(mode));
        }
    }

    /**
     * Normalizes line endings (\r\n and \r -> \n), removes trailing whitespace from each line,
     * and trims trailing blank lines at EOF.
     */
    static String normalizeOutput(String raw) {
        if (raw == null) return "";
        String unified = raw.replace("\r\n", "\n").replace("\r", "\n");
        String[] lines = unified.split("\n", -1);
        StringBuilder normalized = new StringBuilder(unified.length());
        for (int i = 0; i < lines.length; i++) {
            if (i > 0) {
                normalized.append('\n');
            }
            normalized.append(lines[i].stripTrailing());
        }
        return normalized.toString().stripTrailing();
    }

    private static void deleteRecursively(File file) {
        if (file == null || !file.exists()) return;
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) deleteRecursively(child);
            }
        }
        file.setWritable(true);
        file.delete();
    }

    record ProcessOutput(int exitCode, String stdout, String stderr, long durationMs, boolean timedOut) {}
}
