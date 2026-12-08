package com.algolearner.platform.lesson;

import com.algolearner.platform.auth.*;
import com.algolearner.platform.classroom.*;
import com.algolearner.platform.common.exception.AppException;
import com.algolearner.platform.support.PostgresIntegrationTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import java.util.*;
import static org.assertj.core.api.Assertions.*;

@SpringBootTest(properties = {"logging.level.root=WARN", "app.security.jwt-secret=lesson-aggregate-test-secret-at-least-32-bytes", "app.mail.from=sender@example.test"})
@ActiveProfiles({"internal-auth", "test"})
@EnabledIfEnvironmentVariable(named = "TEST_DB_URL", matches = "jdbc:postgresql:.*")
class LessonAggregateIntegrationTest extends PostgresIntegrationTest {
    static final Set<UUID> AVAILABLE = java.util.concurrent.ConcurrentHashMap.newKeySet();
    static final Map<UUID,LessonProgressSource> PROGRESS = new java.util.concurrent.ConcurrentHashMap<>();
    @org.springframework.boot.test.context.TestConfiguration
    static class Sources {
        @org.springframework.context.annotation.Bean
        @org.springframework.core.annotation.Order(org.springframework.core.Ordered.HIGHEST_PRECEDENCE)
        LessonProgressProvider aggregateQuizSource() {
            return new LessonProgressProvider() {
                public LinkedItemType itemType() { return LinkedItemType.QUIZ; }
                public boolean existsInClassroom(UUID item, UUID classroom) { return AVAILABLE.contains(item); }
                public LessonProgressSource progress(UUID item, UUID classroom, UUID student) { return PROGRESS.get(item); }
            };
        }
    }
    @Autowired LessonService lessons;
    @Autowired ClassroomService classrooms;
    @Autowired AccountRepository accounts;
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;

    @Test void aggregateSavesContentLinksAndRuleTogetherAndRejectsStaleVersion() {
        var f = fixture();
        UUID item = UUID.randomUUID(); AVAILABLE.add(item);
        var rule = rule(item);
        var saved = lessons.updateAggregate(f.actor(), f.classroom(), f.lesson().id(), request(f.lesson().version(), "New title", item, rule));
        assertThat(saved.title()).isEqualTo("New title");
        assertThat(saved.linkedItems()).extracting(LessonDtos.LinkedItemView::itemId).containsExactly(item);
        assertThat(lessons.completionRule(f.actor(), f.classroom(), saved.id()).rule()).isEqualTo(rule);
        assertThat(saved.version()).isGreaterThan(f.lesson().version());
        assertThatThrownBy(() -> lessons.updateAggregate(f.actor(), f.classroom(), saved.id(), request(f.lesson().version(), "Stale", item, rule)))
                .isInstanceOf(AppException.class).hasMessageContaining("changed");
        assertThat(lessons.get(f.actor(),f.classroom(),saved.id()).title()).isEqualTo("New title");
    }

    @Test void invalidRuleRollsBackContentAndLinkChanges() {
        var f=fixture(); UUID item=UUID.randomUUID(); AVAILABLE.add(item);
        assertThatThrownBy(() -> lessons.updateAggregate(f.actor(),f.classroom(),f.lesson().id(),request(f.lesson().version(),"Must rollback",item,rule(UUID.randomUUID()))))
                .isInstanceOf(AppException.class);
        var reloaded=lessons.get(f.actor(),f.classroom(),f.lesson().id());
        assertThat(reloaded.title()).isEqualTo("Original");
        assertThat(reloaded.linkedItems()).isEmpty();
        assertThat(reloaded.version()).isEqualTo(f.lesson().version());
        assertThat(jdbc.queryForObject("select count(*) from tbl_lesson_rule_history where lesson_id=?",Long.class,reloaded.id())).isZero();
    }

