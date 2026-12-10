package com.algolearner.platform.admin;

import com.algolearner.platform.admin.AccountAdminDtos.CreateAccountRequest;
import com.algolearner.platform.audit.AccountAuditEntity;
import com.algolearner.platform.audit.AccountAuditRepository;
import com.algolearner.platform.auth.*;
import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class AccountAdministrationServiceTest {
    private static final String VALID_PASSWORD = "Example123!";
    private final Clock clock = Clock.fixed(Instant.parse("2026-11-12T00:00:00Z"), ZoneOffset.UTC);
    private final AccountRepository accounts = mock(AccountRepository.class);
    private final AuthSessionService sessions = mock(AuthSessionService.class);
    private final AccountAuditRepository audits = mock(AccountAuditRepository.class);
    private final PasswordEncoder passwords = mock(PasswordEncoder.class);
    private final AccountAdministrationService service =
            new AccountAdministrationService(accounts, sessions, audits, passwords, clock);

    @Test
    void createsActiveStudentWithNormalizedIdentityBcryptAndAudit() {
        var admin = activeAdmin();
        var bcrypt = new BCryptPasswordEncoder(12);
        var serviceWithBcrypt = new AccountAdministrationService(accounts, sessions, audits, bcrypt, clock);
        when(accounts.saveAndFlush(any(AccountEntity.class))).thenAnswer(invocation -> invocation.getArgument(0));

        var result = serviceWithBcrypt.createAccount(admin.getId(), new CreateAccountRequest(
                "  Alice Nguyen  ", "  Alice01  ", "  ALICE@EXAMPLE.EDU  ", AccountRole.STUDENT, VALID_PASSWORD));

        var saved = ArgumentCaptor.forClass(AccountEntity.class);
        var audit = ArgumentCaptor.forClass(AccountAuditEntity.class);
        var order = inOrder(accounts, audits);
        order.verify(accounts).lockIdentity("alice01");
        order.verify(accounts).lockIdentity("alice@example.edu");
        order.verify(accounts).existsConflictingIdentity("alice@example.edu", "alice01");
        order.verify(accounts).saveAndFlush(saved.capture());
        order.verify(audits).save(audit.capture());

        var account = saved.getValue();
        assertThat(result.id()).isNotNull().isEqualTo(account.getId());
        assertThat(result.role()).isEqualTo(AccountRole.STUDENT);
        assertThat(result.status()).isEqualTo("ACTIVE");
        assertThat(result.fullName()).isEqualTo("Alice Nguyen");
        assertThat(result.username()).isEqualTo("Alice01");
        assertThat(result.email()).isEqualTo("alice@example.edu");
        assertThat(account.getFailedLoginAttempts()).isZero();
        assertThat(account.getPasswordHash()).isNotEqualTo(VALID_PASSWORD).startsWith("$2a$12$");
        assertThat(bcrypt.matches(VALID_PASSWORD, account.getPasswordHash())).isTrue();
        assertThat(audit.getValue().getActor()).isSameAs(admin);
        assertThat(audit.getValue().getTarget()).isSameAs(account);
        assertThat(audit.getValue().getAction()).isEqualTo("CREATE");
        assertThat(audit.getValue().getReason()).isEqualTo("Created STUDENT account");
        verifyNoInteractions(sessions);
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "  "})
    void createsActiveTeacherWithoutFullName(String fullName) {
        var admin = activeAdmin();
        when(accounts.saveAndFlush(any(AccountEntity.class))).thenAnswer(invocation -> invocation.getArgument(0));

        var result = service.createAccount(admin.getId(), new CreateAccountRequest(
                fullName, "teacher01", "teacher@example.edu", AccountRole.TEACHER, VALID_PASSWORD));

        assertThat(result.role()).isEqualTo(AccountRole.TEACHER);
        assertThat(result.status()).isEqualTo("ACTIVE");
        assertThat(result.fullName()).isNull();
    }

    @Test
    void rejectsAdminAndNullTargetRolesBeforeIdentityChecks() {
        var admin = activeAdmin();

        assertCreateError(admin.getId(), new CreateAccountRequest(null, "ab", "new@example.edu", AccountRole.ADMIN,
                VALID_PASSWORD), ErrorCode.FORBIDDEN_OPERATION);
        assertCreateError(admin.getId(), new CreateAccountRequest(null, "ab", "new@example.edu", null,
                VALID_PASSWORD), ErrorCode.FORBIDDEN_OPERATION);

        verify(accounts, times(2)).findById(admin.getId());
        verifyNoMoreInteractions(accounts);
        verifyNoInteractions(passwords, audits);
    }

    @Test
    void requiresAnExistingActiveAdmin() {
        var student = account(AccountRole.STUDENT);
        var inactiveAdmin = account(AccountRole.ADMIN);
        inactiveAdmin.setStatus(AccountStatus.DEACTIVATED);
        when(accounts.findById(student.getId())).thenReturn(Optional.of(student));
        when(accounts.findById(inactiveAdmin.getId())).thenReturn(Optional.of(inactiveAdmin));
        var request = new CreateAccountRequest(null, "student01", "new@example.edu", AccountRole.STUDENT, VALID_PASSWORD);

        assertCreateError(student.getId(), request, ErrorCode.FORBIDDEN_OPERATION);
        assertCreateError(inactiveAdmin.getId(), request, ErrorCode.FORBIDDEN_OPERATION);
        assertCreateError(UUID.randomUUID(), request, ErrorCode.FORBIDDEN_OPERATION);

        verify(accounts, never()).lockIdentity(anyString());
        verifyNoInteractions(passwords, audits);
    }

    @Test
    void rejectsConflictingIdentityBeforeHashingOrSaving() {
        var admin = activeAdmin();
        when(accounts.existsConflictingIdentity("new@example.edu", "student01")).thenReturn(true);

        assertCreateError(admin.getId(), new CreateAccountRequest(null, "Student01", "NEW@EXAMPLE.EDU",
                AccountRole.STUDENT, VALID_PASSWORD), ErrorCode.ACCOUNT_ALREADY_EXISTS);

        verify(accounts, never()).saveAndFlush(any());
        verifyNoInteractions(passwords, audits);
    }

    @Test
    void mapsAccountInsertIntegrityViolationToConflictWithoutAuditing() {
        var admin = activeAdmin();
        when(accounts.saveAndFlush(any(AccountEntity.class)))
                .thenThrow(new DataIntegrityViolationException("Unique identity constraint"));

        assertCreateError(admin.getId(), new CreateAccountRequest(null, "student01", "new@example.edu",
                AccountRole.STUDENT, VALID_PASSWORD), ErrorCode.ACCOUNT_ALREADY_EXISTS);

        verifyNoInteractions(audits);
    }

    @ParameterizedTest
    @ValueSource(strings = {"ab", " a ", "student@school", "ab\0c"})
    void rejectsInvalidUsernamesBeforeLocking(String username) {
        var admin = activeAdmin();

        assertCreateError(admin.getId(), new CreateAccountRequest(null, username, "new@example.edu",
                AccountRole.STUDENT, VALID_PASSWORD), ErrorCode.VALIDATION_FAILED);

        verify(accounts, never()).lockIdentity(anyString());
        verifyNoInteractions(passwords, audits);
    }

    @Test
    void rejectsOversizeUtf8PasswordBeforeLockingAndAcceptsThe72ByteBoundary() {
        var admin = activeAdmin();
        String boundary = "A1" + "é".repeat(35);
        var request = new CreateAccountRequest(null, "student01", "new@example.edu", AccountRole.STUDENT, boundary);
        var oversize = new CreateAccountRequest(null, "student01", "new@example.edu", AccountRole.STUDENT, boundary + "a");
        when(accounts.saveAndFlush(any(AccountEntity.class))).thenAnswer(invocation -> invocation.getArgument(0));

        assertThatThrownBy(() -> service.createAccount(admin.getId(), oversize))
                .isInstanceOfSatisfying(AccountAdministrationService.InvalidAccountFieldException.class, ex -> {
                    assertThat(ex.field()).isEqualTo("password");
                    assertThat(ex.getErrorCode()).isEqualTo(ErrorCode.VALIDATION_FAILED.getCode());
                    assertThat(ex.getMessage()).doesNotContain(oversize.password());
                });
        verify(accounts, never()).lockIdentity(anyString());
        verifyNoInteractions(passwords, audits);

        assertThat(service.createAccount(admin.getId(), request).status()).isEqualTo("ACTIVE");
        verify(passwords).encode(boundary);
    }

    @Test
    void suspensionRequiresAdminAndRevokesTargetSessions() {
        var admin = account(AccountRole.ADMIN);
        var target = account(AccountRole.STUDENT);
        when(accounts.findById(admin.getId())).thenReturn(Optional.of(admin));
        when(accounts.findForUpdateById(target.getId())).thenReturn(Optional.of(target));
        var result = service.suspend(admin.getId(), target.getId(),
                new AccountAdminDtos.SuspendRequest("  Review  ", clock.instant().plusSeconds(3600)));
        assertThat(result.status()).isEqualTo("SUSPENDED");
        assertThat(target.getSuspensionReason()).isEqualTo("Review");
        verify(sessions).revokeOtherSessions(target.getId(), null);
        verify(audits).save(argThat(event -> event.getActor() == admin && event.getTarget() == target
                && event.getAction().equals("SUSPEND")));
    }

    @Test
    void wrongPasswordCannotDeactivateOrRevokeSessions() {
        var target = account(AccountRole.TEACHER);
        target.setPasswordHash("hash");
        when(accounts.findForUpdateById(target.getId())).thenReturn(Optional.of(target));
        when(passwords.matches("wrong", "hash")).thenReturn(false);
        assertThatThrownBy(() -> service.deactivate(target.getId(), "wrong", true))
                .isInstanceOf(ApiException.class);
        assertThat(target.getStatus()).isEqualTo(AccountStatus.ACTIVE);
        verifyNoInteractions(sessions, audits);
    }

    @Test
    void expiredSuspensionIsReleasedAndAudited() {
        var target = account(AccountRole.STUDENT);
        target.setStatus(AccountStatus.SUSPENDED);
        target.setSuspensionReason("Review");
        target.setSuspensionEndsAt(clock.instant().minusSeconds(1));
        when(accounts.findForUpdateById(target.getId())).thenReturn(Optional.of(target));
        service.releaseExpiredSuspension(target.getId());
        assertThat(target.getStatus()).isEqualTo(AccountStatus.ACTIVE);
        assertThat(target.getSuspensionReason()).isNull();
        verify(audits).save(argThat(event -> event.getActor() == null
                && event.getAction().equals("AUTO_UNSUSPEND")));
    }

    @Test
    void unsuspendAndReactivateAuditOptionalReasonWhenProvided() {
        var admin = account(AccountRole.ADMIN);
        var suspended = account(AccountRole.STUDENT);
        suspended.setFullName("Student One");
        suspended.setStatus(AccountStatus.SUSPENDED);
        suspended.setSuspensionReason("Violation");
        when(accounts.findById(admin.getId())).thenReturn(Optional.of(admin));
        when(accounts.findForUpdateById(suspended.getId())).thenReturn(Optional.of(suspended));

        var unsuspended = service.unsuspend(admin.getId(), suspended.getId(), "  Cleared on review  ");
        assertThat(unsuspended.status()).isEqualTo("ACTIVE");
        assertThat(unsuspended.fullName()).isEqualTo("Student One");
        verify(audits).save(argThat(event -> event.getAction().equals("UNSUSPEND")
                && "Cleared on review".equals(event.getReason())));

        var deactivated = account(AccountRole.TEACHER);
        deactivated.setStatus(AccountStatus.DEACTIVATED);
        when(accounts.findForUpdateById(deactivated.getId())).thenReturn(Optional.of(deactivated));

        var reactivated = service.reactivate(admin.getId(), deactivated.getId(), "  Verified request  ");
        assertThat(reactivated.status()).isEqualTo("ACTIVE");
        verify(audits).save(argThat(event -> event.getAction().equals("REACTIVATE")
                && "Verified request".equals(event.getReason())));
    }

    @Test
    void listWithoutFiltersPreservesRepositoryPathAndHydratesActiveViolationCounts() {
        var jdbc = mock(NamedParameterJdbcTemplate.class);
        var serviceWithJdbc = new AccountAdministrationService(accounts, sessions, audits, passwords, clock, jdbc);
        var admin = account(AccountRole.ADMIN);
        var student = account(AccountRole.STUDENT);
        student.setUsername("alice");
        student.setFullName("Alice Tran");
        student.setEmail("alice@example.edu");
        var pageable = PageRequest.of(0, 20, Sort.by(Sort.Direction.DESC, "createdAt"));

        when(accounts.findById(admin.getId())).thenReturn(Optional.of(admin));
        when(accounts.findByStatusAndSuspensionEndsAtLessThanEqual(AccountStatus.SUSPENDED, clock.instant()))
                .thenReturn(List.of());
        when(accounts.findAll(pageable)).thenReturn(new PageImpl<>(List.of(student), pageable, 1));
        doAnswer(inv -> {
            RowCallbackHandler handler = inv.getArgument(2);
            ResultSet rs = mock(ResultSet.class);
            when(rs.getObject("target_account_id", UUID.class)).thenReturn(student.getId());
            when(rs.getLong("cnt")).thenReturn(3L);
            handler.processRow(rs);
            return null;
        }).when(jdbc).query(contains("tbl_account_violation"), anyMap(), any(RowCallbackHandler.class));

        var page = serviceWithJdbc.list(admin.getId(), null, null, null, pageable);

        assertThat(page.getData().getItems()).hasSize(1);
        var row = page.getData().getItems().getFirst();
        assertThat(row.fullName()).isEqualTo("Alice Tran");
        assertThat(row.activeViolationCount()).isEqualTo(3L);
        verify(accounts).findAll(pageable);
    }

    @Test
    void listWithFiltersQueriesJdbcWithSearchRoleAndTemporarilyLockedStatus() throws Exception {
        var jdbc = mock(NamedParameterJdbcTemplate.class);
        var serviceWithJdbc = new AccountAdministrationService(accounts, sessions, audits, passwords, clock, jdbc);
        var admin = account(AccountRole.ADMIN);
        var studentId = UUID.randomUUID();
        var pageable = PageRequest.of(0, 10, Sort.by(Sort.Direction.ASC, "username"));

        when(accounts.findById(admin.getId())).thenReturn(Optional.of(admin));
        when(accounts.findByStatusAndSuspensionEndsAtLessThanEqual(AccountStatus.SUSPENDED, clock.instant()))
                .thenReturn(List.of());
        when(jdbc.queryForObject(contains("SELECT COUNT(*) FROM tbl_account"), anyMap(), eq(Long.class)))
                .thenReturn(1L);
        when(jdbc.query(contains("FROM tbl_account a"), anyMap(), any(RowMapper.class))).thenAnswer(inv -> {
            @SuppressWarnings("unchecked")
            RowMapper<AccountAdminDtos.AccountView> mapper = inv.getArgument(2);
            ResultSet rs = mock(ResultSet.class);
            when(rs.getObject("id", UUID.class)).thenReturn(studentId);
            when(rs.getString("username")).thenReturn("bob");
            when(rs.getString("full_name")).thenReturn("Bob Le");
            when(rs.getString("email")).thenReturn("bob@example.edu");
            when(rs.getString("role")).thenReturn("STUDENT");
            when(rs.getString("status")).thenReturn("ACTIVE");
            when(rs.getString("suspension_reason")).thenReturn(null);
            when(rs.getTimestamp("suspension_ends_at")).thenReturn(null);
            when(rs.getTimestamp("login_locked_until")).thenReturn(Timestamp.from(clock.instant().plusSeconds(600)));
            when(rs.getLong("active_violation_count")).thenReturn(1L);
            when(rs.getTimestamp("created_at")).thenReturn(Timestamp.from(clock.instant().minusSeconds(3600)));
            return List.of(mapper.mapRow(rs, 0));
        });

        var page = serviceWithJdbc.list(admin.getId(), "bob", AccountRole.STUDENT, "TEMPORARILY_LOCKED", pageable);

        assertThat(page.getData().getItems()).hasSize(1);
        var item = page.getData().getItems().getFirst();
        assertThat(item.status()).isEqualTo("TEMPORARILY_LOCKED");
        assertThat(item.fullName()).isEqualTo("Bob Le");
        assertThat(item.activeViolationCount()).isEqualTo(1L);

        var sqlCaptor = ArgumentCaptor.forClass(String.class);
        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> paramsCaptor = ArgumentCaptor.forClass(Map.class);
        verify(jdbc).query(sqlCaptor.capture(), paramsCaptor.capture(), any(RowMapper.class));
        assertThat(sqlCaptor.getValue())
                .contains("strpos(lower(a.username), lower(:q)) > 0")
                .contains("strpos(lower(a.email), lower(:q)) > 0")
                .contains("strpos(lower(COALESCE(a.full_name, '')), lower(:q)) > 0")
                .contains("a.role = :role")
                .contains("a.login_locked_until > :now")
                .contains("ORDER BY a.username ASC, a.id");
        assertThat(paramsCaptor.getValue()).containsEntry("q", "bob").containsEntry("role", "STUDENT");

        assertThatThrownBy(() -> serviceWithJdbc.list(admin.getId(), null, null, "UNKNOWN_STATUS", pageable))
                .isInstanceOf(ApiException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.VALIDATION_FAILED.name());
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   ", "a", "test", "123", "aaaaaa", "111111", "------"})
    void suspendAndUnsuspendRejectVagueOrRepetitiveAuditReasons(String invalidReason) {
        var admin = activeAdmin();
        var activeTarget = account(AccountRole.STUDENT);
        when(accounts.findForUpdateById(activeTarget.getId())).thenReturn(Optional.of(activeTarget));

        assertThatThrownBy(() -> service.suspend(admin.getId(), activeTarget.getId(),
                new AccountAdminDtos.SuspendRequest(invalidReason, clock.instant().plusSeconds(3600))))
                .isInstanceOfSatisfying(ApiException.class, ex ->
                        assertThat(ex.getErrorCode()).isEqualTo(ErrorCode.VALIDATION_FAILED.getCode()));

        if (!invalidReason.isBlank()) {
            var suspendedTarget = account(AccountRole.STUDENT);
            suspendedTarget.setStatus(AccountStatus.SUSPENDED);
            when(accounts.findForUpdateById(suspendedTarget.getId())).thenReturn(Optional.of(suspendedTarget));
            assertThatThrownBy(() -> service.unsuspend(admin.getId(), suspendedTarget.getId(), invalidReason))
                    .isInstanceOfSatisfying(ApiException.class, ex ->
                            assertThat(ex.getErrorCode()).isEqualTo(ErrorCode.VALIDATION_FAILED.getCode()));
        }
    }

    private AccountEntity activeAdmin() {
        var admin = account(AccountRole.ADMIN);
        when(accounts.findById(admin.getId())).thenReturn(Optional.of(admin));
        return admin;
    }

    private void assertCreateError(UUID actorId, CreateAccountRequest request, ErrorCode error) {
        assertThatThrownBy(() -> service.createAccount(actorId, request))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getErrorCode()).isEqualTo(error.getCode()));
    }

    private AccountEntity account(AccountRole role) {
        var account = new AccountEntity();
        account.setId(UUID.randomUUID());
        account.setRole(role);
        account.setStatus(AccountStatus.ACTIVE);
        return account;
    }
}
