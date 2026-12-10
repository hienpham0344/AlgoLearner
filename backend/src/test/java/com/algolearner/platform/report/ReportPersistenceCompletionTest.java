package com.algolearner.platform.report;

import com.algolearner.platform.common.exception.AppException;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;
import static org.assertj.core.api.Assertions.*;

@SpringBootTest(properties={"logging.level.root=WARN","app.judge.provider=docker",
        "app.security.jwt-secret=report-completion-test-secret-at-least-thirty-two-bytes",
        "app.security.jwt.issuer=https://issuer.example.test","app.security.jwt.audience=report-tests",
        "app.security.jwt.jwk-set-uri=https://issuer.example.test/.well-known/jwks.json"})
@org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
@ActiveProfiles({"test","internal-auth"})
@Transactional
@EnabledIfEnvironmentVariable(named="TEST_DB_URL",matches="jdbc:postgresql:.*")
class ReportPersistenceCompletionTest extends com.algolearner.platform.support.PostgresIntegrationTest {
    @Autowired org.springframework.test.web.servlet.MockMvc mvc;
    @Autowired org.springframework.context.ApplicationEventPublisher events;
    @Autowired JdbcTemplate jdbc;
    @Autowired AdminReportExportService exports;
    @Autowired ClassroomAnalyticsService analytics;
    @Autowired com.algolearner.platform.admin.CodeLanguagePolicyService languages;
    @Autowired com.algolearner.platform.notification.NotificationService notifications;
    @Autowired com.algolearner.platform.notification.NotificationTargetAccess targets;

    @Test
    void databaseExportContainsAll151RecordsAndAppliesExclusiveTimeBoundary() throws Exception {
        UUID admin=account("ADMIN");
        Instant at=Instant.parse("2020-01-01T00:00:00Z");
        for(int i=0;i<151;i++) {
            UUID id=account("STUDENT");
            jdbc.update("UPDATE tbl_account SET created_at=? WHERE id=?",Timestamp.from(at),id);
        }
        var file=exports.export(admin,"USERS","csv",at,at.plusSeconds(1),"STUDENT");
        assertThat(new String(file.bytes(),StandardCharsets.UTF_8).lines().count()).isEqualTo(152);
        assertThat(new String(exports.export(admin,"USERS","csv",at.minusSeconds(1),at,"STUDENT").bytes(),StandardCharsets.UTF_8).lines().count()).isEqualTo(1);
        // Every query is executable against the migrated schema even with an empty result set.
        for(String dataset:new String[]{"CLASSROOMS","CONTENT","JUDGE"})
            assertThat(exports.export(admin,dataset,"xlsx",null,null,"ALL").bytes()).isNotEmpty();
        assertThatThrownBy(()->exports.export(account("TEACHER"),"USERS","csv",null,null,"ALL")).isInstanceOf(AppException.class);
    }

    @Test
    void teacherAnalyticsChecksOwnerAndLanguagePolicyPersistsAndAudits() {
        UUID owner=account("TEACHER"),other=account("TEACHER"),admin=account("ADMIN"),classroom=classroom(owner);
        assertThat(analytics.get(owner,classroom).activeStudentCount()).isZero();
        assertThatThrownBy(()->analytics.get(other,classroom)).isInstanceOf(AppException.class);
        assertThat(languages.update(admin,"PYTHON",false)).isFalse();
        assertThat(languages.enabled("PYTHON")).isFalse();
        assertThatThrownBy(()->languages.requireEnabled("PYTHON")).isInstanceOf(AppException.class);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM tbl_audit_log WHERE actor_id=? AND action='CODE_LANGUAGE_UPDATED'",Long.class,admin)).isEqualTo(1);
        assertThat(languages.update(admin,"PYTHON",true)).isTrue();
        assertThatThrownBy(()->languages.update(admin,"CPP",true)).isInstanceOf(AppException.class);
    }

