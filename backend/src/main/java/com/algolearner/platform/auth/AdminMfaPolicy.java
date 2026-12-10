package com.algolearner.platform.auth;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

@Component
public class AdminMfaPolicy {
    private final boolean required;
    private final String encryptionKey;
    public AdminMfaPolicy(Environment environment,
            @Value("${app.security.admin-mfa-required:false}") boolean configured,
            @Value("${app.security.mfa-encryption-key:${MFA_ENCRYPTION_KEY:}}") String encryptionKey) {
        required = configured || environment.matchesProfiles("prod", "production");
        this.encryptionKey = encryptionKey;
        if (required) new AdminMfaCrypto(encryptionKey);
    }
    public boolean requires(AccountRole role) { return required && role == AccountRole.ADMIN; }
    public boolean required() { return required; }
    AdminMfaCrypto crypto() {
        if (encryptionKey == null || encryptionKey.isBlank())
            throw new AdminMfaException("MFA_NOT_CONFIGURED", org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE,
                    "Multi-factor authentication is not configured.");
        return new AdminMfaCrypto(encryptionKey);
    }
}
