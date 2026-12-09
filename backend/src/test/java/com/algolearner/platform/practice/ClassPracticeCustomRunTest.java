package com.algolearner.platform.practice;

import static com.algolearner.platform.judge.JudgeGateway.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import com.algolearner.platform.audit.AuditService;
import com.algolearner.platform.common.exception.AppException;
import com.algolearner.platform.judge.JudgeFunctionSpec;
import com.algolearner.platform.judge.JudgeGateway;
import com.algolearner.platform.problem.ProblemService;
import com.algolearner.platform.problem.PublicProblemCatalog;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

class ClassPracticeCustomRunTest {
    @Test void copiedPracticeForwardsOnlyTheCustomInputWithFullFeedbackAndNeverSubmitsIt() throws Exception {
        var fixture=new Fixture(null);
        var input=new ProblemService.CodeInput("print(input())",Language.PYTHON,"key","custom stdin");
        fixture.service.evaluate(fixture.student,fixture.classroom,fixture.practice,input,true);
        var request=ArgumentCaptor.forClass(CodeEvaluationRequest.class);
        verify(fixture.judge).run(request.capture());
        assertThat(request.getValue().customRun()).isTrue();
        assertThat(request.getValue().testCases()).containsExactly(new TestCaseSnapshot("custom stdin",null,true,false));
        assertThat(request.getValue().feedback()).isEqualTo(Feedback.FULL_DETAILS);
        assertThat(request.getValue().scope()).isEqualTo(SubmissionScope.CLASS_PRACTICE);
        assertThatThrownBy(()->fixture.service.evaluate(fixture.student,fixture.classroom,fixture.practice,input,false))
                .isInstanceOfSatisfying(AppException.class,error->assertThat(error.getErrorCode()).isEqualTo("INVALID_CUSTOM_RUN"));
        verify(fixture.judge,never()).submit(any());
        verify(fixture.jdbc,never()).update(anyString(),anyMap());
    }
    @Test void copiedPracticeRejectsOversizedOrInvalidTypedCustomInputBeforeEnqueue() throws Exception {
        var fixture=new Fixture(JudgeFunctionSpec.DEFAULT);
        for(String input:List.of("x".repeat(65537),"{\"args\":[\"wrong\"]}")) {
            assertThatThrownBy(()->fixture.service.evaluate(fixture.student,fixture.classroom,fixture.practice,
                    new ProblemService.CodeInput("def solve(nums): return len(nums)",Language.PYTHON,"key",input),true))
                    .isInstanceOf(AppException.class);
        }
        verifyNoInteractions(fixture.judge);
    }
    private static final class Fixture {
        final UUID student=UUID.randomUUID(),classroom=UUID.randomUUID(),practice=UUID.randomUUID();
        final NamedParameterJdbcTemplate jdbc=mock(NamedParameterJdbcTemplate.class);
        final JudgeGateway judge=mock(JudgeGateway.class);
        final ClassPracticeService service;
        Fixture(JudgeFunctionSpec spec) throws Exception {
            var raw=mock(JdbcTemplate.class);
            when(jdbc.getJdbcTemplate()).thenReturn(raw);
            when(raw.queryForObject(anyString(),eq(Boolean.class),eq("PRACTICE"),eq(practice),eq("PRACTICE"),eq(practice))).thenReturn(true);
            when(jdbc.queryForObject(anyString(),anyMap(),eq(Long.class))).thenReturn(1L);
            var json=new ObjectMapper();
            var content=new PublicProblemCatalog.ContentSnapshot(UUID.randomUUID(),"Practice","statement",Set.of(Language.PYTHON),
                    List.of(new TestCaseSnapshot("sample","sample output",true,false),new TestCaseSnapshot("secret","secret output",false,false)),
                    new Limits(10,2000,65536),Feedback.PASS_FAIL,null,Set.of(),null,spec);
            String payload=json.writeValueAsString(content);
            when(jdbc.queryForList(anyString(),anyMap())).thenAnswer(call->call.<String>getArgument(0).contains("owner_status")
                    ?List.of(Map.of("owner_status","ACTIVE")):List.of(Map.of("id",practice,"status","PUBLISHED","payload",payload)));
            service=new ClassPracticeService(jdbc,json,judge,mock(PublicProblemCatalog.class),mock(ProblemService.class),mock(AuditService.class));
        }
    }
}
