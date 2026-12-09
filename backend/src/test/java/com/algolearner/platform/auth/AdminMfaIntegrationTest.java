package com.algolearner.platform.auth;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.MockMvcPrint;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

/** FR-ADM-001 AC-09/10: real password/session/database flow, deterministic clock only. */
@SpringBootTest(properties={
        "app.security.jwt-secret=admin-mfa-test-only-jwt-secret-more-than-thirty-two-bytes",
        "app.security.admin-mfa-required=true",
        "app.security.mfa-encryption-key=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
})
@AutoConfigureMockMvc(print=MockMvcPrint.NONE)
@ActiveProfiles({"internal-auth","test"})
@Import(AdminMfaIntegrationTest.TimeConfiguration.class)
@EnabledIfEnvironmentVariable(named="TEST_DB_URL",matches="jdbc:postgresql:.*")
class AdminMfaIntegrationTest extends com.algolearner.platform.support.PostgresIntegrationTest {
    private static final String PASSWORD="MfaPassword123!";
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired AccountRepository accounts;
    @Autowired AuthSessionRepository sessions;
    @Autowired PasswordEncoder passwords;
    @Autowired JdbcTemplate jdbc;
    @Autowired TestClock clock;
    @Autowired JwtEncoder encoder;
    @MockBean JavaMailSender mail;
    private AccountEntity admin;

    @BeforeEach void account() {
        clock.current=Instant.parse("2026-12-04T01:00:00Z");
        admin=new AccountEntity();admin.setId(UUID.randomUUID());admin.setRole(AccountRole.ADMIN);
        admin.setStatus(AccountStatus.ACTIVE);admin.setUsername("mfa"+UUID.randomUUID().toString().replace("-",""));
        admin.setEmail(admin.getUsername()+"@example.test");admin.setPasswordHash(passwords.encode(PASSWORD));
        admin=accounts.saveAndFlush(admin);
    }

