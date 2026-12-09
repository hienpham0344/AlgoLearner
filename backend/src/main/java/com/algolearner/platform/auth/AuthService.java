package com.algolearner.platform.auth;

import static com.algolearner.platform.auth.AuthDtos.*;

import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import com.algolearner.platform.admin.AccountAdministrationService;
import java.security.SecureRandom;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("internal-auth")
@Transactional(readOnly = true)
public class AuthService {
    static final String RESET_REQUEST_MESSAGE = "If the account is eligible, a reset code has been sent.";
    private static final Duration OTP_LIFETIME = Duration.ofMinutes(10);
    private static final Duration RESET_GRANT_LIFETIME = Duration.ofMinutes(5);
    private static final Duration RESEND_WAIT = Duration.ofSeconds(60);
    private static final Duration LOGIN_LOCK = Duration.ofMinutes(15);
    private final AccountRepository accounts;
    private final AccountIdentityResolver identities;
    private final RegistrationOtpRepository otps;
    private final RegistrationMailer mailer;
    private final PasswordEncoder passwords;
    private final OtpCodeHasher otpHasher;
    private final AuthSessionService sessions;
    private final AccountAdministrationService administration;
    private final Clock clock;
    private final AdminMfaPolicy mfa;
    private final AdminMfaRepository mfaRepository;
    private final SecureRandom random = new SecureRandom();

    public AuthService(AccountRepository accounts, RegistrationOtpRepository otps, RegistrationMailer mailer,
            PasswordEncoder passwords, OtpCodeHasher otpHasher, AuthSessionService sessions,
            AccountAdministrationService administration, Clock clock) {
        this(accounts, otps, mailer, passwords, otpHasher, sessions, administration, clock, null, null);
    }

    @Autowired
    public AuthService(AccountRepository accounts, RegistrationOtpRepository otps, RegistrationMailer mailer,
            PasswordEncoder passwords, OtpCodeHasher otpHasher, AuthSessionService sessions,
            AccountAdministrationService administration, Clock clock, AdminMfaPolicy mfa, AdminMfaRepository mfaRepository) {
        this.accounts = accounts;
        this.identities = new AccountIdentityResolver(accounts);
        this.otps = otps;
        this.mailer = mailer;
        this.passwords = passwords;
        this.otpHasher = otpHasher;
        this.sessions = sessions;
        this.administration = administration;
        this.clock = clock;
        this.mfa = mfa;
        this.mfaRepository = mfaRepository;
    }

    @Transactional
    public Message register(RegisterRequest request) {
        long stageStarted = RegistrationTiming.begin();
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        String username = request.username().trim();
        if (request.role() == AccountRole.ADMIN || !Boolean.TRUE.equals(request.termsAccepted())
                || !Boolean.TRUE.equals(request.privacyAccepted()) || !request.password().equals(request.confirmPassword()))
            throw new ApiException(ErrorCode.VALIDATION_FAILED);
        AccountIdentityRegistration.validateUsername(request.username());
        validatePassword(request.password(), request.confirmPassword());
        RegistrationTiming.record("validation", stageStarted);
        stageStarted = RegistrationTiming.begin();
        AccountIdentityRegistration.lock(accounts, email, username);
        if (AccountIdentityRegistration.conflicts(accounts, email, username))
            throw new ApiException(ErrorCode.ACCOUNT_ALREADY_EXISTS);
        RegistrationTiming.record("duplicate_lookup", stageStarted);

        var account = new AccountEntity();
        account.setId(UUID.randomUUID());
        account.setEmail(email);
        account.setUsername(username);
        account.setRole(request.role() == null ? AccountRole.STUDENT : request.role());
        account.setStatus(AccountStatus.PENDING_VERIFICATION);
        stageStarted = RegistrationTiming.begin();
        account.setPasswordHash(passwords.encode(request.password()));
        RegistrationTiming.record("password_hash", stageStarted);
        stageStarted = RegistrationTiming.begin();
        try {
            accounts.saveAndFlush(account);
        } catch (DataIntegrityViolationException ex) {
            throw new ApiException(ErrorCode.ACCOUNT_ALREADY_EXISTS);
        }
        RegistrationTiming.record("account_flush", stageStarted);
        sendCode(account, "REGISTER");
        return new Message(email, "Verification code sent");
    }

