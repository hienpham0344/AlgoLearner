package com.algolearner.platform.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import com.algolearner.platform.admin.AccountAdministrationService;
import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.security.crypto.password.PasswordEncoder;

class AuthWhitespacePasswordTest {
    private final AccountRepository accounts = mock(AccountRepository.class);
    private final RegistrationOtpRepository otps = mock(RegistrationOtpRepository.class);
    private final RegistrationMailer mailer = mock(RegistrationMailer.class);
    private final PasswordEncoder passwords = mock(PasswordEncoder.class);
    private final OtpCodeHasher otpHasher = mock(OtpCodeHasher.class);
    private final AuthSessionService sessions = mock(AuthSessionService.class);
    private final AccountAdministrationService administration = mock(AccountAdministrationService.class);
    private final Clock clock = Clock.fixed(Instant.parse("2026-12-04T00:00:00Z"), ZoneOffset.UTC);
    private final AuthService service = new AuthService(
            accounts, otps, mailer, passwords, otpHasher, sessions, administration, clock);

    @ParameterizedTest
    @ValueSource(strings = {"        1a", " Password123!", "Password123! ", "\tPassword123!", "Password123!\n"})
    void rejectsLeadingOrTrailingWhitespacePasswordsAcrossPasswordFlows(String weakOrPadded) {
        assertValidationFailed(() -> service.register(new AuthDtos.RegisterRequest(
                "learner@example.edu", "learner01", weakOrPadded, weakOrPadded,
                AccountRole.STUDENT, true, true)));

        assertValidationFailed(() -> service.resetPassword(new AuthDtos.ResetPasswordRequest(
                "learner@example.edu", null, "grant-token", weakOrPadded, weakOrPadded)));

        assertValidationFailed(() -> service.changePassword(
                UUID.randomUUID(), UUID.randomUUID(),
                new AuthDtos.ChangePasswordRequest("CurrentPass123!", weakOrPadded, weakOrPadded)));

        verifyNoInteractions(accounts, otps, mailer, passwords, sessions);
    }

    private static void assertValidationFailed(Runnable action) {
        assertThatThrownBy(action::run)
                .isInstanceOfSatisfying(ApiException.class, ex ->
                        assertThat(ex.getErrorCode()).isEqualTo(ErrorCode.VALIDATION_FAILED.getCode()));
    }
}
