package com.algolearner.platform.course;

import static com.algolearner.platform.course.CourseDtos.*;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.algolearner.platform.auth.*;
import com.algolearner.platform.storage.*;
import com.algolearner.platform.support.PostgresIntegrationTest;
import com.fasterxml.jackson.databind.ObjectMapper;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.*;

import javax.imageio.ImageIO;

@SpringBootTest(
        properties = {
            "logging.level.root=WARN",
            "app.security.jwt-secret=course-image-test-only-secret-at-least-32-bytes",
            "app.mail.from=test@example.test"
        })
@ActiveProfiles({"internal-auth", "test"})
@AutoConfigureMockMvc
@EnabledIfEnvironmentVariable(named = "TEST_DB_URL", matches = "jdbc:postgresql:.*")
class CourseImageIntegrationTest extends PostgresIntegrationTest {
    private static final UUID UPLOAD_POLICY_ID =
            UUID.fromString("00000000-0000-0000-0000-000000000001");

    @Autowired CourseImageService images;
    @Autowired CourseAdministrationService admin;
    @Autowired CourseContributionService contributions;
    @Autowired PublicCourseService learning;
    @Autowired AccountRepository accounts;
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired PublicCourseRepository courses;
    @Autowired PlatformTransactionManager transactions;
    @Autowired MockMvc http;
    @Autowired ObjectMapper json;
    @MockBean PrivateObjectStorage objects;
    @MockBean MalwareScanner scanner;

    @Test
    void validImageIsBoundToCourseAndOnlyLiveAuthorizedContentCanReadIt() throws Exception {
        UUID actor = account(AccountRole.ADMIN),
                student = account(AccountRole.STUDENT),
                course = course(actor);
        var image = images.upload(actor, course, png());
        assertThat(image.contentUrl())
                .isEqualTo("/api/v1/courses/" + course + "/images/" + image.id() + "/content");
        var content = withImage(image.id());
        admin.updateContent(actor, course, content);
        assertThatThrownBy(() -> images.read(student, course, image.id()))
                .isInstanceOf(CourseException.class);
        admin.changePublication(
                actor, course, new PublicationChange(PublicationAction.PUBLISH, null, null));
        assertThatThrownBy(() -> images.read(student, course, image.id()))
                .isInstanceOf(CourseException.class);
        learning.enroll(student, course);
        assertThat(images.read(student, course, image.id()).id()).isEqualTo(image.id());
        assertThat(
                        admin.detail(actor, course)
                                .content()
                                .lessons()
                                .getFirst()
                                .blocks()
                                .getFirst()
                                .imageUrl())
                .isEqualTo(image.contentUrl());
        admin.updateContent(
                actor,
                course,
                new CourseContent(
                        "Without image",
                        null,
                        null,
                        null,
                        null,
                        List.of(
                                new LessonContent(
                                        UUID.randomUUID(),
                                        "New",
                                        null,
                                        null,
                                        false,
                                        List.of(Block.text("Content")))),
                        List.of()));
        assertThatThrownBy(() -> images.read(student, course, image.id()))
                .isInstanceOf(CourseException.class);
    }

    @Test
    void uploadChecksAuthorRoleFilePolicyAndRejectsSvgOrForeignCourseBinding() throws Exception {
        UUID owner = account(AccountRole.TEACHER),
                other = account(AccountRole.TEACHER),
                student = account(AccountRole.STUDENT),
                actor = account(AccountRole.ADMIN);
        UUID course = contributions.create(owner, new Create("Author course", null)).id();
        assertThatThrownBy(() -> images.upload(other, course, png()))
                .isInstanceOf(CourseException.class);
        assertThatThrownBy(() -> images.upload(student, course, png()))
                .isInstanceOf(CourseException.class);
        assertThatThrownBy(
                        () ->
                                images.upload(
                                        owner,
                                        course,
                                        new MockMultipartFile(
                                                "file",
                                                "image.svg",
                                                "image/svg+xml",
                                                "<svg/>".getBytes())))
                .isInstanceOf(RuntimeException.class);
        var image = images.upload(owner, course, png());
        UUID another = course(actor);
        assertThatThrownBy(() -> admin.updateContent(actor, another, withImage(image.id())))
                .isInstanceOf(CourseException.class);
        assertThat(admin.detail(actor, another).content().lessons()).isEmpty();
        String originalAllowedKinds = uploadPolicyAllowedKinds();
        try {
            setUploadPolicyAllowedKinds("PDF");
            assertThatThrownBy(() -> images.upload(owner, course, png()))
                    .isInstanceOf(StorageException.class);
        } finally {
            setUploadPolicyAllowedKinds(originalAllowedKinds);
        }
    }

