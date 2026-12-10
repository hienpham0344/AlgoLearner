package com.algolearner.platform.auth;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.algolearner.platform.common.exception.ApiException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class RegistrationMailerResendTest {
    private final JavaMailSender smtp = mock(JavaMailSender.class);
    private MockRestServiceServer server;
    private RestClient resendClient;

    @BeforeEach
    void setUp() {
        var builder = RestClient.builder().baseUrl("https://api.resend.com");
        server = MockRestServiceServer.bindTo(builder).build();
        resendClient = builder.build();
    }

    @Test
    void sendsOtpViaHttpsBeforeReportingSuccess() {
        server.expect(requestTo("https://api.resend.com/emails"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer test-resend-key"))
                .andExpect(content().contentType(MediaType.APPLICATION_JSON))
                .andExpect(content().json("""
                        {"from":"AlgoLearner <otp@example.test>","to":"student@example.test",
                         "subject":"AlgoLearner registration code",
                         "text":"Your registration code is 123456. It expires in 10 minutes."}
                        """))
                .andRespond(withSuccess("{\"id\":\"message-id\"}", MediaType.APPLICATION_JSON));

        mailer("AlgoLearner <otp@example.test>").send("student@example.test", "123456");

        server.verify();
        verifyNoInteractions(smtp);
    }

    @Test
    void providerRejectionReturnsDeliveryFailureSynchronously() {
        server.expect(requestTo("https://api.resend.com/emails"))
                .andRespond(withStatus(HttpStatus.FORBIDDEN));

        assertThatThrownBy(() -> mailer("otp@example.test").send("student@example.test", "123456"))
                .isInstanceOf(ApiException.class)
                .extracting("errorCode").isEqualTo("MAIL_DELIVERY_FAILED");
        server.verify();
        verifyNoInteractions(smtp);
    }

    @Test
    void apiKeyWithoutVerifiedSenderIsConfigurationError() {
        assertThatThrownBy(() -> mailer("").send("student@example.test", "123456"))
                .isInstanceOf(ApiException.class)
                .extracting("errorCode").isEqualTo("MAIL_NOT_CONFIGURED");
        verifyNoInteractions(smtp);
    }

    private RegistrationMailer mailer(String senderAddress) {
        return new RegistrationMailer(smtp, "smtp@example.test", true,
                "test-resend-key", senderAddress, resendClient);
    }
}
