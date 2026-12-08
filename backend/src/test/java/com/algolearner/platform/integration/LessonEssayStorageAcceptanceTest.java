package com.algolearner.platform.integration;

import com.algolearner.platform.assignment.*;
import com.algolearner.platform.auth.*;
import com.algolearner.platform.classroom.*;
import com.algolearner.platform.lesson.*;
import com.algolearner.platform.quiz.QuizDtos;
import com.algolearner.platform.quiz.QuizService;
import com.algolearner.platform.storage.*;
import com.algolearner.platform.support.PostgresIntegrationTest;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.web.client.RestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Full persisted aggregates with HTTP provider failures; no external Storage or scanner credentials. */
@SpringBootTest(properties = {"logging.level.root=WARN", "debug=false",
        "app.security.jwt-secret=lesson-essay-acceptance-only-secret-at-least-32-bytes"})
@ActiveProfiles({"internal-auth", "test"})
@AutoConfigureMockMvc
@EnabledIfEnvironmentVariable(named="TEST_DB_URL", matches="jdbc:postgresql:.*_test.*")
class LessonEssayStorageAcceptanceTest extends PostgresIntegrationTest {
    @Autowired MockMvc http;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired AccountRepository accounts;
    @Autowired ClassroomService classrooms;
    @Autowired LessonService lessons;
    @Autowired AssignmentService assignments;
    @Autowired QuizService quizzes;
    @Autowired StorageFixture storage;
    @MockitoBean MalwareScanner scanner;
    private byte[] pdf;

    @TestConfiguration
    static class StorageConfiguration {
        @Bean StorageFixture storageFixture() { return new StorageFixture(); }
        @Bean @Primary PrivateObjectStorage acceptanceObjectStorage(StorageFixture fixture) { return fixture.objects; }
    }

    static class StorageFixture {
        static final String BASE="https://storage-fixture.example.test/storage/v1";
        final MockRestServiceServer server;
        final SupabaseObjectStorage objects;
        StorageFixture() {
            var client=RestClient.builder();
            server=MockRestServiceServer.bindTo(client).build();
            objects=new SupabaseObjectStorage(client,"https://storage-fixture.example.test","fixture-key","learning-private");
        }
        void upload(byte[] bytes,boolean fail) {
            server.expect(requestTo(BASE+"/bucket/learning-private"))
                    .andRespond(withSuccess("{\"public\":false}",MediaType.APPLICATION_JSON));
            server.expect(requestTo(org.hamcrest.Matchers.startsWith(BASE+"/object/learning-private/")))
                    .andExpect(method(HttpMethod.POST)).andExpect(header("x-upsert","false"))
                    .andExpect(org.springframework.test.web.client.match.MockRestRequestMatchers.content().bytes(bytes))
                    .andRespond(fail?withStatus(HttpStatus.SERVICE_UNAVAILABLE):withSuccess("{}",MediaType.APPLICATION_JSON));
        }
    }

    @BeforeEach
    void fixtures() throws Exception {
        storage.server.reset();
        when(scanner.isAvailable()).thenReturn(true);
        try(var document=new PDDocument();var bytes=new ByteArrayOutputStream()) {
            document.addPage(new PDPage());document.save(bytes);pdf=bytes.toByteArray();
        }
    }

    @AfterEach
    void providerExpectationsWereUsed() { storage.server.verify(); }

