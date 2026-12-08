package com.algolearner.platform.judge;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;
import com.algolearner.platform.auth.*;
import com.algolearner.platform.classroom.*;
import com.algolearner.platform.common.exception.AppException;
import java.sql.DriverManager;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

@EnabledIfEnvironmentVariable(named="TEST_DB_URL",matches="jdbc:postgresql:.*_test.*")
class JudgeLessonAccessIntegrationTest {
    @Test void neitherPracticeStackCanExecuteThroughAnArchivedLesson() throws Exception {
        String schema="judge_lesson_"+UUID.randomUUID().toString().replace("-","");
        try(var connection=DriverManager.getConnection(System.getenv("TEST_DB_URL"),System.getenv("TEST_DB_USERNAME"),System.getenv("TEST_DB_PASSWORD"))) {
            var jdbc=new JdbcTemplate(new SingleConnectionDataSource(connection,true));
            jdbc.execute("CREATE SCHEMA "+schema);connection.setSchema(schema);
            try {
                jdbc.execute("CREATE TABLE tbl_classroom_practice(id UUID,classroom_id UUID,status TEXT,lesson_id UUID)");
                jdbc.execute("CREATE TABLE tbl_class_practice(id UUID,classroom_id UUID,status TEXT)");
                jdbc.execute("CREATE TABLE tbl_lesson(id UUID,status TEXT)");
                jdbc.execute("CREATE TABLE tbl_lesson_linked_item(item_type TEXT,item_id UUID,lesson_id UUID)");
                var owner=account(AccountRole.TEACHER);var student=account(AccountRole.STUDENT);
                var classroom=new ClassroomEntity();classroom.setId(UUID.randomUUID());classroom.setOwner(owner);classroom.setStatus(ClassroomStatus.ACTIVE);
                var classrooms=mock(ClassroomRepository.class);var memberships=mock(ClassroomMembershipRepository.class);
                when(classrooms.findById(classroom.getId())).thenReturn(Optional.of(classroom));
                var member=new ClassroomMembershipEntity();member.setStatus(MembershipStatus.ACTIVE);
                when(memberships.findByClassroomIdAndStudentId(classroom.getId(),student.getId())).thenReturn(Optional.of(member));
                var access=new JudgeAccessPolicy(classrooms,memberships,jdbc);
                for(boolean legacy:new boolean[]{true,false}) {
                    UUID practice=UUID.randomUUID(),lesson=UUID.randomUUID();
                    jdbc.update("INSERT INTO tbl_lesson VALUES(?,'ARCHIVED')",lesson);
                    if(legacy)jdbc.update("INSERT INTO tbl_classroom_practice VALUES(?,?,'PUBLISHED',?)",practice,classroom.getId(),lesson);
                    else {
                        jdbc.update("INSERT INTO tbl_class_practice VALUES(?,?,'PUBLISHED')",practice,classroom.getId());
                        jdbc.update("INSERT INTO tbl_lesson_linked_item VALUES('PRACTICE',?,?)",practice,lesson);
                    }
                    var problem=new JudgeProblemEntity();problem.setContextType(JudgeTypes.JudgeContextType.CLASS_PRACTICE);
                    problem.setContextId(practice);problem.setClassroomId(classroom.getId());problem.setActive(true);
                    assertThatThrownBy(()->access.requireExecute(student,problem)).isInstanceOfSatisfying(AppException.class,
                            error->org.assertj.core.api.Assertions.assertThat(error.getErrorCode()).isEqualTo("PROBLEM_INACTIVE"));
                    access.requireManageRead(owner,problem);
                    jdbc.update("UPDATE tbl_lesson SET status='PUBLISHED' WHERE id=?",lesson);
                    access.requireExecute(student,problem);
                }
            } finally {connection.setSchema("public");jdbc.execute("DROP SCHEMA "+schema+" CASCADE");}
        }
    }
    private AccountEntity account(AccountRole role) {
        var account=new AccountEntity();account.setId(UUID.randomUUID());account.setRole(role);account.setStatus(AccountStatus.ACTIVE);return account;
    }
}
