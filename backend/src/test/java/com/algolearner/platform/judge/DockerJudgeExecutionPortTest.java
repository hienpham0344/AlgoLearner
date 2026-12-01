package com.algolearner.platform.judge;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

import static com.algolearner.platform.judge.JudgeExecutionPort.*;
import static com.algolearner.platform.judge.JudgeTypes.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class DockerJudgeExecutionPortTest {

    @Test
    void unsupportedLanguageThrowsJudgeProviderException() {
        DockerJudgeExecutionPort port = new DockerJudgeExecutionPort("custom-java", "custom-python", 5);
        ExecutionRequest request = new ExecutionRequest(null, JudgeProblemFormat.STANDARD_IO,
                "code", "", 2000, 256, false, List.of());

        assertThatThrownBy(() -> port.execute(request))
                .isInstanceOf(JudgeProviderException.class);
    }

    @Test
    void uncontactableDockerDaemonOrMissingImageThrowsJudgeProviderException() {
        DockerJudgeExecutionPort port = new DockerJudgeExecutionPort("non-existent-img:999", "non-existent-img:999", 5);
        ExecutionRequest request = new ExecutionRequest(JudgeLanguage.JAVA, JudgeProblemFormat.STANDARD_IO,
                "class Main {}", "", 1000, 128, false, List.of());

        assertThatThrownBy(() -> port.execute(request))
                .isInstanceOf(JudgeProviderException.class);
    }

    @Test
    void runProcessDrainsLargeStdinAndStdoutConcurrentlyWithoutDeadlockAndTruncatesOutput() {
        DockerJudgeExecutionPort port = new DockerJudgeExecutionPort("java", "python", 5);
        String largeInput = "line\n".repeat(20_000);
        List<String> cmd = isWindows()
                ? List.of("cmd", "/c", "findstr", "line")
                : List.of("sh", "-c", "cat");

        DockerJudgeExecutionPort.ProcessOutput out = port.runProcess(cmd, "test-container", largeInput, 10_000);

        assertThat(out.timedOut()).isFalse();
        assertThat(out.exitCode()).isZero();
        assertThat(out.stdout()).isNotEmpty();
    }

    @Test
    void runProcessTruncatesOversizedOutput() {
        DockerJudgeExecutionPort port = new DockerJudgeExecutionPort("java", "python", 5);
        // Generate > 300KB output directly without reading stdin
        List<String> cmd = isWindows()
                ? List.of("powershell", "-NoProfile", "-Command", "Write-Output ('X' * 300000)")
                : List.of("sh", "-c", "head -c 300000 /dev/zero | tr '\\0' 'X'");

        DockerJudgeExecutionPort.ProcessOutput out = port.runProcess(cmd, "test-container", null, 10_000);

        assertThat(out.timedOut()).isFalse();
        assertThat(out.stdout()).contains("...[output truncated]");
        assertThat(out.stdout().length()).isLessThan(270 * 1024);
    }

    @Test
    void runProcessCleansUpDockerContainerOnTimeout() {
        AtomicReference<String> removedContainer = new AtomicReference<>();
        DockerJudgeExecutionPort port = new DockerJudgeExecutionPort("java", "python", 5) {
            @Override
            protected void removeContainer(String containerName) {
                removedContainer.set(containerName);
            }
        };

        List<String> sleepCmd = isWindows()
                ? List.of("powershell", "-NoProfile", "-Command", "Start-Sleep -Seconds 5")
                : List.of("sleep", "5");

        DockerJudgeExecutionPort.ProcessOutput out = port.runProcess(sleepCmd, "algolearner-judge-timeout-test", null, 150);

        assertThat(out.timedOut()).isTrue();
        assertThat(removedContainer.get()).isEqualTo("algolearner-judge-timeout-test");
    }

    @Test
    void javaCompileAndRunCommandsIncludeAllHardeningFlags() {
        List<List<String>> captured = new ArrayList<>();
        List<String> removed = new ArrayList<>();
        DockerJudgeExecutionPort port = new DockerJudgeExecutionPort("eclipse-temurin:21-alpine", "python:3.11-alpine", 10) {
            @Override
            protected void verifyDockerAvailable() {}

            @Override
            ProcessOutput runProcess(List<String> command, String containerName, String stdinInput, long timeoutMs) {
                captured.add(command);
                if (captured.size() == 1) {
                    return new ProcessOutput(0, "", "", 40, false);
                }
                return new ProcessOutput(0, "3  \r\n", "", 15, false);
            }

            @Override
            protected void removeContainer(String containerName) {
                removed.add(containerName);
            }
        };

        ExecutionResult result = port.execute(new ExecutionRequest(
                JudgeLanguage.JAVA, JudgeProblemFormat.STANDARD_IO, "class Main {}", "",
                2000, 192, true,
                List.of(new TestCase(1, TestCaseVisibility.HIDDEN, "1 2", "3"))
        ));

        assertThat(result.status()).isEqualTo(JudgeStatus.ACCEPTED);
        assertThat(captured).hasSize(2);
        assertThat(removed).hasSize(1);

        List<String> compileCmd = captured.get(0);
        assertHardeningFlags(compileCmd, "256m", true);
        assertThat(compileCmd).containsSequence("javac", "-proc:none", "-J-XX:ActiveProcessorCount=1",
                "-J-Xmx128m", "-J-XX:+UseSerialGC", "-d", "/sandbox/out", "/sandbox/Main.java");

        List<String> runCmd = captured.get(1);
        assertHardeningFlags(runCmd, "192m", true);
        assertThat(runCmd).doesNotContain("--rm");
        assertThat(runCmd).containsSequence("java", "-Xmx192m", "-XX:ActiveProcessorCount=1", "-XX:+UseSerialGC", "-cp", "/sandbox/out", "Main");
    }

    @Test
    void pythonCompileAndRunCommandsIncludeAllHardeningFlagsAndRespectPullNeverToggle() {
        List<List<String>> captured = new ArrayList<>();
        DockerJudgeExecutionPort port = new DockerJudgeExecutionPort("eclipse-temurin:21-alpine", "python:3.11-alpine", 10, false) {
            @Override
            protected void verifyDockerAvailable() {}

            @Override
            ProcessOutput runProcess(List<String> command, String containerName, String stdinInput, long timeoutMs) {
                captured.add(command);
                return new ProcessOutput(0, "ok\r\n", "", 10, false);
            }

            @Override
            protected void removeContainer(String containerName) {}
        };

        ExecutionResult result = port.execute(new ExecutionRequest(
                JudgeLanguage.PYTHON, JudgeProblemFormat.STANDARD_IO, "print('ok')", "",
                2000, 128, false,
                List.of(new TestCase(1, TestCaseVisibility.SAMPLE, "", "ok"))
        ));

        assertThat(result.status()).isEqualTo(JudgeStatus.ACCEPTED);
        assertThat(captured).hasSize(2);

        List<String> compileCmd = captured.get(0);
        assertHardeningFlags(compileCmd, "128m", false);
        assertThat(compileCmd).containsSequence("python3", "-I", "-B", "-c");

        List<String> runCmd = captured.get(1);
        assertHardeningFlags(runCmd, "128m", false);
        assertThat(runCmd).containsSequence("python3", "-I", "-B", "solution.py");
    }

    @Test
    void exit137UsesOomInspectBeforeRemovingContainer() {
        List<String> events = new ArrayList<>();
        DockerJudgeExecutionPort oomPort = new DockerJudgeExecutionPort("java-img", "py-img", 10) {
            private int calls = 0;

            @Override
            protected void verifyDockerAvailable() {}

            @Override
            ProcessOutput runProcess(List<String> command, String containerName, String stdinInput, long timeoutMs) {
                calls++;
                if (calls == 1) return new ProcessOutput(0, "", "", 10, false);
                return new ProcessOutput(137, "", "", 20, false);
            }

            @Override
            protected boolean isOomKilled(String containerName) {
                events.add("inspect:" + containerName);
                return calls == 2; // first test case OOMKilled=true, second OOMKilled=false
            }

            @Override
            protected void removeContainer(String containerName) {
                events.add("rm:" + containerName);
            }
        };

        ExecutionResult result = oomPort.execute(new ExecutionRequest(
                JudgeLanguage.PYTHON, JudgeProblemFormat.STANDARD_IO, "x = []", "",
                2000, 128, true,
                List.of(
                        new TestCase(1, TestCaseVisibility.HIDDEN, "", ""),
                        new TestCase(2, TestCaseVisibility.HIDDEN, "", "")
                )
        ));

        assertThat(result.cases()).extracting(CaseResult::status)
                .containsExactly(JudgeStatus.MEMORY_LIMIT_EXCEEDED, JudgeStatus.RUNTIME_ERROR);
        assertThat(result.status()).isEqualTo(JudgeStatus.MEMORY_LIMIT_EXCEEDED);
        assertThat(events).hasSize(4);
        assertThat(events.get(0)).startsWith("inspect:");
        assertThat(events.get(1)).startsWith("rm:");
        assertThat(events.get(2)).startsWith("inspect:");
        assertThat(events.get(3)).startsWith("rm:");
    }

    @Test
    void normalizeOutputHandlesLineEndingsAndPerLineTrailingWhitespace() {
        assertThat(DockerJudgeExecutionPort.normalizeOutput("1 2   \r\n3 4\t\r\n\n"))
                .isEqualTo(DockerJudgeExecutionPort.normalizeOutput("1 2\n3 4"));
        assertThat(DockerJudgeExecutionPort.normalizeOutput("a \rb  \r\n"))
                .isEqualTo("a\nb");
        assertThat(DockerJudgeExecutionPort.normalizeOutput("  leading"))
                .isNotEqualTo(DockerJudgeExecutionPort.normalizeOutput("leading"));
    }

    @Test
    void springPropertyBindsPullNeverSetting() {
        new ApplicationContextRunner()
                .withPropertyValues("app.judge.provider=docker", "app.judge.docker.pull-never=false")
                .withUserConfiguration(JudgeExecutionConfiguration.class)
                .run(ctx -> {
                    DockerJudgeExecutionPort port = ctx.getBean(DockerJudgeExecutionPort.class);
                    assertThat(port.isPullNever()).isFalse();
                });

        new ApplicationContextRunner()
                .withPropertyValues("app.judge.provider=docker")
                .withUserConfiguration(JudgeExecutionConfiguration.class)
                .run(ctx -> {
                    DockerJudgeExecutionPort port = ctx.getBean(DockerJudgeExecutionPort.class);
                    assertThat(port.isPullNever()).isTrue();
                });
    }

    private static void assertHardeningFlags(List<String> cmd, String expectedMem, boolean expectPullNever) {
        if (expectPullNever) {
            assertThat(cmd).contains("--pull=never");
        } else {
            assertThat(cmd).doesNotContain("--pull=never");
        }
        assertThat(cmd).containsSequence("--network", "none");
        assertThat(cmd).containsSequence("--memory", expectedMem);
        assertThat(cmd).containsSequence("--memory-swap", expectedMem);
        assertThat(cmd).containsSequence("--cpus", "1.0");
        assertThat(cmd).containsSequence("--pids-limit", "32");
        assertThat(cmd).contains("--cap-drop=ALL");
        assertThat(cmd).containsSequence("--security-opt", "no-new-privileges:true");
        assertThat(cmd).containsSequence("--user", "65534:65534");
        assertThat(cmd).containsSequence("--ulimit", "fsize=65536:65536");
        assertThat(cmd).containsSequence("--ulimit", "nofile=64:64");
        assertThat(cmd).containsSequence("--env", "HOME=/tmp");
        assertThat(cmd).contains("--read-only");
        assertThat(cmd).containsSequence("--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=32m");
    }

    private static boolean isWindows() {
        return System.getProperty("os.name").toLowerCase().contains("win");
    }
}
