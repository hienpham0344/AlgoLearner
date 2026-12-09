package com.algolearner.platform.audit.diagnostic;

import static com.algolearner.platform.audit.diagnostic.SystemLogItem.Service.*;

import com.algolearner.platform.audit.SecurityEventLogger;
import com.algolearner.platform.audit.diagnostic.SystemLogItem.Level;
import com.algolearner.platform.common.security.AccountRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

public final class SystemDiagnosticFilter extends OncePerRequestFilter {
    public static final String HEADER = "X-Correlation-Id";
    private static final String CORRELATION_ATTRIBUTE = SystemDiagnosticFilter.class.getName() + ".correlation";
    private static final String ADMIN_LOGS = "/api/v1/admin/system-logs";
    private static final Pattern SAFE_ID = Pattern.compile("[A-Za-z0-9][A-Za-z0-9_-]{0,119}");
    private static final Pattern UUID_SEGMENT = Pattern.compile("[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}");
    private static final Pattern JUDGE_PROBLEM_ROUTE = Pattern.compile("/api/v1/problems/[^/]+/(run|submissions)(/.*)?");
    private static final Set<String> STATIC_ROUTES = Set.of(
            ADMIN_LOGS, "/api/v1/admin/file-policy", "/api/v1/admin/settings/upload-policy",
            "/api/v1/status", "/api/v1/courses", "/api/v1/classrooms", "/api/v1/problems", "/api/v1/notifications",
            "/api/v1/auth/login", "/api/v1/auth/register", "/api/v1/auth/verify-otp", "/api/v1/auth/resend-otp",
            "/api/v1/auth/forgot-password", "/api/v1/auth/reset-password", "/api/v1/auth/refresh-token", "/api/v1/auth/logout",
            "/api/v1/auth/admin/mfa/challenge", "/api/v1/auth/admin/mfa/enrollment", "/api/v1/auth/admin/mfa/verify",
            "/api/v1/auth/admin/mfa/recovery");
    private final SystemDiagnosticLogService logs;
    private final ObjectProvider<AccountRepository> accounts;

    public SystemDiagnosticFilter(SystemDiagnosticLogService logs, ObjectProvider<AccountRepository> accounts) {
        this.logs = logs;
        this.accounts = accounts;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !requestPath(request).startsWith("/api/v1/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String id = request.getHeader(HEADER);
        if (id == null || !SAFE_ID.matcher(id).matches()) id = UUID.randomUUID().toString();
        request.setAttribute(CORRELATION_ATTRIBUTE, id);
        response.setHeader(HEADER, id);
        long start = System.nanoTime();
        boolean completed = false;
        try {
            chain.doFilter(request, response);
            completed = true;
        } finally {
            int status = completed ? response.getStatus() : Math.max(500, response.getStatus());
            if (!(status < 400 && "GET".equals(request.getMethod()) && ADMIN_LOGS.equals(requestPath(request)))) {
                logRequest(logs, request, "HTTP_API_REQUEST", "API request completed", status,
                        TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start), actorUsername());
            }
        }
    }

    public static void recordException(SystemDiagnosticLogService logs, HttpServletRequest request, int status) {
        if (request.getAttribute(CORRELATION_ATTRIBUTE) != null)
            logRequest(logs, request, "API_EXCEPTION", "API exception handled", status, null, null);
    }

    private static void logRequest(SystemDiagnosticLogService logs, HttpServletRequest request, String event,
                                   String message, int status, Long duration, String username) {
        String method = request.getMethod();
        if (!method.matches("GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|TRACE")) method = "OTHER";
        logs.recordRequest(severity(status), serviceFor(requestPath(request)), event, message,
                (String) request.getAttribute(CORRELATION_ATTRIBUTE), method, safePath(request), status, duration, username);
    }

    static Level severity(int status) {
        return status >= 500 ? Level.ERROR : status >= 400 ? Level.WARN : Level.INFO;
    }

    static SystemLogItem.Service serviceFor(String path) {
        if (under(path, "/api/v1/auth")) return AUTH_SERVICE;
        if (under(path, "/api/v1/judge") || JUDGE_PROBLEM_ROUTE.matcher(path).matches()) return JUDGE_SANDBOX;
        if (under(path, "/api/v1/files") || under(path, "/api/v1/profile/avatar")
                || path.equals("/api/v1/admin/file-policy") || path.equals("/api/v1/admin/settings/upload-policy"))
            return STORAGE_ENGINE;
        for (String scope : new String[]{"classrooms", "assignments", "quizzes", "lessons", "announcements", "courses"}) {
            if (under(path, "/api/v1/" + scope)) return CLASSROOM_LMS;
        }
        return API_GATEWAY;
    }

    private static boolean under(String path, String prefix) {
        return path.equals(prefix) || path.startsWith(prefix + "/");
    }

    private static String requestPath(HttpServletRequest request) {
        return request.getRequestURI().substring(request.getContextPath().length());
    }

    private static String safePath(HttpServletRequest request) {
        String route = SecurityEventLogger.route(request);
        // Keep the registered route and UUID identifiers. Other URL segments may carry private data.
        if (route.equals("UNMATCHED") || !route.startsWith("/api/v1/")) {
            String path = requestPath(request);
            return STATIC_ROUTES.contains(path) ? path : "/api/v1/{unmatched}";
        }
        if (request.getAttribute(HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE) instanceof Map<?, ?> variables) {
            for (var variable : variables.entrySet()) {
                if (variable.getValue() instanceof String value && UUID_SEGMENT.matcher(value).matches())
                    route = route.replace("{" + variable.getKey() + "}", value);
            }
        }
        return route;
    }

    private String actorUsername() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || auth instanceof AnonymousAuthenticationToken) return null;
        try {
            AccountRepository repository = accounts.getIfAvailable();
            return repository == null ? null : repository.account(UUID.fromString(auth.getName()))
                    .map(AccountRepository.Account::username).orElse(null);
        } catch (IllegalArgumentException | org.springframework.dao.DataAccessException unavailable) {
            return null;
        }
    }
}
