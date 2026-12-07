package com.algolearner.platform.report;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.algolearner.platform.auth.AccountEntity;
import com.algolearner.platform.auth.AccountRepository;
import com.algolearner.platform.auth.AccountRole;
import com.algolearner.platform.auth.AccountStatus;
import com.algolearner.platform.auth.AuthSessionService;
import com.algolearner.platform.support.PostgresIntegrationTest;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.ServletOutputStream;
import jakarta.servlet.http.HttpServletResponse;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.apache.commons.csv.CSVFormat;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.util.LinkedMultiValueMap;

@AutoConfigureMockMvc
@SpringBootTest(properties = {"logging.level.root=WARN", "debug=false",
        "app.security.jwt-secret=reports-test-only-secret-at-least-32-bytes"})
@ActiveProfiles({"internal-auth", "test"})
@EnabledIfEnvironmentVariable(named = "TEST_DB_URL", matches = "jdbc:postgresql:.*")
class SystemReportIntegrationTest extends PostgresIntegrationTest {
    private static final String ROUTE = "/api/v1/admin/reports/";
    private static final String SECRET = "fixture-secret-never-export";
    @TempDir static Path temp;
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired AccountRepository accounts;
    @Autowired AuthSessionService sessions;
    @Autowired JwtDecoder decoder;
    @Autowired JwtEncoder encoder;
    @Autowired ObjectMapper json;
    @Autowired SystemReportService reports;
    @MockitoSpyBean NamedParameterJdbcTemplate namedJdbc;
    @Value("${app.security.internal-issuer}") String issuer;

    @DynamicPropertySource
    static void exportDirectory(DynamicPropertyRegistry registry) {
        registry.add("app.system-report.temp-directory", () -> temp.toString());
    }

