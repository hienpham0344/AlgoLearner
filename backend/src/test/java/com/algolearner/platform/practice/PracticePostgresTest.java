package com.algolearner.platform.practice;

import com.algolearner.platform.auth.AccountEntity;
import com.algolearner.platform.auth.AccountRepository;
import com.algolearner.platform.auth.AccountRole;
import com.algolearner.platform.auth.AccountStatus;
import com.algolearner.platform.classroom.ClassroomEntity;
import com.algolearner.platform.classroom.ClassroomMembershipEntity;
import com.algolearner.platform.classroom.ClassroomMembershipRepository;
import com.algolearner.platform.classroom.ClassroomRepository;
import com.algolearner.platform.classroom.ClassroomStatus;
import com.algolearner.platform.classroom.JoinMode;
import com.algolearner.platform.classroom.MembershipStatus;
import com.algolearner.platform.practice.PracticeDtos.CodeRequest;
import com.algolearner.platform.practice.PracticeDtos.CreatePractice;
import com.algolearner.platform.practice.PracticeDtos.TestcaseInput;
import com.algolearner.platform.profile.PracticeRepository;
import com.algolearner.platform.profile.ProfileRepository;
import com.algolearner.platform.profile.dashboard.DashboardRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * Concurrency guarantees of SRS 4.8 with real transactions and row locks, which an in-memory database cannot show.
 * The schema is created by Flyway and checked by Hibernate {@code ddl-auto: validate} (see PostgresIntegrationTest).
 * Opt-in like the other PostgreSQL tests: set TEST_DB_URL (database name ending in _test), TEST_DB_USERNAME and
 * TEST_DB_PASSWORD. This class commits its own data, so it removes it again after every test.
 */
@EnabledIfEnvironmentVariable(named = "TEST_DB_URL", matches = "jdbc:postgresql:.*")
@SpringBootTest(properties = {
        // Two connections only: if SUBMIT held a transaction while judging, the 4th parallel request could not start.
        "spring.datasource.hikari.maximum-pool-size=2", "spring.datasource.hikari.connection-timeout=8000",
        "logging.level.root=WARN", "debug=false",
        "app.security.jwt.issuer=https://issuer.example.test", "app.security.jwt.audience=practice-tests",
        "app.security.jwt.jwk-set-uri=https://issuer.example.test/.well-known/jwks.json"})
@ActiveProfiles("test")
class PracticePostgresTest extends com.algolearner.platform.support.PostgresIntegrationTest {
    private static final int PARALLEL = 4;
    /** Released once PARALLEL submissions are inside the judge at the same time. */
    private static volatile boolean failJudge;
    private static volatile boolean crashJudge;
    private static volatile PracticeVerdict desiredVerdict=PracticeVerdict.ACCEPTED;
    private static volatile CountDownLatch rejudgeEntered;
    private static volatile CountDownLatch releaseRejudge;
    private static volatile CountDownLatch insideJudge = new CountDownLatch(PARALLEL);

    @TestConfiguration
    static class TestConfig {
        @Bean @Primary Clock fixedClock() { return Clock.fixed(Instant.parse("2026-11-15T03:30:00Z"), ZoneOffset.UTC); }
        @Bean @Primary com.algolearner.platform.common.security.AccountRepository securityAccounts() {
            return new com.algolearner.platform.common.security.AccountRepository() {
                @Override public List<Account> accounts() { return List.of(); }
                @Override public List<Restriction> restrictions() { return List.of(); }
            };
        }
        @Bean @Primary PracticeRepository practiceRepository() { return accountId -> List.of(); }
        @Bean @Primary ProfileRepository profileRepository() { return org.mockito.Mockito.mock(ProfileRepository.class); }
        @Bean @Primary DashboardRepository dashboardRepository() { return org.mockito.Mockito.mock(DashboardRepository.class); }
        @Bean @Primary PracticeJudgePort blockingJudge() {
            return new PracticeJudgePort() {
                @Override public RunResult run(RunRequest request) { throw new UnsupportedOperationException(); }
                @Override public SubmitResult submit(SubmitRequest request) {
                    if(crashJudge)throw new AssertionError("Simulated worker process termination");
                    if(failJudge)throw new IllegalStateException("Injected isolated judge outage");
                    if(rejudgeEntered!=null) {
                        rejudgeEntered.countDown();
                        try { if(!releaseRejudge.await(20,TimeUnit.SECONDS))throw new IllegalStateException("Rejudge hold timed out"); }
                        catch(InterruptedException error){Thread.currentThread().interrupt();throw new IllegalStateException(error);}
                    }
                    insideJudge.countDown();
                    try {
                        if (!insideJudge.await(20, TimeUnit.SECONDS)) throw new IllegalStateException("submissions did not overlap in the judge");
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                        throw new IllegalStateException(e);
                    }
                    return new SubmitResult(desiredVerdict, desiredVerdict==PracticeVerdict.ACCEPTED?request.testcases().size():0, 5, 1024, null);
                }
            };
        }
    }

