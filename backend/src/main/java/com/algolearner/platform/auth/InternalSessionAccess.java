package com.algolearner.platform.auth;

import com.algolearner.platform.admin.AccountAdministrationService;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;

/** Reject access JWTs whose underlying session was revoked or expired. */
@Service
@Profile("internal-auth")
public class InternalSessionAccess {
    private final AuthSessionRepository sessions;
    private final Clock clock;
    private final AccountAdministrationService administration;
    private final AdminMfaPolicy mfa;

    public InternalSessionAccess(AuthSessionRepository sessions, Clock clock) {
        this(sessions, clock, null, null);
    }

    public InternalSessionAccess(AuthSessionRepository sessions, Clock clock,
            @Autowired(required = false) AccountAdministrationService administration) {
        this(sessions, clock, administration, null);
    }

    @Autowired
    public InternalSessionAccess(AuthSessionRepository sessions, Clock clock,
            @Autowired(required = false) AccountAdministrationService administration, AdminMfaPolicy mfa) {
        this.sessions = sessions;
        this.clock = clock;
        this.administration = administration;
        this.mfa = mfa;
    }

    /** Resolve a session without applying account maintenance during a read-only request. */
    public Optional<String> resolveActiveRoleReadOnly(UUID accountId, UUID sessionId) {
        return activeRole(sessions.findSessionAccount(sessionId, accountId, clock.instant()).orElse(null));
    }

    /**
     * Resolve the active role for an authenticated session in a single joined query.
     * Session validity is never cached across requests; expired suspensions are released on demand.
     */
    public Optional<String> resolveActiveRole(UUID accountId, UUID sessionId) {
        Instant now = clock.instant();
        var row = sessions.findSessionAccount(sessionId, accountId, now).orElse(null);
        if (row == null) {
            return Optional.empty();
        }
        if (row.getStatus() == AccountStatus.SUSPENDED
                && row.getSuspensionEndsAt() != null
                && !row.getSuspensionEndsAt().isAfter(now)) {
            if (administration != null) {
                administration.releaseExpiredSuspension(accountId);
                row = sessions.findSessionAccount(sessionId, accountId, clock.instant()).orElse(null);
                if (row == null) {
                    return Optional.empty();
                }
            }
        }
        return activeRole(row);
    }

    private Optional<String> activeRole(AuthSessionRepository.ActiveSessionAccount row) {
        if (row == null || row.getStatus() != AccountStatus.ACTIVE || row.getRole() == null) {
            return Optional.empty();
        }
        if (mfa != null && mfa.requires(row.getRole()) && row.getMfaVerifiedAt() == null) {
            return Optional.empty();
        }
        return Optional.of(row.getRole().name());
    }
}