    @Transactional
    public ResendResult resend(EmailRequest request) {
        if ("RESET_PASSWORD".equals(request.purpose())) {
            forgotPassword(new ForgotPasswordRequest(request.email(), request.usernameOrEmail(), request.identityType()));
            return new ResendResult(true, RESET_REQUEST_MESSAGE);
        }
        if (!"REGISTER".equals(request.purpose())) throw new ApiException(ErrorCode.INVALID_REQUEST);
        if (request.email() == null || request.email().isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED);
        var account = identities.resolve(request.email(), IdentityType.EMAIL)
                .orElseThrow(() -> new ApiException(ErrorCode.INVALID_OTP));
        if (account.getStatus() != AccountStatus.PENDING_VERIFICATION) throw new ApiException(ErrorCode.INVALID_OTP);
        sendCode(account, "REGISTER");
        return new ResendResult(true, "Verification code sent");
    }

    @Transactional
    public Message forgotPassword(ForgotPasswordRequest request) {
        String lookup = identity(request.identity());
        identities.resolve(lookup, request.namespace()).filter(a -> a.getStatus() == AccountStatus.ACTIVE && a.getRole() != AccountRole.ADMIN)
                .ifPresent(account -> sendCode(account, "RESET_PASSWORD"));
        return resetRequestMessage(request);
    }