    @Autowired PracticeService service;
    @Autowired AccountRepository accounts;
    @Autowired ClassroomRepository classrooms;
    @Autowired ClassroomMembershipRepository memberships;
    @Autowired PracticeTestcaseRepository testcases;
    @Autowired ClassroomPracticeRepository practices;
    @Autowired JdbcTemplate jdbc;

    private AccountEntity teacher;
    private AccountEntity student;
    private ClassroomEntity classroom;
    private UUID practiceId;

    @BeforeEach
    void seed() {
        failJudge=false;crashJudge=false;desiredVerdict=PracticeVerdict.ACCEPTED;rejudgeEntered=null;releaseRejudge=null;
        insideJudge = new CountDownLatch(PARALLEL);
        teacher = account("teacher", AccountRole.TEACHER);
        student = account("student", AccountRole.STUDENT);
        classroom = new ClassroomEntity();
        classroom.setId(UUID.randomUUID());
        classroom.setOwner(teacher);
        classroom.setName("PG");
        classroom.setStatus(ClassroomStatus.ACTIVE);
        classroom.setClassCode(UUID.randomUUID().toString().substring(0, 8));
        classroom.setJoiningOpen(true);
        classroom.setJoinMode(JoinMode.AUTO_JOIN);
        classrooms.save(classroom);
        var membership = new ClassroomMembershipEntity();
        membership.setId(UUID.randomUUID());
        membership.setClassroom(classroom);
        membership.setStudent(student);
        membership.setStatus(MembershipStatus.ACTIVE);
        membership.setJoinedAt(Instant.parse("2026-11-01T00:00:00Z"));
        memberships.save(membership);
        var created = service.create(teacher.getId(), classroom.getId(), new CreatePractice("Sum", null, null, null,
                Set.of(PracticeLanguage.JAVA), null, null, null, PracticeStatus.PUBLISHED,
                List.of(new TestcaseInput("1 2", "3", true, null), new TestcaseInput("5 5", "10", false, null)), null, null));
        practiceId = created.id();
    }

    @AfterEach
    void cleanUp() {
        // committed data must not leak into the other (rolled-back) test classes sharing this schema
        jdbc.update("DELETE FROM tbl_notification WHERE recipient_id IN (?, ?)",teacher.getId(),student.getId());
        jdbc.update("DELETE FROM tbl_audit_log WHERE actor_id IN (?, ?)", teacher.getId(), student.getId());
        jdbc.update("DELETE FROM tbl_practice_completion WHERE practice_id = ?", practiceId);
        // This schema is test-owned; completed evaluations cannot be deleted through normal DML.
        jdbc.execute("TRUNCATE tbl_practice_evaluation");
        jdbc.update("DELETE FROM tbl_practice_submission WHERE practice_id = ?", practiceId);
        jdbc.update("DELETE FROM tbl_practice_testcase WHERE practice_id = ?", practiceId);
        jdbc.update("DELETE FROM tbl_classroom_practice WHERE id = ?", practiceId);
        jdbc.update("DELETE FROM tbl_classroom_membership WHERE classroom_id = ?", classroom.getId());
        jdbc.update("DELETE FROM tbl_classroom WHERE id = ?", classroom.getId());
        jdbc.update("DELETE FROM tbl_account WHERE id IN (?, ?)", teacher.getId(), student.getId());
    }

