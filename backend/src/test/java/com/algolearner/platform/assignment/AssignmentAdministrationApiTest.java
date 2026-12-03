package com.algolearner.platform.assignment;

import com.algolearner.platform.auth.*;
import com.algolearner.platform.classroom.*;
import com.algolearner.platform.judge.JudgeGateway;
import com.algolearner.platform.problem.PublicProblemCatalog;
import com.algolearner.platform.support.PostgresIntegrationTest;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties={"logging.level.root=WARN","debug=false",
        "app.security.jwt-secret=assignment-admin-tests-only-secret-at-least-32-bytes","app.mail.from=sender@example.test"})
@AutoConfigureMockMvc
@ActiveProfiles({"internal-auth","test"})
@EnabledIfEnvironmentVariable(named="TEST_DB_URL",matches="jdbc:postgresql:.*")
@Transactional
class AssignmentAdministrationApiTest extends PostgresIntegrationTest {
    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private AccountRepository accounts;
    @Autowired private ClassroomRepository classrooms;
    @Autowired private AssignmentRepository assignments;
    @Autowired private AssignmentQuestionRepository questions;
    @Autowired private AssignmentAttemptRepository attempts;
    @Autowired private AssignmentService service;

    @Test
    void activeAdminUsesSeparateGradingContextAndRetainsActualActor() throws Exception {
        var seed=seed();var admin=account(AccountRole.ADMIN);
        mvc.perform(get(adminPath(seed)+"/submissions/{attempt}/evaluations",seed.attempt().getId()).with(actor(admin)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data[0].finalScore").value(7));
        mvc.perform(post(adminPath(seed)+"/rejudge").with(actor(admin)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Verify official grading\"}")).andExpect(status().isNoContent());
        mvc.perform(patch(adminPath(seed)+"/questions/{question}/code-case-weights",seed.code().getId()).with(actor(admin))
                .contentType(MediaType.APPLICATION_JSON).content("{\"weights\":[1,3],\"reason\":\"Review test importance\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.weights[1]").value(3));
        assertThat(jdbc.queryForObject("SELECT q->'caseWeights' FROM tbl_assignment_revision r CROSS JOIN LATERAL jsonb_array_elements(r.content->'questions') q WHERE r.id=? AND q->>'id'=?",
                String.class,seed.assignment().getPublishedRevisionId(),seed.code().getId().toString())).isEqualTo("[]");
        assertThat(jdbc.queryForObject("SELECT actor_role FROM tbl_audit_log WHERE actor_id=? AND action='EVALUATION_REJUDGE'",String.class,admin.getId()))
                .isEqualTo("ADMIN");
        assertThat(jdbc.queryForObject("SELECT actor_role FROM tbl_audit_log WHERE actor_id=? AND action='UPDATE_CODE_CASE_WEIGHTS'",String.class,admin.getId()))
                .isEqualTo("ADMIN");
        assertThat(jdbc.queryForObject("SELECT performed_by FROM tbl_assignment_rejudge_log WHERE attempt_id=?",UUID.class,seed.attempt().getId()))
                .isEqualTo(admin.getId());
        mvc.perform(post(teacherPath(seed)+"/rejudge").with(actor(admin)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Wrong context\"}")).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/classrooms/{classId}/assignments",seed.classroom().getId()).with(actor(admin))
                .contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"Not an author\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(get(teacherPath(seed)+"/submissions/{attempt}/evaluations",seed.attempt().getId()).with(actor(seed.teacher())))
                .andExpect(status().isOk());
        mvc.perform(patch(teacherPath(seed)+"/questions/{question}/code-case-weights",seed.code().getId()).with(actor(seed.teacher()))
                .contentType(MediaType.APPLICATION_JSON).content("{\"weights\":[2,2],\"reason\":\"Owner adjustment\"}"))
                .andExpect(status().isOk());
    }

    @Test
    void gradingRoutesRejectOtherRolesDisabledAdminsAndInvalidScope() throws Exception {
        var seed=seed();var admin=account(AccountRole.ADMIN);var otherTeacher=account(AccountRole.TEACHER);var student=account(AccountRole.STUDENT);
        for(var denied:List.of(otherTeacher,student,seed.teacher())) {
            mvc.perform(post(adminPath(seed)+"/rejudge").with(actor(denied)).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"reason\":\"Denied\"}")).andExpect(status().isForbidden());
            mvc.perform(get(adminPath(seed)+"/submissions/{attempt}/evaluations",seed.attempt().getId()).with(actor(denied)))
                    .andExpect(status().isForbidden());
            mvc.perform(patch(adminPath(seed)+"/questions/{question}/code-case-weights",seed.code().getId()).with(actor(denied))
                    .contentType(MediaType.APPLICATION_JSON).content("{\"weights\":[1,1],\"reason\":\"Denied\"}"))
                    .andExpect(status().isForbidden());
        }
        mvc.perform(get(teacherPath(seed)+"/submissions/{attempt}/evaluations",seed.attempt().getId()).with(actor(otherTeacher)))
                .andExpect(status().isForbidden());
        mvc.perform(post(adminPath(seed)+"/rejudge").with(authentication(new UsernamePasswordAuthenticationToken(
                otherTeacher.getId().toString(),null,List.of(new SimpleGrantedAuthority("ROLE_ADMIN")))))
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Forged role\"}"))
                .andExpect(status().isForbidden());
        admin.setStatus(AccountStatus.SUSPENDED);accounts.saveAndFlush(admin);
        mvc.perform(post(adminPath(seed)+"/rejudge").with(actor(admin)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Disabled\"}")).andExpect(status().isForbidden());
        mvc.perform(get(adminPath(seed)+"/submissions/{attempt}/evaluations",seed.attempt().getId()).with(actor(admin)))
                .andExpect(status().isForbidden());
        mvc.perform(patch(adminPath(seed)+"/questions/{question}/code-case-weights",seed.code().getId()).with(actor(admin))
                .contentType(MediaType.APPLICATION_JSON).content("{\"weights\":[1,1],\"reason\":\"Disabled\"}"))
                .andExpect(status().isForbidden());
        admin.setStatus(AccountStatus.ACTIVE);accounts.saveAndFlush(admin);
        mvc.perform(get(adminPath(seed)+"/submissions/{attempt}/evaluations",UUID.randomUUID()).with(actor(admin)))
                .andExpect(status().isNotFound());
        mvc.perform(post(adminPath(seed)+"/rejudge").with(actor(admin)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\" \"}")).andExpect(status().isBadRequest());
        mvc.perform(patch(adminPath(seed)+"/questions/{question}/code-case-weights",seed.code().getId()).with(actor(admin))
                .contentType(MediaType.APPLICATION_JSON).content("{\"weights\":[1],\"reason\":\"Bad count\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void archivedClassIsReadOnlyForAdminAndOwner() throws Exception {
        var seed=seed();var admin=account(AccountRole.ADMIN);
        seed.classroom().setStatus(ClassroomStatus.ARCHIVED);classrooms.saveAndFlush(seed.classroom());
        mvc.perform(get(adminPath(seed)+"/submissions/{attempt}/evaluations",seed.attempt().getId()).with(actor(admin)))
                .andExpect(status().isOk());
        mvc.perform(get(teacherPath(seed)+"/submissions/{attempt}/evaluations",seed.attempt().getId()).with(actor(seed.teacher())))
                .andExpect(status().isOk());
        mvc.perform(post(adminPath(seed)+"/rejudge").with(actor(admin)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Archived\"}")).andExpect(status().isForbidden());
        mvc.perform(patch(adminPath(seed)+"/questions/{question}/code-case-weights",seed.code().getId()).with(actor(admin))
                .contentType(MediaType.APPLICATION_JSON).content("{\"weights\":[1,1],\"reason\":\"Archived\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(post(teacherPath(seed)+"/rejudge").with(actor(seed.teacher())).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Archived\"}")).andExpect(status().isForbidden());
        seed.classroom().setStatus(ClassroomStatus.ACTIVE);classrooms.saveAndFlush(seed.classroom());
        seed.teacher().setStatus(AccountStatus.SUSPENDED);accounts.saveAndFlush(seed.teacher());
        mvc.perform(post(adminPath(seed)+"/rejudge").with(actor(admin)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\":\"Owner suspended\"}")).andExpect(status().isForbidden());
    }

    @Test
    void adminListsAssignmentsWithWorkingQuestionsAndOfficialAttemptCountsInActiveAndArchivedClasses() throws Exception {
        var seed = seed();
        var admin = account(AccountRole.ADMIN);
        seed.code().setCodeCaseWeights(List.of(BigDecimal.ONE, BigDecimal.valueOf(3)));
        seed.code().setDisplayOrder(2);
        questions.saveAndFlush(seed.code());
        var retired = AssignmentQuestionEntity.builder().id(UUID.randomUUID()).assignment(seed.assignment())
                .questionType(QuestionType.ESSAY).title("Retired").prompt("Old").retired(true).build();
        questions.saveAndFlush(retired);
        addAttempt(seed, 2, AttemptStatus.IN_PROGRESS, null, null, false);
        addAttempt(seed, 3, AttemptStatus.SUBMITTED, Instant.parse("2026-11-02T12:00:00Z"), null, false);
        addAttempt(seed, 4, AttemptStatus.GRADED, null, null, false);
        var first = assignments.saveAndFlush(AssignmentEntity.builder().id(UUID.randomUUID()).classroom(seed.classroom())
                .title("New draft").build());

        for (var classroomStatus : List.of(ClassroomStatus.ACTIVE, ClassroomStatus.ARCHIVED)) {
            seed.classroom().setStatus(classroomStatus);
            classrooms.saveAndFlush(seed.classroom());
            mvc.perform(get("/api/v1/admin/classrooms/{classId}/assignments", seed.classroom().getId()).with(actor(admin)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.length()").value(2))
                    .andExpect(jsonPath("$.data[0].assignmentId").value(first.getId().toString()))
                    .andExpect(jsonPath("$.data[0].totalAttemptCount").value(0))
                    .andExpect(jsonPath("$.data[0].questions").isEmpty())
                    .andExpect(jsonPath("$.data[1].assignmentId").value(seed.assignment().getId().toString()))
                    .andExpect(jsonPath("$.data[1].classroomId").value(seed.classroom().getId().toString()))
                    .andExpect(jsonPath("$.data[1].status").value("PUBLISHED"))
                    .andExpect(jsonPath("$.data[1].publishedRevisionId").value(seed.assignment().getPublishedRevisionId().toString()))
                    .andExpect(jsonPath("$.data[1].totalAttemptCount").value(4))
                    .andExpect(jsonPath("$.data[1].submittedAttemptCount").value(2))
                    .andExpect(jsonPath("$.data[1].gradedAttemptCount").value(1))
                    .andExpect(jsonPath("$.data[1].questions.length()").value(2))
                    .andExpect(jsonPath("$.data[1].questions[0].questionType").value("ESSAY"))
                    .andExpect(jsonPath("$.data[1].questions[0].codeCaseWeights").value(nullValue()))
                    .andExpect(jsonPath("$.data[1].questions[0].codeTestcaseCount").value(nullValue()))
                    .andExpect(jsonPath("$.data[1].questions[0].canEditCodeCaseWeights").value(false))
                    .andExpect(jsonPath("$.data[1].questions[1].questionId").value(seed.code().getId().toString()))
                    .andExpect(jsonPath("$.data[1].questions[1].questionType").value("CODE"))
                    .andExpect(jsonPath("$.data[1].questions[1].orderIndex").value(2))
                    .andExpect(jsonPath("$.data[1].questions[1].codeCaseWeights[0]").value(1))
                    .andExpect(jsonPath("$.data[1].questions[1].codeCaseWeights[1]").value(3))
                    .andExpect(jsonPath("$.data[1].questions[1].codeTestcaseCount").value(2))
                    .andExpect(jsonPath("$.data[1].questions[1].canEditCodeCaseWeights").value(true))
                    .andExpect(jsonPath("$.data[1].questions[1].codeContentSnapshot").doesNotHaveJsonPath())
                    .andExpect(jsonPath("$.data[1].questions[1].testCases").doesNotHaveJsonPath());
        }
    }

    @Test
    void adminListsOfficialSubmissionsWithSnapshotAndCurrentEvaluationMetadata() throws Exception {
        var seed = seed();
        var admin = account(AccountRole.ADMIN);
        var student = seed.attempt().getStudent();
        student.setFullName("Submission Student");
        accounts.saveAndFlush(student);
        var submittedAt = Instant.parse("2026-11-02T12:00:00Z");
        var evaluationAt = submittedAt.plusSeconds(15);
        var legacy = addAttempt(seed, 2, AttemptStatus.SUBMITTED, submittedAt, null, false);
        var pending = addAttempt(seed, 3, AttemptStatus.SUBMITTED, submittedAt, seed.attempt().getRevisionSnapshot(), true);
        addAttempt(seed, 4, AttemptStatus.IN_PROGRESS, null, null, false);
        var previous = insertEvaluation(pending.getId(), 1, "MANUAL", true, submittedAt);
        var current = insertEvaluation(pending.getId(), 2, "REJUDGE", false, evaluationAt);
        pending.setPublishedEvaluationId(previous);
        pending.setCurrentEvaluationId(current);
        attempts.saveAndFlush(pending);
        var gradedAt = jdbc.queryForObject("SELECT created_at FROM tbl_assignment_evaluation WHERE id = ?",
                Timestamp.class, seed.attempt().getCurrentEvaluationId()).toInstant();

        mvc.perform(get(adminPath(seed) + "/submissions").with(actor(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(3));
        seed.classroom().setStatus(ClassroomStatus.ARCHIVED);
        classrooms.saveAndFlush(seed.classroom());
        mvc.perform(get(adminPath(seed) + "/submissions").with(actor(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(3))
                .andExpect(jsonPath("$.data[0].attemptId").value(pending.getId().toString()))
                .andExpect(jsonPath("$.data[0].studentId").value(student.getId().toString()))
                .andExpect(jsonPath("$.data[0].studentFullName").value(student.getFullName()))
                .andExpect(jsonPath("$.data[0].studentEmail").value(student.getEmail()))
                .andExpect(jsonPath("$.data[0].attemptNumber").value(3))
                .andExpect(jsonPath("$.data[0].status").value("SUBMITTED"))
                .andExpect(jsonPath("$.data[0].submittedAt").value(submittedAt.toString()))
                .andExpect(jsonPath("$.data[0].score").value(nullValue()))
                .andExpect(jsonPath("$.data[0].maxScore").value(nullValue()))
                .andExpect(jsonPath("$.data[0].gradedAt").value(nullValue()))
                .andExpect(jsonPath("$.data[0].late").value(true))
                .andExpect(jsonPath("$.data[0].gradeSource").value("REJUDGE"))
                .andExpect(jsonPath("$.data[0].evaluationCount").value(2))
                .andExpect(jsonPath("$.data[0].currentEvaluationId").value(current.toString()))
                .andExpect(jsonPath("$.data[0].publishedEvaluationId").value(previous.toString()))
                .andExpect(jsonPath("$.data[0].snapshotProvenance").value("LEGACY_MISSING"))
                .andExpect(jsonPath("$.data[1].attemptId").value(legacy.getId().toString()))
                .andExpect(jsonPath("$.data[1].maxScore").value(nullValue()))
                .andExpect(jsonPath("$.data[1].gradeSource").value(nullValue()))
                .andExpect(jsonPath("$.data[1].evaluationCount").value(0))
                .andExpect(jsonPath("$.data[2].attemptId").value(seed.attempt().getId().toString()))
                .andExpect(jsonPath("$.data[2].score").value(7))
                .andExpect(jsonPath("$.data[2].maxScore").value(10))
                .andExpect(jsonPath("$.data[2].gradedAt").value(gradedAt.toString()))
                .andExpect(jsonPath("$.data[2].gradeSource").value("MANUAL"))
                .andExpect(jsonPath("$.data[2].evaluationCount").value(1))
                .andExpect(jsonPath("$.data[2].late").value(false))
                .andExpect(jsonPath("$.data[2].snapshotProvenance").value("TRUSTED"));
    }

    @Test
    void adminInspectionRejectsOtherRolesInactiveOrLockedAdminsAndInvalidScope() throws Exception {
        var seed = seed();
        var other = seed();
        var admin = account(AccountRole.ADMIN);
        var list = "/api/v1/admin/classrooms/{classId}/assignments";
        for (var denied : List.of(seed.teacher(), seed.attempt().getStudent())) {
            mvc.perform(get(list, seed.classroom().getId()).with(actor(denied))).andExpect(status().isForbidden());
            mvc.perform(get(adminPath(seed) + "/submissions").with(actor(denied))).andExpect(status().isForbidden());
        }
        admin.setStatus(AccountStatus.SUSPENDED);
        accounts.saveAndFlush(admin);
        mvc.perform(get(list, seed.classroom().getId()).with(actor(admin))).andExpect(status().isForbidden());
        mvc.perform(get(adminPath(seed) + "/submissions").with(actor(admin))).andExpect(status().isForbidden());
        admin.setStatus(AccountStatus.ACTIVE);
        admin.setLoginLockedUntil(Instant.now().plusSeconds(600));
        accounts.saveAndFlush(admin);
        mvc.perform(get(list, seed.classroom().getId()).with(actor(admin))).andExpect(status().isForbidden());
        mvc.perform(get(adminPath(seed) + "/submissions").with(actor(admin))).andExpect(status().isForbidden());
        admin.setLoginLockedUntil(null);
        accounts.saveAndFlush(admin);

        var unknownClass = UUID.randomUUID();
        mvc.perform(get(list, unknownClass).with(actor(admin))).andExpect(status().isNotFound());
        mvc.perform(get(list + "/{assignmentId}/submissions", unknownClass, seed.assignment().getId()).with(actor(admin)))
                .andExpect(status().isNotFound());
        mvc.perform(get(list + "/{assignmentId}/submissions", seed.classroom().getId(), other.assignment().getId()).with(actor(admin)))
                .andExpect(status().isNotFound());
        mvc.perform(get(list + "/{assignmentId}/submissions", seed.classroom().getId(), UUID.randomUUID()).with(actor(admin)))
                .andExpect(status().isNotFound());
    }

    private AssignmentAttemptEntity addAttempt(Seed seed, int number, AttemptStatus status, Instant submittedAt,
                                               String revisionSnapshot, boolean late) {
        return attempts.saveAndFlush(AssignmentAttemptEntity.builder().id(UUID.randomUUID()).assignment(seed.assignment())
                .student(seed.attempt().getStudent()).attemptNumber(number).status(status)
                .startedAt(Instant.parse("2026-11-02T11:00:00Z")).submittedAt(submittedAt)
                .revisionSnapshot(revisionSnapshot).isLate(late).build());
    }

    private UUID insertEvaluation(UUID attemptId, long generation, String kind, boolean complete, Instant createdAt) {
        var id = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO tbl_assignment_evaluation (id, attempt_id, generation, kind, complete, parts, created_at)
                VALUES (?, ?, ?, ?, ?, '[]'::jsonb, ?)
                """, id, attemptId, generation, kind, complete, Timestamp.from(createdAt));
        return id;
    }

    private record Seed(AccountEntity teacher,ClassroomEntity classroom,AssignmentEntity assignment,AssignmentQuestionEntity code,AssignmentAttemptEntity attempt) { }
    private Seed seed() throws Exception {
        var teacher=account(AccountRole.TEACHER);var student=account(AccountRole.STUDENT);
        var classroom=new ClassroomEntity();classroom.setId(UUID.randomUUID());classroom.setName("Admin grading");classroom.setOwner(teacher);
        classroom.setClassCode(UUID.randomUUID().toString().substring(0,20));classroom.setStatus(ClassroomStatus.ACTIVE);classroom.setJoinMode(JoinMode.AUTO_JOIN);
        classroom=classrooms.saveAndFlush(classroom);
        var assignment=assignments.saveAndFlush(AssignmentEntity.builder().id(UUID.randomUUID()).classroom(classroom).title("Assessment")
                .status(AssignmentStatus.PUBLISHED).build());
        var content=new PublicProblemCatalog.ContentSnapshot(UUID.randomUUID(),"Code","Solve",Set.of(JudgeGateway.Language.JAVA),
                List.of(new JudgeGateway.TestCaseSnapshot("sample","out",true,true),new JudgeGateway.TestCaseSnapshot("hidden","out",false,false)),
                new JudgeGateway.Limits(15,2000,65536),JudgeGateway.Feedback.PASS_FAIL);
        var code=questions.saveAndFlush(AssignmentQuestionEntity.builder().id(UUID.randomUUID()).assignment(assignment).questionType(QuestionType.CODE)
                .title("Code").prompt("Solve").points(BigDecimal.TEN).codeLanguage("JAVA").codeContentSnapshot(json.writeValueAsString(content)).build());
        var essay=questions.saveAndFlush(AssignmentQuestionEntity.builder().id(UUID.randomUUID()).assignment(assignment).questionType(QuestionType.ESSAY)
                .title("Essay").prompt("Explain").points(BigDecimal.TEN).essayFormat(EssayFormat.TEXT_ONLY).build());
        var frozen=new AssignmentSnapshotPolicy.Question(essay.getId(),QuestionType.ESSAY,"Essay","Explain",BigDecimal.TEN,
                GradingPolicy.ALL_OR_NOTHING,EssayFormat.TEXT_ONLY,null,null,null,0,List.of(),null);
        var snapshot=AssignmentSnapshotPolicy.encode(new AssignmentSnapshotPolicy.Content(null,TimeExpiredAction.AUTO_SUBMIT,false,false,List.of(frozen)));
        var attempt=attempts.saveAndFlush(AssignmentAttemptEntity.builder().id(UUID.randomUUID()).assignment(assignment).student(student).attemptNumber(1)
                .status(AttemptStatus.SUBMITTED).startedAt(Instant.now().minusSeconds(120)).submittedAt(Instant.now().minusSeconds(60))
                .revisionSnapshot(snapshot).snapshotProvenance("TRUSTED").build());
        service.gradeEssay(teacher.getId(),classroom.getId(),assignment.getId(),attempt.getId(),new AssignmentDtos.GradeEssayRequest(essay.getId(),new BigDecimal("7"),"Marked"));
        service.publish(teacher.getId(),classroom.getId(),assignment.getId());
        return new Seed(teacher,classroom,assignment,code,attempt);
    }
    private AccountEntity account(AccountRole role) {
        var account=new AccountEntity();account.setId(UUID.randomUUID());account.setUsername("admin-test-"+UUID.randomUUID());
        account.setEmail(account.getUsername()+"@example.test");account.setRole(role);account.setStatus(AccountStatus.ACTIVE);account.setPasswordHash("unused-fixture");
        return accounts.saveAndFlush(account);
    }
    private String adminPath(Seed seed) {return "/api/v1/admin/classrooms/"+seed.classroom().getId()+"/assignments/"+seed.assignment().getId();}
    private String teacherPath(Seed seed) {return "/api/v1/classrooms/"+seed.classroom().getId()+"/assignments/"+seed.assignment().getId();}
    private RequestPostProcessor actor(AccountEntity account) {
        return authentication(new UsernamePasswordAuthenticationToken(account.getId().toString(),null,List.of(new SimpleGrantedAuthority("ROLE_"+account.getRole()))));
    }
}
