package com.algolearner.platform.admin;

import com.algolearner.platform.audit.AuditService;
import com.algolearner.platform.common.exception.AppException;
import com.algolearner.platform.common.security.AccountAccess;
import com.algolearner.platform.judge.JudgeGateway;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.Locale;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Persistent global language admission policy. Submitted jobs retain their immutable execution configuration. */
@Service
@Profile("!mock")
@Transactional(readOnly = true)
public class CodeLanguagePolicyService {
    private final JdbcTemplate jdbc;
    private final AccountAccess accounts;
    private final AuditService audit;
    private final Clock clock;
    private final String provider;

    public CodeLanguagePolicyService(JdbcTemplate jdbc, AccountAccess accounts, AuditService audit, Clock clock,
            @Value("${app.judge.provider:unavailable}") String provider) {
        this.jdbc = jdbc; this.accounts = accounts; this.audit = audit; this.clock = clock; this.provider = provider;
    }

    public Set<String> enabledLanguages() {
        return Set.copyOf(jdbc.queryForList(
                "SELECT language FROM tbl_code_language_policy WHERE enabled=TRUE", String.class));
    }

    public boolean enabled(String language) {
        var rows = jdbc.query("SELECT enabled FROM tbl_code_language_policy WHERE language=?",
                (r, i) -> r.getBoolean(1), normalize(language));
        return !rows.isEmpty() && rows.getFirst();
    }

    public void requireEnabled(String language) {
        if (!enabled(language)) throw error(HttpStatus.UNPROCESSABLE_ENTITY, "CODE_LANGUAGE_DISABLED", "Language is disabled");
    }

    @Transactional
    public boolean update(UUID actor, String language, boolean enabled) {
        requireAdmin(actor);
        String id = normalize(language);
        if (enabled) requireProvider();
        var rows = jdbc.query("SELECT enabled FROM tbl_code_language_policy WHERE language=? FOR UPDATE",
                (r, i) -> r.getBoolean(1), id);
        if (rows.isEmpty()) throw error(HttpStatus.NOT_FOUND, "CODE_LANGUAGE_NOT_FOUND", "Language policy not found");
        boolean before = rows.getFirst();
        if (before != enabled) {
            writeEnabled(id, enabled);
            audit.record(actor, "ADMIN", "CODE_LANGUAGE", id, "CODE_LANGUAGE_UPDATED", Boolean.toString(before),
                    Boolean.toString(enabled), "Admin language configuration", null);
        }
        return enabled;
    }

    @Transactional
    public Set<String> replaceEnabled(UUID actor, Set<String> languages, String reason) {
        requireAdmin(actor);
        // Keep the lock order stable and serialize against individual PATCH requests.
        var rows = jdbc.query("""
                SELECT language, enabled FROM tbl_code_language_policy ORDER BY language FOR UPDATE
                """, (rs, index) -> new LanguageState(rs.getString("language"), rs.getBoolean("enabled")));
        var before = new TreeSet<String>();
        var known = new TreeSet<String>();
        for (var row : rows) {
            known.add(row.language());
            if (row.enabled()) before.add(row.language());
        }
        if (!known.containsAll(languages))
            throw error(HttpStatus.NOT_FOUND, "CODE_LANGUAGE_NOT_FOUND", "Language policy not found");
        if (!before.containsAll(languages)) requireProvider();
        if (!before.equals(languages)) {
            for (var row : rows) {
                boolean enabled = languages.contains(row.language());
                if (row.enabled() != enabled) writeEnabled(row.language(), enabled);
            }
            audit.record(actor, "ADMIN", "JUDGE_LANGUAGE_CONFIG", "GLOBAL", "JUDGE_LANGUAGES_CHANGED",
                    String.join(",", before), String.join(",", new TreeSet<>(languages)), reason, null);
        }
        return Set.copyOf(languages);
    }

    private record LanguageState(String language, boolean enabled) {}

    private void writeEnabled(String language, boolean enabled) {
        jdbc.update("UPDATE tbl_code_language_policy SET enabled=?,updated_at=? WHERE language=?",
                enabled, Timestamp.from(clock.instant()), language);
    }

    private void requireAdmin(UUID actor) {
        if (!"ADMIN".equals(accounts.activeRole(actor)))
            throw error(HttpStatus.FORBIDDEN, "FORBIDDEN_OPERATION", "Admin required");
    }

    private void requireProvider() {
        // Configuration cannot manufacture a runtime capability.
        if (!"docker".equals(provider))
            throw error(HttpStatus.CONFLICT, "CODE_LANGUAGE_PROVIDER_UNAVAILABLE", "An isolated capable Judge provider is required");
    }

    private static String normalize(String language) {
        if (language == null) throw error(HttpStatus.BAD_REQUEST, "INVALID_CODE_LANGUAGE", "Language is required");
        String id = language.toUpperCase(Locale.ROOT);
        try { JudgeGateway.Language.valueOf(id); }
        catch (IllegalArgumentException invalid) { throw error(HttpStatus.UNPROCESSABLE_ENTITY, "UNSUPPORTED_CODE_LANGUAGE", "Judge does not support this language"); }
        return id;
    }

    private static AppException error(HttpStatus status, String code, String message) {
        return new AppException(message, status, code) { };
    }
}