    @Test
    void quizReminderDeduplicatesAndOpeningRechecksMembershipAndMissingTarget() {
        UUID owner=account("TEACHER"),student=account("STUDENT"),classroom=classroom(owner),quiz=UUID.randomUUID();
        jdbc.update("INSERT INTO tbl_classroom_membership(id,classroom_id,student_id,status,joined_at) VALUES(?,?,?,'ACTIVE',CURRENT_TIMESTAMP)",UUID.randomUUID(),classroom,student);
        jdbc.update("INSERT INTO tbl_quiz(id,classroom_id,title,status,graded,max_attempts,allow_late,shuffle_questions,shuffle_answers,release_policy,timeout_mode,questions_json) VALUES(?,?,'Quiz','PUBLISHED',false,1,false,false,false,'MANUAL','LOCK','[]')",quiz,classroom);
        String key="QUIZ_DEADLINE:"+quiz+":24h",link="/classrooms/"+classroom+"/quizzes/"+quiz;
        assertThat(notifications.insertQuizReminderIfAbsent(student,"Due","Quiz due",link,classroom,quiz,key)).isTrue();
        assertThat(notifications.insertQuizReminderIfAbsent(student,"Due","Quiz due",link,classroom,quiz,key)).isFalse();
        UUID id=jdbc.queryForObject("SELECT id FROM tbl_notification WHERE dedup_key=?",UUID.class,key);
        assertThat(notifications.open(student,id).accessible()).isTrue();
        jdbc.update("UPDATE tbl_classroom_membership SET status='REMOVED' WHERE classroom_id=? AND student_id=?",classroom,student);
        assertThat(notifications.open(student,id).accessible()).isFalse();
        assertThat(notifications.open(student,id).actionUrl()).isNull();
        jdbc.update("DELETE FROM tbl_quiz WHERE id=?",quiz);
        assertThat(notifications.open(student,id).reason()).isEqualTo("TARGET_NOT_FOUND");
    }

    @Test
    void quizTargetMigrationPreservesReadStateAndIgnoresMismatchedRoutes() throws Exception {
        UUID owner=account("TEACHER"),student=account("STUDENT"),classroom=classroom(owner),quiz=UUID.randomUUID();
        jdbc.update("INSERT INTO tbl_quiz(id,classroom_id,title,status,graded,max_attempts,allow_late,shuffle_questions,shuffle_answers,release_policy,timeout_mode,questions_json) VALUES(?,?,'Quiz','PUBLISHED',false,1,false,false,false,'MANUAL','LOCK','[]')",quiz,classroom);
        UUID valid=UUID.randomUUID(),invalid=UUID.randomUUID();Instant original=Instant.parse("2026-01-01T00:00:00Z");
        String key="QUIZ_DEADLINE:"+quiz+":24h";
        jdbc.update("INSERT INTO tbl_notification(id,recipient_id,type,title,target_type,link_url,dedup_key,created_at,updated_at,read_at) VALUES(?,?,'QUIZ_DEADLINE','Due','SYSTEM',?,?,?,?,?)",
                valid,student,"/classrooms/"+classroom+"/quizzes/"+quiz,key,Timestamp.from(original),Timestamp.from(original),Timestamp.from(original));
        jdbc.update("INSERT INTO tbl_notification(id,recipient_id,type,title,target_type,link_url,dedup_key) VALUES(?,?,'QUIZ_DEADLINE','Due','SYSTEM','/invalid',?)",invalid,student,"QUIZ_DEADLINE:malformed");
        String sql=new org.springframework.core.io.ClassPathResource("db/migration/V202612040004__notification_quiz_targets.sql").getContentAsString(StandardCharsets.UTF_8);
        jdbc.execute(sql);
        var restored=jdbc.queryForMap("SELECT target_type,target_id,classroom_id,created_at,read_at FROM tbl_notification WHERE id=?",valid);
        assertThat(restored.get("target_type")).isEqualTo("QUIZ");assertThat(restored.get("target_id")).isEqualTo(quiz);
        assertThat(((Timestamp)restored.get("created_at")).toInstant()).isEqualTo(original);
        assertThat(((Timestamp)restored.get("read_at")).toInstant()).isEqualTo(original);
        assertThat(jdbc.queryForObject("SELECT target_type FROM tbl_notification WHERE id=?",String.class,invalid)).isEqualTo("SYSTEM");
    }

