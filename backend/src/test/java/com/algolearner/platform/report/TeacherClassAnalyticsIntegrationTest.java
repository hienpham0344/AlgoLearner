package com.algolearner.platform.report;

import com.algolearner.platform.auth.AccountEntity;
import com.algolearner.platform.auth.AccountRepository;
import com.algolearner.platform.auth.AccountRole;
import com.algolearner.platform.auth.AccountStatus;
import com.algolearner.platform.auth.AuthSessionService;
import com.algolearner.platform.classroom.ClassroomDtos;
import com.algolearner.platform.classroom.ClassroomService;
import com.algolearner.platform.classroom.JoinMode;
import com.algolearner.platform.grading.GradeSchemeItemEntity.SourceType;
import com.algolearner.platform.grading.GradeSchemeRevisionEntity.Mode;
import com.algolearner.platform.grading.GradebookDtos.SchemeApplyRequest;
import com.algolearner.platform.grading.GradebookDtos.SchemeItem;
import com.algolearner.platform.grading.GradebookSchemeService;
import com.algolearner.platform.support.PostgresIntegrationTest;
import java.time.OffsetDateTime;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@AutoConfigureMockMvc
@SpringBootTest(properties = {"logging.level.root=WARN", "debug=false",
        "app.security.jwt-secret=reports-test-only-secret-at-least-32-bytes"})