    @ParameterizedTest(name="Lesson keeps saved aggregate when storageFailure={0}")
    @ValueSource(booleans={true,false})
    void failedMaterialUploadPreservesLessonContentLinksAndBoundMaterial(boolean storageFailure) throws Exception {
        var teacher=account(AccountRole.TEACHER);var student=account(AccountRole.STUDENT);
        UUID classroom=classroom(teacher,student);
        var lesson=lessons.create(teacher.getId(),classroom,new LessonDtos.CreateLessonRequest(
                "Preserved lesson","Saved theory","print(42)","[]",CompletionMode.MANUAL));
        UUID quiz=quizzes.create(teacher.getId(),classroom,new QuizDtos.Configure("Linked quiz",false,null,null,null,1,
                false,false,false,QuizDtos.ReleasePolicy.IMMEDIATE,QuizDtos.TimeoutMode.AUTO_SUBMIT,List.of(
                new QuizDtos.Question(UUID.randomUUID(),"True?",QuizDtos.QuestionType.TRUE_FALSE,
                        QuizDtos.Scoring.ALL_OR_NOTHING,BigDecimal.ONE,List.of(new QuizDtos.Option(UUID.randomUUID(),"True",true),
                        new QuizDtos.Option(UUID.randomUUID(),"False",false)))))).id();
        lessons.linkItem(teacher.getId(),classroom,lesson.id(),new LessonDtos.LinkItemRequest(LinkedItemType.QUIZ,quiz));
        UUID oldFile=upload(teacher,classroom,"LESSON_MATERIAL",false);
        String lessonPath="/api/v1/classrooms/"+classroom+"/lessons/"+lesson.id();
        http.perform(post(lessonPath+"/materials").with(identity(teacher)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(new LessonDtos.AddMaterialRequest(oldFile,null,null,null,0))))
                .andExpect(status().isCreated());
        JsonNode before=data(lessonPath,teacher);
        assertThat(before.at("/materials").size()).isEqualTo(1);
        assertThat(before.at("/linkedItems").size()).isEqualTo(1);
        String stored=jdbc.queryForObject("SELECT to_jsonb(l)::text FROM tbl_lesson l WHERE id=?",String.class,lesson.id());

        failUpload(teacher,classroom,"LESSON_MATERIAL",storageFailure);
        UUID failed=jdbc.queryForObject("SELECT id FROM tbl_stored_file WHERE classroom_id=? AND state='PENDING'",UUID.class,classroom);
        http.perform(post(lessonPath+"/materials").with(identity(teacher)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(new LessonDtos.AddMaterialRequest(failed,null,null,null,0))))
                .andExpect(status().is4xxClientError());

        assertThat(data(lessonPath,teacher)).isEqualTo(before);
        assertThat(jdbc.queryForObject("SELECT to_jsonb(l)::text FROM tbl_lesson l WHERE id=?",String.class,lesson.id())).isEqualTo(stored);
        assertThat(jdbc.queryForList("SELECT stored_file_id FROM tbl_lesson_material WHERE lesson_id=?",UUID.class,lesson.id())).containsExactly(oldFile);
        assertThat(jdbc.queryForObject("SELECT state FROM tbl_stored_file WHERE id=?",String.class,oldFile)).isEqualTo("READY");
    }

    @ParameterizedTest(name="Essay format {0} survives replacement upload failure and publishes private feedback")
    @EnumSource(EssayFormat.class)
    void savedEssaySurvivesStorageFailureAndFeedbackFollowsPublicationAndOwnership(EssayFormat format) throws Exception {
        var teacher=account(AccountRole.TEACHER);var student=account(AccountRole.STUDENT);var peer=account(AccountRole.STUDENT);
        var otherTeacher=account(AccountRole.TEACHER);UUID classroom=classroom(teacher,student,peer);
        var assignment=assignments.create(teacher.getId(),classroom,new AssignmentDtos.CreateAssignmentRequest(
                "Essay storage",null,AssignmentType.GRADED,null,null,false,null,null,TimeExpiredAction.AUTO_SUBMIT,
                1,ScoringPolicy.HIGHEST,false,false,GradePublishMode.MANUAL,ViewAnswersMode.AFTER_SUBMIT,CodeFeedbackLevel.SUMMARY));
        var question=assignments.addQuestion(teacher.getId(),classroom,assignment.id(),new AssignmentDtos.AddQuestionRequest(
                QuestionType.ESSAY,"Reasoning","Explain",BigDecimal.TEN,null,format,null,null,null,List.of()));
        assignments.publish(teacher.getId(),classroom,assignment.id());
        var attempt=assignments.startAttempt(student.getId(),classroom,assignment.id());
        String root="/api/v1/classrooms/"+classroom+"/assignments/"+assignment.id();
        String attemptPath=root+"/attempts/"+attempt.id();
        UUID oldFile=format==EssayFormat.TEXT_ONLY?null:upload(student,classroom,"ESSAY_SUBMISSION",false);
        String text=format==EssayFormat.FILE_ONLY?null:"Previously autosaved reasoning";
        var save=new AssignmentDtos.SaveDraftAnswerRequest(question.id(),null,text,null,null,0L,UUID.randomUUID(),oldFile,null);
        http.perform(put(attemptPath+"/draft").with(identity(student)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(save))).andExpect(status().isOk()).andExpect(jsonPath("$.data.version").value(1));
        JsonNode saved=data(root+"/attempts/active",student).at("/answers");
        assertThat(saved.size()).isEqualTo(1);
        assertThat(saved.get(0).path("textAnswer").isNull()?null:saved.get(0).path("textAnswer").asText()).isEqualTo(text);
        if(oldFile!=null)assertThat(saved.get(0).path("fileId").asText()).isEqualTo(oldFile.toString());
        String stored=jdbc.queryForObject("SELECT to_jsonb(a)::text FROM tbl_assignment_answer a WHERE attempt_id=?",String.class,attempt.id());

        failUpload(student,classroom,"ESSAY_SUBMISSION",true);
        UUID failed=jdbc.queryForObject("SELECT id FROM tbl_stored_file WHERE classroom_id=? AND uploader_id=? AND state='PENDING'",UUID.class,classroom,student.getId());
        var replacement=new AssignmentDtos.SaveDraftAnswerRequest(question.id(),null,"Unsaved replacement",null,null,1L,UUID.randomUUID(),failed,null);
        http.perform(put(attemptPath+"/draft").with(identity(student)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(replacement))).andExpect(status().is4xxClientError());
        assertThat(data(root+"/attempts/active",student).at("/answers")).isEqualTo(saved);
        assertThat(jdbc.queryForObject("SELECT to_jsonb(a)::text FROM tbl_assignment_answer a WHERE attempt_id=?",String.class,attempt.id())).isEqualTo(stored);

        http.perform(post(attemptPath+"/submit").with(identity(student))).andExpect(status().isOk());
        var grade=new AssignmentDtos.GradeEssayRequest(question.id(),new BigDecimal("7"),"Private reasoning feedback");
        String gradePath=root+"/submissions/"+attempt.id()+"/grade-essay";
        http.perform(post(gradePath).with(identity(otherTeacher)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(grade))).andExpect(status().isForbidden());
        http.perform(post(gradePath).with(identity(teacher)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(grade))).andExpect(status().isNoContent());
        JsonNode hidden=data(attemptPath,student);
        assertThat(hidden.path("finalScore").isNull()).isTrue();
        assertThat(hidden.at("/answers/0/feedback").isNull()).isTrue();
        assertThat(hidden.at("/answers/0/score").isNull()).isTrue();
        http.perform(get(attemptPath).with(identity(peer))).andExpect(status().isForbidden());
        http.perform(post(root+"/publish-grades").with(identity(otherTeacher))).andExpect(status().isForbidden());
        http.perform(post(root+"/publish-grades").with(identity(teacher))).andExpect(status().isNoContent());
        JsonNode published=data(attemptPath,student);
        assertThat(published.path("finalScore").decimalValue()).isEqualByComparingTo("7");
        assertThat(published.at("/answers/0/score").decimalValue()).isEqualByComparingTo("7");
        assertThat(published.at("/answers/0/feedback").asText()).isEqualTo("Private reasoning feedback");
        assertThat(published.at("/answers/0/textAnswer")).isEqualTo(saved.get(0).path("textAnswer"));
        assertThat(published.at("/answers/0/fileId")).isEqualTo(saved.get(0).path("fileId"));
        http.perform(get(attemptPath).with(identity(peer))).andExpect(status().isForbidden());
    }