    @Test
    void evaluationsAreAppendOnlyAndAnOutagePreservesOfficialResult() {
        insideJudge=new CountDownLatch(1);
        var submitted=service.submit(student.getId(),classroom.getId(),practiceId,new CodeRequest(PracticeLanguage.JAVA,"class Main {}"));
        var first=jdbc.queryForMap("SELECT * FROM tbl_practice_evaluation WHERE submission_id=?",submitted.id());
        assertThat(first.get("trigger_type")).isEqualTo("INITIAL");
        service.rejudgeSubmission(teacher.getId(),classroom.getId(),practiceId,submitted.id());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM tbl_practice_evaluation WHERE submission_id=?",Integer.class,submitted.id())).isEqualTo(2);
        assertThat(jdbc.queryForMap("SELECT * FROM tbl_practice_evaluation WHERE id=?",first.get("id"))).isEqualTo(first);
        org.assertj.core.api.Assertions.assertThatThrownBy(()->jdbc.update("UPDATE tbl_practice_evaluation SET runtime_ms=0 WHERE id=?",first.get("id")))
                .isInstanceOf(org.springframework.dao.DataAccessException.class);
        failJudge=true;
        try {
            org.assertj.core.api.Assertions.assertThatThrownBy(()->service.rejudgeSubmission(teacher.getId(),classroom.getId(),practiceId,submitted.id()))
                    .isInstanceOf(com.algolearner.platform.common.exception.JudgeServiceUnavailableException.class);
        } finally { failJudge=false; }
        assertThat(jdbc.queryForObject("SELECT verdict FROM tbl_practice_submission WHERE id=?",String.class,submitted.id())).isEqualTo("ACCEPTED");
        assertThat(jdbc.queryForObject("SELECT status FROM tbl_practice_evaluation WHERE submission_id=? AND sequence_no=3",String.class,submitted.id())).isEqualTo("FAILED");
        assertThat(jdbc.queryForObject("SELECT rejudge_token FROM tbl_practice_submission WHERE id=?",UUID.class,submitted.id())).isNull();
    }

    @Test
    void abandonedReservationRecoversItsPersistedSnapshotBeforeAnyNewRejudge() throws Exception {
        insideJudge=new CountDownLatch(1);
        var submitted=service.submit(student.getId(),classroom.getId(),practiceId,new CodeRequest(PracticeLanguage.JAVA,"class Main {}"));
        crashJudge=true;
        try {
            org.assertj.core.api.Assertions.assertThatThrownBy(()->service.rejudgeSubmission(teacher.getId(),classroom.getId(),practiceId,submitted.id()))
                    .isInstanceOf(AssertionError.class);
        } finally {crashJudge=false;}
        assertThat(jdbc.queryForObject("SELECT rejudge_context FROM tbl_practice_submission WHERE id=?",String.class,submitted.id()))
                .contains("requestedBy","requestedAt","5 5","10");
        var hidden=testcases.findByPracticeIdAndVersionOrderByOrderIndexAsc(practiceId,1).stream().filter(t->!t.isSample()).findFirst().orElseThrow();
        service.updateTestcase(teacher.getId(),classroom.getId(),practiceId,hidden.getId(),new TestcaseInput("changed","999",false,1),false);
        jdbc.update("UPDATE tbl_practice_submission SET rejudge_lease_until=? WHERE id=?",
                java.sql.Timestamp.from(Instant.parse("2026-11-15T03:00:00Z")),submitted.id());
        service.recoverExpiredRejudges(20);
        var recovered=jdbc.queryForMap("SELECT * FROM tbl_practice_evaluation WHERE submission_id=? AND sequence_no=2",submitted.id());
        assertThat(recovered.get("status")).isEqualTo("FAILED");
        assertThat(recovered.get("testcase_version")).isEqualTo(1);
        assertThat(recovered.get("testcase_snapshot").toString()).contains("5 5").doesNotContain("changed","999");
        assertThat(recovered.get("requested_by")).isEqualTo(teacher.getId());
        assertThat(recovered.get("requested_at")).isNotNull();
        assertThat(jdbc.queryForObject("SELECT rejudge_context FROM tbl_practice_submission WHERE id=?",String.class,submitted.id())).isNull();
        assertThat(jdbc.queryForObject("SELECT verdict FROM tbl_practice_submission WHERE id=?",String.class,submitted.id())).isEqualTo("ACCEPTED");
        service.rejudgeSubmission(teacher.getId(),classroom.getId(),practiceId,submitted.id());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM tbl_practice_evaluation WHERE submission_id=?",Integer.class,submitted.id())).isEqualTo(3);
    }