    @Test void legacyLinkMutationInvalidatesAggregateVersionAndCanReplaceReferencedLinkAtomically() {
        var f=fixture(); UUID oldItem=UUID.randomUUID(),newItem=UUID.randomUUID();AVAILABLE.addAll(List.of(oldItem,newItem));
        lessons.linkItem(f.actor(),f.classroom(),f.lesson().id(),new LessonDtos.LinkItemRequest(LinkedItemType.QUIZ,oldItem));
        var linked=lessons.get(f.actor(),f.classroom(),f.lesson().id());
        assertThat(linked.version()).isGreaterThan(f.lesson().version());
        assertThatThrownBy(() -> lessons.updateAggregate(f.actor(),f.classroom(),linked.id(),request(f.lesson().version(),"Stale",newItem,rule(newItem)))).isInstanceOf(AppException.class);
        lessons.configureCompletionRule(f.actor(),f.classroom(),linked.id(),rule(oldItem));
        var current=lessons.get(f.actor(),f.classroom(),linked.id());
        var saved=lessons.updateAggregate(f.actor(),f.classroom(),linked.id(),request(current.version(),"Replaced",newItem,rule(newItem)));
        assertThat(saved.linkedItems()).extracting(LessonDtos.LinkedItemView::itemId).containsExactly(newItem);
        assertThat(lessons.completionRule(f.actor(),f.classroom(),saved.id()).rule()).isEqualTo(rule(newItem));
    }

    @Test void anotherTeacherAndArchivedLessonCannotUseAggregateMutation() {
        var f=fixture();UUID item=UUID.randomUUID();AVAILABLE.add(item);
        assertThatThrownBy(() -> lessons.updateAggregate(account().getId(),f.classroom(),f.lesson().id(),request(f.lesson().version(),"Unauthorized",item,rule(item)))).isInstanceOf(AppException.class);
        lessons.archive(f.actor(),f.classroom(),f.lesson().id());
        var archived=lessons.get(f.actor(),f.classroom(),f.lesson().id());
        assertThatThrownBy(() -> lessons.updateAggregate(f.actor(),f.classroom(),archived.id(),request(archived.version(),"Archived",item,rule(item)))).isInstanceOf(AppException.class);
    }

