package com.algolearner.platform.auth;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;

public final class AdminMfaDtos {
    private AdminMfaDtos() { }
    public record ChallengeToken(@NotBlank @Size(max=100) String challengeToken) { }
    public record Verification(@NotBlank @Size(max=100) String challengeToken,
                               @NotBlank @Size(max=100) String code) { }
    public record ChangeFactor(@NotBlank @Size(max=100) String currentPassword,
                               @NotBlank @Size(max=100) String code) { }
    public record ChallengeView(String challengeToken,Instant expiresAt,boolean enrollmentRequired) { }
    public record EnrollmentView(String secret,String provisioningUri,Instant expiresAt) { }
    public record VerifiedView(AuthDtos.AuthResult authentication,List<String> recoveryCodes) { }
}