    @Test
    void rejudgeRemovesCompletionOnlyWhenNoOfficialAcceptedSubmissionRemains() {
        insideJudge=new CountDownLatch(1);
        var first=service.submit(student.getId(),classroom.getId(),practiceId,new CodeRequest(PracticeLanguage.JAVA,"class Main {}"));
        desiredVerdict=PracticeVerdict.WRONG_ANSWER;
        service.rejudgeSubmission(teacher.getId(),classroom.getId(),practiceId,first.id());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM tbl_practice_completion WHERE practice_id=?",Integer.class,practiceId)).isZero();
        desiredVerdict=PracticeVerdict.ACCEPTED;
        var second=service.submit(student.getId(),classroom.getId(),practiceId,new CodeRequest(PracticeLanguage.JAVA,"class Main {}"));
        var third=service.submit(student.getId(),classroom.getId(),practiceId,new CodeRequest(PracticeLanguage.JAVA,"class Main {}"));
        desiredVerdict=PracticeVerdict.WRONG_ANSWER;
        service.rejudgeSubmission(teacher.getId(),classroom.getId(),practiceId,second.id());
        assertThat(jdbc.queryForObject("SELECT first_accepted_submission_id FROM tbl_practice_completion WHERE practice_id=?",UUID.class,practiceId)).isEqualTo(third.id());
    }

    @Test
    void concurrentRejudgeIsRejectedWhileTheFirstRunsOutsideTheTransaction() throws Exception {
        insideJudge=new CountDownLatch(1);
        var submitted=service.submit(student.getId(),classroom.getId(),practiceId,new CodeRequest(PracticeLanguage.JAVA,"class Main {}"));
        rejudgeEntered=new CountDownLatch(1);releaseRejudge=new CountDownLatch(1);
        try(var pool=Executors.newSingleThreadExecutor()) {
            var pending=pool.submit(()->service.rejudgeSubmission(teacher.getId(),classroom.getId(),practiceId,submitted.id()));
            try {
                assertThat(rejudgeEntered.await(10,TimeUnit.SECONDS)).isTrue();
                org.assertj.core.api.Assertions.assertThatThrownBy(()->service.rejudgeSubmission(teacher.getId(),classroom.getId(),practiceId,submitted.id()))
                        .isInstanceOfSatisfying(com.algolearner.platform.common.exception.ApiException.class,
                                error->assertThat(error.getHttpStatus()).isEqualTo(org.springframework.http.HttpStatus.CONFLICT));
            } finally { releaseRejudge.countDown(); }
            assertThat(pending.get(20,TimeUnit.SECONDS).verdict()).isEqualTo(PracticeVerdict.ACCEPTED);
        } finally { rejudgeEntered=null;releaseRejudge=null; }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM tbl_practice_evaluation WHERE submission_id=?",Integer.class,submitted.id())).isEqualTo(2);
    }

