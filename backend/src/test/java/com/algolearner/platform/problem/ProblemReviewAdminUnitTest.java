package com.algolearner.platform.problem;

import com.algolearner.platform.audit.AuditService;
import com.algolearner.platform.common.dto.PageResponse;
import com.algolearner.platform.judge.JudgeGateway;
import com.algolearner.platform.notification.NotificationCommand;
import com.algolearner.platform.notification.NotificationPublisher;
import com.algolearner.platform.notification.NotificationTargetType;
import com.algolearner.platform.notification.NotificationType;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableHandlerMethodArgumentResolver;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ProblemReviewAdminUnitTest {
    private static final Instant NOW = Instant.parse("2026-12-01T14:00:00Z");
    private final ObjectMapper mapper = new ObjectMapper()
            .registerModule(new JavaTimeModule())
            .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, true);

    @Test
    void problemReviewControllerSupportsDefaultPendingReviewAndScopeAllWithEnrichedSummaryAndReports() throws Exception {
        ProblemService problems = mock(ProblemService.class);
        ProblemCatalogService catalog = mock(ProblemCatalogService.class);
        var mvc = MockMvcBuilders.standaloneSetup(new ProblemReviewController(problems, catalog))
                .setCustomArgumentResolvers(new PageableHandlerMethodArgumentResolver())
                .setMessageConverters(new MappingJackson2HttpMessageConverter(mapper))
                .build();

        UUID adminId = UUID.randomUUID();
        UUID problemId = UUID.randomUUID();
        var auth = new UsernamePasswordAuthenticationToken(
                adminId.toString(), "", List.of(new SimpleGrantedAuthority("ROLE_ADMIN")));

        var pendingSummary = new ProblemService.AdminSummary(
                problemId, "Two Sum", "PENDING_REVIEW", "DRAFT", "PENDING_REVIEW", null,
                ProblemDtos.Difficulty.EASY, List.of("arrays", "hash-map"),
                List.of(JudgeGateway.Language.JAVA, JudgeGateway.Language.PYTHON),
                "teacher_lan", 0L, NOW.minusSeconds(300), NOW);
        when(problems.adminProblems(
                eq(adminId),
                eq(ProblemDtos.AdminProblemScope.PENDING_REVIEW),
                isNull(),
                isNull(),
                isNull(),
                any(Pageable.class)))
                .thenReturn(PageResponse.fromPage(new PageImpl<>(List.of(pendingSummary), PageRequest.of(0, 20), 1)));

        mvc.perform(get("/api/v1/admin/problems").principal(auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].id").value(problemId.toString()))
                .andExpect(jsonPath("$.data.items[0].title").value("Two Sum"))
                .andExpect(jsonPath("$.data.items[0].status").value("PENDING_REVIEW"))
                .andExpect(jsonPath("$.data.items[0].publicationStatus").value("DRAFT"))
                .andExpect(jsonPath("$.data.items[0].reviewStatus").value("PENDING_REVIEW"))
                .andExpect(jsonPath("$.data.items[0].difficulty").value("EASY"))
                .andExpect(jsonPath("$.data.items[0].tags[0]").value("arrays"))
                .andExpect(jsonPath("$.data.items[0].languages[0]").value("JAVA"))
                .andExpect(jsonPath("$.data.items[0].authorUsername").value("teacher_lan"))
                .andExpect(jsonPath("$.data.items[0].submissionCount").value(0))
                .andExpect(jsonPath("$.data.items[0].updatedAt").value(NOW.toString()))
                .andExpect(jsonPath("$.data.pagination.isFirst").value(true))
                .andExpect(jsonPath("$.data.pagination.isLast").value(true));

        var publishedSummary = new ProblemService.AdminSummary(
                problemId, "Shortest Path", "APPROVED", "PUBLISHED", "APPROVED", null,
                ProblemDtos.Difficulty.HARD, List.of("graph"),
                List.of(JudgeGateway.Language.PYTHON),
                "teacher_minh", 42L, NOW.minusSeconds(600), NOW);
        when(problems.adminProblems(
                eq(adminId),
                eq(ProblemDtos.AdminProblemScope.ALL),
                eq(ProblemDtos.PublicationStatus.PUBLISHED),
                eq(ProblemDtos.ReviewStatus.APPROVED),
                eq("graph"),
                any(Pageable.class)))
                .thenReturn(PageResponse.fromPage(new PageImpl<>(List.of(publishedSummary), PageRequest.of(0, 20), 1)));

        mvc.perform(get("/api/v1/admin/problems")
                        .principal(auth)
                        .param("scope", "ALL")
                        .param("status", "PUBLISHED")
                        .param("reviewStatus", "APPROVED")
                        .param("q", "graph"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].publicationStatus").value("PUBLISHED"))
                .andExpect(jsonPath("$.data.items[0].submissionCount").value(42));

        UUID reportId = UUID.randomUUID();
        UUID reporterId = UUID.randomUUID();
        var enrichedReport = new ProblemDtos.Report(
                reportId, problemId, "Shortest Path", reporterId, "student_an",
                ProblemDtos.ReportReason.WRONG_TEST_CASE, "Sample 2 expects 5",
                ProblemDtos.ReportStatus.OPEN, true, NOW.minusSeconds(120), NOW);
        when(catalog.reports(eq(adminId), any(Pageable.class)))
                .thenReturn(PageResponse.fromPage(new PageImpl<>(List.of(enrichedReport), PageRequest.of(0, 20), 1)));

        mvc.perform(get("/api/v1/admin/problems/reports").principal(auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].id").value(reportId.toString()))
                .andExpect(jsonPath("$.data.items[0].problemTitle").value("Shortest Path"))
                .andExpect(jsonPath("$.data.items[0].reporterUsername").value("student_an"))
                .andExpect(jsonPath("$.data.items[0].hasImage").value(true))
                .andExpect(jsonPath("$.data.items[0].updatedAt").value(NOW.toString()));
    }

    @Test
    void problemServiceAdminProblemsAppliesScopeFiltersAndMapsEnrichedFields() throws Exception {
        NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
        JudgeGateway judge = mock(JudgeGateway.class);
        AuditService audit = mock(AuditService.class);
        ProblemReviewNotifier notifier = mock(ProblemReviewNotifier.class);
        var service = new ProblemService(jdbc, mapper, judge, audit, Clock.fixed(NOW, ZoneOffset.UTC), notifier);

        UUID adminId = UUID.randomUUID();
        UUID problemId = UUID.randomUUID();
        when(jdbc.queryForList(contains("SELECT role FROM tbl_account"), eq(Map.of("id", adminId))))
                .thenReturn(List.of(Map.of("role", "ADMIN")));
        when(jdbc.queryForObject(contains("SELECT COUNT(*)"), anyMap(), eq(Long.class))).thenReturn(1L);
        when(jdbc.query(contains("FROM tbl_public_problem p"), anyMap(), any(RowMapper.class))).thenAnswer(inv -> {
            @SuppressWarnings("unchecked")
            RowMapper<ProblemService.AdminSummary> rowMapper = inv.getArgument(2);
            ResultSet rs = mock(ResultSet.class);
            Array tagsArray = mock(Array.class);
            when(tagsArray.getArray()).thenReturn(new String[]{"dp", "greedy"});
            Array langsArray = mock(Array.class);
            when(langsArray.getArray()).thenReturn(new String[]{"JAVA", "PYTHON"});
            when(rs.getObject("id", UUID.class)).thenReturn(problemId);
            when(rs.getString("title")).thenReturn("Knapsack");
            when(rs.getString("publication_status")).thenReturn("PUBLISHED");
            when(rs.getString("review_status")).thenReturn("APPROVED");
            when(rs.getString("review_reason")).thenReturn(null);
            when(rs.getString("difficulty")).thenReturn("MEDIUM");
            when(rs.getArray("tags")).thenReturn(tagsArray);
            when(rs.getArray("languages")).thenReturn(langsArray);
            when(rs.getString("author_username")).thenReturn("teacher_hoa");
            when(rs.getLong("submission_count")).thenReturn(19L);
            when(rs.getTimestamp("created_at")).thenReturn(Timestamp.from(NOW.minusSeconds(600)));
            when(rs.getTimestamp("updated_at")).thenReturn(Timestamp.from(NOW));
            return List.of(rowMapper.mapRow(rs, 0));
        });

        var page = service.adminProblems(
                adminId,
                ProblemDtos.AdminProblemScope.ALL,
                ProblemDtos.PublicationStatus.PUBLISHED,
                ProblemDtos.ReviewStatus.APPROVED,
                "dp",
                PageRequest.of(0, 20));

        assertThat(page.getData().getItems()).hasSize(1);
        var item = page.getData().getItems().getFirst();
        assertThat(item.id()).isEqualTo(problemId);
        assertThat(item.status()).isEqualTo("APPROVED");
        assertThat(item.publicationStatus()).isEqualTo("PUBLISHED");
        assertThat(item.reviewStatus()).isEqualTo("APPROVED");
        assertThat(item.difficulty()).isEqualTo(ProblemDtos.Difficulty.MEDIUM);
        assertThat(item.tags()).containsExactly("dp", "greedy");
        assertThat(item.languages()).containsExactly(JudgeGateway.Language.JAVA, JudgeGateway.Language.PYTHON);
        assertThat(item.authorUsername()).isEqualTo("teacher_hoa");
        assertThat(item.submissionCount()).isEqualTo(19L);
        assertThat(item.updatedAt()).isEqualTo(NOW);

        var sqlCaptor = ArgumentCaptor.forClass(String.class);
        verify(jdbc).query(sqlCaptor.capture(), anyMap(), any(RowMapper.class));
        assertThat(sqlCaptor.getValue())
                .doesNotContain("p.review_status='PENDING_REVIEW'")
                .contains("p.status=:status")
                .contains("p.review_status=:reviewStatus")
                .contains("jsonb_array_elements_text(r.tags)");
    }

    @Test
    void problemServiceReviewNotifiesAuthorOnChangesRequestedWithDedicatedTitle() {
        NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
        JudgeGateway judge = mock(JudgeGateway.class);
        AuditService audit = mock(AuditService.class);
        ProblemReviewNotifier notifier = mock(ProblemReviewNotifier.class);
        var service = new ProblemService(jdbc, mapper, judge, audit, Clock.fixed(NOW, ZoneOffset.UTC), notifier);

        UUID adminId = UUID.randomUUID();
        UUID authorId = UUID.randomUUID();
        UUID problemId = UUID.randomUUID();
        when(jdbc.queryForList(contains("SELECT role FROM tbl_account"), eq(Map.of("id", adminId))))
                .thenReturn(List.of(Map.of("role", "ADMIN")));
        when(jdbc.queryForList(contains("FOR UPDATE OF p"), eq(Map.of("id", problemId))))
                .thenReturn(List.of(Map.of(
                        "id", problemId,
                        "author_id", authorId,
                        "status", "DRAFT",
                        "review_status", "PENDING_REVIEW")));

        service.review(adminId, problemId, ProblemDtos.ReviewDecision.CHANGES_REQUESTED, "Clarify constraints", false);

        verify(notifier).notifyAuthor(authorId, problemId, "CHANGES_REQUESTED", "Clarify constraints");

        NotificationPublisher notifications = mock(NotificationPublisher.class);
        UUID revisionId = UUID.randomUUID();
        when(jdbc.queryForMap(contains("SELECT p.current_revision_id"), eq(Map.of("id", problemId))))
                .thenReturn(Map.of("current_revision_id", revisionId, "title", "Grid Path"));

        var realNotifier = new ProblemReviewNotifier(jdbc, notifications);
        realNotifier.notifyAuthor(authorId, problemId, "CHANGES_REQUESTED", "Clarify constraints");

        var type = NotificationType.PUBLIC_PROBLEM_REVIEW;
        verify(notifications).publish(new NotificationCommand(type, NotificationTargetType.PUBLIC_PROBLEM,
                problemId, null, "Bài toán đóng góp cần chỉnh sửa", "\"Grid Path\": Clarify constraints",
                "/teacher/problems/" + problemId, NotificationCommand.key(type, problemId, revisionId, "CHANGES_REQUESTED")),
                authorId);
    }

    @Test
    void problemCatalogServiceReportsJoinsProblemTitleReporterUsernameAndUpdatedAt() throws Exception {
        NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
        ProblemService problems = mock(ProblemService.class);
        AuditService audit = mock(AuditService.class);
        var catalog = new ProblemCatalogService(jdbc, problems, audit);

        UUID adminId = UUID.randomUUID();
        UUID reportId = UUID.randomUUID();
        UUID problemId = UUID.randomUUID();
        UUID reporterId = UUID.randomUUID();
        when(jdbc.query(contains("FROM tbl_problem_report pr"), anyMap(), any(RowMapper.class))).thenAnswer(inv -> {
            @SuppressWarnings("unchecked")
            RowMapper<ProblemDtos.Report> rowMapper = inv.getArgument(2);
            ResultSet rs = mock(ResultSet.class);
            when(rs.getObject("id", UUID.class)).thenReturn(reportId);
            when(rs.getObject("problem_id", UUID.class)).thenReturn(problemId);
            when(rs.getString("problem_title")).thenReturn("Binary Search");
            when(rs.getObject("reporter_id", UUID.class)).thenReturn(reporterId);
            when(rs.getString("reporter_username")).thenReturn("student_minh");
            when(rs.getString("reason")).thenReturn("INCORRECT_DESCRIPTION");
            when(rs.getString("description")).thenReturn("Missing upper bound");
            when(rs.getString("status")).thenReturn("IN_REVIEW");
            when(rs.getBoolean("has_image")).thenReturn(true);
            when(rs.getTimestamp("created_at")).thenReturn(Timestamp.from(NOW.minusSeconds(300)));
            when(rs.getTimestamp("updated_at")).thenReturn(Timestamp.from(NOW));
            return List.of(rowMapper.mapRow(rs, 0));
        });
        when(jdbc.queryForObject(eq("SELECT count(*) FROM tbl_problem_report"), eq(Map.of()), eq(Long.class)))
                .thenReturn(1L);

        var page = catalog.reports(adminId, PageRequest.of(0, 20));
        assertThat(page.getData().getItems()).hasSize(1);
        var report = page.getData().getItems().getFirst();
        assertThat(report.problemTitle()).isEqualTo("Binary Search");
        assertThat(report.reporterUsername()).isEqualTo("student_minh");
        assertThat(report.updatedAt()).isEqualTo(NOW);
        assertThat(report.hasImage()).isTrue();
    }

    @Test
    void problemReportImageEndpointRequiresAdminPreAuthorize() throws Exception {
        var method = ProblemReportImageController.class.getMethod("image", Authentication.class, UUID.class);
        var annotation = method.getAnnotation(PreAuthorize.class);
        assertThat(annotation).isNotNull();
        assertThat(annotation.value()).isEqualTo("hasRole('ADMIN')");
    }
}