    private UUID upload(AccountEntity actor,UUID classroom,String purpose,boolean fail) throws Exception {
        storage.upload(pdf,fail);
        String response=http.perform(multipart("/api/v1/classrooms/{id}/files",classroom)
                .file(new MockMultipartFile("file","answer.pdf","application/pdf",pdf)).param("purpose",purpose).with(identity(actor)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.data.state").value("READY"))
                .andReturn().getResponse().getContentAsString();
        return UUID.fromString(json.readTree(response).at("/data/id").asText());
    }
    private void failUpload(AccountEntity actor,UUID classroom,String purpose,boolean storageFailure) throws Exception {
        storage.server.verify();
        storage.server.reset();
        storage.upload(pdf,storageFailure);
        if(!storageFailure)doThrow(new StorageException("FILE_SCANNER_UNAVAILABLE",HttpStatus.SERVICE_UNAVAILABLE,"Scanner unavailable"))
                .when(scanner).requireClean(any());
        http.perform(multipart("/api/v1/classrooms/{id}/files",classroom)
                .file(new MockMultipartFile("file","replacement.pdf","application/pdf",pdf)).param("purpose",purpose).with(identity(actor)))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.errorCode").value(storageFailure?"FILE_STORAGE_UNAVAILABLE":"FILE_SCANNER_UNAVAILABLE"));
    }
    private JsonNode data(String path,AccountEntity actor) throws Exception {
        return json.readTree(http.perform(get(path).with(identity(actor))).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString()).path("data");
    }
    private UUID classroom(AccountEntity teacher,AccountEntity... students) {
        UUID id=classrooms.create(teacher.getId(),new ClassroomDtos.Create("Storage acceptance",null,JoinMode.AUTO_JOIN,null,null)).id();
        for(var student:students)classrooms.directAdd(teacher.getId(),id,new ClassroomDtos.DirectAdd(student.getUsername()));
        return id;
    }
    private AccountEntity account(AccountRole role) {
        var account=new AccountEntity();account.setId(UUID.randomUUID());account.setUsername("accept_"+UUID.randomUUID().toString().replace("-",""));
        account.setEmail(account.getUsername()+"@example.test");account.setPasswordHash("unused-fixture");account.setRole(role);account.setStatus(AccountStatus.ACTIVE);
        return accounts.saveAndFlush(account);
    }
    private SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor identity(AccountEntity account) {
        return jwt().jwt(token->token.subject(account.getId().toString())).authorities(new SimpleGrantedAuthority("ROLE_"+account.getRole().name()));
    }
}
