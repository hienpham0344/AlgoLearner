package com.algolearner.platform.assignment;

import com.algolearner.platform.auth.AccountEntity;
import com.algolearner.platform.judge.*;
import com.algolearner.platform.problem.PublicProblemCatalog;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class AssignmentFunctionMethodTest {
    @Test void codeQuestionRunCarriesFrozenFunctionSignatureToJudge() throws Exception {
        var gateway=mock(JudgeGateway.class);var jdbc=mock(JdbcTemplate.class);var json=new ObjectMapper();
        var content=new PublicProblemCatalog.ContentSnapshot(UUID.randomUUID(),"Sum","Implement solve",Set.of(JudgeGateway.Language.JAVA),
                List.of(new JudgeGateway.TestCaseSnapshot("{\"args\":[[1,2]]}","3",true,false)),new JudgeGateway.Limits(10,2000,65536),JudgeGateway.Feedback.PASS_FAIL,
                null,Set.of(),null,JudgeFunctionSpec.DEFAULT);
        var question=new AssignmentSnapshotPolicy.Question(UUID.randomUUID(),QuestionType.CODE,"Sum","Implement solve",BigDecimal.TEN,
                GradingPolicy.ALL_OR_NOTHING,null,null,null,"JAVA",0,List.of(),json.writeValueAsString(content));
        var student=new AccountEntity();student.setId(UUID.randomUUID());
        var assignment=new AssignmentEntity();assignment.setId(UUID.randomUUID());
        var attempt=new AssignmentAttemptEntity();attempt.setId(UUID.randomUUID());attempt.setStudent(student);attempt.setAssignment(assignment);attempt.setRevisionId(UUID.randomUUID());
        var judge=new AssignmentCodeJudge(gateway,jdbc,json);
        judge.evaluate(attempt,question,"class Solution { public int solve(int[] a) { return 3; } }",true);
        var request=ArgumentCaptor.forClass(JudgeGateway.CodeEvaluationRequest.class);
        verify(gateway).run(request.capture());
        assertThat(request.getValue().functionSpec()).isEqualTo(JudgeFunctionSpec.DEFAULT);
        assertThat(request.getValue().testCases()).hasSize(1);
    }

    @Test void legacySnapshotRemainsStandardIoAndNewSnapshotsKeepTheirSignature() throws Exception {
        var json=new ObjectMapper();
        var content=new PublicProblemCatalog.ContentSnapshot(UUID.randomUUID(),"Echo","Echo",Set.of(JudgeGateway.Language.PYTHON),List.of(),new JudgeGateway.Limits(10,2000,65536),JudgeGateway.Feedback.PASS_FAIL);
        assertThat(json.readValue(json.writeValueAsString(content),PublicProblemCatalog.ContentSnapshot.class).functionSpec()).isNull();
        var signature=new JudgeFunctionSpec("join",List.of(JudgeFunctionSpec.ValueType.STRING_ARRAY),JudgeFunctionSpec.ValueType.STRING);
        var configured=new PublicProblemCatalog.ContentSnapshot(content.revisionId(),content.title(),content.statement(),content.languages(),content.testCases(),content.limits(),content.feedback(),null,Set.of(),null,signature);
        assertThat(json.readValue(json.writeValueAsString(configured),PublicProblemCatalog.ContentSnapshot.class).functionSpec()).isEqualTo(signature);
    }
}
