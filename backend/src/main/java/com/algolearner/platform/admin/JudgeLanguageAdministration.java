package com.algolearner.platform.admin;

import com.algolearner.platform.audit.AuditService;
import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!mock")
@Transactional(readOnly = true)
public class JudgeLanguageAdministration {
    private static final Set<String> SUPPORTED = Set.of("JAVA", "PYTHON");
    private final JdbcTemplate jdbc;
    private final AuditService audit;

    public JudgeLanguageAdministration(JdbcTemplate jdbc, AuditService audit) {
        this.jdbc = jdbc; this.audit = audit;
    }

    @PreAuthorize("hasRole('ADMIN')")
    public Set<String> enabled() {
        return Set.copyOf(jdbc.queryForList("SELECT language FROM tbl_judge_language_config WHERE enabled=TRUE", String.class));
    }

    public void requireEnabled(String language) {
        if (!Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT enabled FROM tbl_judge_language_config WHERE language=?", Boolean.class, language)))
            throw new ApiException(ErrorCode.INVALID_REQUEST, "Judge language is disabled");
    }

    @Transactional
    @PreAuthorize("hasRole('ADMIN')")
    public Set<String> replace(UUID actor, Set<String> languages, String reason) {
        if (languages == null || languages.isEmpty() || !SUPPORTED.containsAll(languages)
                || reason == null || reason.isBlank() || reason.length() > 500)
            throw new ApiException(ErrorCode.VALIDATION_FAILED);
        String before = jdbc.queryForList("SELECT language FROM tbl_judge_language_config WHERE enabled=TRUE", String.class)
                .stream().sorted().collect(Collectors.joining(","));
        for (String language : SUPPORTED) jdbc.update(
                "UPDATE tbl_judge_language_config SET enabled=?,updated_at=CURRENT_TIMESTAMP WHERE language=?",
                languages.contains(language), language);
        String after = languages.stream().sorted().collect(Collectors.joining(","));
        if (!before.equals(after)) audit.record(actor, "ADMIN", "JUDGE_LANGUAGE_CONFIG", "GLOBAL",
                "JUDGE_LANGUAGES_CHANGED", before, after, reason.strip(), null);
        return Set.copyOf(languages);
    }
}