    @Test
    void httpContractsDenyNonAdminAndExposeTeacherAnalyticsAndLanguageMutation() throws Exception {
        UUID admin=account("ADMIN"),teacher=account("TEACHER"),student=account("STUDENT"),classroom=classroom(teacher);
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/admin/reports/export")
                .param("dataset","USERS").param("format","csv").with(actor(student,"STUDENT")))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isForbidden());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/admin/reports/export")
                .param("dataset","USERS").param("format","csv").with(actor(admin,"ADMIN")))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Cache-Control","no-store"));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/classrooms/"+classroom+"/analytics")
                .with(actor(teacher,"TEACHER"))).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/api/v1/admin/code-languages/JAVA")
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON).content("{\"enabled\":false}").with(actor(admin,"ADMIN")))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.data.enabled").value(false));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/api/v1/admin/code-languages/CPP")
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON).content("{\"enabled\":true}").with(actor(admin,"ADMIN")))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isUnprocessableEntity());
    }

    @Test
    void publicJudgeResultNotifiesOnceAndRecipientCanOpenOnlyWhileProblemAvailable() {
        UUID author=account("TEACHER"),student=account("STUDENT"),problem=UUID.randomUUID(),evaluation=UUID.randomUUID();
        jdbc.update("INSERT INTO tbl_public_problem(id,author_id,status,review_status) VALUES(?,?,'PUBLISHED','APPROVED')",problem,author);
        var event=new com.algolearner.platform.judge.SubmissionResultChangedEvent(UUID.randomUUID(),student,
                com.algolearner.platform.judge.JudgeTypes.JudgeStatus.ACCEPTED,
                com.algolearner.platform.judge.JudgeTypes.JudgeStatus.WRONG_ANSWER,evaluation,problem,
                com.algolearner.platform.judge.JudgeTypes.JudgeContextType.PUBLIC_PROBLEM,null);
        events.publishEvent(event);events.publishEvent(event);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM tbl_notification WHERE recipient_id=? AND dedup_key=?",Long.class,student,"JUDGE_RESULT_CHANGED:"+evaluation)).isEqualTo(1);
        UUID notification=jdbc.queryForObject("SELECT id FROM tbl_notification WHERE recipient_id=? AND dedup_key=?",UUID.class,student,"JUDGE_RESULT_CHANGED:"+evaluation);
        assertThat(notifications.open(student,notification).accessible()).isTrue();
        jdbc.update("UPDATE tbl_public_problem SET status='UNPUBLISHED' WHERE id=?",problem);
        assertThat(notifications.open(student,notification).accessible()).isFalse();
    }

    private static org.springframework.test.web.servlet.request.RequestPostProcessor actor(UUID id,String role) {
        return org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication(
                new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(id.toString(),"unused",java.util.List.of(
                        new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_"+role))));
    }

    private UUID account(String role) {
        UUID id=UUID.randomUUID();String suffix=id.toString().replace("-","");
        jdbc.update("INSERT INTO tbl_account(id,username,email,role,status,password_hash) VALUES(?,?,?,?,'ACTIVE','unused-test-fixture-hash')",id,"report"+suffix,suffix+"@example.test",role);
        return id;
    }
    private UUID classroom(UUID owner) {
        UUID id=UUID.randomUUID();
        jdbc.update("INSERT INTO tbl_classroom(id,owner_id,name,status,class_code,join_mode) VALUES(?,?,'Report class','ACTIVE',?,'AUTO_JOIN')",id,owner,id.toString().substring(0,12));
        return id;
    }
}