    static Message resetRequestMessage(ForgotPasswordRequest request) {
        return new Message(request.email() == null ? null : request.email().trim().toLowerCase(Locale.ROOT),
                RESET_REQUEST_MESSAGE);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public AuthResult verify(VerifyOtpRequest request) {
        return verify(request, null);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public AuthResult verify(VerifyOtpRequest request, String userAgent) {
        var otp = verifyCode(request, "REGISTER", AccountStatus.PENDING_VERIFICATION);
        var account = otp.getAccount();
        account.setStatus(AccountStatus.ACTIVE);
        account.setFailedLoginAttempts(0);
        account.setLoginLockedUntil(null);
        return sessions.issue(account, false, userAgent);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public ResetVerification verifyReset(VerifyOtpRequest request) {
        var otp = verifyCode(request, "RESET_PASSWORD", AccountStatus.ACTIVE);
        String grant = SecretTokens.create();
        otp.setResetTokenHash(SecretTokens.hash(grant));
        otp.setResetExpiresAt(clock.instant().plus(RESET_GRANT_LIFETIME));
        return new ResetVerification(grant);
    }

    @Transactional
    public ResendResult resetPassword(ResetPasswordRequest request) {
        validatePassword(request.newPassword(), request.confirmPassword());
        var account = identities.resolve(identity(request.identity()), request.namespace())
                .filter(a -> a.getStatus() == AccountStatus.ACTIVE && a.getRole() != AccountRole.ADMIN)
                .orElseThrow(() -> new ApiException(ErrorCode.INVALID_OTP));
        var grant = otps.findByAccountIdAndResetTokenHash(account.getId(), SecretTokens.hash(request.resetToken()))
                .orElseThrow(() -> new ApiException(ErrorCode.INVALID_OTP));
        if (!"RESET_PASSWORD".equals(grant.getPurpose()) || grant.getUsedAt() == null
                || grant.getResetUsedAt() != null || grant.getResetExpiresAt() == null
                || !grant.getResetExpiresAt().isAfter(clock.instant())) throw new ApiException(ErrorCode.INVALID_OTP);
        account.setPasswordHash(passwords.encode(request.newPassword()));
        account.setFailedLoginAttempts(0);
        account.setLoginLockedUntil(null);
        invalidatePasswordCodes(account.getId());
        sessions.revokeOtherSessions(account.getId(), null);
        return new ResendResult(true, "Password updated. Sign in again on all devices.");
    }

    @Transactional
    public ResendResult changePassword(UUID accountId, UUID sessionId, ChangePasswordRequest request) {
        validatePassword(request.newPassword(), request.confirmPassword());
        var account = accounts.findForUpdateById(accountId)
                .filter(a -> a.getStatus() == AccountStatus.ACTIVE)
                .orElseThrow(() -> new ApiException(ErrorCode.UNAUTHORIZED_ACCESS));
        if (!passwords.matches(request.currentPassword(), account.getPasswordHash()))
            throw new ApiException(ErrorCode.VALIDATION_FAILED, "Current password is incorrect.");
        account.setPasswordHash(passwords.encode(request.newPassword()));
        invalidatePasswordCodes(accountId);
        sessions.revokeOtherSessions(accountId, sessionId);
        return new ResendResult(true, "Password updated. Other sessions have been signed out.");
    }

    private RegistrationOtpEntity verifyCode(VerifyOtpRequest request, String purpose, AccountStatus status) {
        if (!purpose.equals(request.purpose()) || !request.code().matches("[0-9]{6}"))
            throw new ApiException(ErrorCode.INVALID_OTP);
        var account = identities.resolve(identity(request.identity()), request.namespace())
                .filter(a -> a.getStatus() == status && (!"RESET_PASSWORD".equals(purpose) || a.getRole() != AccountRole.ADMIN))
                .orElseThrow(() -> new ApiException(ErrorCode.INVALID_OTP));
        var otp = otps.findFirstByAccountIdAndPurposeOrderBySentAtDesc(account.getId(), purpose)
                .orElseThrow(() -> new ApiException(ErrorCode.INVALID_OTP));
        if (otp.getUsedAt() != null || !otp.getExpiresAt().isAfter(clock.instant()) || otp.getFailedAttempts() >= 5)
            throw new ApiException(ErrorCode.INVALID_OTP);
        if (!otpHasher.matches(account.getId(), purpose, request.code(), otp.getCodeHash(), passwords)) {
            otp.setFailedAttempts(otp.getFailedAttempts() + 1);
            throw new ApiException(ErrorCode.INVALID_OTP);
        }
        otp.setUsedAt(clock.instant());
        return otp;
    }

    private void invalidatePasswordCodes(UUID accountId) {
        otps.findByAccountId(accountId).stream().filter(o -> "RESET_PASSWORD".equals(o.getPurpose()))
                .forEach(o -> { o.setUsedAt(clock.instant()); o.setResetUsedAt(clock.instant()); });
        if (mfaRepository != null) mfaRepository.invalidateChallenges(accountId, clock.instant());
    }

    private String identity(String value) {
        if (value == null || value.isBlank()) throw new ApiException(ErrorCode.VALIDATION_FAILED);
        return value.trim();
    }

    private void validatePassword(String password, String confirm) {
        if (password == null || !password.equals(confirm))
            throw new ApiException(ErrorCode.VALIDATION_FAILED, "Passwords do not match.");
        if (!password.equals(password.trim()))
            throw new ApiException(ErrorCode.VALIDATION_FAILED, "Password cannot start or end with whitespace.");
        if (password.length() < 8 || !password.matches("(?s)(?=.*[A-Za-z])(?=.*[0-9]).*"))
            throw new ApiException(ErrorCode.VALIDATION_FAILED, "Use at least 8 characters, including a letter and a number.");
        if (password.getBytes(StandardCharsets.UTF_8).length > 72)
            throw new ApiException(ErrorCode.VALIDATION_FAILED, "Password is too long. Use at most 72 UTF-8 bytes.");
    }

    @Transactional(noRollbackFor = ApiException.class)
    public AuthResult login(LoginRequest request) {
        return login(request, null);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public AuthResult login(LoginRequest request, String userAgent) {
        var account = authenticate(request);
        var factor = (account.getRole() == AccountRole.ADMIN && mfaRepository != null)
                ? mfaRepository.factor(account.getId())
                : null;
        if ((mfa != null && mfa.requires(account.getRole())) || (factor != null && factor.encryptedSeed() != null))
            throw new AdminMfaException("MFA_REQUIRED", HttpStatus.FORBIDDEN,
                    "Admin multi-factor authentication is required. Start an MFA challenge.");
        return sessions.issue(account, request.rememberMe(), userAgent);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public UUID verifyAdminCredentials(LoginRequest request) {
        var account = authenticate(request);
        if (account.getRole() != AccountRole.ADMIN) throw new ApiException(ErrorCode.INVALID_CREDENTIALS);
        return account.getId();
    }

    private AccountEntity authenticate(LoginRequest request) {
        String identity = request.usernameOrEmail().trim();
        AccountEntity account = identities.resolve(identity, request.identityType())
                .orElseThrow(() -> new ApiException(ErrorCode.INVALID_CREDENTIALS));
        Instant now = clock.instant();
        if (account.getLoginLockedUntil() != null && account.getLoginLockedUntil().isAfter(now))
            throw ApiException.withRetryAfter(ErrorCode.ACCOUNT_TEMP_LOCKED,
                    retryAfterSeconds(now, account.getLoginLockedUntil()));
        if (account.getLoginLockedUntil() != null) {
            account.setLoginLockedUntil(null);
            account.setFailedLoginAttempts(0);
        }
        if (account.getStatus() == AccountStatus.SUSPENDED && account.getSuspensionEndsAt() != null
                && !account.getSuspensionEndsAt().isAfter(now)) {
            administration.releaseExpiredSuspension(account.getId());
        }
        if (account.getStatus() == AccountStatus.SUSPENDED && account.getPasswordHash() != null
                && passwords.matches(request.password(), account.getPasswordHash()))
            throw new ApiException(ErrorCode.ACCOUNT_SUSPENDED, account.getSuspensionReason() == null
                    ? ErrorCode.ACCOUNT_SUSPENDED.getMessage() : account.getSuspensionReason());
        if (account.getStatus() != AccountStatus.ACTIVE || account.getPasswordHash() == null
                || !passwords.matches(request.password(), account.getPasswordHash())) {
            int failures = account.getFailedLoginAttempts() + 1;
            account.setFailedLoginAttempts(failures);
            if (failures >= 5) {
                Instant lockedUntil = now.plus(LOGIN_LOCK);
                account.setLoginLockedUntil(lockedUntil);
                throw ApiException.withRetryAfter(ErrorCode.ACCOUNT_TEMP_LOCKED, retryAfterSeconds(now, lockedUntil));
            }
            throw new ApiException(ErrorCode.INVALID_CREDENTIALS);
        }
        account.setFailedLoginAttempts(0);
        return account;
    }

    public AuthUser me(UUID id) {
        AccountEntity account = accounts.findById(id)
                .orElseThrow(() -> new ApiException(ErrorCode.UNAUTHORIZED_ACCESS));
        if (account.getStatus() != AccountStatus.ACTIVE)
            throw new ApiException(ErrorCode.UNAUTHORIZED_ACCESS);
        return new AuthUser(account.getId(), account.getUsername(), account.getEmail(),
                account.getRole(), account.getStatus().name());
    }

    private void sendCode(AccountEntity account, String purpose) {
        long stageStarted = RegistrationTiming.begin();
        var previous = otps.findFirstByAccountIdAndPurposeOrderBySentAtDesc(account.getId(), purpose);
        Instant checkedAt = clock.instant();
        if (previous.isPresent()) {
            Instant retryAt = previous.get().getSentAt().plus(RESEND_WAIT);
            if (retryAt.isAfter(checkedAt))
                throw ApiException.withRetryAfter(ErrorCode.OTP_RATE_LIMITED, retryAfterSeconds(checkedAt, retryAt));
        }
        previous.ifPresent(code -> { code.setUsedAt(checkedAt); code.setResetUsedAt(checkedAt); });
        RegistrationTiming.record("otp_lookup", stageStarted);
        String code = String.format(Locale.ROOT, "%06d", random.nextInt(1_000_000));
        Instant now = clock.instant();
        var otp = new RegistrationOtpEntity();
        otp.setId(UUID.randomUUID());
        otp.setAccount(account);
        otp.setPurpose(purpose);
        stageStarted = RegistrationTiming.begin();
        otp.setCodeHash(otpHasher.hash(account.getId(), purpose, code));
        RegistrationTiming.record("otp_hash", stageStarted);
        otp.setSentAt(now);
        otp.setExpiresAt(now.plus(OTP_LIFETIME));
        stageStarted = RegistrationTiming.begin();
        otps.save(otp);
        RegistrationTiming.record("otp_save", stageStarted);
        stageStarted = RegistrationTiming.begin();
        mailer.send(account.getEmail(), code, purpose);
        RegistrationTiming.record("smtp_send", stageStarted);
    }

    private static long retryAfterSeconds(Instant now, Instant until) {
        Duration remaining = Duration.between(now, until);
        long seconds = remaining.getSeconds() + (remaining.getNano() > 0 ? 1L : 0L);
        return Math.max(1L, seconds);
    }

}
