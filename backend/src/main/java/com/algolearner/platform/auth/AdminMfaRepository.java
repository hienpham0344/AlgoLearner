package com.algolearner.platform.auth;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** Callers lock the account before factor/challenge rows to share the auth lock order. */
@Repository
@Profile("internal-auth")
public class AdminMfaRepository {
    record Factor(UUID accountId, String encryptedSeed, long lastStep, long generation, int failures, Instant lockedUntil) { }
    record Challenge(UUID id, UUID accountId, String purpose, long generation, String pendingSeed,
                     boolean rememberMe, String userAgent, Instant expiresAt, int failures, Instant consumedAt) { }
    private final JdbcTemplate jdbc;
    public AdminMfaRepository(JdbcTemplate jdbc) { this.jdbc = jdbc; }
    Factor factor(UUID account) {
        jdbc.update("INSERT INTO tbl_admin_mfa_factor(account_id) VALUES (?) ON CONFLICT DO NOTHING", account);
        return jdbc.queryForObject("SELECT * FROM tbl_admin_mfa_factor WHERE account_id=? FOR UPDATE", (r,n) ->
                new Factor(account,r.getString("encrypted_seed"),r.getLong("last_step"),r.getLong("generation"),
                        r.getInt("failed_attempts"),instant(r,"locked_until")), account);
    }
    Optional<UUID> challengeAccount(String hash) {
        return jdbc.query("SELECT account_id FROM tbl_admin_mfa_challenge WHERE token_hash=?",
                (r,n) -> r.getObject(1,UUID.class),hash).stream().findFirst();
    }
    Optional<Challenge> challenge(String hash) {
        return jdbc.query("SELECT * FROM tbl_admin_mfa_challenge WHERE token_hash=? FOR UPDATE", (r,n) ->
                new Challenge(r.getObject("id",UUID.class),r.getObject("account_id",UUID.class),r.getString("purpose"),
                        r.getLong("factor_generation"),r.getString("pending_seed"),r.getBoolean("remember_me"),
                        r.getString("user_agent"),instant(r,"expires_at"),r.getInt("failed_attempts"),instant(r,"consumed_at")),hash)
                .stream().findFirst();
    }
    void create(Challenge c,String hash,Instant now) {
        jdbc.update("""
                INSERT INTO tbl_admin_mfa_challenge(id,account_id,token_hash,purpose,factor_generation,pending_seed,
                    remember_me,user_agent,expires_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)
                """, c.id(),c.accountId(),hash,c.purpose(),c.generation(),c.pendingSeed(),c.rememberMe(),c.userAgent(),
                Timestamp.from(c.expiresAt()),Timestamp.from(now),Timestamp.from(now));
    }
    void consume(UUID challenge,Instant now) {
        jdbc.update("UPDATE tbl_admin_mfa_challenge SET consumed_at=?,pending_seed=NULL,updated_at=? WHERE id=?",
                Timestamp.from(now),Timestamp.from(now),challenge);
    }
    void invalidateChallenges(UUID account,Instant now) {
        jdbc.update("UPDATE tbl_admin_mfa_challenge SET consumed_at=?,pending_seed=NULL,updated_at=? WHERE account_id=? AND consumed_at IS NULL",
                Timestamp.from(now),Timestamp.from(now),account);
    }
    void failure(Challenge c,Factor f,Instant now) {
        jdbc.update("UPDATE tbl_admin_mfa_challenge SET failed_attempts=failed_attempts+1,updated_at=? WHERE id=?",
                Timestamp.from(now),c.id());
        factorFailure(f,now);
    }
    void factorFailure(Factor f,Instant now) {
        int failures = f.failures()+1;
        jdbc.update("UPDATE tbl_admin_mfa_factor SET failed_attempts=?,locked_until=?,updated_at=? WHERE account_id=?",
                failures, failures>=5?Timestamp.from(now.plusSeconds(900)):null, Timestamp.from(now),f.accountId());
    }
    void clearFailures(UUID account,Instant now) {
        jdbc.update("UPDATE tbl_admin_mfa_factor SET failed_attempts=0,locked_until=NULL,updated_at=? WHERE account_id=?",
                Timestamp.from(now),account);
    }
    void acceptStep(UUID account,long step,Instant now) {
        jdbc.update("UPDATE tbl_admin_mfa_factor SET last_step=?,failed_attempts=0,locked_until=NULL,updated_at=? WHERE account_id=?",
                step,Timestamp.from(now),account);
    }
    void replaceFactor(UUID account,String seed,long step,Instant now) {
        jdbc.update("UPDATE tbl_admin_mfa_factor SET encrypted_seed=?,last_step=?,generation=generation+1,failed_attempts=0,locked_until=NULL,updated_at=? WHERE account_id=?",
                seed,step,Timestamp.from(now),account);
    }
    boolean consumeRecovery(UUID account,String hash,Instant now) {
        return jdbc.update("UPDATE tbl_admin_mfa_recovery SET used_at=?,updated_at=? WHERE account_id=? AND code_hash=? AND used_at IS NULL",
                Timestamp.from(now),Timestamp.from(now),account,hash)==1;
    }
    void revokeRecovery(UUID account,Instant now) {
        jdbc.update("UPDATE tbl_admin_mfa_recovery SET used_at=?,updated_at=? WHERE account_id=? AND used_at IS NULL",
                Timestamp.from(now),Timestamp.from(now),account);
    }
    void recovery(UUID account,String hash,Instant now) {
        jdbc.update("INSERT INTO tbl_admin_mfa_recovery(id,account_id,code_hash,created_at,updated_at) VALUES (?,?,?,?,?)",
                UUID.randomUUID(),account,hash,Timestamp.from(now),Timestamp.from(now));
    }
    private static Instant instant(ResultSet row,String name) throws SQLException {
        Timestamp value=row.getTimestamp(name);return value==null?null:value.toInstant();
    }
}
