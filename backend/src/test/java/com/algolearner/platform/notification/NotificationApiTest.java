package com.algolearner.platform.notification;

import com.algolearner.platform.auth.AccountEntity;
import com.algolearner.platform.auth.AccountRole;
import com.algolearner.platform.auth.AccountStatus;
import com.algolearner.platform.common.security.AccountRepository;
import com.algolearner.platform.profile.PracticeRepository;
import com.algolearner.platform.profile.ProfileRepository;
import com.algolearner.platform.profile.dashboard.DashboardRepository;
import com.algolearner.platform.profile.dashboard.DashboardResponse;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** SRS 4.13 acceptance coverage against PostgreSQL: FR-NOT-001/002/004/006/007, BR-NOT-001/003/005. */
@SpringBootTest(properties = {
        "logging.level.root=WARN", "logging.level.org.hibernate.SQL=WARN", "debug=false",
        "app.security.jwt.issuer=https://issuer.example.test", "app.security.jwt.audience=notification-tests",
        "app.security.jwt.jwk-set-uri=https://issuer.example.test/.well-known/jwks.json"})
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
@EnabledIfEnvironmentVariable(named = "TEST_DB_URL", matches = "jdbc:postgresql:.*")
class NotificationApiTest extends com.algolearner.platform.support.PostgresIntegrationTest {
    static final Instant NOW = Instant.parse("2026-11-01T12:00:00Z");

    @TestConfiguration
    static class TestConfig {
        @Bean @Primary Clock fixedClock() { return Clock.fixed(NOW, ZoneOffset.UTC); }
        @Bean @Primary TestAccounts testAccounts() { return new TestAccounts(); }
        @Bean @Primary DashboardRepository dashboardRepository() {
            return org.mockito.Mockito.mock(DashboardRepository.class, invocation -> {
                Class<?> type = invocation.getMethod().getReturnType();
                if (type == DashboardResponse.Preview.class) return new DashboardResponse.Preview<>(List.of(), 0, false);
                if (type == DashboardResponse.Contributions.class) return new DashboardResponse.Contributions(0, 0);
                if (type == DashboardResponse.Totals.class) return new DashboardResponse.Totals(0, 0, 0, 0, 0, 0);
                if (type == DashboardResponse.Moderation.class) return new DashboardResponse.Moderation(0, 0, 0);
                if (List.class.isAssignableFrom(type)) return List.of();
                return org.mockito.Mockito.RETURNS_DEFAULTS.answer(invocation);
            });
        }
        @Bean @Primary PracticeRepository practiceRepository() { return accountId -> List.of(); }
        @Bean @Primary ProfileRepository profileRepository() { return org.mockito.Mockito.mock(ProfileRepository.class); }
    }

    static class TestAccounts implements AccountRepository {
        private final List<Account> records = new ArrayList<>();
        @Override public List<Account> accounts() { return List.copyOf(records); }
        @Override public List<Restriction> restrictions() { return List.of(); }
        void add(AccountEntity account) {
            records.add(new Account(account.getId(), account.getUsername(), account.getRole().name(),
                    account.getStatus().name(), account.getCreatedAt()));
        }
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired com.algolearner.platform.auth.AccountRepository accounts;
    @Autowired TestAccounts testAccounts;
    @Autowired NotificationPublisher publisher;
    @Autowired NotificationService notificationService;
    @Autowired DeadlineReminderService reminders;
    @Autowired NamedParameterJdbcTemplate jdbc;
    @jakarta.persistence.PersistenceContext jakarta.persistence.EntityManager entityManager;

    AccountEntity teacher;
    AccountEntity otherTeacher;
    AccountEntity student;
    AccountEntity otherStudent;

    @BeforeEach
    void setup() {
        teacher = account("teacher", AccountRole.TEACHER);
        otherTeacher = account("other-teacher", AccountRole.TEACHER);
        student = account("student", AccountRole.STUDENT);
        otherStudent = account("other-student", AccountRole.STUDENT);
    }

