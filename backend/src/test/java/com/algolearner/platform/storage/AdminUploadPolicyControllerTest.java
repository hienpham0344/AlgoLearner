package com.algolearner.platform.storage;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.algolearner.platform.audit.AuditService;
import com.algolearner.platform.auth.AccountEntity;
import com.algolearner.platform.auth.AccountStatus;
import com.algolearner.platform.classroom.ClassroomEntity;
import com.algolearner.platform.classroom.ClassroomMembershipRepository;
import com.algolearner.platform.classroom.ClassroomRepository;
import com.algolearner.platform.classroom.ClassroomService;
import com.algolearner.platform.classroom.ClassroomStatus;
import com.algolearner.platform.common.exception.ApiExceptionHandler;
import com.algolearner.platform.common.security.AccountAccess;
import com.algolearner.platform.storage.UploadPolicyDtos.UpdateUploadPolicy;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import jakarta.persistence.EntityManager;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class AdminUploadPolicyControllerTest {
    private static final String URL = "/api/v1/admin/settings/upload-policy";
    private static final Instant NOW = Instant.parse("2026-12-07T02:03:04Z");
    private static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);
    private final UUID admin = UUID.randomUUID();
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final AccountAccess accounts = mock(AccountAccess.class);
    private final AuditService audit = mock(AuditService.class);
    private final FilePolicyService service = new FilePolicyService(jdbc, accounts, audit, CLOCK);

    @Test
    @SuppressWarnings("unchecked")
    void readsAndUpdatesThroughHttpWithAliasMimeSubsetAndAtomicAuditWrites() throws Exception {
        when(accounts.activeRole(admin)).thenReturn("ADMIN");
        when(jdbc.queryForObject(contains("FROM tbl_system_upload_policy"), any(RowMapper.class), any(UUID.class)))
                .thenAnswer(call -> {
                    var row = mock(ResultSet.class);
                    when(row.getLong("max_upload_bytes")).thenReturn(10_485_760L);
                    when(row.getString("allowed_kinds")).thenReturn("PDF,IMAGE");
                    when(row.getString("allowed_mime_types")).thenReturn("application/pdf,image/jpeg,image/png");
                    when(row.getTimestamp("updated_at")).thenReturn(Timestamp.from(NOW.minusSeconds(60)));
                    when(row.getString("updated_by")).thenReturn("system");
                    when(row.getString("reason")).thenReturn("Initial upload policy configuration");
                    return call.getArgument(1, RowMapper.class).mapRow(row, 0);
                });
        when(jdbc.queryForObject(contains("SELECT username"), eq(String.class), eq(admin))).thenReturn("ops_admin");
        var principal = new UsernamePasswordAuthenticationToken(admin.toString(), null,
                List.of(new SimpleGrantedAuthority("ROLE_ADMIN")));
        var json = new ObjectMapper().findAndRegisterModules().disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);
        var mvc = MockMvcBuilders.standaloneSetup(new AdminUploadPolicyController(service))
                .setMessageConverters(new MappingJackson2HttpMessageConverter(json))
                .setControllerAdvice(new ApiExceptionHandler()).build();
        mvc.perform(get(URL).principal(principal)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.maxUploadBytes").value(10_485_760))
                .andExpect(jsonPath("$.data.maxBytes").value(10_485_760))
                .andExpect(jsonPath("$.data.updatedBy").value("system"));
        mvc.perform(put(URL).principal(principal).contentType(MediaType.APPLICATION_JSON).content("""
                {"maxBytes":20971520,"allowedKinds":["IMAGE"],"allowedMimeTypes":[" IMAGE/PNG "],
                 "reason":"  Allow smaller image formats  "}
                """)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.maxUploadBytes").value(20_971_520))
                .andExpect(jsonPath("$.data.maxBytes").value(20_971_520))
                .andExpect(jsonPath("$.data.allowedKinds[0]").value("IMAGE"))
                .andExpect(jsonPath("$.data.allowedMimeTypes[0]").value("image/png"))
                .andExpect(jsonPath("$.data.updatedAt").value(NOW.toString()))
                .andExpect(jsonPath("$.data.updatedBy").value("ops_admin"))
                .andExpect(jsonPath("$.data.reason").value("Allow smaller image formats"));

        verify(jdbc).queryForObject(contains("FOR UPDATE"), any(RowMapper.class), any(UUID.class));
        verify(jdbc).update(contains("UPDATE tbl_system_upload_policy"), eq(20_971_520L), eq("IMAGE"),
                eq("image/png"), eq(Timestamp.from(NOW)), eq("ops_admin"), eq("Allow smaller image formats"), any(UUID.class));
        verify(jdbc).update(contains("INSERT INTO tbl_file_policy"), any(UUID.class), eq(20_971_520L),
                eq("IMAGE"), eq(Timestamp.from(NOW)));
        verify(audit).record(eq(admin), eq("ADMIN"), eq("UPLOAD_POLICY"), eq("GLOBAL"), eq("UPLOAD_POLICY_UPDATED"),
                eq("SUCCESS"), contains("application/pdf"), contains("image/png"),
                eq("Allow smaller image formats"), isNull(), eq(AuditService.RequestContext.EMPTY));
    }

    @ParameterizedTest
    @ValueSource(strings = {"tiny", "aaaaaa", "update", "Update!", "change", "  default  ", "n/a", "none", "aaaa11"})
    void rejectsVagueReasonsBeforeDatabaseWrites(String reason) {
        when(accounts.activeRole(admin)).thenReturn("ADMIN");
        assertThatThrownBy(() -> service.updateUploadPolicy(admin, new UpdateUploadPolicy(
                1024L, null, Set.of(FileKind.IMAGE), null, reason)))
                .isInstanceOfSatisfying(StorageException.class,
                        error -> assertThat(error.getHttpStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY));
        verifyNoInteractions(jdbc, audit);
    }

    @Test
    void rejectsInvalidLimitsAndMimesAndVerifiesAdmin() {
        when(accounts.activeRole(admin)).thenReturn("ADMIN");
        for (var request : List.of(
                new UpdateUploadPolicy(20_971_521L, 1024L, Set.of(FileKind.IMAGE), null, "Restrict formats"),
                new UpdateUploadPolicy(0L, null, Set.of(FileKind.IMAGE), null, "Restrict formats"),
                new UpdateUploadPolicy(1024L, null, Set.of(FileKind.IMAGE), List.of("application/pdf"), "Restrict formats"),
                new UpdateUploadPolicy(1024L, null, Set.of(), null, "Restrict formats"))) {
            assertThatThrownBy(() -> service.updateUploadPolicy(admin, request)).isInstanceOf(StorageException.class);
        }
        var stranger = UUID.randomUUID();
        when(accounts.activeRole(stranger)).thenReturn("TEACHER");
        assertThatThrownBy(() -> service.readUploadPolicy(stranger)).isInstanceOfSatisfying(StorageException.class,
                error -> assertThat(error.getHttpStatus()).isEqualTo(HttpStatus.FORBIDDEN));
        verifyNoInteractions(jdbc, audit);
    }

    @Test
    void fileRecordsEnforceSizeKindAndDetectedMimeBeforeCreatingRecord() {
        var owner = new AccountEntity();
        owner.setId(admin);
        owner.setStatus(AccountStatus.ACTIVE);
        var classroom = new ClassroomEntity();
        classroom.setOwner(owner);
        classroom.setStatus(ClassroomStatus.ACTIVE);
        UUID classroomId = UUID.randomUUID();
        var classroomService = mock(ClassroomService.class);
        var policies = mock(FilePolicyService.class);
        var stored = mock(StoredFileRepository.class);
        when(accounts.activeRole(admin)).thenReturn("TEACHER");
        when(classroomService.lockReadable(classroomId)).thenReturn(classroom);
        when(policies.current()).thenReturn(new FilePolicyService.Policy(3, Set.of(FileKind.IMAGE), List.of("image/png")));
        var records = new FileRecordService(stored, mock(ClassroomRepository.class), mock(ClassroomMembershipRepository.class),
                classroomService, accounts, jdbc, CLOCK, mock(EntityManager.class), policies);
        for (var file : List.of(
                new ValidatedFile("a.png", "image/png", FileKind.IMAGE, new byte[4]),
                new ValidatedFile("a.jpg", "image/jpeg", FileKind.IMAGE, new byte[3]),
                new ValidatedFile("a.png", "image/png", FileKind.PDF, new byte[3]))) {
            assertThatThrownBy(() -> records.begin(admin, classroomId, FilePurpose.LESSON_MATERIAL, file, "hash"))
                    .isInstanceOfSatisfying(StorageException.class,
                            error -> assertThat(error.getErrorCode()).isEqualTo("FILE_POLICY_REJECTED"));
        }
        verifyNoInteractions(stored);
    }
}
