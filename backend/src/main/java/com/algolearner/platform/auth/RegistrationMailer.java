package com.algolearner.platform.auth;

import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

@Service
@Profile("internal-auth")
public class RegistrationMailer {
    private static final Logger LOG = LoggerFactory.getLogger(RegistrationMailer.class);
    private static final ExecutorService MAIL_EXECUTOR = Executors.newVirtualThreadPerTaskExecutor();
    private final JavaMailSender sender;
    private final String from;
    private final boolean async;
    private final String resendApiKey;
    private final String resendFrom;
    private final RestClient resendClient;

    public RegistrationMailer(JavaMailSender sender, String from) {
        this(sender, from, false, "", "", createResendClient());
    }

    @Autowired
    public RegistrationMailer(
            JavaMailSender sender,
            @Value("${app.mail.from:}") String from,
            @Value("${app.mail.async:true}") boolean async,
            @Value("${RESEND_API_KEY:}") String resendApiKey,
            @Value("${RESEND_FROM:}") String resendFrom) {
        this(sender, from, async, resendApiKey, resendFrom, createResendClient());
    }

    RegistrationMailer(JavaMailSender sender, String from, boolean async,
            String resendApiKey, String resendFrom, RestClient resendClient) {
        this.sender = sender;
        this.from = from;
        this.async = async;
        this.resendApiKey = resendApiKey;
        this.resendFrom = resendFrom;
        this.resendClient = resendClient;
    }

    public void send(String to, String code) {
        send(to, code, "REGISTER");
    }

    public void send(String to, String code, String purpose) {
        boolean useResend = StringUtils.hasText(resendApiKey);
        String senderAddress = useResend ? resendFrom : from;
        if (!StringUtils.hasText(senderAddress)) throw new ApiException(ErrorCode.MAIL_NOT_CONFIGURED);
        var message = new SimpleMailMessage();
        message.setFrom(senderAddress);
        message.setTo(to);
        String action = "RESET_PASSWORD".equals(purpose) ? "password reset" : "registration";
        message.setSubject("AlgoLearner " + action + " code");
        message.setText("Your " + action + " code is " + code + ". It expires in 10 minutes.");
        if (useResend) {
            deliverViaResend(message);
            return;
        }
        if (!async) {
            deliverSync(message);
            return;
        }
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    CompletableFuture.runAsync(() -> deliverAsync(message), MAIL_EXECUTOR);
                }
            });
        } else {
            CompletableFuture.runAsync(() -> deliverAsync(message), MAIL_EXECUTOR);
        }
    }

    private void deliverViaResend(SimpleMailMessage message) {
        try {
            resendClient.post().uri("/emails")
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + resendApiKey.trim())
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("from", message.getFrom(), "to", message.getTo()[0],
                            "subject", message.getSubject(), "text", message.getText()))
                    .retrieve().toBodilessEntity();
        } catch (RestClientException ex) {
            LOG.warn("Verification email API delivery failed: {}", ex.getClass().getSimpleName());
            throw new ApiException(ErrorCode.MAIL_DELIVERY_FAILED);
        }
    }

    private static RestClient createResendClient() {
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5)).build());
        factory.setReadTimeout(Duration.ofSeconds(10));
        return RestClient.builder().baseUrl("https://api.resend.com")
                .requestFactory(factory).build();
    }

    private void deliverSync(SimpleMailMessage message) {
        try {
            sender.send(message);
        } catch (MailException ex) {
            LOG.warn("Verification email delivery failed: {}", ex.getClass().getSimpleName());
            throw new ApiException(ErrorCode.MAIL_DELIVERY_FAILED);
        }
    }

    private void deliverAsync(SimpleMailMessage message) {
        try {
            sender.send(message);
        } catch (MailException ex) {
            LOG.warn("Async verification email delivery failed: {}", ex.getClass().getSimpleName());
        }
    }
}