    @Test
    void invitationNotificationOffersActionsAndSurvivesRevocation() throws Exception {
        String classId = classroom("AUTO_JOIN").path("id").asText();
        String invitationId = invite(classId, student);

        var item = inbox(student).path("data").path("items").get(0);
        assertThat(item.path("type").asText()).isEqualTo("CLASS_INVITATION");
        assertThat(item.path("invitationId").asText()).isEqualTo(invitationId);
        assertThat(item.path("invitationStatus").asText()).isEqualTo("PENDING");
        assertThat(json.convertValue(item.path("actions"), List.class)).containsExactly("ACCEPT", "DECLINE");
        assertThat(item.path("classroomId").asText()).isEqualTo(classId);
        assertThat(item.path("createdAt").asText()).endsWith("Z");
        assertThat(inbox(otherStudent).path("data").path("items")).isEmpty();
        unreadCount(student, 1);

        mvc.perform(post("/api/v1/classrooms/{c}/invitations/{i}/revoke", classId, invitationId).with(actor(teacher)))
                .andExpect(status().isNoContent());

        var revoked = inbox(student).path("data").path("items").get(0);
        assertThat(revoked.path("invitationStatus").asText()).isEqualTo("REVOKED");
        assertThat(revoked.path("actions")).isEmpty();
        mvc.perform(post("/api/v1/classrooms/invitations/{i}/accept", invitationId).with(actor(student)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("INVITATION_UNAVAILABLE"))
                .andExpect(jsonPath("$.message").value("Lời mời đã hết hạn"));
        assertThat(membershipCount(classId, student)).isZero();
        assertThat(jdbc.queryForObject("SELECT status FROM tbl_classroom_invitation WHERE id=:id",
                Map.of("id", UUID.fromString(invitationId)), String.class)).isEqualTo("REVOKED");
    }

    @Test
    void studentCannotActOnAnotherStudentsInvitation() throws Exception {
        String classId = classroom("AUTO_JOIN").path("id").asText();
        String invitationId = invite(classId, student);
        mvc.perform(post("/api/v1/classrooms/invitations/{i}/accept", invitationId).with(actor(otherStudent)))
                .andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/classrooms/invitations/{i}/decline", invitationId).with(actor(otherStudent)))
                .andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/classrooms/invitations/{i}/accept", invitationId).with(actor(student)))
                .andExpect(status().isNoContent());
        assertThat(membershipCount(classId, student)).isEqualTo(1);
        unreadCount(student, 0);
    }

    @Test
    void joinApprovalNotifiesOnlyTheApprovedStudent() throws Exception {
        var classroom = classroom("REQUIRE_APPROVAL");
        String classId = classroom.path("id").asText();
        mvc.perform(post("/api/v1/classrooms/join").with(actor(student)).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("classCode", classroom.path("classCode").asText()))))
                .andExpect(status().isOk());
        String requestId = json.readTree(mvc.perform(get("/api/v1/classrooms/{c}/join-requests", classId).with(actor(teacher)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString())
                .path("data").path("items").get(0).path("id").asText();
        mvc.perform(post("/api/v1/classrooms/{c}/join-requests/{r}/approve", classId, requestId).with(actor(teacher)))
                .andExpect(status().isNoContent());

        var item = inbox(student).path("data").path("items").get(0);
        assertThat(item.path("type").asText()).isEqualTo("CLASS_JOIN_APPROVED");
        assertThat(item.path("targetType").asText()).isEqualTo("CLASSROOM");
        assertThat(item.path("actionUrl").asText()).isEqualTo("/classrooms/" + classId);
        assertThat(inbox(otherStudent).path("data").path("items")).isEmpty();
    }

    @Test
    void markReadAndOpenAreScopedToRecipient() throws Exception {
        UUID own = system(student, "Own");
        system(student, "Second");
        UUID foreign = system(otherStudent, "Foreign");

        mvc.perform(post("/api/v1/notifications/{id}/read", foreign).with(actor(student)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.errorCode").value("NOTIFICATION_NOT_FOUND"));
        mvc.perform(post("/api/v1/notifications/{id}/open", foreign).with(actor(student))).andExpect(status().isNotFound());
        unreadCount(otherStudent, 1);

        mvc.perform(post("/api/v1/notifications/{id}/read", own).with(actor(student))).andExpect(status().isNoContent());
        mvc.perform(post("/api/v1/notifications/{id}/read", own).with(actor(student))).andExpect(status().isNoContent());
        unreadCount(student, 1);

        mvc.perform(post("/api/v1/notifications/read-all").with(actor(student)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.updated").value(1));
        unreadCount(student, 0);
        unreadCount(otherStudent, 1);
        mvc.perform(get("/api/v1/notifications").param("unreadOnly", "true").with(actor(student)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.items").isEmpty());
    }

    @Test
    void manualDeleteIsNotOffered() throws Exception {
        UUID own = system(student, "Keep");
        mvc.perform(delete("/api/v1/notifications/{id}", own).with(actor(student)))
                .andExpect(result -> assertThat(result.getResponse().getStatus()).isIn(404, 405));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM tbl_notification WHERE id=:id AND deleted_at IS NULL",
                Map.of("id", own), Long.class)).isEqualTo(1);
    }

    @Test
    void teacherAndAdminCanUseTheirOwnNotificationCenter() throws Exception {
        system(teacher, "Teacher notice");
        var admin = account("admin", AccountRole.ADMIN);
        system(admin, "Admin notice");
        assertThat(inbox(teacher).path("data").path("items").get(0).path("title").asText()).isEqualTo("Teacher notice");
        assertThat(inbox(admin).path("data").path("items").get(0).path("title").asText()).isEqualTo("Admin notice");
        unreadCount(teacher, 1);
    }

    @Test
    void duplicateEventIsDeliveredOnceAndInactiveRecipientsAreSkipped() {
        var suspended = account("suspended", AccountRole.STUDENT);
        suspended.setStatus(AccountStatus.SUSPENDED);
        accounts.saveAndFlush(suspended);
        var command = new NotificationCommand(NotificationType.SYSTEM, NotificationTargetType.SYSTEM, null, null,
                "Once", null, null, "SYSTEM:once");
        assertThat(publisher.publish(command, List.of(student.getId(), suspended.getId()))).isEqualTo(1);
        assertThat(publisher.publish(command, List.of(student.getId(), suspended.getId()))).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM tbl_notification WHERE dedup_key='SYSTEM:once'",
                Map.of(), Long.class)).isEqualTo(1);
    }

    @Test
    void notificationsPastRetentionAreHiddenAndSoftDeleted() throws Exception {
        UUID old = system(student, "Old");
        UUID boundary = system(student, "Boundary");
        jdbc.update("UPDATE tbl_notification SET created_at=:at WHERE id=:id",
                Map.of("id", old, "at", Timestamp.from(NOW.minus(Duration.ofDays(90)).minusSeconds(1))));
        jdbc.update("UPDATE tbl_notification SET created_at=:at WHERE id=:id",
                Map.of("id", boundary, "at", Timestamp.from(NOW.minus(Duration.ofDays(90)))));

        var items = inbox(student).path("data").path("items");
        assertThat(items).hasSize(1);
        assertThat(items.get(0).path("id").asText()).isEqualTo(boundary.toString());
        unreadCount(student, 1);
        mvc.perform(post("/api/v1/notifications/{id}/read", old).with(actor(student))).andExpect(status().isNotFound());

        assertThat(notificationService.applyRetention().softDeleted()).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT deleted_at IS NOT NULL FROM tbl_notification WHERE id=:id",
                Map.of("id", old), Boolean.class)).isTrue();
        assertThat(jdbc.queryForObject("SELECT deleted_at IS NULL FROM tbl_notification WHERE id=:id",
                Map.of("id", boundary), Boolean.class)).isTrue();
    }

    @Test
    void announcementDeepLinkIsRecheckedAfterMembershipEnds() throws Exception {
        var classroom = classroom("AUTO_JOIN");
        String classId = classroom.path("id").asText();
        join(classroom, student);
        mvc.perform(post("/api/v1/classrooms/{c}/announcements", classId).with(actor(teacher))
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("title", "Midterm", "content", "Friday"))))
                .andExpect(status().isCreated());
        assertThat(inbox(otherStudent).path("data").path("items")).isEmpty();
        String id = inbox(student).path("data").path("items").get(0).path("id").asText();

