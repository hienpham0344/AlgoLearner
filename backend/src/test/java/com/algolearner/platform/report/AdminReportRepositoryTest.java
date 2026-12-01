package com.algolearner.platform.report;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AdminReportRepositoryTest {
    private NamedParameterJdbcTemplate jdbc;
    private AdminReportRepository repository;

    @BeforeEach
    void setUp() {
        jdbc = mock(NamedParameterJdbcTemplate.class);
        repository = new AdminReportRepository(jdbc);
    }

    @Test
    @SuppressWarnings("unchecked")
    void allRepositoryQueriesAreStrictlyReadOnlySelectsAndMapRowsCorrectly() throws Exception {
        UUID classroomId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID itemId = UUID.randomUUID();
        Instant dueAt = Instant.parse("2026-12-01T00:00:00Z");

        ResultSet rs = mock(ResultSet.class);
        when(rs.getObject("id", UUID.class)).thenReturn(classroomId);
        when(rs.getObject("student_id", UUID.class)).thenReturn(studentId);
        when(rs.getObject("item_id", UUID.class)).thenReturn(itemId);
        when(rs.getObject("assignment_id", UUID.class)).thenReturn(itemId);
        when(rs.getObject("quiz_id", UUID.class)).thenReturn(itemId);
        when(rs.getObject("practice_id", UUID.class)).thenReturn(itemId);
        when(rs.getString("name")).thenReturn("Algorithms");
        when(rs.getString("class_code")).thenReturn("ALGO1");
        when(rs.getString("teacher_name")).thenReturn("Dr. Ada");
        when(rs.getString("username")).thenReturn("stu1");
        when(rs.getString("full_name")).thenReturn("Student One");
        when(rs.getString("title")).thenReturn("Item Title");
        when(rs.getBoolean("graded")).thenReturn(true);
        when(rs.getString("scoring_policy")).thenReturn("HIGHEST");
        when(rs.getTimestamp("deadline")).thenReturn(Timestamp.from(dueAt));
        when(rs.getTimestamp("closes_at")).thenReturn(Timestamp.from(dueAt));
        when(rs.getBigDecimal("question_points")).thenReturn(BigDecimal.TEN);
        when(rs.getInt("attempt_number")).thenReturn(1);
        when(rs.getBoolean("is_late")).thenReturn(false);
        when(rs.getBigDecimal("earned")).thenReturn(BigDecimal.valueOf(8));
        when(rs.getBigDecimal("snapshot_possible")).thenReturn(BigDecimal.TEN);
        when(rs.getBoolean("explicit_completed")).thenReturn(true);
        when(rs.getLong("submitted_count")).thenReturn(1L);
        when(rs.getLong("late_count")).thenReturn(0L);
        when(rs.getBigDecimal("best_score_100")).thenReturn(BigDecimal.valueOf(85));
        when(rs.getBoolean("completed")).thenReturn(true);
        when(rs.getLong("submission_count")).thenReturn(2L);

        when(jdbc.query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class)))
                .thenAnswer(inv -> {
                    RowMapper<?> mapper = inv.getArgument(2);
                    return List.of(mapper.mapRow(rs, 0));
                });

        assertThat(repository.findClassroom(classroomId)).isPresent();
        assertThat(repository.findActiveStudents(classroomId)).hasSize(1);
        assertThat(repository.findPublishedLessons(classroomId)).hasSize(1);
        assertThat(repository.findLessonCompletions(classroomId)).hasSize(1);
        assertThat(repository.findActiveAssignments(classroomId)).hasSize(1);
        assertThat(repository.findAssignmentAttempts(classroomId)).hasSize(1);
        assertThat(repository.findActiveQuizzes(classroomId)).hasSize(1);
        assertThat(repository.findQuizActivities(classroomId)).hasSize(1);
        assertThat(repository.findPublishedPractices(classroomId)).hasSize(1);
        assertThat(repository.findPracticeActivities(classroomId)).hasSize(1);

        ArgumentCaptor<String> sqlCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<MapSqlParameterSource> paramsCaptor = ArgumentCaptor.forClass(MapSqlParameterSource.class);
        verify(jdbc, times(10)).query(sqlCaptor.capture(), paramsCaptor.capture(), any(RowMapper.class));

        for (String sql : sqlCaptor.getAllValues()) {
            String upper = sql.trim().toUpperCase();
            assertThat(upper).startsWith("SELECT ");
            assertThat(upper).doesNotContain("INSERT ", "UPDATE ", "DELETE ", "ALTER ", "DROP ");
            assertThat(sql).contains(":classroomId");
        }
        for (MapSqlParameterSource params : paramsCaptor.getAllValues()) {
            assertThat(params.getValue("classroomId")).isEqualTo(classroomId);
        }

        Transactional tx = AdminReportRepository.class.getAnnotation(Transactional.class);
        assertThat(tx).isNotNull();
        assertThat(tx.readOnly()).isTrue();
    }
}
