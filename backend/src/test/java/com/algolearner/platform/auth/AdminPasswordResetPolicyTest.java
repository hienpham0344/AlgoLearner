package com.algolearner.platform.auth;

import com.algolearner.platform.common.exception.AppException;
import com.algolearner.platform.support.PostgresIntegrationTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import java.time.Clock;
import java.util.UUID;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.verifyNoInteractions;

@SpringBootTest(properties={"logging.level.root=WARN","app.security.jwt-secret=admin-reset-policy-test-only-at-least-32-bytes","app.mail.from=sender@example.test"})
@ActiveProfiles({"internal-auth","test"})
@EnabledIfEnvironmentVariable(named="TEST_DB_URL",matches="jdbc:postgresql:.*")
class AdminPasswordResetPolicyTest extends PostgresIntegrationTest {
    @Autowired AuthService auth;
    @Autowired AccountRepository accounts;
    @Autowired RegistrationOtpRepository otps;
    @Autowired OtpCodeHasher hasher;
    @Autowired PasswordEncoder passwords;
    @Autowired Clock clock;
    @MockBean JavaMailSender sender;

    @Test void fixedAdminForgotPasswordUsesGenericResponseWithoutMailOrCode() {
        var admin=admin();
        var response=auth.forgotPassword(new AuthDtos.ForgotPasswordRequest(admin.getEmail(),null));
        var unknown=auth.forgotPassword(new AuthDtos.ForgotPasswordRequest("unknown@example.test",null));
        assertThat(response.message()).isEqualTo(unknown.message());
        assertThat(otps.findByAccountId(admin.getId())).isEmpty();
        verifyNoInteractions(sender);
    }
    @Test void evenLegacyAdminEmailOtpCannotIssueResetGrant() {
        var admin=admin();var otp=code(admin);
        assertThatThrownBy(()->auth.verifyReset(new AuthDtos.VerifyOtpRequest(admin.getEmail(),null,"654321","RESET_PASSWORD")))
                .isInstanceOfSatisfying(AppException.class,e->assertThat(e.getErrorCode()).isEqualTo("INVALID_OTP"));
        var stored=otps.findById(otp.getId()).orElseThrow();
        assertThat(stored.getUsedAt()).isNull();assertThat(stored.getResetTokenHash()).isNull();
        verifyNoInteractions(sender);
    }
    @Test void legacyAdminResetGrantCannotChangePasswordOrConsumeHistory() {
        var admin=admin();String before=admin.getPasswordHash();var otp=code(admin);String grant=SecretTokens.create();
        otp.setUsedAt(clock.instant());otp.setResetTokenHash(SecretTokens.hash(grant));otp.setResetExpiresAt(clock.instant().plusSeconds(300));otps.saveAndFlush(otp);
        assertThatThrownBy(()->auth.resetPassword(new AuthDtos.ResetPasswordRequest(admin.getEmail(),null,grant,"ChangedPass123!","ChangedPass123!")))
                .isInstanceOfSatisfying(AppException.class,e->assertThat(e.getErrorCode()).isEqualTo("INVALID_OTP"));
        assertThat(accounts.findById(admin.getId()).orElseThrow().getPasswordHash()).isEqualTo(before);
        assertThat(otps.findById(otp.getId()).orElseThrow().getResetUsedAt()).isNull();
        verifyNoInteractions(sender);
    }
    private RegistrationOtpEntity code(AccountEntity admin) { var otp=new RegistrationOtpEntity();otp.setId(UUID.randomUUID());otp.setAccount(admin);otp.setPurpose("RESET_PASSWORD");otp.setCodeHash(hasher.hash(admin.getId(),"RESET_PASSWORD","654321"));otp.setSentAt(clock.instant());otp.setExpiresAt(clock.instant().plusSeconds(600));return otps.saveAndFlush(otp); }
    private AccountEntity admin() { var a=new AccountEntity();a.setId(UUID.randomUUID());a.setUsername("reset"+a.getId().toString().replace("-",""));a.setEmail(a.getUsername()+"@example.test");a.setRole(AccountRole.ADMIN);a.setStatus(AccountStatus.ACTIVE);a.setPasswordHash(passwords.encode("OriginalPass123!"));return accounts.saveAndFlush(a); }
}
