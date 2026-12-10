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

class RegistrationMailerBrevoTest {
    private final JavaMailSender smtp = mock(JavaMailSender.class);
    private MockRestServiceServer brevoServer;
    private MockRestServiceServer resendServer;
    private RestClient brevoClient;
    private RestClient resendClient;

    @BeforeEach
    void setUp() {
        var brevoBuilder = RestClient.builder().baseUrl("https://api.brevo.com");
        brevoServer = MockRestServiceServer.bindTo(brevoBuilder).build();
        brevoClient = brevoBuilder.build();
        var resendBuilder = RestClient.builder().baseUrl("https://api.resend.com");
        resendServer = MockRestServiceServer.bindTo(resendBuilder).build();
        resendClient = resendBuilder.build();
    }

    @Test
    void sendsOtpViaBrevoEvenWhenResendKeyIsStillConfigured() {
        brevoServer.expect(requestTo("https://api.brevo.com/v3/smtp/email"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("api-key", "test-brevo-key"))
                .andExpect(content().contentType(MediaType.APPLICATION_JSON))
                .andExpect(content().json("""
                        {"sender":{"name":"AlgoLearner","email":"owner@gmail.com"},
                         "to":[{"email":"student@example.test"}],
                         "subject":"AlgoLearner registration code",
                         "textContent":"Your registration code is 123456. It expires in 10 minutes."}
                        """))
                .andRespond(withSuccess("{\"messageId\":\"test-id\"}", MediaType.APPLICATION_JSON));

        mailer("owner@gmail.com").send("student@example.test", "123456");

        brevoServer.verify();
        resendServer.verify();
        verifyNoInteractions(smtp);
    }

    @Test
    void providerRejectionReturnsDeliveryFailureBeforeRegistrationSucceeds() {
        brevoServer.expect(requestTo("https://api.brevo.com/v3/smtp/email"))
                .andRespond(withStatus(HttpStatus.FORBIDDEN));

        assertThatThrownBy(() -> mailer("owner@gmail.com").send("student@example.test", "123456"))
                .isInstanceOf(ApiException.class)
                .extracting("errorCode").isEqualTo("MAIL_DELIVERY_FAILED");
        brevoServer.verify();
        verifyNoInteractions(smtp);
    }

    @Test
    void apiKeyWithoutSenderIsConfigurationError() {
        assertThatThrownBy(() -> mailer("").send("student@example.test", "123456"))
                .isInstanceOf(ApiException.class)
                .extracting("errorCode").isEqualTo("MAIL_NOT_CONFIGURED");
        brevoServer.verify();
        verifyNoInteractions(smtp);
    }

    private RegistrationMailer mailer(String senderAddress) {
        return new RegistrationMailer(smtp, "smtp@example.test", true,
                "test-resend-key", "onboarding@resend.dev", "test-brevo-key", senderAddress,
                resendClient, brevoClient);
    }
}
