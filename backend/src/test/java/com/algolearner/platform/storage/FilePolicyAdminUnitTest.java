package com.algolearner.platform.storage;

import com.algolearner.platform.audit.AuditService;
import com.algolearner.platform.common.security.AccountAccess;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class FilePolicyAdminUnitTest {
    private static final Instant BEFORE = Instant.parse("2026-11-30T08:00:00Z");
    private static final Instant NOW = Instant.parse("2026-12-01T15:30:00Z");

    @Test
    void serviceReadViewAndUpdateViewReturnUpdatedAtAndAuditChanges() throws Exception {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        AccountAccess access = mock(AccountAccess.class);
        AuditService audit = mock(AuditService.class);
        Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
        var service = new FilePolicyService(jdbc, access, audit, clock);

        UUID adminId = UUID.randomUUID();
        when(access.activeRole(adminId)).thenReturn("ADMIN");
        when(jdbc.queryForObject(contains("SELECT max_upload_bytes, allowed_kinds, allowed_mime_types"), any(RowMapper.class), any(UUID.class)))
                .thenAnswer(inv -> {
                    @SuppressWarnings("unchecked")
                    RowMapper<UploadPolicyDtos.UploadPolicyResponse> rowMapper = inv.getArgument(1);
                    ResultSet rs = mock(ResultSet.class);
                    when(rs.getLong("max_upload_bytes")).thenReturn(20L * 1024 * 1024);
                    when(rs.getString("allowed_kinds")).thenReturn("PDF,DOCX,PPTX,ZIP,IMAGE");
                    when(rs.getString("allowed_mime_types")).thenReturn("application/pdf,image/png,image/jpeg");
                    when(rs.getTimestamp("updated_at")).thenReturn(Timestamp.from(BEFORE));
                    return rowMapper.mapRow(rs, 0);
                });

        var current = service.readView(adminId);
        assertThat(current.maxBytes()).isEqualTo(20L * 1024 * 1024);
        assertThat(current.allowedKinds()).containsExactlyInAnyOrder(
                FileKind.PDF, FileKind.DOCX, FileKind.PPTX, FileKind.ZIP, FileKind.IMAGE);
        assertThat(current.updatedAt()).isEqualTo(BEFORE);

        var updated = service.updateView(
                adminId,
                new FilePolicyService.Policy(5L * 1024 * 1024, Set.of(FileKind.PDF, FileKind.IMAGE)),
                "Tighten upload cap");
        assertThat(updated.maxBytes()).isEqualTo(5L * 1024 * 1024);
        assertThat(updated.allowedKinds()).containsExactlyInAnyOrder(FileKind.PDF, FileKind.IMAGE);
        assertThat(updated.updatedAt()).isEqualTo(NOW);
        verify(audit).record(eq(adminId), eq("ADMIN"), eq("FILE_POLICY"), eq("GLOBAL"),
                eq("FILE_POLICY_UPDATED"), anyString(), anyString(), eq("Tighten upload cap"), isNull());
    }

    @Test
    void controllerGetAndPutExposeUpdatedAtAndEnforceStrictNestedPolicyDto() throws Exception {
        FilePolicyService service = mock(FilePolicyService.class);
        var mapper = new ObjectMapper()
                .registerModule(new JavaTimeModule())
                .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
                .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, true);
        var mvc = MockMvcBuilders.standaloneSetup(new FilePolicyController(service))
                .setMessageConverters(new MappingJackson2HttpMessageConverter(mapper))
                .build();

        UUID adminId = UUID.randomUUID();
        var auth = new UsernamePasswordAuthenticationToken(
                adminId.toString(), "", List.of(new SimpleGrantedAuthority("ROLE_ADMIN")));

        when(service.readView(adminId)).thenReturn(
                new FilePolicyService.PolicyView(10_485_760L, Set.of(FileKind.PDF, FileKind.ZIP), BEFORE));
        when(service.updateView(
                adminId,
                new FilePolicyService.Policy(5_242_880L, Set.of(FileKind.PDF, FileKind.IMAGE)),
                "Reduce max size"))
                .thenReturn(new FilePolicyService.PolicyView(
                        5_242_880L, Set.of(FileKind.PDF, FileKind.IMAGE), NOW));

        mvc.perform(get("/api/v1/admin/file-policy").principal(auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.maxBytes").value(10_485_760L))
                .andExpect(jsonPath("$.data.updatedAt").value(BEFORE.toString()));

        mvc.perform(put("/api/v1/admin/file-policy")
                        .principal(auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"policy\":{\"maxBytes\":5242880,\"allowedKinds\":[\"PDF\",\"IMAGE\"]},\"reason\":\"Reduce max size\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.maxBytes").value(5_242_880L))
                .andExpect(jsonPath("$.data.updatedAt").value(NOW.toString()));

        mvc.perform(put("/api/v1/admin/file-policy")
                        .principal(auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"policy\":{\"maxBytes\":5242880,\"allowedKinds\":[\"PDF\"],\"updatedAt\":\"2026-12-01T00:00:00Z\"},\"reason\":\"Invalid extra field\"}"))
                .andExpect(status().isBadRequest());
    }
}