    @Test
    void flywayMigratedAndEntitiesMatchTheSchema() {
        // reaching this line already means Flyway ran every migration and ddl-auto=validate accepted the entities
        List<String> columns = jdbc.queryForList("SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'tbl_practice_submission'", String.class);
        assertThat(columns).contains("tests_passed", "total_tests");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE success AND version = '202611210001'", Integer.class)).isEqualTo(1);
        // the sandbox ceiling (5 s / 512 MB) is enforced by the schema as well as by the API
        for (String limits : List.of("time_limit_ms = 5001", "memory_limit_mb = 513")) {
            org.junit.jupiter.api.Assertions.assertThrows(org.springframework.dao.DataIntegrityViolationException.class, () ->
                    jdbc.update("UPDATE tbl_classroom_practice SET " + limits + " WHERE id = ?", practiceId));
        }
    }

    @Test
    void parallelAcceptedSubmissionsNeitherHoldConnectionsWhileJudgingNorBreakCompletion() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(PARALLEL);
        try {
            List<Future<?>> calls = new ArrayList<>();
            for (int i = 0; i < PARALLEL; i++) {
                calls.add(pool.submit(() -> service.submit(student.getId(), classroom.getId(), practiceId,
                        new CodeRequest(PracticeLanguage.JAVA, "class Main {}"))));
            }
            for (Future<?> call : calls) call.get(60, TimeUnit.SECONDS); // any DataIntegrityViolation / timeout surfaces here
        } finally {
            pool.shutdownNow();
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM tbl_practice_submission WHERE practice_id = ?", Integer.class, practiceId)).isEqualTo(PARALLEL);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM tbl_practice_completion WHERE student_id = ? AND practice_id = ?", Integer.class,
                student.getId(), practiceId)).isEqualTo(1);
        assertThat(jdbc.queryForList("SELECT tests_passed || '/' || total_tests FROM tbl_practice_submission WHERE practice_id = ?", String.class, practiceId))
                .containsOnly("2/2");
        // the completion points at one of this practice's stored submissions
        assertThat(jdbc.queryForObject("SELECT first_accepted_submission_id FROM tbl_practice_completion WHERE practice_id = ?", UUID.class, practiceId))
                .isIn(jdbc.queryForList("SELECT id FROM tbl_practice_submission WHERE practice_id = ?", UUID.class, practiceId));
    }

    @Test
    void parallelTestcaseEditsVersionExactlyOnce() throws Exception {
        insideJudge = new CountDownLatch(1);
        service.submit(student.getId(), classroom.getId(), practiceId, new CodeRequest(PracticeLanguage.JAVA, "class Main {}"));

        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            var barrier = new CountDownLatch(1);
            List<Future<?>> calls = new ArrayList<>();
            for (int i = 0; i < 2; i++) {
                int n = i;
                calls.add(pool.submit(() -> {
                    barrier.await();
                    return service.addTestcase(teacher.getId(), classroom.getId(), practiceId, new TestcaseInput("in" + n, "out" + n, false, null), false);
                }));
            }
            barrier.countDown();
            for (Future<?> call : calls) call.get(30, TimeUnit.SECONDS);
        } finally {
            pool.shutdownNow();
        }
        // v1 had a submission, so the first edit snapshots v2 (2 copied + 1 new); the second edit lands in v2 as well,
        // instead of both racing to create their own v2 copy.
        assertThat(practices.findById(practiceId).orElseThrow().getTestcaseVersion()).isEqualTo(2);
        assertThat(testcases.findByPracticeIdAndVersionOrderByOrderIndexAsc(practiceId, 1)).hasSize(2);
        assertThat(testcases.findByPracticeIdAndVersionOrderByOrderIndexAsc(practiceId, 2)).hasSize(4);
    }

    private AccountEntity account(String name, AccountRole role) {
        var a = new AccountEntity();
        a.setId(UUID.randomUUID());
        a.setUsername(name + UUID.randomUUID().toString().substring(0, 8));
        a.setEmail(name + UUID.randomUUID() + "@example.test");
        a.setRole(role);
        a.setStatus(AccountStatus.ACTIVE);
        return accounts.save(a);
    }
}