        mvc.perform(post("/api/v1/notifications/{id}/open", id).with(actor(student)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.accessible").value(true))
                .andExpect(jsonPath("$.data.actionUrl").value(org.hamcrest.Matchers.startsWith("/classrooms/" + classId + "/announcements/")));

        mvc.perform(delete("/api/v1/classrooms/{c}/members/{s}", classId, student.getId()).with(actor(teacher)))
                .andExpect(status().isNoContent());
        entityManager.flush(); // each HTTP request commits in production; the test shares one transaction
        mvc.perform(post("/api/v1/notifications/{id}/open", id).with(actor(student)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.accessible").value(false))
                .andExpect(jsonPath("$.data.reason").value("ACCESS_DENIED"))
                .andExpect(jsonPath("$.data.actionUrl").doesNotExist())
                .andExpect(jsonPath("$.data.readAt").value("2026-11-01T12:00:00Z"));
    }

    @Test
    void deadlineReminderUsesDefaultOffsetLatestDeadlineAndIsSentOnce() throws Exception {
        var classroom = classroom("AUTO_JOIN");
        UUID classId = UUID.fromString(classroom.path("id").asText());
        join(classroom, student);
        join(classroom, otherStudent);
        UUID due = assignment(classId, "PUBLISHED", NOW.plus(Duration.ofHours(23)));
        UUID notYet = assignment(classId, "PUBLISHED", NOW.plus(Duration.ofHours(25)));
        UUID draft = assignment(classId, "DRAFT", NOW.plus(Duration.ofHours(2)));
        UUID noDeadline = assignment(classId, "PUBLISHED", null);
        UUID passed = assignment(classId, "PUBLISHED", NOW.minusSeconds(1));
        jdbc.update("""
                INSERT INTO tbl_assignment_attempt(id,assignment_id,student_id,attempt_number,status,started_at,submitted_at)
                VALUES (gen_random_uuid(),:a,:s,1,'SUBMITTED',:t,:t)
                """, Map.of("a", due, "s", otherStudent.getId(), "t", Timestamp.from(NOW.minusSeconds(60))));

        assertThat(reminders.dueAssignments(100)).contains(due).doesNotContain(notYet, draft, noDeadline, passed);
        assertThat(reminders.remind(due)).isEqualTo(1);
        assertThat(reminders.remind(due)).isZero();
        assertThat(reminders.dueAssignments(100)).doesNotContain(due);
        assertThat(reminders.remind(notYet)).isZero();

        var item = inbox(student).path("data").path("items").get(0);
        assertThat(item.path("type").asText()).isEqualTo("ASSIGNMENT_DEADLINE");
        assertThat(item.path("message").asText()).contains("(UTC+7)");
        assertThat(inbox(otherStudent).path("data").path("items")).isEmpty();

        // BR-NOT-003: moving a deadline creates no notification; a pending reminder follows the latest deadline.
        jdbc.update("UPDATE tbl_assignment SET deadline=:d WHERE id=:id",
                Map.of("id", notYet, "d", Timestamp.from(NOW.plus(Duration.ofHours(10)))));
        assertThat(reminders.dueAssignments(100)).contains(notYet);
    }

    @Test
    void teacherOwnerConfiguresReminderOffset() throws Exception {
        var classroom = classroom("AUTO_JOIN");
        UUID classId = UUID.fromString(classroom.path("id").asText());
        join(classroom, student);
        UUID assignmentId = assignment(classId, "PUBLISHED", NOW.plus(Duration.ofHours(3)));
        String path = "/api/v1/classrooms/{c}/assignments/{a}/reminder";

        mvc.perform(get(path, classId, assignmentId).with(actor(teacher)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.effectiveOffsetMinutes").value(1440))
                .andExpect(jsonPath("$.data.usingDefault").value(true));
        mvc.perform(put(path, classId, assignmentId).with(actor(otherTeacher)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"offsetMinutes\":60}")).andExpect(status().isForbidden());
        mvc.perform(put(path, classId, assignmentId).with(actor(student)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"offsetMinutes\":60}")).andExpect(status().isForbidden());
        mvc.perform(put(path, classId, assignmentId).with(actor(teacher)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"offsetMinutes\":120}")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.customOffsetMinutes").value(120))
                .andExpect(jsonPath("$.data.remindAt").value("2026-11-01T13:00:00Z"));
        mvc.perform(put(path, classId, assignmentId).with(actor(teacher)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"offsetMinutes\":1}")).andExpect(status().isBadRequest());
        entityManager.flush();
        assertThat(jdbc.queryForObject("SELECT reminder_offset_minutes FROM tbl_assignment WHERE id=:id",
                Map.of("id", assignmentId), Integer.class)).isEqualTo(120);

        assertThat(reminders.dueAssignments(100)).doesNotContain(assignmentId);
        mvc.perform(put(path, classId, assignmentId).with(actor(teacher)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"offsetMinutes\":180}")).andExpect(status().isOk());
        entityManager.flush();
        assertThat(reminders.dueAssignments(100)).contains(assignmentId);
    }

    // ---- helpers ------------------------------------------------------------------------------------------------

    private JsonNode classroom(String joinMode) throws Exception {
        return json.readTree(mvc.perform(post("/api/v1/classrooms").with(actor(teacher)).contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("name", "Notification " + UUID.randomUUID().toString().substring(0, 8),
                                "joinMode", joinMode))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).path("data");
    }

    private void join(JsonNode classroom, AccountEntity account) throws Exception {
        mvc.perform(post("/api/v1/classrooms/join").with(actor(account)).contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("classCode", classroom.path("classCode").asText()))))
                .andExpect(status().isOk());
    }

    private String invite(String classId, AccountEntity invitee) throws Exception {
        var body = json.writeValueAsString(Map.of("email", invitee.getEmail(),
                "expiresAt", Instant.now().plus(Duration.ofDays(7)).toString()));
        var response = mvc.perform(post("/api/v1/classrooms/{c}/invitations", classId).with(actor(teacher))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        var data = json.readTree(response).path("data");
        return data.isTextual() ? data.asText() : data.path("id").asText();
    }

    private UUID assignment(UUID classId, String status, Instant deadline) {
        UUID id = UUID.randomUUID();
        var params = new java.util.HashMap<String, Object>();
        params.put("id", id); params.put("c", classId); params.put("s", status);
        params.put("d", deadline == null ? null : Timestamp.from(deadline));
        jdbc.update("INSERT INTO tbl_assignment(id,classroom_id,title,status,deadline) VALUES (:id,:c,'Homework',:s,:d)", params);
        return id;
    }

    private UUID system(AccountEntity recipient, String title) {
        String key = NotificationCommand.key(NotificationType.SYSTEM, UUID.randomUUID());
        publisher.publish(new NotificationCommand(NotificationType.SYSTEM, NotificationTargetType.SYSTEM, null, null,
                title, null, null, key), recipient.getId());
        return jdbc.queryForObject("SELECT id FROM tbl_notification WHERE dedup_key=:k", Map.of("k", key), UUID.class);
    }

    private long membershipCount(String classId, AccountEntity account) {
        return jdbc.queryForObject("SELECT count(*) FROM tbl_classroom_membership WHERE classroom_id=:c AND student_id=:s AND status='ACTIVE'",
                Map.of("c", UUID.fromString(classId), "s", account.getId()), Long.class);
    }

    private JsonNode inbox(AccountEntity account) throws Exception {
        return json.readTree(mvc.perform(get("/api/v1/notifications").with(actor(account)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.success").value(true))
                .andReturn().getResponse().getContentAsString());
    }

    private void unreadCount(AccountEntity account, long expected) throws Exception {
        mvc.perform(get("/api/v1/notifications/unread-count").with(actor(account)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.count").value(expected));
    }

    private AccountEntity account(String username, AccountRole role) {
        var account = new AccountEntity();
        account.setId(UUID.randomUUID());
        account.setUsername(username + UUID.randomUUID().toString().substring(0, 8));
        account.setFullName("User " + username);
        account.setEmail(username + UUID.randomUUID().toString().substring(0, 8) + "@example.test");
        account.setRole(role);
        account.setStatus(AccountStatus.ACTIVE);
        account.setPasswordHash("unused-test-fixture-hash");
        AccountEntity saved = accounts.save(account);
        testAccounts.add(saved);
        return saved;
    }

    private static RequestPostProcessor actor(AccountEntity account) {
        return authentication(new UsernamePasswordAuthenticationToken(account.getId().toString(), "N/A",
                List.of(new SimpleGrantedAuthority("ROLE_" + account.getRole().name()))));
    }
}