    @Test
    void failedScanNeverMarksReadyAndKeepsPreviousContentWithDurableCleanup() throws Exception {
        UUID actor = account(AccountRole.ADMIN), course = course(actor);
        doThrow(new StorageException("FILE_INFECTED", HttpStatus.UNPROCESSABLE_ENTITY, "Rejected"))
                .when(scanner)
                .requireClean(any());
        assertThatThrownBy(() -> images.upload(actor, course, png()))
                .isInstanceOf(StorageException.class);
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from tbl_public_course_image where course_id=? and"
                                        + " state='READY'",
                                Integer.class,
                                course))
                .isZero();
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from tbl_public_course_image i join"
                                        + " tbl_storage_cleanup_job j on j.object_key=i.object_key"
                                        + " where i.course_id=? and i.state='REJECTED'",
                                Integer.class,
                                course))
                .isEqualTo(1);
        assertThat(admin.detail(actor, course).course().title()).isEqualTo("Images");
    }

    @Test
    void newUnmanagedUrlsAreRejectedButUnchangedHistoricUrlsRemainReadable() {
        UUID actor = account(AccountRole.ADMIN), course = course(actor);
        var block =
                new Block(
                        BlockType.IMAGE,
                        null,
                        null,
                        null,
                        "https://example.test/new.svg",
                        "alt",
                        null,
                        null);
        var content =
                new CourseContent(
                        "Unsafe",
                        null,
                        null,
                        null,
                        null,
                        List.of(
                                new LessonContent(
                                        UUID.randomUUID(),
                                        "Lesson",
                                        null,
                                        null,
                                        true,
                                        List.of(block))),
                        List.of());
        assertThatThrownBy(() -> admin.updateContent(actor, course, content))
                .isInstanceOf(CourseException.class);
        assertThat(admin.detail(actor, course).content().lessons()).isEmpty();
        new TransactionTemplate(transactions)
                .executeWithoutResult(
                        status -> courses.applyContent(course, content, java.time.Instant.now()));
        assertThat(
                        admin.updateContent(actor, course, content)
                                .content()
                                .lessons()
                                .getFirst()
                                .blocks())
                .containsExactly(block);
        var changed =
                new CourseContent(
                        "Changed",
                        null,
                        null,
                        null,
                        null,
                        List.of(
                                new LessonContent(
                                        UUID.randomUUID(),
                                        "Lesson",
                                        null,
                                        null,
                                        true,
                                        List.of(
                                                new Block(
                                                        BlockType.IMAGE,
                                                        null,
                                                        null,
                                                        null,
                                                        "https://example.test/another.png",
                                                        "alt",
                                                        null,
                                                        null)))),
                        List.of());
        assertThatThrownBy(() -> admin.updateContent(actor, course, changed))
                .isInstanceOf(CourseException.class);
        assertThat(admin.detail(actor, course).content().lessons().getFirst().blocks())
                .containsExactly(block);
    }

    @Test
    void teacherDraftImageCannotLeakBeforeApprovalAndPreviewAndUnpublishPoliciesApply()
            throws Exception {
        UUID teacher = account(AccountRole.TEACHER),
                actor = account(AccountRole.ADMIN),
                student = account(AccountRole.STUDENT);
        UUID course = contributions.create(teacher, new Create("Teacher images", null)).id();
        var image = images.upload(teacher, course, png());
        var draft = withImage(image.id());
        var lesson = draft.lessons().getFirst();
        var preview =
                new CourseContent(
                        draft.title(),
                        null,
                        null,
                        null,
                        null,
                        List.of(
                                new LessonContent(
                                        lesson.id(),
                                        lesson.title(),
                                        null,
                                        null,
                                        true,
                                        lesson.blocks())),
                        List.of());
        contributions.saveContent(teacher, course, preview);
        contributions.submit(teacher, course);
        assertThat(images.read(teacher, course, image.id()).id()).isEqualTo(image.id());
        assertThatThrownBy(() -> images.read(student, course, image.id()))
                .isInstanceOf(CourseException.class);
        admin.review(actor, course, new Review(true, null));
        assertThat(images.read(student, course, image.id()).id()).isEqualTo(image.id());
        learning.enroll(student, course);
        admin.changePublication(
                actor,
                course,
                new PublicationChange(PublicationAction.UNPUBLISH, UnpublishPolicy.LOCK_ALL, null));
        assertThatThrownBy(() -> images.read(student, course, image.id()))
                .isInstanceOf(CourseException.class);
        admin.changePublication(
                actor,
                course,
                new PublicationChange(
                        PublicationAction.UNPUBLISH, UnpublishPolicy.ENROLLED_CONTINUE, null));
        assertThat(images.read(student, course, image.id()).id()).isEqualTo(image.id());
        admin.changePublication(
                actor, course, new PublicationChange(PublicationAction.ARCHIVE, null, null));
        assertThatThrownBy(() -> images.upload(teacher, course, png()))
                .isInstanceOf(CourseException.class);
        assertThat(images.read(student, course, image.id()).id()).isEqualTo(image.id());
    }

    @Test
    void objectStorageFailurePreservesSavedLessonAndQueuesCompensation() throws Exception {
        UUID actor = account(AccountRole.ADMIN), course = course(actor);
        var prior =
                new CourseContent(
                        "Existing",
                        null,
                        null,
                        null,
                        null,
                        List.of(
                                new LessonContent(
                                        UUID.randomUUID(),
                                        "Saved",
                                        null,
                                        null,
                                        false,
                                        List.of(Block.text("Keep this")))),
                        List.of());
        admin.updateContent(actor, course, prior);
        doThrow(
                        new StorageException(
                                "STORAGE_UNAVAILABLE",
                                HttpStatus.SERVICE_UNAVAILABLE,
                                "Unavailable"))
                .when(objects)
                .upload(anyString(), anyString(), any());
        assertThatThrownBy(() -> images.upload(actor, course, png()))
                .isInstanceOf(StorageException.class);
        assertThat(admin.detail(actor, course).content()).isEqualTo(prior);
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from tbl_public_course_image i join"
                                        + " tbl_storage_cleanup_job j on j.object_key=i.object_key"
                                        + " where i.course_id=? and i.state='REJECTED' and"
                                        + " j.status='PENDING'",
                                Integer.class,
                                course))
                .isEqualTo(1);
        verifyNoInteractions(scanner);
    }

    @Test
    void deletionCleanupRollsBackWithCourseAndStaleUploadsAreRecovered() throws Exception {
        UUID actor = account(AccountRole.ADMIN), course = course(actor);
        var image = images.upload(actor, course, png());
        String key =
                jdbc.queryForObject(
                        "select object_key from tbl_public_course_image where id=?",
                        String.class,
                        image.id());
        new TransactionTemplate(transactions)
                .executeWithoutResult(
                        status -> {
                            admin.delete(actor, course);
                            status.setRollbackOnly();
                        });
        assertThat(images.read(actor, course, image.id()).id()).isEqualTo(image.id());
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from tbl_storage_cleanup_job where object_key=?",
                                Integer.class,
                                key))
                .isZero();
        admin.delete(actor, course);
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from tbl_public_course_image where id=?",
                                Integer.class,
                                image.id()))
                .isZero();
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from tbl_storage_cleanup_job where object_key=?"
                                        + " and status='PENDING'",
                                Integer.class,
                                key))
                .isEqualTo(1);
        UUID abandoned = course(actor);
        var stale = images.upload(actor, abandoned, png());
        jdbc.update(
                "update tbl_public_course_image set"
                    + " state='PENDING',created_at=current_timestamp-interval '2 hours' where id=?",
                stale.id());
        images.cleanupAbandoned();
        images.cleanupAbandoned();
        assertThatThrownBy(() -> images.read(actor, abandoned, stale.id()))
                .isInstanceOf(CourseException.class);
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from tbl_public_course_image i join"
                                        + " tbl_storage_cleanup_job j on j.object_key=i.object_key"
                                        + " where i.id=? and i.state='REJECTED'",
                                Integer.class,
                                stale.id()))
                .isEqualTo(1);
    }

    @Test
    void lateUploadAfterStaleCleanupRequeuesEvenAnAlreadyCompletedCleanupJob() throws Exception {
        UUID actor = account(AccountRole.ADMIN), course = course(actor);
        doAnswer(
                        invocation -> {
                            assertThat(
                                            org.springframework.transaction.support
                                                    .TransactionSynchronizationManager
                                                    .isActualTransactionActive())
                                    .isFalse();
                            String key = invocation.getArgument(0);
                            jdbc.update(
                                    "update tbl_public_course_image set"
                                        + " created_at=current_timestamp-interval '2 hours' where"
                                        + " object_key=?",
                                    key);
                            images.cleanupAbandoned();
                            jdbc.update(
                                    "update tbl_storage_cleanup_job set status='COMPLETED' where"
                                        + " object_key=?",
                                    key);
                            return null;
                        })
                .when(objects)
                .upload(anyString(), anyString(), any());
        assertThatThrownBy(() -> images.upload(actor, course, png()))
                .isInstanceOf(StorageException.class);
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from tbl_public_course_image i join"
                                    + " tbl_storage_cleanup_job j on j.object_key=i.object_key"
                                    + " where i.course_id=? and i.state='REJECTED' and"
                                    + " j.status='PENDING'",
                                Integer.class,
                                course))
                .isEqualTo(1);
    }

    @Test
    void uploadPolicyIsCheckedAgainBeforeBecomingReady() throws Exception {
        UUID actor = account(AccountRole.ADMIN), course = course(actor);
        String originalAllowedKinds = uploadPolicyAllowedKinds();
        doAnswer(
                        invocation -> {
                            setUploadPolicyAllowedKinds("PDF");
                            return null;
                        })
                .when(objects)
                .upload(anyString(), anyString(), any());
        try {
            assertThatThrownBy(() -> images.upload(actor, course, png()))
                    .isInstanceOf(StorageException.class);
            assertThat(
                            jdbc.queryForObject(
                                    "select count(*) from tbl_public_course_image where course_id=?"
                                        + " and state='READY'",
                                    Integer.class,
                                    course))
                    .isZero();
        } finally {
            setUploadPolicyAllowedKinds(originalAllowedKinds);
        }
    }

    @Test
    void multipartEndpointEnforcesRolesAndReturnsSafeAuthenticatedImageContent() throws Exception {
        UUID actor = account(AccountRole.ADMIN),
                student = account(AccountRole.STUDENT),
                course = course(actor);
        http.perform(multipart("/api/v1/courses/{course}/images", course).file(png()))
                .andExpect(status().isUnauthorized());
        http.perform(
                        multipart("/api/v1/courses/{course}/images", course)
                                .file(png())
                                .with(
                                        jwt().jwt(j -> j.subject(student.toString()))
                                                .authorities(
                                                        new SimpleGrantedAuthority(
                                                                "ROLE_STUDENT"))))
                .andExpect(status().isForbidden());
        var response =
                http.perform(
                                multipart("/api/v1/courses/{course}/images", course)
                                        .file(png())
                                        .with(
                                                jwt().jwt(j -> j.subject(actor.toString()))
                                                        .authorities(
                                                                new SimpleGrantedAuthority(
                                                                        "ROLE_ADMIN"))))
                        .andExpect(status().isCreated())
                        .andExpect(jsonPath("$.success").value(true))
                        .andReturn();
        String route =
                json.readTree(response.getResponse().getContentAsString())
                        .at("/data/contentUrl")
                        .asText();
        byte[] bytes = png().getBytes();
        doAnswer(
                        invocation -> {
                            ((java.io.OutputStream) invocation.getArgument(1)).write(bytes);
                            return null;
                        })
                .when(objects)
                .download(anyString(), any());
        var pending =
                http.perform(
                                get(route)
                                        .with(
                                                jwt().jwt(j -> j.subject(actor.toString()))
                                                        .authorities(
                                                                new SimpleGrantedAuthority(
                                                                        "ROLE_ADMIN"))))
                        .andExpect(request().asyncStarted())
                        .andReturn();
        http.perform(asyncDispatch(pending))
                .andExpect(status().isOk())
                .andExpect(content().contentType("image/png"))
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().bytes(bytes));
        http.perform(
                        get(route)
                                .with(
                                        jwt().jwt(j -> j.subject(student.toString()))
                                                .authorities(
                                                        new SimpleGrantedAuthority(
                                                                "ROLE_STUDENT"))))
                .andExpect(status().isForbidden());
    }

    private String uploadPolicyAllowedKinds() {
        return jdbc.queryForObject(
                "SELECT allowed_kinds FROM tbl_system_upload_policy WHERE id=?",
                String.class,
                UPLOAD_POLICY_ID);
    }

    private void setUploadPolicyAllowedKinds(String allowedKinds) {
        jdbc.update(
                "UPDATE tbl_system_upload_policy SET allowed_kinds=? WHERE id=?",
                allowedKinds,
                UPLOAD_POLICY_ID);
    }

    private UUID course(UUID actor) {
        return admin.create(
                        actor,
                        new CourseContent("Images", null, null, null, null, List.of(), List.of()))
                .course()
                .id();
    }

    private CourseContent withImage(UUID image) {
        return new CourseContent(
                "Images",
                null,
                null,
                null,
                null,
                List.of(
                        new LessonContent(
                                UUID.randomUUID(),
                                "Lesson",
                                null,
                                null,
                                false,
                                List.of(
                                        new Block(
                                                BlockType.IMAGE,
                                                null,
                                                null,
                                                null,
                                                null,
                                                "alt",
                                                null,
                                                null,
                                                image)))),
                List.of());
    }

    private MockMultipartFile png() throws Exception {
        var bytes = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB), "png", bytes);
        return new MockMultipartFile("file", "image.png", "image/png", bytes.toByteArray());
    }

    private UUID account(AccountRole role) {
        var a = new AccountEntity();
        a.setId(UUID.randomUUID());
        a.setUsername("ci" + a.getId().toString().replace("-", ""));
        a.setEmail(a.getUsername() + "@example.test");
        a.setRole(role);
        a.setStatus(AccountStatus.ACTIVE);
        a.setPasswordHash("test-fixture-unused-hash");
        return accounts.saveAndFlush(a).getId();
    }
}
