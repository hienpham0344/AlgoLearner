package com.algolearner.platform.audit;

import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.servlet.HandlerMapping;

/** Technical security diagnostics only. Never inspect credentials, headers, body, query or raw URL. */
public final class SecurityEventLogger {
    private static final Logger LOG=LoggerFactory.getLogger(SecurityEventLogger.class);
    private SecurityEventLogger() { }
    public static void denied(HttpServletRequest request,int status,String code) {
        String safeCode=code!=null && code.matches("[A-Z][A-Z0-9_]{0,79}")?code:"SECURITY_REJECTED";
        String method=request.getMethod();
        if(method==null || !method.matches("GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS")) method="OTHER";
        LOG.warn("Security request rejected: status={}, code={}, method={}, route={}",status,safeCode,method,route(request));
    }
    public static String route(HttpServletRequest request) {
        Object pattern=request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
        if(pattern==null)return "UNMATCHED";
        String value=pattern.toString();
        return value.length()<=255 && value.matches("/[A-Za-z0-9_/{}/.*:-]*")?value:"UNMATCHED";
    }
}
