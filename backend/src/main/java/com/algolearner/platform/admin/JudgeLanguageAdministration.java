package com.algolearner.platform.admin;

import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

@Service
@Profile("!mock")
public class JudgeLanguageAdministration {
    private static final Set<String> SUPPORTED = Set.of("JAVA", "PYTHON");
    private final CodeLanguagePolicyService policy;

    public JudgeLanguageAdministration(CodeLanguagePolicyService policy) {
        this.policy = policy;
    }

    @PreAuthorize("hasRole('ADMIN')")
    public Set<String> enabled() {
        return policy.enabledLanguages();
    }

    @PreAuthorize("hasRole('ADMIN')")
    public Set<String> replace(UUID actor, Set<String> languages, String reason) {
        if (languages == null || languages.isEmpty() || !languages.stream().allMatch(language -> language != null && SUPPORTED.contains(language))
                || reason == null || reason.isBlank() || reason.length() > 500)
            throw new ApiException(ErrorCode.VALIDATION_FAILED);
        return policy.replaceEnabled(actor, languages, reason.strip());
    }
}