    @Test void concurrentAggregateWritersCannotOverwriteEachOther() throws Exception {
        var f=fixture();UUID item=UUID.randomUUID();AVAILABLE.add(item);
        var start=new java.util.concurrent.CountDownLatch(1);
        try(var pool=java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var work=(java.util.concurrent.Callable<Boolean>)()->{
                start.await(5,java.util.concurrent.TimeUnit.SECONDS);
                try { lessons.updateAggregate(f.actor(),f.classroom(),f.lesson().id(),request(f.lesson().version(),"Concurrent",item,rule(item)));return true; }
                catch(AppException conflict) { assertThat(conflict.getErrorCode()).isEqualTo("LESSON_VERSION_CONFLICT");return false; }
            };
            var first=pool.submit(work);var second=pool.submit(work);start.countDown();
            assertThat(List.of(first.get(20,java.util.concurrent.TimeUnit.SECONDS),second.get(20,java.util.concurrent.TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(true,false);
        }
    }

    @Test void manualAggregateAllowsClearingContentAndRejectsDuplicateLinks() {
        var f=fixture();UUID item=UUID.randomUUID();AVAILABLE.add(item);
        var link=new LessonDtos.LinkItemRequest(LinkedItemType.QUIZ,item);
        var manual=new LessonDtos.UpdateLessonRequest("Manual",null,null,null,CompletionMode.MANUAL);
        assertThatThrownBy(()->lessons.updateAggregate(f.actor(),f.classroom(),f.lesson().id(),
                new LessonDtos.UpdateAggregateLessonRequest(f.lesson().version(),manual,List.of(link,link),null))).isInstanceOf(AppException.class);
        var saved=lessons.updateAggregate(f.actor(),f.classroom(),f.lesson().id(),
                new LessonDtos.UpdateAggregateLessonRequest(f.lesson().version(),manual,List.of(),null));
        assertThat(saved.content()).isNull();assertThat(saved.codeExample()).isNull();
        assertThat(saved.completionMode()).isEqualTo(CompletionMode.MANUAL);
        assertThat(saved.linkedItems()).isEmpty();
    }

    @Test void reEnablingAnUnchangedHistoricRuleRecomputesProgressOnce() {
        var f=fixture();var student=account(AccountRole.STUDENT);
        classrooms.directAdd(f.actor(),f.classroom(),new ClassroomDtos.DirectAdd(student.getUsername()));
        UUID item=UUID.randomUUID();AVAILABLE.add(item);
        PROGRESS.put(item,new LessonProgressSource(true,true,null,UUID.randomUUID(),"before"));
        var automatic=lessons.updateAggregate(f.actor(),f.classroom(),f.lesson().id(),request(f.lesson().version(),"Auto",item,rule(item)));
        assertThat(completed(automatic.id(),student.getId())).isTrue();
        var manual=lessons.updateAggregate(f.actor(),f.classroom(),automatic.id(),new LessonDtos.UpdateAggregateLessonRequest(automatic.version(),
                new LessonDtos.UpdateLessonRequest("Manual",null,null,null,CompletionMode.MANUAL),
                List.of(new LessonDtos.LinkItemRequest(LinkedItemType.QUIZ,item)),null));
        PROGRESS.put(item,new LessonProgressSource(false,true,null,UUID.randomUUID(),"after"));
        lessons.recomputeForItem(f.classroom(),LinkedItemType.QUIZ,item,student.getId());
        assertThat(completed(manual.id(),student.getId())).isTrue();
        lessons.updateAggregate(f.actor(),f.classroom(),manual.id(),request(manual.version(),"Auto again",item,rule(item)));
        assertThat(completed(manual.id(),student.getId())).isFalse();
        assertThat(jdbc.queryForObject("select count(*) from tbl_lesson_completion_history where lesson_id=? and student_id=?",Integer.class,manual.id(),student.getId())).isEqualTo(2);
    }

    private boolean completed(UUID lesson,UUID student) { return jdbc.queryForObject("select is_completed from tbl_lesson_completion where lesson_id=? and student_id=?",Boolean.class,lesson,student); }

    private LessonDtos.UpdateAggregateLessonRequest request(long version,String title,UUID item,LessonCompletionRule rule) {
        return new LessonDtos.UpdateAggregateLessonRequest(version,new LessonDtos.UpdateLessonRequest(title,"Content",null,null,CompletionMode.AUTO_ITEMS),List.of(new LessonDtos.LinkItemRequest(LinkedItemType.QUIZ,item)),rule);
    }
    private LessonCompletionRule rule(UUID item) { return new LessonCompletionRule(LessonCompletionRule.Operator.ALL,List.of(new LessonCompletionRule.Condition(LinkedItemType.QUIZ,item,LessonCompletionRule.Requirement.SUBMITTED,null))); }
    private record Fixture(UUID actor,UUID classroom,LessonDtos.LessonDetailView lesson) { }
    private Fixture fixture() { var actor=account();var classroom=classrooms.create(actor.getId(),new ClassroomDtos.Create("Aggregate",null,JoinMode.AUTO_JOIN,null,null));return new Fixture(actor.getId(),classroom.id(),lessons.create(actor.getId(),classroom.id(),new LessonDtos.CreateLessonRequest("Original",null,null,null,CompletionMode.MANUAL))); }
    private AccountEntity account() { return account(AccountRole.TEACHER); }
    private AccountEntity account(AccountRole role) { var a=new AccountEntity();a.setId(UUID.randomUUID());a.setUsername("agg"+a.getId().toString().replace("-",""));a.setEmail(a.getUsername()+"@example.test");a.setRole(role);a.setStatus(AccountStatus.ACTIVE);a.setPasswordHash("test-only-unused-hash");return accounts.saveAndFlush(a); }
}
