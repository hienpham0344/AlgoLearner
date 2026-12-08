package com.algolearner.platform.auth;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;

class InternalSessionMfaTest {
    @Test void productionChecksPersistedSessionMarkerInsteadOfTrustingJwtAlone() {
        var repository=mock(AuthSessionRepository.class);var policy=mock(AdminMfaPolicy.class);
        var row=mock(AuthSessionRepository.ActiveSessionAccount.class);
        var clock=Clock.fixed(Instant.parse("2026-12-04T00:00:00Z"),ZoneOffset.UTC);
        UUID owner=UUID.randomUUID(),session=UUID.randomUUID();
        when(repository.findSessionAccount(session,owner,clock.instant())).thenReturn(Optional.of(row));
        when(row.getRole()).thenReturn(AccountRole.ADMIN);when(row.getStatus()).thenReturn(AccountStatus.ACTIVE);
        when(policy.requires(AccountRole.ADMIN)).thenReturn(true);
        var access=new InternalSessionAccess(repository,clock,null,policy);
        assertThat(access.resolveActiveRole(owner,session)).isEmpty();
        when(row.getMfaVerifiedAt()).thenReturn(clock.instant());
        assertThat(access.resolveActiveRole(owner,session)).contains("ADMIN");
        when(row.getRole()).thenReturn(AccountRole.STUDENT);when(row.getMfaVerifiedAt()).thenReturn(null);
        assertThat(access.resolveActiveRole(owner,session)).contains("STUDENT");
    }
}