@ActiveProfiles({"internal-auth", "test"})
@EnabledIfEnvironmentVariable(named = "TEST_DB_URL", matches = "jdbc:postgresql:.*")
class TeacherClassAnalyticsIntegrationTest extends PostgresIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired ClassroomService classrooms;
    @Autowired AccountRepository accounts;
    @Autowired JdbcTemplate jdbc;
    @Autowired com.fasterxml.jackson.databind.ObjectMapper json;
    @Autowired GradebookSchemeService schemes;
    @Autowired JwtEncoder jwtEncoder;
    @Autowired JwtDecoder jwtDecoder;
    @Autowired AuthSessionService sessions;
    @Value("${app.security.internal-issuer}") String issuer;

    @Test
    void verifiesLiveOwnerRoleAndAccountAndRevokesFormerOwner() throws Exception {
        var owner = account(AccountRole.TEACHER);
        var other = account(AccountRole.TEACHER);
        var student = account(AccountRole.STUDENT);
        var admin = account(AccountRole.ADMIN);
        var classroom = classroom(owner);

        mvc.perform(get(route(classroom))).andExpect(status().isUnauthorized());
        mvc.perform(get(route(classroom)).with(authentication(principal(owner))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.activeStudentCount").value(0))
                .andExpect(jsonPath("$.data.metrics.submissionCount").value(0))
                .andExpect(jsonPath("$.data.metrics.completionRate").value(nullValue()))
                .andExpect(jsonPath("$.data.metrics.currentGradePercentage").value(nullValue()))
                .andExpect(jsonPath("$.data.students").isEmpty());
        mvc.perform(get(route(UUID.randomUUID())).with(authentication(principal(owner))))
                .andExpect(status().isNotFound());
        mvc.perform(get(route(classroom)).param("from", "2026-02-30").with(authentication(principal(owner))))
                .andExpect(status().isBadRequest());
        mvc.perform(get(route(classroom)).param("from", "04/12/2026").with(authentication(principal(owner))))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("VALIDATION_FAILED"));
        mvc.perform(get(route(classroom)).param("from", "2026-12-05").param("to", "2026-12-04")
                        .with(authentication(principal(owner))))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("VALIDATION_FAILED"));
        for (var actor : List.of(other, student, admin)) {
            mvc.perform(get(route(classroom)).with(authentication(principal(actor))))
                    .andExpect(status().isForbidden());
        }

        jdbc.update("UPDATE tbl_account SET status = 'SUSPENDED' WHERE id = ?", owner.getId());
        mvc.perform(get(route(classroom)).with(authentication(principal(owner))))
                .andExpect(status().isForbidden());
        jdbc.update("UPDATE tbl_account SET status = 'ACTIVE' WHERE id = ?", owner.getId());

        classrooms.transferOwner(admin.getId(), classroom, other.getId());
        mvc.perform(get(route(classroom)).with(authentication(principal(owner))))
                .andExpect(status().isForbidden());
        mvc.perform(get(route(classroom)).with(authentication(principal(other))))
                .andExpect(status().isOk());
        classrooms.archive(other.getId(), classroom);
        mvc.perform(get(route(classroom)).with(authentication(principal(other))))
                .andExpect(status().isOk());
    }

    @Test
    void isolatesSharedStudentAndAppliesUtcBoundariesToSubmissionsOnly() throws Exception {
        var owner = account(AccountRole.TEACHER);
        var other = account(AccountRole.TEACHER);
        var student = account(AccountRole.STUDENT);
        var ungraded = account(AccountRole.STUDENT);
        var former = account(AccountRole.STUDENT);
        var removed = account(AccountRole.STUDENT);
        var first = classroom(owner);
        var second = classroom(other);
        enroll(owner, first, student);
        enroll(owner, first, ungraded);
        enroll(owner, first, former);
        enroll(owner, first, removed);
        enroll(other, second, student);

        var firstQuiz = quiz(first);
        var outsideWindowQuiz = quiz(first);
        var foreignQuiz = quiz(second);
        attempt(firstQuiz, student, "2026-12-03T17:00:00Z", 0, true);
        attempt(outsideWindowQuiz, student, "2026-12-04T17:00:00Z", 85, false);
        attempt(foreignQuiz, student, "2026-12-04T00:00:00Z", 95, false);
        attempt(firstQuiz, former, "2026-12-04T00:00:00Z", 90, true);
        attempt(firstQuiz, removed, "2026-12-04T00:00:00Z", 60, true);
        classrooms.leave(former.getId(), first);
        jdbc.update("""
                UPDATE tbl_classroom_membership SET status = 'REMOVED', ended_at = now()
                WHERE classroom_id = ? AND student_id = ?
                """, first, removed.getId());
        schemes.apply(principal(owner), first, new SchemeApplyRequest(
                Mode.RAW, 0L, List.of(new SchemeItem(SourceType.QUIZ, firstQuiz, null, true)), null));

        mvc.perform(get(route(first)).param("from", "2026-12-04").param("to", "2026-12-05")
                        .with(authentication(principal(owner))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.fromInclusive").value("2026-12-03T17:00:00Z"))
                .andExpect(jsonPath("$.data.toExclusive").value("2026-12-04T17:00:00Z"))
                .andExpect(jsonPath("$.data.activeStudentCount").value(2))
                .andExpect(jsonPath("$.data.trackableItemCount").value(2))
                .andExpect(jsonPath("$.data.metrics.completedItemCount").value(2))
                .andExpect(jsonPath("$.data.metrics.completionRate").value(50))
                .andExpect(jsonPath("$.data.metrics.submissionCount").value(1))
                .andExpect(jsonPath("$.data.metrics.lateSubmissionCount").value(1))
                .andExpect(jsonPath("$.data.metrics.currentGradePercentage").value(0));

        mvc.perform(get(route(first)).param("from", "2026-12-04").with(authentication(principal(owner))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.toExclusive").value(nullValue()))
                .andExpect(jsonPath("$.data.metrics.submissionCount").value(2));
        mvc.perform(get(route(first)).param("to", "2026-12-04").with(authentication(principal(owner))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.fromInclusive").value(nullValue()))
                .andExpect(jsonPath("$.data.metrics.submissionCount").value(0));

        mvc.perform(get(route(second)).with(authentication(principal(other))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.metrics.completedItemCount").value(1))
                .andExpect(jsonPath("$.data.metrics.submissionCount").value(1))
                .andExpect(jsonPath("$.data.metrics.lateSubmissionCount").value(0))
                .andExpect(jsonPath("$.data.metrics.currentGradePercentage").value(nullValue()));
    }

    @Test
    void countsBothPracticeFlowsAndScopesOfficialResultsToTheClass() throws Exception {
        var owner = account(AccountRole.TEACHER);
        var student = account(AccountRole.STUDENT);
        var inactive = account(AccountRole.STUDENT);
        var first = classroom(owner);
        var second = classroom(owner);
        enroll(owner, first, student);
        enroll(owner, first, inactive);
        enroll(owner, second, student);
        classrooms.leave(inactive.getId(), first);

        var practice = UUID.randomUUID();
        var revision = UUID.randomUUID();
        var problem = UUID.randomUUID();
        jdbc.update("INSERT INTO tbl_public_problem(id,author_id,status) VALUES (?,?,'DRAFT')", problem, owner.getId());
        jdbc.update("INSERT INTO tbl_problem_revision(id,problem_id,title,payload) VALUES (?,?,'Revision','{}')",
                revision, problem);
        var otherPractice = UUID.randomUUID();
        var payload = json.writeValueAsString(new com.algolearner.platform.problem.PublicProblemCatalog.ContentSnapshot(
                revision, "Practice", "Print 1",
                java.util.Set.of(com.algolearner.platform.judge.JudgeGateway.Language.PYTHON),
                List.of(new com.algolearner.platform.judge.JudgeGateway.TestCaseSnapshot("", "1", false, false)),
                new com.algolearner.platform.judge.JudgeGateway.Limits(5, 1000, 1024),
                com.algolearner.platform.judge.JudgeGateway.Feedback.PASS_FAIL));
        for (var item : List.of(practice, otherPractice)) {
            jdbc.update("""
                    INSERT INTO tbl_class_practice(id,classroom_id,revision_id,title,payload,status)
                    VALUES (?,?,?,'Practice',?,'PUBLISHED')
                    """, item, item.equals(practice) ? first : second, revision, payload);
        }
        classPracticeSubmission(practice, revision, student.getId(), "2026-12-03T17:00:00Z");
        classPracticeSubmission(practice, revision, inactive.getId(), "2026-12-04T00:00:00Z");
        var queued = mvc.perform(post("/api/v1/classrooms/{classroom}/practice/{practice}/submissions",
                        second, otherPractice).with(authentication(principal(student)))
                        .contentType("application/json")
                        .content("""
                                {"source":"print(1)","language":"PYTHON","requestKey":"analytics-integration"}
                                """))
                .andExpect(status().isCreated()).andReturn();
        var jobId = UUID.fromString(json.readTree(queued.getResponse().getContentAsString()).path("data").asText());
        // Provide the worker's terminal verdict without launching a container in this analytics test.
        jdbc.update("UPDATE tbl_judge_job SET status='ACCEPTED' WHERE id=?", jobId);

        // The two practice endpoints use separate item and submission tables.
        jdbc.update("""
                INSERT INTO tbl_classroom_practice(id,classroom_id,title,problem_type,allowed_languages,status)
                VALUES (?,?,'Legacy practice','STANDARD_IO','JAVA','PUBLISHED')
                """, practice, first);
        var legacySubmission = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO tbl_practice_submission(id,practice_id,student_id,testcase_version,code,language,verdict,
                    tests_passed,total_tests,submitted_at)
                VALUES (?,?,?,1,'code','JAVA','ACCEPTED',1,1,'2026-12-04T17:00:00Z')
                """, legacySubmission, practice, student.getId());
        jdbc.update("""
                INSERT INTO tbl_practice_completion(student_id,practice_id,first_accepted_submission_id,completed_at)
                VALUES (?,?,?,now())
                """, student.getId(), practice, legacySubmission);

        mvc.perform(get(route(first)).param("from", "2026-12-04").param("to", "2026-12-05")
                        .with(authentication(principal(owner))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.trackableItemCount").value(2))
                .andExpect(jsonPath("$.data.metrics.completedItemCount").value(2))
                .andExpect(jsonPath("$.data.metrics.submissionCount").value(1));
        mvc.perform(get(route(first)).with(authentication(principal(owner))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.metrics.submissionCount").value(2));
        mvc.perform(get(route(second)).with(authentication(principal(owner))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.metrics.completedItemCount").value(1))
                .andExpect(jsonPath("$.data.metrics.submissionCount").value(1));
    }

    private void classPracticeSubmission(UUID practice, UUID revision, UUID student, String time) {
        var submission = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO tbl_submission(id,owner_id,scope,resource_id,revision_id,language,source,
                    testcase_snapshot,created_at)
                VALUES (?,?,'CLASS_PRACTICE',?,?,'JAVA','code','{}',?::timestamptz)
                """, submission, student, practice, revision, time);
        jdbc.update("""
                INSERT INTO tbl_judge_job(id,owner_id,submission_id,request_key,generation,mode,payload,status)
                VALUES (gen_random_uuid(),?,?,?,0,'SUBMIT','{}','ACCEPTED'),
                       (gen_random_uuid(),?,?,?,1,'SUBMIT','{}','QUEUED')
                """, student, submission, submission.toString(), student, submission, submission.toString());
    }

    @Test
    void rejectsSignedExpiredJwt() throws Exception {
        var owner = account(AccountRole.TEACHER);
        var route = route(classroom(owner));
        var valid = sessions.issue(owner, false).token();
        mvc.perform(get(route).header("Authorization", "Bearer " + valid)).andExpect(status().isOk());
        var now = Instant.now();
        var token = jwtEncoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(),
                JwtClaimsSet.builder().issuer(issuer).subject(owner.getId().toString()).audience(List.of("algolearner"))
                        .claim("sid", jwtDecoder.decode(valid).getClaimAsString("sid")).issuedAt(now.minusSeconds(3600))
                        .expiresAt(now.minusSeconds(120)).build()));
        mvc.perform(get(route).header("Authorization", "Bearer " + token.getTokenValue()))
                .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.errorCode").value("UNAUTHORIZED_ACCESS"));
    }

    @Test
    void includesAll200StudentsAcrossGradebookBatches() throws Exception {
        var owner = account(AccountRole.TEACHER);
        var classroom = classroom(owner);
        var quiz = quiz(classroom);
        jdbc.update("""
                WITH seeded AS (
                    INSERT INTO tbl_account(id,username,email,role,status,password_hash)
                    SELECT id,'rpt_'||replace(id::text,'-',''),id||'@example.test','STUDENT','ACTIVE','fixture'
                    FROM (SELECT gen_random_uuid() AS id FROM generate_series(1,200)) members
                    RETURNING id
                )
                INSERT INTO tbl_classroom_membership(id,classroom_id,student_id,status,joined_at)
                SELECT gen_random_uuid(),?,id,'ACTIVE',now() FROM seeded
                """, classroom);
        jdbc.update("""
                INSERT INTO tbl_quiz_attempt(id,quiz_id,student_id,status,started_at,submitted_at,score,
                                             grade_published,snapshot_json)
                SELECT gen_random_uuid(),?,student_id,'SUBMITTED',now(),now(),75,true,'{}'::jsonb
                FROM tbl_classroom_membership WHERE classroom_id=?
                """, quiz, classroom);
        jdbc.update("INSERT INTO tbl_assignment(id,classroom_id,title,status) VALUES (?,?,'Batch assignment','PUBLISHED')",
                UUID.randomUUID(), classroom);
        schemes.apply(principal(owner), classroom, new SchemeApplyRequest(
                Mode.RAW, 0L, List.of(new SchemeItem(SourceType.QUIZ, quiz, null, true)), null));
        mvc.perform(get(route(classroom)).with(authentication(principal(owner))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.students.length()").value(200))
                .andExpect(jsonPath("$.data.students[199].metrics.currentGradePercentage").value(75))
                .andExpect(jsonPath("$.data.metrics.submissionCount").value(200));
    }

    @Test
    void existingDrillDownsEnforceClassAndStudentScope() throws Exception {
        var owner = account(AccountRole.TEACHER);
        var outsider = account(AccountRole.TEACHER);
        classroom(outsider);
        var student = account(AccountRole.STUDENT);
        var peer = account(AccountRole.STUDENT);
        var classroom = classroom(owner);
        enroll(owner, classroom, student);
        enroll(owner, classroom, peer);
        var assignment = UUID.randomUUID();
        var assignmentAttempt = UUID.randomUUID();
        var practice = UUID.randomUUID();
        var practiceSubmission = UUID.randomUUID();
        var quiz = quiz(classroom);
        jdbc.update("INSERT INTO tbl_assignment(id,classroom_id,title,status) VALUES (?,?,'Assignment','PUBLISHED')",
                assignment, classroom);
        jdbc.update("""
                INSERT INTO tbl_assignment_attempt(id,assignment_id,student_id,attempt_number,status,started_at,submitted_at)
                VALUES (?,?,?,1,'SUBMITTED',now(),now())
                """, assignmentAttempt, assignment, peer.getId());
        jdbc.update("""
                INSERT INTO tbl_classroom_practice(id,classroom_id,title,problem_type,allowed_languages,status)
                VALUES (?,?,'Practice','STANDARD_IO','JAVA','PUBLISHED')
                """, practice, classroom);
        jdbc.update("""
                INSERT INTO tbl_practice_submission(id,practice_id,student_id,testcase_version,code,language,verdict,
                                                    tests_passed,total_tests,submitted_at)
                VALUES (?,?,?,1,'fixture','JAVA','ACCEPTED',1,1,now())
                """, practiceSubmission, practice, peer.getId());
        var quizAttempt = attempt(quiz, peer, "2026-12-04T00:00:00Z", 85, false);
        var base = "/api/v1/classrooms/" + classroom;
        for (var path : List.of("/assignments/" + assignment + "/submissions",
                "/assignments/" + assignment + "/submissions/" + assignmentAttempt + "/evaluations",
                "/quizzes/" + quiz + "/students/" + peer.getId() + "/result",
                "/quizzes/" + quiz + "/attempts/" + quizAttempt + "/review",
                "/practices/" + practice + "/submissions/" + practiceSubmission,
                "/practices/" + practice + "/submissions", "/practices/" + practice + "/progress")) {
            mvc.perform(get(base + path).with(authentication(principal(owner)))).andExpect(status().isOk());
            mvc.perform(get(base + path).with(authentication(principal(outsider)))).andExpect(status().isForbidden());
            mvc.perform(get(base + path).with(authentication(principal(student)))).andExpect(status().isForbidden());
        }
        var history = base + "/quizzes/" + quiz + "/attempts";
        for (var actor : List.of(owner, outsider, student)) {
            mvc.perform(get(history).param("studentId", peer.getId().toString()).with(authentication(principal(actor))))
                    .andExpect(status().is(actor == owner ? 200 : 403));
        }
        mvc.perform(get(base + "/practices/" + practice + "/submissions/" + practiceSubmission)
                        .with(authentication(principal(peer))))
                .andExpect(status().isOk());
        mvc.perform(get(base + "/quizzes/" + quiz + "/students/" + peer.getId() + "/result")
                        .with(authentication(principal(peer))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.finalScore").value(85));
    }

    private UUID classroom(AccountEntity owner) {
        return classrooms.create(owner.getId(),
                new ClassroomDtos.Create("Analytics", null, JoinMode.AUTO_JOIN, null, null)).id();
    }

    private void enroll(AccountEntity owner, UUID classroom, AccountEntity student) {
        classrooms.directAdd(owner.getId(), classroom, new ClassroomDtos.DirectAdd(student.getUsername()));
    }

    private UUID quiz(UUID classroom) {
        var id = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO tbl_quiz(id,classroom_id,title,status,graded,max_attempts,questions_json)
                VALUES (?,?,'Quiz','PUBLISHED',true,1,'[]'::jsonb)
                """, id, classroom);
        return id;
    }

    private UUID attempt(UUID quiz, AccountEntity student, String submittedAt, int score, boolean late) {
        var timestamp = OffsetDateTime.parse(submittedAt);
        var attempt = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO tbl_quiz_attempt(id,quiz_id,student_id,status,started_at,submitted_at,score,
                                             late,grade_published,snapshot_json)
                VALUES (?,?,?,'SUBMITTED',?,?,?,?,true,'{"questions":[]}'::jsonb)
                """, attempt, quiz, student.getId(), timestamp.minusMinutes(1), timestamp, score, late);
        return attempt;
    }

    private AccountEntity account(AccountRole role) {
        var account = new AccountEntity();
        account.setId(UUID.randomUUID());
        account.setUsername("rpt_" + account.getId().toString().replace("-", ""));
        account.setEmail(account.getUsername() + "@example.test");
        account.setPasswordHash("unused");
        account.setRole(role);
        account.setStatus(AccountStatus.ACTIVE);
        return accounts.saveAndFlush(account);
    }

    private static UsernamePasswordAuthenticationToken principal(AccountEntity account) {
        return new UsernamePasswordAuthenticationToken(account.getId().toString(), "",
                List.of(new SimpleGrantedAuthority("ROLE_" + account.getRole().name())));
    }

    private static String route(UUID classroom) {
        return "/api/v1/classrooms/" + classroom + "/reports/analytics";
    }
}