    @Test
    void checksJwtRolesActiveAccountAndSessionAndRejectsInvalidParameters() throws Exception {
        var admin = account(AccountRole.ADMIN);
        String token = token(admin);
        for (String suffix : List.of("USERS", "USERS/export?format=csv")) {
            mvc.perform(get(ROUTE + suffix)).andExpect(status().isUnauthorized());
            for (var role : List.of(AccountRole.TEACHER, AccountRole.STUDENT)) {
                mvc.perform(request(suffix, token(account(role)))).andExpect(status().isForbidden());
            }
        }
        mvc.perform(request("USERS", token)).andExpect(status().isOk());
        var now = Instant.now();
        var jwt = decoder.decode(token);
        String expired = encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(),
                JwtClaimsSet.builder().issuer(issuer).subject(admin.getId().toString()).audience(List.of("algolearner"))
                        .claim("sid", jwt.getClaimAsString("sid")).issuedAt(now.minusSeconds(3600))
                        .expiresAt(now.minusSeconds(120)).build())).getTokenValue();
        mvc.perform(request("USERS", expired)).andExpect(status().isUnauthorized());
        for (String suffix : List.of("AUDIT", "AUDIT/export?format=csv", "USERS/export?format=pdf",
                "USERS/export", "USERS?sort=passwordHash,asc", "USERS?status=ACTIVE", "USERS?page=-1", "USERS?sort=createdAt,desc&sort=passwordHash,asc")) {
            mvc.perform(request(suffix, token)).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.errorCode").value("VALIDATION_FAILED"));
        }

        // Even an elapsed suspension must not trigger account maintenance or an audit write on these routes.
        jdbc.update("UPDATE tbl_account SET status='SUSPENDED', suspension_ends_at=now()-interval '1 day' WHERE id=?",
                admin.getId());
        var before = snapshot();
        mvc.perform(request("USERS", token)).andExpect(status().isUnauthorized());
        mvc.perform(request("USERS/export?format=csv", token)).andExpect(status().isUnauthorized());
        assertThat(snapshot()).isEqualTo(before);
        jdbc.update("UPDATE tbl_account SET status='ACTIVE' WHERE id=?", admin.getId());
        sessions.logoutCurrent(admin.getId(), UUID.fromString(jwt.getClaimAsString("sid")));
        mvc.perform(request("USERS", token)).andExpect(status().isUnauthorized());
    }

    @Test
    void exportsEveryMatchingRowInPreviewOrderAndAppendsOnlyDeliveryAudits() throws Exception {
        var admin = account(AccountRole.ADMIN);
        String token = token(admin);
        jdbc.update("""
                INSERT INTO tbl_account(id,username,email,role,status,password_hash,full_name,created_at)
                SELECT gen_random_uuid(),'sysrpt_'||g,'sysrpt_'||g||'@example.test','STUDENT','ACTIVE',?,
                       CASE g WHEN 1 THEN '=formula' ELSE 'Học viên '||g END,
                       CASE WHEN g = 126 THEN TIMESTAMPTZ '2020-03-02 17:00:00Z'
                            ELSE TIMESTAMPTZ '2020-03-01 17:00:00Z' END
                FROM generate_series(1,126) g
                """, SECRET);
        jdbc.update("""
                INSERT INTO tbl_account_violation(id,target_account_id,confirmed_by,request_id,reason,confirmed_at)
                SELECT gen_random_uuid(),id,?,gen_random_uuid(),'fixture',now()
                FROM tbl_account WHERE username='sysrpt_1'
                """, admin.getId());
        jdbc.update("UPDATE tbl_account SET login_locked_until=now()+interval '1 day' WHERE username='sysrpt_1'");
        jdbc.update("""
                INSERT INTO tbl_audit_log(actor_id,actor_role,target_type,target_id,action)
                VALUES (?, 'ADMIN', 'ACCOUNT', 'fixture', 'SYSTEM_REPORT_TEST_BASELINE')
                """, admin.getId());
        var before = snapshot();
        var originalAudit = auditRows();
        String filters = "role=STUDENT&from=2020-03-02&to=2020-03-03&sort=createdAt,desc";
        var expected = new ArrayList<JsonNode>();
        clearInvocations(namedJdbc);
        var first = preview("USERS?" + filters + "&page=0&size=100", token);
        var second = preview("USERS?" + filters + "&page=1&size=100", token);
        verify(namedJdbc, times(2)).query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class));
        verify(namedJdbc, times(2)).queryForObject(anyString(), any(MapSqlParameterSource.class), eq(Long.class));
        first.path("items").forEach(expected::add);
        second.path("items").forEach(expected::add);
        assertThat(expected).hasSize(125);
        assertThat(first.path("summary").path("matchingRows").asLong()).isEqualTo(125);
        assertThat(first.path("pagination").path("totalPages").asInt()).isEqualTo(2);
        assertThat(first.path("metadata").path("from").asText()).isEqualTo("2020-03-01T17:00:00Z");
        assertThat(first.toString()).doesNotContain(SECRET, "passwordHash", "otp", "token", "suspensionReason");
        assertThat(second.toString()).doesNotContain(SECRET, "passwordHash", "otp", "token", "suspensionReason");
        assertThat(expected.stream().filter(row -> row.path("username").asText().equals("sysrpt_1")).findFirst())
                .hasValueSatisfying(row -> {
                    assertThat(row.path("activeViolationCount").asLong()).isEqualTo(1);
                    assertThat(row.path("status").asText()).isEqualTo("TEMPORARILY_LOCKED");
                });
        var columns = new ArrayList<String>();
        first.path("metadata").path("columns").forEach(column -> columns.add(column.asText()));
        assertThat(columns).containsExactly("role", "username", "fullName", "email", "status",
                "activeViolationCount", "createdAt");
        assertThat(snapshot()).isEqualTo(before);

        clearInvocations(namedJdbc);
        byte[] csv = download("USERS/export?format=csv&" + filters, token);
        verify(namedJdbc, times(1)).query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class));
        verify(namedJdbc, times(0)).queryForObject(anyString(), any(MapSqlParameterSource.class), eq(Long.class));
        String text = new String(csv, StandardCharsets.UTF_8);
        assertThat(text).startsWith("\uFEFF").doesNotContain(SECRET);
        try (var parser = CSVFormat.RFC4180.builder().setHeader().setSkipHeaderRecord(true).get()
                .parse(new StringReader(text.substring(1)))) {
            assertThat(parser.getHeaderNames()).containsExactlyElementsOf(columns);
            var records = parser.getRecords();
            assertThat(records).hasSameSizeAs(expected);
            for (int n = 0; n < records.size(); n++) {
                for (var key : columns) {
                    String value = expected.get(n).path(key).asText();
                    assertThat(records.get(n).get(key)).isEqualTo(value.equals("=formula") ? "'" + value : value);
                }
            }
        }
        byte[] xlsx = mvc.perform(request("USERS/export?format=xlsx&" + filters, token)
                        .header("User-Agent", "System report export test")
                        .with(req -> { req.setRemoteAddr("192.0.2.10"); return req; }))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        try (var workbook = WorkbookFactory.create(new ByteArrayInputStream(xlsx))) {
            var sheet = workbook.getSheetAt(0);
            var formatter = new DataFormatter();
            assertThat(sheet.getLastRowNum()).isEqualTo(expected.size());
            for (int col = 0; col < columns.size(); col++) {
                var key = columns.get(col);
                assertThat(sheet.getRow(0).getCell(col).getStringCellValue()).isEqualTo(key);
                for (int n = 0; n < expected.size(); n++) {
                    var cell = sheet.getRow(n + 1).getCell(col);
                    assertThat(formatter.formatCellValue(cell)).isEqualToIgnoringCase(expected.get(n).path(key).asText());
                    if ("fullName".equals(key)) assertThat(cell.getCellType().name()).isEqualTo("STRING");
                }
            }
        }
        assertThat(snapshot()).isEqualTo(before);
        mvc.perform(head(ROUTE + "USERS/export?format=csv&" + filters).header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andExpect(content().bytes(new byte[0]));
        var currentAudit = auditRows();
        assertThat(currentAudit).hasSize(originalAudit.size() + 2);
        assertThat(currentAudit.subList(0, originalAudit.size())).containsExactlyElementsOf(originalAudit);
        assertThat(auditEvents(admin.getId())).isEqualTo(2);
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM tbl_audit_log WHERE actor_id=? AND action='SYSTEM_REPORT_EXPORTED'
                    AND client_ip='192.0.2.10' AND user_agent='System report export test'
                """, Long.class, admin.getId())).isEqualTo(1L);
        assertNoTemporaryFiles();
    }

    @Test
    void projectsClassroomsContentAndJudgeBucketsWithSharedScopes() throws Exception {
        var admin = account(AccountRole.ADMIN);
        String token = token(admin);
        UUID classroomId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO tbl_classroom(id,owner_id,name,status,class_code,join_mode,created_at)
                VALUES (?,?,'System report class','ARCHIVED','RPT532','AUTO_JOIN','2020-02-01T17:00:00Z')
                """, classroomId, admin.getId());
        UUID courseId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO tbl_public_course(id,author_id,title,updated_at)
                VALUES (?,?,'System report course','2020-02-01T17:00:00Z')
                """, courseId, admin.getId());
        UUID problemId = UUID.randomUUID(), revisionId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO tbl_public_problem(id,author_id,status,review_status,updated_at)
                VALUES (?,?,'DRAFT','DRAFT','2020-02-01T17:00:00Z')
                """, problemId, admin.getId());
        jdbc.update("INSERT INTO tbl_problem_revision(id,problem_id,title,payload) VALUES (?,?,?,?)",
                revisionId, problemId, "System report problem", "{}");
        jdbc.update("UPDATE tbl_public_problem SET current_revision_id=? WHERE id=?", revisionId, problemId);
        UUID scopedSubmission = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO tbl_submission(id,owner_id,scope,resource_id,revision_id,language,source,testcase_snapshot,created_at)
                VALUES (?,?,'PUBLIC_PROBLEM',?,?,'JAVA',?,'{}','2020-02-01T17:00:00Z')
                """, scopedSubmission, admin.getId(), problemId, revisionId, SECRET);
        UUID practice = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO tbl_classroom_practice(id,classroom_id,title,problem_type,allowed_languages,status)
                VALUES (?,?,'Practice','STANDARD_IO','JAVA','PUBLISHED')
                """, practice, classroomId);
        jdbc.update("""
                INSERT INTO tbl_practice_submission(id,practice_id,student_id,testcase_version,code,language,verdict,
                    tests_passed,total_tests,submitted_at)
                VALUES (gen_random_uuid(),?,?,1,'code','JAVA','ACCEPTED',1,1,'2020-02-01T18:00:00Z')
                """, practice, admin.getId());
        UUID judgeProblem = UUID.randomUUID(), judgeVersion = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO tbl_judge_problem(id,owner_id,context_type,context_id,title,format)
                VALUES (?,?,'PUBLIC_PROBLEM',?,'Problem','STANDARD_IO')
                """, judgeProblem, admin.getId(), problemId);
        jdbc.update("""
                INSERT INTO tbl_judge_test_case_version(id,problem_id,version_no,created_by)
                VALUES (?,?,1,?)
                """, judgeVersion, judgeProblem, admin.getId());
        for (UUID id : List.of(scopedSubmission, UUID.randomUUID())) {
            jdbc.update("""
                    INSERT INTO tbl_judge_submission(id,problem_id,submitter_id,test_case_version_id,language,source_code,created_at)
                    VALUES (?,?,?,?,'JAVA','code','2020-02-01T19:00:00Z')
                    """, id, judgeProblem, admin.getId(), judgeVersion);
        }
        UUID assignment = UUID.randomUUID(), quiz = UUID.randomUUID();
        jdbc.update("INSERT INTO tbl_assignment(id,classroom_id,title) VALUES (?,?,'Assignment')",
                assignment, classroomId);
        jdbc.update("""
                INSERT INTO tbl_assignment_attempt(id,assignment_id,student_id,attempt_number,status,started_at,submitted_at)
                VALUES (gen_random_uuid(),?,?,1,'SUBMITTED','2020-02-01T17:00:00Z','2020-02-01T18:00:00Z')
                """, assignment, admin.getId());
        jdbc.update("""
                INSERT INTO tbl_quiz(id,classroom_id,title,status,graded,max_attempts,questions_json)
                VALUES (?,?,'Quiz','PUBLISHED',true,1,'[]'::jsonb)
                """, quiz, classroomId);
        jdbc.update("""
                INSERT INTO tbl_quiz_attempt(id,quiz_id,student_id,status,started_at,submitted_at,score,late,
                    grade_published,snapshot_json)
                VALUES (gen_random_uuid(),?,?,'SUBMITTED','2020-02-01T17:00:00Z','2020-02-01T18:00:00Z',
                    0,false,true,'{"questions":[]}'::jsonb)
                """, quiz, admin.getId());
        String dates = "&from=2020-02-02&to=2020-02-03";
        assertThat(preview("CLASSROOMS?status=ARCHIVED" + dates, token).at("/items/0/classCode").asText())
                .isEqualTo("RPT532");
        assertThat(preview("CLASSROOMS?status=ACTIVE" + dates, token).path("items").isEmpty()).isTrue();
        assertThat(preview("CONTENT?contentType=COURSE" + dates, token).at("/items/0/activityMetric").asText())
                .isEqualTo("0 lessons · 0 quizzes");
        assertThat(preview("CONTENT?contentType=PROBLEM" + dates, token).at("/items/0/activityMetric").asText())
                .isEqualTo("1 submissions");
        var judge = preview("JUDGE?interval=day&period=02/02" + dates, token);
        assertThat(judge.at("/items/0/officialSubmissionCount").asLong()).isEqualTo(5);
        assertThat(judge.at("/summary/matchingRows").asLong()).isEqualTo(1);
        assertThat(judge.at("/items/0/classroomCreatedCount").asLong()).isEqualTo(1);
        assertThat(judge.at("/items/0/startsAt").asText()).isEqualTo("2020-02-01T17:00:00Z");
        assertThat(preview("JUDGE?interval=day&period=03/02" + dates, token).path("items").isEmpty()).isTrue();
        mvc.perform(request("JUDGE?interval=day" + dates, token).param("period", "Dec 20"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("VALIDATION_FAILED"));
        var month = preview("JUDGE?interval=month&period=Sept 20&from=2020-09-01&to=2020-10-01", token);
        assertThat(month.at("/items/0/period").asText()).isEqualTo("Sept 20");
        assertThat(month.at("/items/0/officialSubmissionCount").asLong()).isZero();
        assertThat(new String(download("JUDGE/export?format=csv&interval=day" + dates, token),
                StandardCharsets.UTF_8)).doesNotContain(SECRET).contains("02/02", ",5,0,1");
        assertThat(new String(download("CLASSROOMS/export?format=csv&status=ACTIVE" + dates, token),
                StandardCharsets.UTF_8).lines().toList()).hasSize(1);
    }

    @Test
    void rejectsOversizeExportBeforeSendingAttachmentHeaders() throws Exception {
        var admin = account(AccountRole.ADMIN);
        var token = token(admin);
        jdbc.update("""
                INSERT INTO tbl_account(id,username,email,role,status,password_hash,created_at)
                SELECT gen_random_uuid(),'syslimit_'||g,'syslimit_'||g||'@example.test','STUDENT',
                       'ACTIVE',?,'2019-01-01T17:00:00Z'
                FROM generate_series(1,10001) g
                """, SECRET);
        mvc.perform(request("USERS/export?format=csv&from=2019-01-02&to=2019-01-03", token))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(header().doesNotExist("Content-Disposition"))
                .andExpect(jsonPath("$.errorCode").value("SYSTEM_REPORT_EXPORT_LIMIT_EXCEEDED"));
        assertThat(auditEvents(admin.getId())).isZero();
        assertNoTemporaryFiles();
    }

    @Test
    void failuresCreatingWritingAndFlushingDoNotLeaveFilesOrAudit() throws Exception {
        var admin = account(AccountRole.ADMIN);
        var token = token(admin);
        var original = temp.resolveSibling(temp.getFileName() + "-original");
        Files.move(temp, original);
        try {
            mvc.perform(request("USERS/export?format=csv&role=ADMIN", token)).andExpect(status().isInternalServerError())
                    .andExpect(header().doesNotExist("Content-Disposition"))
                    .andExpect(jsonPath("$.errorCode").value("INTERNAL_SERVER_ERROR"));
            assertThat(Files.exists(temp)).isFalse();
        } finally {
            Files.move(original, temp);
        }
        var request = new MockHttpServletRequest("GET", ROUTE + "USERS/export");
        var principal = new JwtAuthenticationToken(decoder.decode(token),
                List.of(new SimpleGrantedAuthority("ROLE_ADMIN")));
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(principal);
        SecurityContextHolder.setContext(context);
        try {
            var controller = new SystemReportController(reports);
            var brokenBody = mock(HttpServletResponse.class);
            var stream = mock(ServletOutputStream.class);
            when(brokenBody.getOutputStream()).thenReturn(stream);
            doThrow(new IOException("body failed")).when(stream).write(any(byte[].class),
                    org.mockito.ArgumentMatchers.anyInt(), org.mockito.ArgumentMatchers.anyInt());
            assertThatThrownBy(() -> controller.export(principal, "USERS", exportParameters("csv"), request, brokenBody))
                    .isInstanceOf(IOException.class).hasMessage("body failed");
            assertNoTemporaryFiles();

            var brokenFlush = mock(HttpServletResponse.class);
            when(brokenFlush.getOutputStream()).thenReturn(new MockHttpServletResponse().getOutputStream());
            doThrow(new IOException("flush failed")).when(brokenFlush).flushBuffer();
            assertThatThrownBy(() -> controller.export(principal, "USERS", exportParameters("xlsx"), request, brokenFlush))
                    .isInstanceOf(IOException.class).hasMessage("flush failed");
        } finally {
            SecurityContextHolder.clearContext();
        }
        assertThat(auditEvents(admin.getId())).isZero();
        assertNoTemporaryFiles();
    }

    @Test
    void preservesFlushedSystemReportWhenAuditFails(@org.junit.jupiter.api.io.TempDir Path directory) throws Exception {
        var file = Files.writeString(directory.resolve("report.csv"), "report");
        var download = new SystemReportService.Download(file, SystemReportService.Format.CSV,
                UUID.randomUUID(), SystemReportQuery.Type.USERS, 1, Files.size(file));
        var service = mock(SystemReportService.class);
        var response = new MockHttpServletResponse();
        var request = new MockHttpServletRequest("GET", ROUTE + "USERS/export");
        request.setRemoteAddr("192.0.2.10");
        request.addHeader("User-Agent", "System report export test");
        var context = new com.algolearner.platform.audit.AuditService.RequestContext(
                "192.0.2.10", "System report export test");
        when(service.export(null, "USERS", Map.of("format", "csv", "role", "ADMIN"))).thenReturn(download);
        org.mockito.Mockito.doAnswer(invocation -> {
            assertThat(response.isCommitted()).isTrue();
            throw new IllegalStateException("audit unavailable");
        }).when(service).recordDelivered(download, context);

        new SystemReportController(service).export(null, "USERS", exportParameters("csv"), request, response);

        verify(service).recordDelivered(download, context);
        assertThat(response.getContentAsString()).isEqualTo("report");
        assertThat(file).doesNotExist();
    }

    @Test
    void documentsSystemReportParametersAndDownloadMediaTypes() throws Exception {
        var document = json.readTree(mvc.perform(get("/v3/api-docs")).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        var preview = document.path("paths").path(ROUTE + "{reportType}").path("get");
        var export = document.path("paths").path(ROUTE + "{reportType}/export").path("get");
        assertThat(preview.path("parameters").findValuesAsText("name")).contains(
                "reportType", "from", "to", "sort", "role", "status", "contentType", "period", "interval", "page", "size");
        assertThat(export.path("parameters").findValuesAsText("name")).contains("reportType", "format", "period")
                .doesNotContain("page", "size");
        for (String code : List.of("400", "401", "403", "500")) {
            assertThat(preview.path("responses").has(code)).isTrue();
            assertThat(export.path("responses").has(code)).isTrue();
        }
        assertThat(export.path("responses").has("422")).isTrue();
        var media = export.at("/responses/200/content");
        assertThat(media.path("text/csv").at("/schema/format").asText()).isEqualTo("binary");
        assertThat(media.path("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
                .at("/schema/format").asText()).isEqualTo("binary");
    }

    private AccountEntity account(AccountRole role) {
        var account = new AccountEntity();
        account.setId(UUID.randomUUID());
        account.setUsername("sysr_" + account.getId().toString().replace("-", ""));
        account.setEmail(account.getUsername() + "@example.test");
        account.setPasswordHash(SECRET);
        account.setRole(role);
        account.setStatus(AccountStatus.ACTIVE);
        return accounts.saveAndFlush(account);
    }

    private String token(AccountEntity account) {
        return sessions.issue(account, false).token();
    }

    private List<String> auditRows() {
        return jdbc.queryForList("SELECT row_to_json(t)::text FROM tbl_audit_log t ORDER BY id", String.class);
    }

    private long auditEvents(UUID actor) {
        return jdbc.queryForObject("SELECT count(*) FROM tbl_audit_log WHERE actor_id=? AND action='SYSTEM_REPORT_EXPORTED'",
                Long.class, actor);
    }

    private Map<String, List<String>> snapshot() {
        var result = new LinkedHashMap<String, List<String>>();
        for (String table : List.of("tbl_account", "tbl_auth_session", "tbl_account_violation", "tbl_classroom",
                "tbl_public_course", "tbl_public_problem", "tbl_submission", "tbl_account_audit_log",
                "tbl_gradebook", "tbl_gradebook_student_result", "tbl_course_enrollment")) {
            result.put(table, jdbc.queryForList("SELECT row_to_json(t)::text FROM " + table + " t ORDER BY id", String.class));
        }
        result.put("tbl_audit_log", jdbc.queryForList("""
                SELECT row_to_json(t)::text FROM tbl_audit_log t WHERE action <> 'SYSTEM_REPORT_EXPORTED' ORDER BY id
                """, String.class));
        return result;
    }

    private void assertNoTemporaryFiles() throws IOException {
        try (var paths = Files.list(temp)) {
            assertThat(paths.toList()).isEmpty();
        }
    }

    private JsonNode preview(String path, String token) throws Exception {
        return json.readTree(mvc.perform(request(path, token)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray()).path("data");
    }

    private byte[] download(String path, String token) throws Exception {
        return mvc.perform(request(path, token)).andExpect(status().isOk())
                .andExpect(header().exists("Content-Disposition")).andReturn().getResponse().getContentAsByteArray();
    }

    private static LinkedMultiValueMap<String, String> exportParameters(String format) {
        return new LinkedMultiValueMap<>(Map.of("format", List.of(format), "role", List.of("ADMIN")));
    }

    private static MockHttpServletRequestBuilder request(String path, String token) {
        return get(ROUTE + path).header("Authorization", "Bearer " + token);
    }
}
