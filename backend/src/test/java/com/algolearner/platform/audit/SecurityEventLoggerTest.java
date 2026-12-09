package com.algolearner.platform.audit;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.servlet.HandlerMapping;
import static org.assertj.core.api.Assertions.*;

class SecurityEventLoggerTest {
    @Test void technicalSecurityFailureNeverIncludesBodyTokensQueryOrRawPath() {
        var logger=(Logger)LoggerFactory.getLogger(SecurityEventLogger.class);
        var capture=new ListAppender<ILoggingEvent>();capture.start();logger.addAppender(capture);
        try {
            var request=new MockHttpServletRequest("POST","/api/v1/auth/DO_NOT_LOG_RAW_PATH");
            request.setContent("{\"password\":\"DO_NOT_LOG_PASSWORD\",\"otp\":\"DO_NOT_LOG_OTP\"}".getBytes(java.nio.charset.StandardCharsets.UTF_8));
            request.setQueryString("token=DO_NOT_LOG_QUERY");request.addHeader("Authorization","Bearer DO_NOT_LOG_TOKEN");
            request.setAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE,"/api/v1/auth/{operation}");
            SecurityEventLogger.denied(request,401,"INVALID_CREDENTIALS");
            assertThat(capture.list).hasSize(1);
            assertThat(capture.list.getFirst().getFormattedMessage()).contains("401","INVALID_CREDENTIALS","/api/v1/auth/{operation}")
                    .doesNotContain("DO_NOT_LOG");
            assertThat(capture.list.getFirst().getThrowableProxy()).isNull();
        } finally { logger.detachAppender(capture);capture.stop(); }
    }

    @Test void unmatchedRoutesAndInjectedCodesAreNotCopiedToLogs() {
        var logger=(Logger)LoggerFactory.getLogger(SecurityEventLogger.class);
        var capture=new ListAppender<ILoggingEvent>();capture.start();logger.addAppender(capture);
        try {
            var request=new MockHttpServletRequest("POST","/api/v1/private/RAW_SECRET");
            SecurityEventLogger.denied(request,403,"code\nINJECTED");
            assertThat(capture.list.getFirst().getFormattedMessage()).contains("UNMATCHED","SECURITY_REJECTED")
                    .doesNotContain("RAW_SECRET","INJECTED","\n");
        } finally { logger.detachAppender(capture);capture.stop(); }
    }
}