    @Test void passwordAloneNeverIssuesAdminSessionAndEnrollmentIsRequiredBeforeTokens() throws Exception {
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(login())))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.errorCode").value("MFA_REQUIRED"))
                .andExpect(header().doesNotExist("Set-Cookie"));
        assertThat(sessions.findByAccountIdAndRevokedAtIsNull(admin.getId())).isEmpty();
        String challenge=challenge();
        assertThat(sessions.findByAccountIdAndRevokedAtIsNull(admin.getId())).isEmpty();
        var seed=enrollment(challenge);
        String encrypted=jdbc.queryForObject("SELECT pending_seed FROM tbl_admin_mfa_challenge WHERE token_hash=?",String.class,SecretTokens.hash(challenge));
        assertThat(encrypted).isNotEqualTo(seed);
        var verified=verify(challenge,code(seed),200);
        assertThat(verified.at("/data/recoveryCodes")).hasSize(10);
        String access=verified.at("/data/authentication/token").asText();
        mvc.perform(get("/api/v1/auth/me").header("Authorization","Bearer "+access)).andExpect(status().isOk());
        assertThat(sessions.findByAccountIdAndRevokedAtIsNull(admin.getId())).singleElement()
                .satisfies(s->assertThat(s.getMfaVerifiedAt()).isEqualTo(clock.instant()));
        verify(challenge,code(seed),401);
        mvc.perform(post("/api/v1/auth/admin/mfa/enrollment").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(Map.of("challengeToken",challenge)))).andExpect(status().isUnauthorized());
    }

    @Test void replayAndExpiredChallengeCannotCreateSession() throws Exception {
        String first=challenge();String seed=enrollment(first);verify(first,code(seed),200);
        String replay=challenge();verify(replay,code(seed),401);
        clock.current=clock.current.plusSeconds(30);
        verify(replay,code(seed),200);
        String expired=challenge();clock.current=clock.current.plusSeconds(300);
        verify(expired,code(seed),401);
        assertThat(sessions.findByAccountIdAndRevokedAtIsNull(admin.getId())).hasSize(2);
    }

    @Test void fiveFailuresLockAcrossFreshChallengesAndRecoverAfterLockExpires() throws Exception {
        String first=challenge();String seed=enrollment(first);verify(first,code(seed),200);
        for(int i=0;i<5;i++) {
            String token=challenge();verify(token,"not-a-code",401);
        }
        mvc.perform(post("/api/v1/auth/admin/mfa/challenge").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(login()))).andExpect(status().isUnauthorized());
        assertThat(jdbc.queryForObject("SELECT failed_attempts FROM tbl_admin_mfa_factor WHERE account_id=?",Integer.class,admin.getId())).isEqualTo(5);
        assertThat(jdbc.queryForList(
                "SELECT outcome FROM tbl_audit_log WHERE actor_id=? AND action='ADMIN_MFA_FAILED'",
                String.class, admin.getId())).containsExactly("FAILURE", "FAILURE", "FAILURE", "FAILURE", "FAILURE");
        clock.current=clock.current.plusSeconds(901);
        verify(challenge(),code(seed),200);
    }

    @Test void recoveryIsSingleUseAndFactorChangeRequiresBothPasswordAndCurrentFactor() throws Exception {
        String first=challenge();String seed=enrollment(first);JsonNode enrolled=verify(first,code(seed),200);
        String recovery=enrolled.at("/data/recoveryCodes/0").asText();
        String token=challenge();JsonNode recovered=verify(token,recovery,200);
        String access=recovered.at("/data/authentication/token").asText();
        verify(challenge(),recovery,401);
        mvc.perform(post("/api/v1/auth/admin/mfa/change").header("Authorization","Bearer "+access)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(Map.of("currentPassword",PASSWORD,"code","wrong"))))
                .andExpect(status().isUnauthorized());
        String secondRecovery=enrolled.at("/data/recoveryCodes/1").asText();
        var change=mvc.perform(post("/api/v1/auth/admin/mfa/change").header("Authorization","Bearer "+access)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(Map.of("currentPassword",PASSWORD,"code",secondRecovery))))
                .andExpect(status().isOk()).andReturn();
        String replacement=json.readTree(change.getResponse().getContentAsString()).at("/data/challengeToken").asText();
        String next=enrollment(replacement);assertThat(next).isNotEqualTo(seed);
        verify(replacement,code(next),200);
        mvc.perform(get("/api/v1/auth/me").header("Authorization","Bearer "+access)).andExpect(status().isUnauthorized());
        verify(challenge(),enrolled.at("/data/recoveryCodes/2").asText(),401);
    }

    @Test void legacyAdminAccessAndRefreshSessionsAreRejected() throws Exception {
        String raw=SecretTokens.create();var legacy=new AuthSessionEntity();legacy.setId(UUID.randomUUID());
        legacy.setAccount(admin);legacy.setRefreshHash(SecretTokens.hash(raw));legacy.setExpiresAt(clock.instant().plusSeconds(3600));
        sessions.saveAndFlush(legacy);
        String access=encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(),
                JwtClaimsSet.builder().issuer("https://algolearner.local").audience(List.of("algolearner"))
                        .subject(admin.getId().toString()).claim("sid",legacy.getId().toString())
                        .issuedAt(clock.instant()).expiresAt(clock.instant().plusSeconds(900)).build())).getTokenValue();
        mvc.perform(get("/api/v1/auth/me").header("Authorization","Bearer "+access)).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/auth/refresh-token").cookie(new jakarta.servlet.http.Cookie("algolearner_refresh",raw))
                .header("X-Requested-With","XMLHttpRequest")).andExpect(status().isUnauthorized());
    }

    @Test void studentCannotObtainMfaChallengeAndChallengeIsNotAnApiBearerToken() throws Exception {
        String token=challenge();
        mvc.perform(get("/api/v1/admin/accounts").header("Authorization","Bearer "+token)).andExpect(status().isUnauthorized());
        admin.setRole(AccountRole.STUDENT);accounts.saveAndFlush(admin);
        mvc.perform(post("/api/v1/auth/admin/mfa/challenge").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(login()))).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(login())))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.token").isNotEmpty());
    }

    @Test void concurrentVerificationConsumesChallengeOnlyOnce() throws Exception {
        String first=challenge();String seed=enrollment(first);verify(first,code(seed),200);
        clock.current=clock.current.plusSeconds(30);
        String token=challenge();String value=code(seed);
        var ready=new java.util.concurrent.CountDownLatch(2);
        var start=new java.util.concurrent.CountDownLatch(1);
        try(var pool=java.util.concurrent.Executors.newFixedThreadPool(2)) {
            java.util.concurrent.Callable<Integer> call=()-> {
                ready.countDown();
                if(!start.await(10,java.util.concurrent.TimeUnit.SECONDS)) throw new AssertionError("Concurrent verification did not start");
                return mvc.perform(post("/api/v1/auth/admin/mfa/verify").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsBytes(Map.of("challengeToken",token,"code",value)))).andReturn().getResponse().getStatus();
            };
            var a=pool.submit(call);var b=pool.submit(call);
            assertThat(ready.await(10,java.util.concurrent.TimeUnit.SECONDS)).isTrue();start.countDown();
            assertThat(List.of(a.get(20,java.util.concurrent.TimeUnit.SECONDS),b.get(20,java.util.concurrent.TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(200,401);
        }
        assertThat(sessions.findByAccountIdAndRevokedAtIsNull(admin.getId())).hasSize(2);
    }

    @Test void passwordChangeInvalidatesPasswordVerifiedPendingChallenges() throws Exception {
        String first=challenge();String seed=enrollment(first);
        String access=verify(first,code(seed),200).at("/data/authentication/token").asText();
        String pending=challenge();
        mvc.perform(post("/api/v1/auth/change-password").header("Authorization","Bearer "+access)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(Map.of(
                        "currentPassword",PASSWORD,"newPassword","UpdatedMfaPassword123!","confirmPassword","UpdatedMfaPassword123!"))))
                .andExpect(status().isOk());
        clock.current=clock.current.plusSeconds(30);
        verify(pending,code(seed),401);
    }

    private Map<String,Object> login() { return Map.of("usernameOrEmail",admin.getUsername(),"password",PASSWORD,"rememberMe",false); }
    private String challenge() throws Exception {
        var result=mvc.perform(post("/api/v1/auth/admin/mfa/challenge").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(login()))).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"))
                .andExpect(header().doesNotExist("Set-Cookie")).andReturn();
        return json.readTree(result.getResponse().getContentAsString()).at("/data/challengeToken").asText();
    }
    private String enrollment(String challenge) throws Exception {
        var result=mvc.perform(post("/api/v1/auth/admin/mfa/enrollment").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(Map.of("challengeToken",challenge)))).andExpect(status().isOk()).andReturn();
        return json.readTree(result.getResponse().getContentAsString()).at("/data/secret").asText();
    }
    private JsonNode verify(String token,String code,int status) throws Exception {
        MvcResult result=mvc.perform(post("/api/v1/auth/admin/mfa/verify").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(Map.of("challengeToken",token,"code",code)))).andExpect(status().is(status)).andReturn();
        if(status!=200) assertThat(result.getResponse().getHeader("Set-Cookie")).isNull();
        return json.readTree(result.getResponse().getContentAsString());
    }
    private String code(String seed) { return TotpCodes.code(seed,clock.instant().getEpochSecond()/30); }
    @TestConfiguration static class TimeConfiguration { @Bean @Primary TestClock mfaClock() { return new TestClock(); } }
    static final class TestClock extends Clock {
        Instant current=Instant.parse("2026-12-04T01:00:00Z");
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return current; }
    }
}
