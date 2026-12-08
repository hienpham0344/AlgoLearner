package com.algolearner.platform.judge;

import static org.assertj.core.api.Assertions.*;
import static com.algolearner.platform.judge.JudgeTypes.*;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Path;

/** Opt-in actual Docker test. No learner source is compiled or executed on the test host. */
@EnabledIfEnvironmentVariable(named="JUDGE_DOCKER_LIVE",matches="true")
class FunctionMethodDockerLiveTest {
    @TempDir Path work;
    private final DockerJudgeExecutionPort legacy=new DockerJudgeExecutionPort("eclipse-temurin:21-alpine","python:3.11-alpine",15);
    @Test void javaAndPythonExecuteFunctionsRatherThanPrintingAnEmptyScript() {
        for(var language:JudgeLanguage.values()) {
            String source=language==JudgeLanguage.JAVA?"class Solution { public int solve(int[] nums) { int total=0; for(int n:nums)total+=n;return total;} }":"def solve(nums):\n    return sum(nums)\n";
            var result=legacy.execute(new JudgeExecutionPort.ExecutionRequest(language,JudgeProblemFormat.FUNCTION_METHOD,source,"",5000,256,true,
                    List.of(new JudgeExecutionPort.TestCase(1,TestCaseVisibility.SAMPLE,"{\"args\":[[1,2,3]]}","6"))));
            assertThat(result.status()).as(language+" compiler: "+result.compilerOutput()).isEqualTo(JudgeStatus.ACCEPTED);
            assertThat(result.cases().getFirst().actualOutput()).isEqualTo("6");
        }
    }
    @Test void javaAndPythonHandleStringsAndArraysWithConfiguredSignatures() {
        var spec=new JudgeFunctionSpec("echo",List.of(JudgeFunctionSpec.ValueType.STRING_ARRAY),JudgeFunctionSpec.ValueType.STRING_ARRAY);
        for(var language:JudgeLanguage.values()) {
            String source=language==JudgeLanguage.JAVA?"class Solution { public String[] echo(String[] words) {return words;} }":"def echo(words):\n    return words\n";
            var result=legacy.execute(new JudgeExecutionPort.ExecutionRequest(language,JudgeProblemFormat.FUNCTION_METHOD,source,"",5000,256,true,
                    List.of(new JudgeExecutionPort.TestCase(1,TestCaseVisibility.SAMPLE,"{\"args\":[[\"line\\n\\\"☺\",\"two\"]]}","[\"line\\n\\\"☺\",\"two\"]")),spec));
            assertThat(result.status()).as(language+" compiler: "+result.compilerOutput()).isEqualTo(JudgeStatus.ACCEPTED);
        }
    }
    @Test void actualPythonRuntimeHasNoNetworkRootPrivilegesOrWritableRootFilesystem() {
        String source="import os\nassert os.getuid() != 0\nassert len(open('/proc/net/route').read().strip().splitlines()) == 1\n"
                +"try:\n    open('/forbidden-write','w').write('x')\nexcept OSError:\n    pass\nelse:\n    raise AssertionError('writable root')\nprint('isolated')\n";
        assertThat(python(source,"isolated",5000,256).status()).isEqualTo(JudgeStatus.ACCEPTED);
    }
    @Test void actualExecutionDistinguishesWrongAnswerSyntaxRuntimeTimeAndMemoryFailures() {
        assertThat(python("print('wrong')\n","correct",5000,256).status()).isEqualTo(JudgeStatus.WRONG_ANSWER);
        assertThat(python("def broken(:\n","",5000,256).status()).isEqualTo(JudgeStatus.COMPILATION_ERROR);
        assertThat(python("raise RuntimeError('learner failure')\n","",5000,256).status()).isEqualTo(JudgeStatus.RUNTIME_ERROR);
        assertThat(python("while True: pass\n","",100,256).status()).isEqualTo(JudgeStatus.TIME_LIMIT_EXCEEDED);
        assertThat(python("x=bytearray(512*1024*1024)\n","",5000,64).status()).isEqualTo(JudgeStatus.MEMORY_LIMIT_EXCEEDED);
    }
    private JudgeExecutionPort.ExecutionResult python(String source,String expected,int time,int memory) {
        return legacy.execute(new JudgeExecutionPort.ExecutionRequest(JudgeLanguage.PYTHON,JudgeProblemFormat.STANDARD_IO,source,"",time,memory,true,
                List.of(new JudgeExecutionPort.TestCase(1,TestCaseVisibility.SAMPLE,"",expected))));
    }

    @Test void workerUsesTheSameAdaptersForBothLanguages() throws Exception {
        var sandbox=new DockerSandbox(System.getenv("JUDGE_LIVE_JAVA_IMAGE"),System.getenv("JUDGE_LIVE_PYTHON_IMAGE"),work);
        for(var language:JudgeGateway.Language.values()) {
            String source=language==JudgeGateway.Language.JAVA?"class Solution { public int solve(int[] nums) { return nums.length;} }":"def solve(nums):\n    return len(nums)\n";
            var request=new JudgeGateway.CodeEvaluationRequest(UUID.randomUUID(),null,null,source,language,
                    List.of(new JudgeGateway.TestCaseSnapshot("{\"args\":[[4,5]]}","2",true,false)),"live",0,JudgeGateway.Feedback.FULL_DETAILS,
                    JudgeGateway.SubmissionScope.PUBLIC_PROBLEM,UUID.randomUUID(),UUID.randomUUID(),new JudgeGateway.Limits(10,5000,65536),JudgeFunctionSpec.DEFAULT);
            assertThat(sandbox.evaluate(UUID.randomUUID(),request).verdict()).as(language.toString()).isEqualTo(JudgeGateway.Verdict.ACCEPTED);
        }
    }
    @Test void customWorkerRunsReturnActualStdoutForStandardIoAndTypedFunctions() throws Exception {
        var sandbox=new DockerSandbox(System.getenv("JUDGE_LIVE_JAVA_IMAGE"),System.getenv("JUDGE_LIVE_PYTHON_IMAGE"),work);
        for(var language:JudgeGateway.Language.values()) {
            for(boolean function:new boolean[]{false,true}) {
                String source=function
                        ?language==JudgeGateway.Language.JAVA?"class Solution { public int solve(int[] nums) {return nums.length;} }":"def solve(nums):\n    return len(nums)\n"
                        :language==JudgeGateway.Language.JAVA?"class Main {public static void main(String[] args) {System.out.println(new java.util.Scanner(System.in).nextLine());}}":"print(input())\n";
                String input=function?"{\"args\":[[4,5]]}":"custom input";
                var request=new JudgeGateway.CodeEvaluationRequest(UUID.randomUUID(),null,null,source,language,
                        List.of(new JudgeGateway.TestCaseSnapshot(input,null,true,false)),"custom",0,JudgeGateway.Feedback.FULL_DETAILS,
                        JudgeGateway.SubmissionScope.PUBLIC_PROBLEM,UUID.randomUUID(),UUID.randomUUID(),new JudgeGateway.Limits(10,5000,65536),
                        function?JudgeFunctionSpec.DEFAULT:null,true);
                var result=sandbox.evaluate(UUID.randomUUID(),request);
                assertThat(result.verdict()).as(language+" function="+function).isEqualTo(JudgeGateway.Verdict.ACCEPTED);
                assertThat(result.cases()).singleElement().satisfies(value->{
                    assertThat(value.input()).isEqualTo(input);
                    assertThat(value.expectedOutput()).isNull();
                    assertThat(value.actualOutput().strip()).isEqualTo(function?"2":"custom input");
                });
            }
        }
    }
}
