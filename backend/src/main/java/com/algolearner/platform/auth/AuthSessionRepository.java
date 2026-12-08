package com.algolearner.platform.auth;

import java.time.Instant;
import java.util.*;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

public interface AuthSessionRepository extends JpaRepository<AuthSessionEntity, UUID> {
    interface ActiveSessionAccount {
        AccountRole getRole();
        AccountStatus getStatus();
        Instant getSuspensionEndsAt();
        Instant getMfaVerifiedAt();
    }

    @Query("""
        select a.role as role, a.status as status, a.suspensionEndsAt as suspensionEndsAt,
               s.mfaVerifiedAt as mfaVerifiedAt
        from AuthSessionEntity s join s.account a
        where s.id = :sessionId and a.id = :accountId
          and s.revokedAt is null and s.expiresAt > :now
        """)
    Optional<ActiveSessionAccount> findSessionAccount(
        @Param("sessionId") UUID sessionId,
        @Param("accountId") UUID accountId,
        @Param("now") Instant now);

    @Query("select s.account.id from AuthSessionEntity s where s.refreshHash = :hash")
    Optional<UUID> findAccountIdByRefreshHash(@Param("hash") String hash);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from AuthSessionEntity s where s.refreshHash = :hash")
    Optional<AuthSessionEntity> findForUpdateByHash(@Param("hash") String hash);
    List<AuthSessionEntity> findByAccountIdAndRevokedAtIsNull(UUID accountId);
}
