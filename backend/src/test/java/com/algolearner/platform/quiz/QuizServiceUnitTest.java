package com.algolearner.platform.quiz;

import com.algolearner.platform.audit.AuditService;
import com.algolearner.platform.auth.AccountEntity;
import com.algolearner.platform.auth.AccountRepository;
import com.algolearner.platform.auth.AccountRole;
import com.algolearner.platform.auth.AccountStatus;
import com.algolearner.platform.classroom.ClassroomEntity;
import com.algolearner.platform.classroom.ClassroomMembershipRepository;
import com.algolearner.platform.classroom.ClassroomService;
import com.algolearner.platform.classroom.ClassroomStatus;
import com.algolearner.platform.common.exception.AppException;
import com.algolearner.platform.lesson.LessonService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class QuizServiceUnitTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final ClassroomService classrooms = mock(ClassroomService.class);
    private final ClassroomMembershipRepository memberships = mock(ClassroomMembershipRepository.class);
    private final AccountRepository accounts = mock(AccountRepository.class);
    private final LessonService lessons = mock(LessonService.class);
    private final ObjectMapper mapper = new ObjectMapper();
    private final Clock clock = Clock.fixed(Instant.parse("2026-11-25T10:00:00Z"), ZoneOffset.UTC);
    private final AuditService audit = mock(AuditService.class);
    private final ApplicationEventPublisher events = mock(ApplicationEventPublisher.class);
    private final QuizService service = new QuizService(jdbc, classrooms, memberships, accounts, lessons, mapper, clock, audit,
            mock(com.algolearner.platform.notification.NotificationPublisher.class), events);

    @Test
    void attemptViewExposesStudentId() {
        var attemptId = UUID.randomUUID();
        var quizId = UUID.randomUUID();
        var studentId = UUID.randomUUID();
        var view = new QuizDtos.AttemptView(
                attemptId, quizId, studentId, "IN_PROGRESS",
                clock.instant(), null, null, null, false,
                List.of(), List.of(), clock.instant(), false);
        assertThat(view.studentId()).isEqualTo(studentId);
    }

    @Test
    @SuppressWarnings("unchecked")
    void ownerCanDeleteUnusedDraftQuiz() throws Exception {
        var owner = teacher();
        var classroom = classroom(owner);
        var quizId = UUID.randomUUID();

        when(accounts.findById(owner.getId())).thenReturn(Optional.of(owner));
        when(classrooms.lockReadable(classroom.getId())).thenReturn(classroom);
        when(jdbc.query(contains("from tbl_quiz where id=?"), any(RowMapper.class), eq(quizId), eq(classroom.getId())))
                .thenAnswer(inv -> {
                    RowMapper<Object> rm = inv.getArgument(1);
                    ResultSet rs = quizResultSet(quizId, classroom.getId(), "DRAFT");
                    return List.of(rm.mapRow(rs, 0));
                });
        when(jdbc.queryForObject(contains("count(*) from tbl_quiz_attempt"), eq(Integer.class), eq(quizId)))
                .thenReturn(0);

        service.delete(owner.getId(), classroom.getId(), quizId);

        verify(jdbc).update(contains("delete from tbl_lesson_linked_item"), eq(quizId));
        verify(jdbc).update(contains("delete from tbl_quiz where id=?"), eq(quizId), eq(classroom.getId()));
    }

    @Test
    @SuppressWarnings("unchecked")
    void deletingPublishedQuizThrowsConflict() throws Exception {
        var owner = teacher();
        var classroom = classroom(owner);
        var quizId = UUID.randomUUID();

        when(accounts.findById(owner.getId())).thenReturn(Optional.of(owner));
        when(classrooms.lockReadable(classroom.getId())).thenReturn(classroom);
        when(jdbc.query(contains("from tbl_quiz where id=?"), any(RowMapper.class), eq(quizId), eq(classroom.getId())))
                .thenAnswer(inv -> {
                    RowMapper<Object> rm = inv.getArgument(1);
                    ResultSet rs = quizResultSet(quizId, classroom.getId(), "PUBLISHED");
                    return List.of(rm.mapRow(rs, 0));
                });

        assertThatThrownBy(() -> service.delete(owner.getId(), classroom.getId(), quizId))
                .isInstanceOf(AppException.class)
                .extracting(e -> ((AppException) e).getErrorCode())
                .isEqualTo("QUIZ_NOT_DRAFT");
        verify(jdbc, never()).update(contains("delete from tbl_quiz"), any(), any());
    }

    @Test
    @SuppressWarnings("unchecked")
    void ownerCanReopenClosedQuiz() throws Exception {
        var owner = teacher();
        var classroom = classroom(owner);
        var quizId = UUID.randomUUID();
        when(accounts.findById(owner.getId())).thenReturn(Optional.of(owner));
        when(classrooms.lockReadable(classroom.getId())).thenReturn(classroom);
        when(jdbc.query(contains("from tbl_quiz where id=?"), any(RowMapper.class), eq(quizId), eq(classroom.getId())))
                .thenAnswer(inv -> {
                    RowMapper<Object> rm = inv.getArgument(1);
                    boolean locked = inv.<String>getArgument(0).endsWith(" for update");
                    return List.of(rm.mapRow(quizResultSet(quizId, classroom.getId(), locked ? "CLOSED" : "PUBLISHED"), 0));
                });

        assertThat(service.publish(owner.getId(), classroom.getId(), quizId).status()).isEqualTo("PUBLISHED");
        verify(jdbc).update(eq("update tbl_quiz set status='PUBLISHED',updated_at=? where id=?"),
                eq(Timestamp.from(clock.instant())), eq(quizId));
        verify(jdbc, never()).update(contains("tbl_quiz_attempt"), any(), any());
    }

    @Test
    void cannotReopenQuizInArchivedClassroom() {
        var owner = teacher();
        var classroom = classroom(owner);
        classroom.setStatus(ClassroomStatus.ARCHIVED);
        when(accounts.findById(owner.getId())).thenReturn(Optional.of(owner));
        when(classrooms.lockReadable(classroom.getId())).thenReturn(classroom);

        assertThatThrownBy(() -> service.publish(owner.getId(), classroom.getId(), UUID.randomUUID()))
                .isInstanceOf(AppException.class);
        verifyNoInteractions(jdbc);
    }

    @Test
    @SuppressWarnings("unchecked")
    void resultSynchronouslyAutoFinalizesExpiredInProgressAttemptBeforeReturningScore() throws Exception {
        var owner = teacher();
        var classroom = classroom(owner);
        var studentId = UUID.randomUUID();
        var quizId = UUID.randomUUID();
        var attemptId = UUID.randomUUID();
        var qId = UUID.randomUUID();
        var optRight = UUID.randomUUID();
        var optWrong = UUID.randomUUID();

        var student = new AccountEntity();
        student.setId(studentId);
        student.setRole(AccountRole.STUDENT);
        student.setStatus(AccountStatus.ACTIVE);
        when(accounts.findById(studentId)).thenReturn(Optional.of(student));
        when(classrooms.lockReadable(classroom.getId())).thenReturn(classroom);
        var activeMember = new com.algolearner.platform.classroom.ClassroomMembershipEntity();
        activeMember.setStatus(com.algolearner.platform.classroom.MembershipStatus.ACTIVE);
        when(memberships.findByClassroomIdAndStudentId(classroom.getId(), studentId))
                .thenReturn(Optional.of(activeMember));

        // LinkedLessonAccess checks linked published lessons (4 params: type, item, type, item)
        when(jdbc.queryForObject(contains("tbl_lesson_linked_item"), eq(Boolean.class), any(), any(), any(), any()))
                .thenReturn(true);

        var snapshot = new QuizDtos.Snapshot(
                List.of(new QuizDtos.Question(qId, "2+2?", QuizDtos.QuestionType.SINGLE_CHOICE,
                        QuizDtos.Scoring.ALL_OR_NOTHING, BigDecimal.TEN,
                        List.of(new QuizDtos.Option(optRight, "4", true), new QuizDtos.Option(optWrong, "5", false)))),
                true, QuizDtos.ReleasePolicy.IMMEDIATE, QuizDtos.TimeoutMode.AUTO_SUBMIT);
        String snapshotJson = mapper.writeValueAsString(snapshot);
        String answersJson = mapper.writeValueAsString(List.of(optRight));

        when(jdbc.query(contains("from tbl_quiz where id=?"), any(RowMapper.class), eq(quizId), eq(classroom.getId())))
                .thenAnswer(inv -> {
                    RowMapper<Object> rm = inv.getArgument(1);
                    ResultSet rs = quizResultSet(quizId, classroom.getId(), "PUBLISHED");
                    when(rs.getString("release_policy")).thenReturn("IMMEDIATE");
                    when(rs.getString("timeout_mode")).thenReturn("AUTO_SUBMIT");
                    return List.of(rm.mapRow(rs, 0));
                });

        when(jdbc.query(contains("select id from tbl_quiz_attempt where quiz_id=? and student_id=? and status='IN_PROGRESS'"),
                any(RowMapper.class), eq(quizId), eq(studentId), any(Timestamp.class)))
                .thenReturn(List.of(attemptId));

        when(jdbc.query(contains("from tbl_quiz_attempt where id=? and quiz_id=?"), any(RowMapper.class), eq(attemptId), eq(quizId)))
                .thenAnswer(inv -> {
                    RowMapper<Object> rm = inv.getArgument(1);
                    ResultSet rs = mock(ResultSet.class);
                    when(rs.getObject("id", UUID.class)).thenReturn(attemptId);
                    when(rs.getObject("student_id", UUID.class)).thenReturn(studentId);
                    when(rs.getString("status")).thenReturn("IN_PROGRESS");
                    when(rs.getTimestamp("started_at")).thenReturn(Timestamp.from(clock.instant().minusSeconds(120)));
                    when(rs.getTimestamp("cutoff_at")).thenReturn(Timestamp.from(clock.instant().minusSeconds(5)));
                    when(rs.getTimestamp("submitted_at")).thenReturn(null);
                    when(rs.getBigDecimal("score")).thenReturn(null);
                    when(rs.getBoolean("grade_published")).thenReturn(false);
                    when(rs.getString("snapshot_json")).thenReturn(snapshotJson);
                    return List.of(rm.mapRow(rs, 0));
                });

        when(jdbc.query(contains("from tbl_quiz_answer where attempt_id=?"), any(RowMapper.class), eq(attemptId)))
                .thenAnswer(inv -> {
                    RowMapper<Object> rm = inv.getArgument(1);
                    ResultSet rs = mock(ResultSet.class);
                    when(rs.getObject(1, UUID.class)).thenReturn(qId);
                    when(rs.getString(2)).thenReturn(answersJson);
                    when(rs.getLong(3)).thenReturn(1L);
                    return List.of(rm.mapRow(rs, 0));
                });

        when(jdbc.update(contains("update tbl_quiz_attempt set status=?"),
                eq("SUBMITTED"), any(), any(BigDecimal.class), eq(true), any(), any(), eq(attemptId)))
                .thenReturn(1);

        when(jdbc.queryForObject(contains("count(*) from tbl_quiz_attempt where quiz_id=? and student_id=? and status=?"),
                eq(Integer.class), eq(quizId), eq(studentId), eq("SUBMITTED")))
                .thenReturn(1);
        when(jdbc.queryForObject(contains("select max(score) from tbl_quiz_attempt"),
                eq(BigDecimal.class), eq(quizId), eq(studentId)))
                .thenReturn(new BigDecimal("100.0000"));
        when(jdbc.query(contains("from tbl_quiz_grade_override"), any(RowMapper.class), eq(quizId), eq(studentId)))
                .thenReturn(List.of());

        QuizDtos.Result res = service.result(studentId, classroom.getId(), quizId, studentId);

        assertThat(res.submitted()).isTrue();
        assertThat(res.completed()).isTrue();
        assertThat(res.finalScore()).isEqualByComparingTo("100");
        verify(jdbc).update(contains("update tbl_quiz_attempt set status=?"),
                eq("SUBMITTED"), any(),
                argThat((BigDecimal s) -> s != null && s.compareTo(BigDecimal.valueOf(100)) == 0),
                eq(true), any(), any(), eq(attemptId));
    }

    private AccountEntity teacher() {
        var a = new AccountEntity();
        a.setId(UUID.randomUUID());
        a.setRole(AccountRole.TEACHER);
        a.setStatus(AccountStatus.ACTIVE);
        return a;
    }

    private ClassroomEntity classroom(AccountEntity owner) {
        var c = new ClassroomEntity();
        c.setId(UUID.randomUUID());
        c.setOwner(owner);
        c.setStatus(ClassroomStatus.ACTIVE);
        return c;
    }

    private ResultSet quizResultSet(UUID quizId, UUID classroomId, String status) throws Exception {
        ResultSet rs = mock(ResultSet.class);
        when(rs.getObject("id", UUID.class)).thenReturn(quizId);
        when(rs.getObject("classroom_id", UUID.class)).thenReturn(classroomId);
        when(rs.getString("title")).thenReturn("Draft Quiz");
        when(rs.getString("status")).thenReturn(status);
        when(rs.getBoolean("graded")).thenReturn(true);
        when(rs.getTimestamp(anyString())).thenReturn(null);
        when(rs.getObject("duration_seconds")).thenReturn(600);
        when(rs.getInt("max_attempts")).thenReturn(2);
        when(rs.getBoolean("allow_late")).thenReturn(false);
        when(rs.getBoolean("shuffle_questions")).thenReturn(false);
        when(rs.getBoolean("shuffle_answers")).thenReturn(false);
        when(rs.getString("release_policy")).thenReturn("MANUAL");
        when(rs.getString("timeout_mode")).thenReturn("AUTO_SUBMIT");
        when(rs.getString("questions_json")).thenReturn("[]");
        when(rs.getBoolean("show_correct_answers")).thenReturn(false);
        when(rs.getBoolean("show_explanations")).thenReturn(false);
        when(rs.getBigDecimal("passing_score")).thenReturn(BigDecimal.valueOf(50));
        return rs;
    }
}
