package com.algolearner.platform.problem;

import com.algolearner.platform.audit.AuditService;
import com.algolearner.platform.common.exception.AppException;
import com.algolearner.platform.judge.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class ProblemAuthoringValidationTest {
    private final NamedParameterJdbcTemplate jdbc=mock(NamedParameterJdbcTemplate.class);
    private final ObjectMapper json=new ObjectMapper();
    private final UUID teacher=UUID.randomUUID(),problem=UUID.randomUUID();
    private final JudgeGateway gateway=mock(JudgeGateway.class);
    private final ProblemService service=new ProblemService(jdbc,json,gateway,mock(AuditService.class),Clock.systemUTC(),mock(ProblemReviewNotifier.class));
    private void actor() { when(jdbc.queryForList(contains("SELECT role FROM tbl_account"),anyMap())).thenReturn(List.of(Map.of("role","TEACHER"))); }
    private ProblemService.Content content(int memory,JudgeFunctionSpec spec) { return new ProblemService.Content("Sum","Implement sum",Set.of(JudgeGateway.Language.JAVA),
            List.of(new JudgeGateway.TestCaseSnapshot("{\"args\":[[1,2]]}","3",true,false)),new JudgeGateway.Limits(10,2000,65536,memory),JudgeGateway.Feedback.PASS_FAIL,null,Set.of(),null,spec); }
    private void editable(JudgeFunctionSpec spec) throws Exception {
        existing(spec,"DRAFT");
    }
    private void existing(JudgeFunctionSpec spec,String status) throws Exception {
        var c=content(256,spec);
        var snap=new PublicProblemCatalog.ContentSnapshot(UUID.randomUUID(),c.title(),c.statement(),c.languages(),c.testCases(),c.limits(),c.feedback(),null,Set.of(),null,spec);
        when(jdbc.queryForList(contains("SELECT p.*,r.payload"),anyMap())).thenReturn(List.of(Map.of("author_id",teacher,"status",status,"review_status","DRAFT","payload",json.writeValueAsString(snap))));
    }
    @Test void invalidMemoryIsRejectedBeforeCreatingOrEditingAnyRevision() throws Exception {
        actor();editable(null);
        for(int memory:List.of(-1,15,513,9999)) {
            assertThatThrownBy(()->service.create(teacher,content(memory,null))).isInstanceOfSatisfying(AppException.class,e->assertThat(e.getHttpStatus()).isEqualTo(HttpStatus.BAD_REQUEST));
            assertThatThrownBy(()->service.edit(teacher,problem,content(memory,null))).isInstanceOfSatisfying(AppException.class,e->assertThat(e.getHttpStatus()).isEqualTo(HttpStatus.BAD_REQUEST));
        }
        verify(jdbc,never()).update(anyString(),anyMap());
    }
    @Test void authoringAcceptsMemoryBounds() {
        actor();assertThat(service.create(teacher,content(16,null))).isNotNull();
        assertThat(service.create(teacher,content(512,null))).isNotNull();
    }
    @Test void editingFromAnOlderClientPreservesTheFrozenFunctionSignature() throws Exception {
        actor();editable(JudgeFunctionSpec.DEFAULT);
        service.edit(teacher,problem,content(256,null));
        @SuppressWarnings("unchecked") var payload=(ArgumentCaptor<Map<String,Object>>)(ArgumentCaptor<?>)ArgumentCaptor.forClass(Map.class);
        verify(jdbc).update(contains("INSERT INTO tbl_problem_revision"),payload.capture());
        var stored=json.readValue((String)payload.getValue().get("payload"),PublicProblemCatalog.ContentSnapshot.class);
        assertThat(stored.functionSpec()).isEqualTo(JudgeFunctionSpec.DEFAULT);
    }
    @Test void malformedFunctionTestcaseNeverCreatesARevision() {
        actor();var c=content(256,JudgeFunctionSpec.DEFAULT);
        var invalid=new ProblemService.Content(c.title(),c.statement(),c.languages(),List.of(new JudgeGateway.TestCaseSnapshot("bad JSON","3",true,false)),c.limits(),c.feedback(),null,Set.of(),null,c.functionSpec());
        assertThatThrownBy(()->service.create(teacher,invalid)).isInstanceOfSatisfying(AppException.class,e->assertThat(e.getErrorCode()).isEqualTo("INVALID_FUNCTION_TESTCASE"));
        verify(jdbc,never()).update(anyString(),anyMap());
    }

    @Test void customRunUsesOnlySuppliedInputAndNeverBecomesAnOfficialSubmission() throws Exception {
        actor();existing(JudgeFunctionSpec.DEFAULT,"PUBLISHED");
        service.evaluate(teacher,problem,new ProblemService.CodeInput("class Solution {}",JudgeGateway.Language.JAVA,"run-custom","{\"args\":[[3,4]]}"),true);
        var request=ArgumentCaptor.forClass(JudgeGateway.CodeEvaluationRequest.class);verify(gateway).run(request.capture());
        assertThat(request.getValue().customRun()).isTrue();
        assertThat(request.getValue().feedback()).isEqualTo(JudgeGateway.Feedback.FULL_DETAILS);
        assertThat(request.getValue().testCases()).singleElement().satisfies(c->{assertThat(c.sample()).isTrue();assertThat(c.input()).isEqualTo("{\"args\":[[3,4]]}");assertThat(c.expectedOutput()).isNull();});
        assertThatThrownBy(()->service.evaluate(teacher,problem,new ProblemService.CodeInput("class Solution {}",JudgeGateway.Language.JAVA,"submit-custom","{\"args\":[[3,4]]}"),false))
                .isInstanceOfSatisfying(AppException.class,e->assertThat(e.getErrorCode()).isEqualTo("INVALID_CUSTOM_RUN"));
        verify(gateway,never()).submit(any());
    }

    @Test void invalidCustomFunctionInputAndOversizedUtf8SourceAreClientErrors() throws Exception {
        actor();existing(JudgeFunctionSpec.DEFAULT,"PUBLISHED");
        assertThatThrownBy(()->service.evaluate(teacher,problem,new ProblemService.CodeInput("source",JudgeGateway.Language.JAVA,"bad-input","bad JSON"),true))
                .isInstanceOfSatisfying(AppException.class,e->assertThat(e.getErrorCode()).isEqualTo("INVALID_FUNCTION_INPUT"));
        assertThatThrownBy(()->service.evaluate(teacher,problem,new ProblemService.CodeInput("\u20ac".repeat(30000),JudgeGateway.Language.JAVA,"big-source"),true))
                .isInstanceOfSatisfying(AppException.class,e->assertThat(e.getErrorCode()).isEqualTo("INVALID_SOURCE"));
        verifyNoInteractions(gateway);
    }
}
