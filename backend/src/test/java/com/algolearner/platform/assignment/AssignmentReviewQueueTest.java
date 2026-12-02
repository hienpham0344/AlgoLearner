package com.algolearner.platform.assignment;

import com.algolearner.platform.auth.AccountEntity;
import com.algolearner.platform.auth.AccountRepository;
import com.algolearner.platform.auth.AccountRole;
import com.algolearner.platform.auth.AccountStatus;
import com.algolearner.platform.classroom.ClassroomMembershipRepository;
import com.algolearner.platform.classroom.ClassroomRepository;
import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ApiExceptionHandler;
import com.algolearner.platform.lesson.LessonLinkedItemRepository;
import com.algolearner.platform.notification.NotificationService;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.web.PageableHandlerMethodArgumentResolver;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AssignmentReviewQueueTest {
    private final AccountRepository accounts = mock(AccountRepository.class);
    private final NamedParameterJdbcTemplate namedJdbc = mock(NamedParameterJdbcTemplate.class);
    private AssignmentService service;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        service = new AssignmentService(
                mock(AssignmentRepository.class),
                mock(AssignmentQuestionRepository.class),
                mock(AssignmentQuestionOptionRepository.class),
                mock(AssignmentAttemptRepository.class),
                mock(AssignmentAnswerRepository.class),
                mock(AssignmentRejudgeLogRepository.class),
                mock(ClassroomRepository.class),
                mock(ClassroomMembershipRepository.class),
                accounts,
                mock(NotificationService.class),
                mock(LessonLinkedItemRepository.class),
                Clock.fixed(Instant.parse("2026-12-01T10:00:00Z"), ZoneOffset.UTC));
        service.setNamedJdbc(namedJdbc);

        var mapper = JsonMapper.builder()
                .addModule(new JavaTimeModule())
                .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
                .build();
        mvc = MockMvcBuilders.standaloneSetup(new TeacherReviewQueueController(service))
                .setCustomArgumentResolvers(new PageableHandlerMethodArgumentResolver())
                .setControllerAdvice(new ApiExceptionHandler())
                .setMessageConverters(new MappingJackson2HttpMessageConverter(mapper))
                .build();
    }

    @Test
    void teacherReviewQueueEnforcesUngradedPredicateOwnershipFiltersAndPagination() {
        var teacher = account(AccountRole.TEACHER, AccountStatus.ACTIVE);
        UUID classroomId = UUID.randomUUID();
        UUID attemptId = UUID.randomUUID();
        UUID assignmentId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        Instant submittedAt = Instant.parse("2026-12-01T08:15:30Z");
        var item = new AssignmentDtos.ReviewQueueItemView(
                attemptId, classroomId, "Algorithms 101", assignmentId, "Graph Essay",
                studentId, "Nguyen Van A", "student_a", 2, submittedAt, true, 3);

        when(accounts.findById(teacher.getId())).thenReturn(Optional.of(teacher));
        when(namedJdbc.queryForObject(anyString(), any(MapSqlParameterSource.class), eq(Long.class))).thenReturn(25L);
        when(namedJdbc.query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class))).thenReturn(List.of(item));

        var result = service.teacherReviewQueue(teacher.getId(), classroomId, "  Graph_50%\\test  ", PageRequest.of(1, 10));

        assertThat(result.getData().getItems()).containsExactly(item);
        assertThat(result.getData().getPagination().getPage()).isEqualTo(1);
        assertThat(result.getData().getPagination().getSize()).isEqualTo(10);
        assertThat(result.getData().getPagination().getTotalElements()).isEqualTo(25L);
        assertThat(result.getData().getPagination().getTotalPages()).isEqualTo(3);

        var countSqlCaptor = ArgumentCaptor.forClass(String.class);
        var countParamsCaptor = ArgumentCaptor.forClass(MapSqlParameterSource.class);
        verify(namedJdbc).queryForObject(countSqlCaptor.capture(), countParamsCaptor.capture(), eq(Long.class));

        var selectSqlCaptor = ArgumentCaptor.forClass(String.class);
        var selectParamsCaptor = ArgumentCaptor.forClass(MapSqlParameterSource.class);
        verify(namedJdbc).query(selectSqlCaptor.capture(), selectParamsCaptor.capture(), any(RowMapper.class));

        for (String sql : List.of(countSqlCaptor.getValue(), selectSqlCaptor.getValue())) {
            assertThat(sql)
                    .contains("c.owner_id = :actorId")
                    .contains("c.status = 'ACTIVE'")
                    .contains("t.submitted_at IS NOT NULL")
                    .contains("t.status = 'SUBMITTED'")
                    .contains("NOT EXISTS (")
                    .contains("FROM tbl_assignment_evaluation e")
                    .contains("e.id = t.current_evaluation_id AND e.complete")
                    .contains("AND c.id = :classroomId")
                    .contains("ILIKE :search ESCAPE '\\'");
        }
        assertThat(selectSqlCaptor.getValue())
                .contains("q.question_type = 'ESSAY'")
                .contains("ans.score IS NULL")
                .contains("ORDER BY t.submitted_at DESC, t.id ASC LIMIT :limit OFFSET :offset");

        var params = selectParamsCaptor.getValue();
        assertThat(params.getValue("actorId")).isEqualTo(teacher.getId());
        assertThat(params.getValue("classroomId")).isEqualTo(classroomId);
        assertThat(params.getValue("search")).isEqualTo("%Graph\\_50\\%\\\\test%");
        assertThat(params.getValue("limit")).isEqualTo(10);
        assertThat(params.getValue("offset")).isEqualTo(10L);
    }

    @Test
    void outOfRangePageReturnsEmptyItemsWithoutIssuingRowQuery() {
        var teacher = account(AccountRole.TEACHER, AccountStatus.ACTIVE);
        when(accounts.findById(teacher.getId())).thenReturn(Optional.of(teacher));
        when(namedJdbc.queryForObject(anyString(), any(MapSqlParameterSource.class), eq(Long.class))).thenReturn(5L);

        var result = service.teacherReviewQueue(teacher.getId(), null, null, PageRequest.of(2, 20));

        assertThat(result.getData().getItems()).isEmpty();
        assertThat(result.getData().getPagination().getTotalElements()).isEqualTo(5L);
        assertThat(result.getData().getPagination().getTotalPages()).isEqualTo(1);
        verify(namedJdbc, never()).query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class));
    }

    @Test
    void studentAdminSuspendedTeacherAndUnknownAccountAreRejected() {
        var student = account(AccountRole.STUDENT, AccountStatus.ACTIVE);
        var admin = account(AccountRole.ADMIN, AccountStatus.ACTIVE);
        var suspendedTeacher = account(AccountRole.TEACHER, AccountStatus.SUSPENDED);
        UUID unknownId = UUID.randomUUID();
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(accounts.findById(admin.getId())).thenReturn(Optional.of(admin));
        when(accounts.findById(suspendedTeacher.getId())).thenReturn(Optional.of(suspendedTeacher));
        when(accounts.findById(unknownId)).thenReturn(Optional.empty());

        for (var blocked : List.of(student, admin, suspendedTeacher)) {
            assertThatThrownBy(() -> service.teacherReviewQueue(blocked.getId(), null, null, PageRequest.of(0, 20)))
                    .isInstanceOf(ApiException.class)
                    .extracting(ex -> ((ApiException) ex).getHttpStatus().value()).isEqualTo(403);
        }
        assertThatThrownBy(() -> service.teacherReviewQueue(unknownId, null, null, PageRequest.of(0, 20)))
                .isInstanceOf(ApiException.class)
                .extracting(ex -> ((ApiException) ex).getHttpStatus().value()).isEqualTo(401);
        verifyNoInteractions(namedJdbc);
    }

    @Test
    void reviewQueueEndpointSerializesExactJsonContractAndForbidsStudents() throws Exception {
        var teacher = account(AccountRole.TEACHER, AccountStatus.ACTIVE);
        var student = account(AccountRole.STUDENT, AccountStatus.ACTIVE);
        UUID attemptId = UUID.randomUUID();
        UUID classroomId = UUID.randomUUID();
        UUID assignmentId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        Instant submittedAt = Instant.parse("2026-12-01T08:30:00Z");
        var item = new AssignmentDtos.ReviewQueueItemView(
                attemptId, classroomId, "Algorithms", assignmentId, "Essay 1",
                studentId, "Tran Thi B", "student_b", 1, submittedAt, true, 2);

        when(accounts.findById(teacher.getId())).thenReturn(Optional.of(teacher));
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(namedJdbc.queryForObject(anyString(), any(MapSqlParameterSource.class), eq(Long.class))).thenReturn(1L);
        when(namedJdbc.query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class))).thenReturn(List.of(item));

        var teacherAuth = new UsernamePasswordAuthenticationToken(teacher.getId().toString(), null, List.of());
        mvc.perform(get("/api/v1/assignments/review-queue")
                        .param("classroomId", classroomId.toString())
                        .param("q", "Essay")
                        .principal(teacherAuth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.pagination.page").value(0))
                .andExpect(jsonPath("$.data.pagination.size").value(20))
                .andExpect(jsonPath("$.data.pagination.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].attemptId").value(attemptId.toString()))
                .andExpect(jsonPath("$.data.items[0].classroomId").value(classroomId.toString()))
                .andExpect(jsonPath("$.data.items[0].classroomName").value("Algorithms"))
                .andExpect(jsonPath("$.data.items[0].assignmentId").value(assignmentId.toString()))
                .andExpect(jsonPath("$.data.items[0].assignmentTitle").value("Essay 1"))
                .andExpect(jsonPath("$.data.items[0].studentId").value(studentId.toString()))
                .andExpect(jsonPath("$.data.items[0].studentName").value("Tran Thi B"))
                .andExpect(jsonPath("$.data.items[0].studentUsername").value("student_b"))
                .andExpect(jsonPath("$.data.items[0].attemptNumber").value(1))
                .andExpect(jsonPath("$.data.items[0].submittedAt").value("2026-12-01T08:30:00Z"))
                .andExpect(jsonPath("$.data.items[0].isLate").value(true))
                .andExpect(jsonPath("$.data.items[0].pendingEssayCount").value(2));

        var studentAuth = new UsernamePasswordAuthenticationToken(student.getId().toString(), null, List.of());
        mvc.perform(get("/api/v1/assignments/review-queue").principal(studentAuth))
                .andExpect(status().isForbidden());
    }

    private static AccountEntity account(AccountRole role, AccountStatus status) {
        var account = new AccountEntity();
        account.setId(UUID.randomUUID());
        account.setRole(role);
        account.setStatus(status);
        return account;
    }
}
