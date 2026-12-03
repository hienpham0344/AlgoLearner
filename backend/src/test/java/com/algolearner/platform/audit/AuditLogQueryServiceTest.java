package com.algolearner.platform.audit;

import com.algolearner.platform.audit.AuditLogDtos.AuditCategory;
import com.algolearner.platform.audit.AuditLogDtos.AuditLogFilter;
import com.algolearner.platform.audit.AuditLogDtos.AuditLogView;
import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ResourceNotFoundException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AuditLogQueryServiceTest {
    private NamedParameterJdbcTemplate jdbc;
    private ObjectMapper objectMapper;
    private AuditLogQueryService service;

    @BeforeEach
    void setUp() {
        jdbc = mock(NamedParameterJdbcTemplate.class);
        objectMapper = new ObjectMapper();
        service = new AuditLogQueryService(jdbc, objectMapper);
    }

    @Test
    void metadataSanitizerRedactsSensitiveKeysRecursively() {
        var sanitizer = new AuditMetadataSanitizer(objectMapper);
        String rawJson = """
                {
                  "schemeRevisionId": "rev-1",
                  "password": "plain-password",
                  "otpCode": "123456",
                  "nested": {
                    "accessToken": "jwt-value",
                    "client_secret": "shh",
                    "userCredentialHash": "hash-xyz",
                    "safeCount": 42
                  },
                  "items": [
                    {"refresh_token": "tok-1", "label": "ok"},
                    "plain-element"
                  ]
                }
                """;

        Map<String, Object> sanitized = sanitizer.parseAndSanitizeMetadata(rawJson);

        assertThat(sanitized.get("schemeRevisionId")).isEqualTo("rev-1");
        assertThat(sanitized.get("password")).isEqualTo("[REDACTED]");
        assertThat(sanitized.get("otpCode")).isEqualTo("[REDACTED]");

        @SuppressWarnings("unchecked")
        Map<String, Object> nested = (Map<String, Object>) sanitized.get("nested");
        assertThat(nested)
                .containsEntry("accessToken", "[REDACTED]")
                .containsEntry("client_secret", "[REDACTED]")
                .containsEntry("userCredentialHash", "[REDACTED]")
                .containsEntry("safeCount", 42);

        @SuppressWarnings("unchecked")
        List<Object> items = (List<Object>) sanitized.get("items");
        @SuppressWarnings("unchecked")
        Map<String, Object> firstItem = (Map<String, Object>) items.get(0);
        assertThat(firstItem)
                .containsEntry("refresh_token", "[REDACTED]")
                .containsEntry("label", "ok");
        assertThat(items.get(1)).isEqualTo("plain-element");
    }

    @Test
    void metadataSanitizerHandlesNullBlankMalformedAndNonObjectJson() {
        var sanitizer = new AuditMetadataSanitizer(objectMapper);

        assertThat(sanitizer.parseAndSanitizeMetadata(null)).isEmpty();
        assertThat(sanitizer.parseAndSanitizeMetadata("   ")).isEmpty();
        assertThat(sanitizer.parseAndSanitizeMetadata("{not-valid-json")).isEmpty();
        assertThat(sanitizer.parseAndSanitizeMetadata("[{\"secretKey\":\"abc\"}]"))
                .containsKey("value");
    }

    @Test
    void stateSanitizerPreservesPlainStringsAndRedactsSensitiveJsonKeys() {
        var sanitizer = new AuditMetadataSanitizer(objectMapper);

        assertThat(sanitizer.sanitizeStateText(null)).isNull();
        assertThat(sanitizer.sanitizeStateText("PUBLISHED")).isEqualTo("PUBLISHED");
        assertThat(sanitizer.sanitizeStateText("{\"status\":\"ACTIVE\"}")).isEqualTo("{\"status\":\"ACTIVE\"}");

        String redacted = sanitizer.sanitizeStateText("{\"status\":\"ACTIVE\",\"otp\":\"999999\",\"passwordHash\":\"abc\"}");
        assertThat(redacted)
                .contains("\"status\":\"ACTIVE\"")
                .contains("\"otp\":\"[REDACTED]\"")
                .contains("\"passwordHash\":\"[REDACTED]\"")
                .doesNotContain("999999")
                .doesNotContain("abc");
    }

    @Test
    void categoryDerivationCoversAllPlatformAuditWriters() {
        UUID classId = UUID.randomUUID();
        assertThat(AuditCategory.derive("ACCOUNT", "SUSPEND", null)).isEqualTo(AuditCategory.ACCOUNT);
        assertThat(AuditCategory.derive("ACCOUNT", "VIOLATION_CONFIRMED", null)).isEqualTo(AuditCategory.ACCOUNT);
        assertThat(AuditCategory.derive("ACCOUNT", "LOGIN_FAILED", null)).isEqualTo(AuditCategory.AUTH);
        assertThat(AuditCategory.derive("ACCOUNT", "OTP_VERIFIED", null)).isEqualTo(AuditCategory.AUTH);
        assertThat(AuditCategory.derive("GRADEBOOK", "GRADEBOOK_PUBLISHED", classId)).isEqualTo(AuditCategory.GRADING);
        assertThat(AuditCategory.derive("GRADEBOOK", "GRADEBOOK_EXPORTED", classId)).isEqualTo(AuditCategory.REPORT);
        assertThat(AuditCategory.derive("ASSIGNMENT_ATTEMPT", "EVALUATION_MANUAL", null)).isEqualTo(AuditCategory.GRADING);
        assertThat(AuditCategory.derive("QUIZ", "QUIZ_GRADE_OVERRIDE", null)).isEqualTo(AuditCategory.GRADING);
        assertThat(AuditCategory.derive("QUIZ", "QUIZ_ATTEMPT_GRANT", null)).isEqualTo(AuditCategory.CLASSROOM);
        assertThat(AuditCategory.derive("CLASSROOM", "CLASSROOM_OWNER_TRANSFERRED", classId)).isEqualTo(AuditCategory.CLASSROOM);
        assertThat(AuditCategory.derive("CLASS_PRACTICE", "PRACTICE_PUBLISH", null)).isEqualTo(AuditCategory.CLASSROOM);
        assertThat(AuditCategory.derive("PUBLIC_COURSE", "PUBLIC_COURSE_REVIEWED", null)).isEqualTo(AuditCategory.PUBLICATION);
        assertThat(AuditCategory.derive("PUBLIC_PROBLEM", "PROBLEM_APPROVED", null)).isEqualTo(AuditCategory.PUBLICATION);
        assertThat(AuditCategory.derive("PROBLEM_REPORT", "PROBLEM_REPORT_STATUS_CHANGED", null)).isEqualTo(AuditCategory.PUBLICATION);
        assertThat(AuditCategory.derive("FILE_POLICY", "FILE_POLICY_UPDATED", null)).isEqualTo(AuditCategory.CONFIG);
    }

    @Test
    void parseAuditIdAcceptsValidAuditAndAccountPrefixesAndRejectsMalformedIds() {
        var auditParsed = AuditLogQueryService.parseAuditId("audit-42");
        assertThat(auditParsed.accountAudit()).isFalse();
        assertThat(auditParsed.rawId()).isEqualTo(42L);

        var accountParsed = AuditLogQueryService.parseAuditId("account-105");
        assertThat(accountParsed.accountAudit()).isTrue();
        assertThat(accountParsed.rawId()).isEqualTo(105L);

        for (String invalid : List.of("", "  ", "42", "audit-", "account-abc", "audit--1", "audit-0",
                "other-5", "audit-999999999999999999999999")) {
            assertThatThrownBy(() -> AuditLogQueryService.parseAuditId(invalid))
                    .isInstanceOf(ResourceNotFoundException.class);
        }
        assertThatThrownBy(() -> AuditLogQueryService.parseAuditId(null))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    @SuppressWarnings("unchecked")
    void getByIdFetchesAuditRowAndRedactsMetadata() throws SQLException {
        UUID actorId = UUID.randomUUID();
        UUID classroomId = UUID.randomUUID();
        Instant createdAt = Instant.parse("2026-12-01T10:15:30Z");

        ResultSet rs = mockResultSet(
                "audit-42", "SUCCESS", actorId, "admin_user", "ADMIN",
                "GRADEBOOK", "gb-1", classroomId, "GRADEBOOK_PUBLISHED", null,
                "{\"published\":false}", "{\"published\":true}", "Final release",
                "corr-123", "10.0.0.1", "Mozilla/5.0",
                "{\"studentCount\":25,\"accessToken\":\"secret-jwt\"}",
                createdAt
        );

        when(jdbc.query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class)))
                .thenAnswer(invocation -> {
                    RowMapper<AuditLogView> mapper = invocation.getArgument(2);
                    return List.of(mapper.mapRow(rs, 0));
                });

        AuditLogView view = service.getById("audit-42");

        ArgumentCaptor<String> sqlCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<MapSqlParameterSource> paramsCaptor = ArgumentCaptor.forClass(MapSqlParameterSource.class);
        verify(jdbc).query(sqlCaptor.capture(), paramsCaptor.capture(), any(RowMapper.class));

        assertThat(sqlCaptor.getValue()).contains("FROM tbl_audit_log");
        assertThat(paramsCaptor.getValue().getValue("rawId")).isEqualTo(42L);
        assertThat(view.id()).isEqualTo("audit-42");
        assertThat(view.actorUsername()).isEqualTo("admin_user");
        assertThat(view.category()).isEqualTo("GRADING");
        assertThat(view.metadata())
                .containsEntry("studentCount", 25)
                .containsEntry("accessToken", "[REDACTED]");
        assertThat(view.createdAt()).isEqualTo(createdAt);
    }

    @Test
    @SuppressWarnings("unchecked")
    void getByIdFetchesAccountAuditRowAndThrows404WhenMissing() throws SQLException {
        UUID actorId = UUID.randomUUID();
        UUID targetId = UUID.randomUUID();
        Instant createdAt = Instant.parse("2026-12-01T11:00:00Z");

        ResultSet rs = mockResultSet(
                "account-7", "SUCCESS", actorId, "root_admin", "ADMIN",
                "ACCOUNT", targetId.toString(), null, "SUSPEND", null,
                null, null, "Policy violation", null, null, null, null, createdAt
        );

        when(jdbc.query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class)))
                .thenAnswer(invocation -> {
                    RowMapper<AuditLogView> mapper = invocation.getArgument(2);
                    return List.of(mapper.mapRow(rs, 0));
                });

        AuditLogView view = service.getById("account-7");
        assertThat(view.id()).isEqualTo("account-7");
        assertThat(view.category()).isEqualTo("ACCOUNT");
        assertThat(view.metadata()).isEmpty();

        when(jdbc.query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class)))
                .thenReturn(List.of());
        assertThatThrownBy(() -> service.getById("account-999"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    @SuppressWarnings("unchecked")
    void searchAppliesParameterizedFiltersEscapesLikeAndClampsPageSize() throws SQLException {
        UUID classroomId = UUID.randomUUID();
        Instant from = Instant.parse("2026-11-01T00:00:00Z");
        Instant to = Instant.parse("2026-12-01T00:00:00Z");

        when(jdbc.queryForObject(anyString(), any(MapSqlParameterSource.class), eq(Long.class)))
                .thenReturn(1L);

        ResultSet rs = mockResultSet(
                "audit-9", "SUCCESS", UUID.randomUUID(), "teacher_1", "TEACHER",
                "GRADEBOOK", "gb-9", classroomId, "GRADEBOOK_PUBLISHED", "GRADING",
                null, "{\"count\":10}", "100% graded", "corr-9", "127.0.0.1", "Agent",
                "{\"otpSecret\":\"raw\"}", Instant.parse("2026-11-15T12:00:00Z")
        );
        when(jdbc.query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class)))
                .thenAnswer(invocation -> {
                    RowMapper<AuditLogView> mapper = invocation.getArgument(2);
                    return List.of(mapper.mapRow(rs, 0));
                });

        var filter = new AuditLogFilter(
                "100%_raw\\test", "grading", "gradebook_published", "success", "teacher", classroomId, from, to
        );
        var response = service.search(filter, PageRequest.of(0, 500));

        ArgumentCaptor<String> sqlCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<MapSqlParameterSource> paramsCaptor = ArgumentCaptor.forClass(MapSqlParameterSource.class);
        verify(jdbc).query(sqlCaptor.capture(), paramsCaptor.capture(), any(RowMapper.class));

        String sql = sqlCaptor.getValue();
        MapSqlParameterSource params = paramsCaptor.getValue();

        assertThat(sql).contains("UNION ALL")
                .contains("ESCAPE '\\'")
                .contains("category = :category")
                .contains("UPPER(action) = :action")
                .contains("UPPER(outcome) = :outcome")
                .contains("UPPER(actor_role) = :actorRole")
                .contains("classroom_id = :classroomId")
                .contains("created_at >= :fromTime")
                .contains("created_at <= :toTime");

        assertThat(params.getValue("qPattern")).isEqualTo("%100\\%\\_raw\\\\test%");
        assertThat(params.getValue("category")).isEqualTo("GRADING");
        assertThat(params.getValue("action")).isEqualTo("GRADEBOOK_PUBLISHED");
        assertThat(params.getValue("outcome")).isEqualTo("SUCCESS");
        assertThat(params.getValue("actorRole")).isEqualTo("TEACHER");
        assertThat(params.getValue("classroomId")).isEqualTo(classroomId);
        assertThat(params.getValue("limit")).isEqualTo(100);
        assertThat(params.getValue("offset")).isEqualTo(0L);

        assertThat(response.getData().getItems()).hasSize(1);
        assertThat(response.getData().getItems().get(0).metadata()).containsEntry("otpSecret", "[REDACTED]");
        assertThat(response.getData().getPagination().getSize()).isEqualTo(100);
        assertThat(response.getData().getPagination().getTotalElements()).isEqualTo(1L);
    }

    @Test
    @SuppressWarnings("unchecked")
    void searchSkipsRowQueryWhenTotalIsZeroAndRejectsInvalidFilters() {
        when(jdbc.queryForObject(anyString(), any(MapSqlParameterSource.class), eq(Long.class)))
                .thenReturn(0L);

        var empty = service.search(null, PageRequest.of(0, 20));
        assertThat(empty.getData().getItems()).isEmpty();
        assertThat(empty.getData().getPagination().getTotalElements()).isZero();
        verify(jdbc, never()).query(anyString(), any(MapSqlParameterSource.class), any(RowMapper.class));

        assertThatThrownBy(() -> service.search(
                new AuditLogFilter(null, "INVALID_CAT", null, null, null, null, null, null),
                PageRequest.of(0, 20)))
                .isInstanceOf(ApiException.class);

        assertThatThrownBy(() -> service.search(
                new AuditLogFilter(null, null, null, "MAYBE", null, null, null, null),
                PageRequest.of(0, 20)))
                .isInstanceOf(ApiException.class);

        assertThatThrownBy(() -> service.search(
                new AuditLogFilter(null, null, null, null, "SUPERADMIN", null, null, null),
                PageRequest.of(0, 20)))
                .isInstanceOf(ApiException.class);

        assertThatThrownBy(() -> service.search(
                new AuditLogFilter(null, null, null, null, null, null,
                        Instant.parse("2026-12-02T00:00:00Z"),
                        Instant.parse("2026-12-01T00:00:00Z")),
                PageRequest.of(0, 20)))
                .isInstanceOf(ApiException.class);
    }

    private static ResultSet mockResultSet(
            String id, String outcome, UUID actorId, String actorUsername, String actorRole,
            String targetType, String targetId, UUID classroomId, String action, String category,
            String beforeState, String afterState, String reason, String correlationId,
            String clientIp, String userAgent, String metadataJson, Instant createdAt
    ) throws SQLException {
        ResultSet rs = mock(ResultSet.class);
        when(rs.getString("id")).thenReturn(id);
        when(rs.getString("outcome")).thenReturn(outcome);
        when(rs.getObject("actor_id", UUID.class)).thenReturn(actorId);
        when(rs.getString("actor_username")).thenReturn(actorUsername);
        when(rs.getString("actor_role")).thenReturn(actorRole);
        when(rs.getString("target_type")).thenReturn(targetType);
        when(rs.getString("target_id")).thenReturn(targetId);
        when(rs.getObject("classroom_id", UUID.class)).thenReturn(classroomId);
        when(rs.getString("action")).thenReturn(action);
        when(rs.getString("category")).thenReturn(category);
        when(rs.getString("before_state")).thenReturn(beforeState);
        when(rs.getString("after_state")).thenReturn(afterState);
        when(rs.getString("reason")).thenReturn(reason);
        when(rs.getString("correlation_id")).thenReturn(correlationId);
        when(rs.getString("client_ip")).thenReturn(clientIp);
        when(rs.getString("user_agent")).thenReturn(userAgent);
        when(rs.getString("metadata_json")).thenReturn(metadataJson);
        when(rs.getTimestamp("created_at")).thenReturn(createdAt == null ? null : Timestamp.from(createdAt));
        return rs;
    }
}
