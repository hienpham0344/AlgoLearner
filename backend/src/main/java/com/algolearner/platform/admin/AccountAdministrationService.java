package com.algolearner.platform.admin;

import com.algolearner.platform.audit.AccountAuditEntity;
import com.algolearner.platform.audit.AccountAuditRepository;
import com.algolearner.platform.audit.AuditService;
import com.algolearner.platform.auth.*;
import com.algolearner.platform.common.dto.PageResponse;
import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.*;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import static com.algolearner.platform.admin.AccountAdminDtos.*;

@Service
@Profile("internal-auth")
@Transactional(readOnly = true)
public class AccountAdministrationService {
    private static final Set<String> VALID_STATUS_FILTERS = Set.of(
            "PENDING_VERIFICATION", "ACTIVE", "TEMPORARILY_LOCKED", "SUSPENDED", "DEACTIVATED");
    private static final Map<String, String> SORT_COLUMNS = Map.of(
            "createdAt", "a.created_at",
            "username", "a.username",
            "fullName", "a.full_name",
            "email", "a.email",
            "role", "a.role",
            "status", "a.status");

    private final AccountRepository accounts;
    private final AuthSessionService sessions;
    private final AccountAuditRepository audits;
    private final PasswordEncoder passwords;
    private final Clock clock;
    private final NamedParameterJdbcTemplate jdbc;
    private final AuditService unifiedAudit;

    @Autowired
    public AccountAdministrationService(AccountRepository accounts, AuthSessionService sessions,
            AccountAuditRepository audits, PasswordEncoder passwords, Clock clock,
            NamedParameterJdbcTemplate jdbc, AuditService unifiedAudit) {
        this.accounts = accounts;
        this.sessions = sessions;
        this.audits = audits;
        this.passwords = passwords;
        this.clock = clock;
        this.jdbc = jdbc;
        this.unifiedAudit = unifiedAudit;
    }

    public AccountAdministrationService(AccountRepository accounts, AuthSessionService sessions,
            AccountAuditRepository audits, PasswordEncoder passwords, Clock clock) {
        this(accounts, sessions, audits, passwords, clock, null, null);
    }

    public AccountAdministrationService(AccountRepository accounts, AuthSessionService sessions,
            AccountAuditRepository audits, PasswordEncoder passwords, Clock clock, NamedParameterJdbcTemplate jdbc) {
        this(accounts, sessions, audits, passwords, clock, jdbc, null);
    }

    @Transactional
    public AccountView createAccount(UUID actorId, CreateAccountRequest input) {
        var actor = requireActiveAdmin(actorId);
        var role = input.role();
        if (role != AccountRole.STUDENT && role != AccountRole.TEACHER) {
            throw new ApiException(ErrorCode.FORBIDDEN_OPERATION,
                    "Admin accounts cannot be created through account administration.");
        }

        try {
            AccountIdentityRegistration.validateUsername(input.username());
        } catch (ApiException ex) {
            throw new InvalidAccountFieldException("username", ex.getMessage());
        }
        String username = input.username().trim();
        String email = normalizeEmail(input.email());
        String fullName = normalizeFullName(input.fullName());
        validatePassword(input.password());

        AccountIdentityRegistration.lock(accounts, email, username);
        if (AccountIdentityRegistration.conflicts(accounts, email, username)) {
            throw new ApiException(ErrorCode.ACCOUNT_ALREADY_EXISTS);
        }

        var account = new AccountEntity();
        account.setId(UUID.randomUUID());
        account.setUsername(username);
        account.setEmail(email);
        account.setFullName(fullName);
        account.setRole(role);
        account.setStatus(AccountStatus.ACTIVE);
        account.setPasswordHash(passwords.encode(input.password()));
        account.setFailedLoginAttempts(0);

        AccountEntity saved;
        try {
            saved = accounts.saveAndFlush(account);
        } catch (DataIntegrityViolationException ex) {
            throw new ApiException(ErrorCode.ACCOUNT_ALREADY_EXISTS);
        }
        audit(actor, saved, "CREATE", "Created " + role.name() + " account");
        return view(saved, 0L);
    }

    @Transactional
    public PageResponse<AccountView> list(UUID actorId, Pageable pageable) {
        return list(actorId, null, null, null, pageable);
    }

    @Transactional
    public PageResponse<AccountView> list(UUID actorId, String q, AccountRole role, String status,
            Pageable pageable) {
        requireActiveAdmin(actorId);
        releaseExpiredSuspensions();
        String query = normalizeQuery(q);
        String normalizedStatus = normalizeStatusFilter(status);
        if (query == null && role == null && normalizedStatus == null) {
            Page<AccountEntity> page = accounts.findAll(pageable);
            Map<UUID, Long> violationCounts = activeViolationCounts(
                    page.getContent().stream().map(AccountEntity::getId).toList());
            return PageResponse.fromPage(page.map(account -> view(account, violationCounts.getOrDefault(account.getId(), 0L))));
        }
        if (jdbc == null) {
            return listFilteredInMemory(query, role, normalizedStatus, pageable);
        }
        return listFilteredJdbc(query, role, normalizedStatus, pageable);
    }

    @Transactional
    public AccountView suspend(UUID actorId, UUID targetId, SuspendRequest input) {
        var actor = requireActiveAdmin(actorId);
        var target = target(targetId);
        if (target.getRole() == AccountRole.ADMIN || target.getStatus() != AccountStatus.ACTIVE)
            throw new ApiException(ErrorCode.INVALID_REQUEST, "Only active Student or Teacher accounts can be suspended.");
        String reason = validateRequiredAuditReason(input == null ? null : input.reason());
        if (input.endsAt() != null && !input.endsAt().isAfter(clock.instant()))
            throw new ApiException(ErrorCode.VALIDATION_FAILED);
        target.setStatus(AccountStatus.SUSPENDED);
        target.setSuspensionReason(reason);
        target.setSuspensionEndsAt(input.endsAt());
        sessions.revokeOtherSessions(targetId, null);
        audit(actor, target, "SUSPEND", reason);
        return view(target);
    }

    @Transactional
    public AccountView unsuspend(UUID actorId, UUID targetId) {
        return unsuspend(actorId, targetId, null);
    }

    @Transactional
    public AccountView unsuspend(UUID actorId, UUID targetId, String reason) {
        var actor = requireActiveAdmin(actorId);
        var target = target(targetId);
        if (target.getStatus() != AccountStatus.SUSPENDED)
            throw new ApiException(ErrorCode.INVALID_REQUEST, "Account is not suspended.");
        String cleanReason = normalizeOptionalReason(reason);
        target.setStatus(AccountStatus.ACTIVE);
        target.setSuspensionReason(null);
        target.setSuspensionEndsAt(null);
        audit(actor, target, "UNSUSPEND", cleanReason);
        return view(target);
    }

    @Transactional
    public AccountView reactivate(UUID actorId, UUID targetId) {
        return reactivate(actorId, targetId, null);
    }

    @Transactional
    public AccountView reactivate(UUID actorId, UUID targetId, String reason) {
        var actor = requireActiveAdmin(actorId);
        var target = target(targetId);
        if (target.getStatus() != AccountStatus.DEACTIVATED)
            throw new ApiException(ErrorCode.INVALID_REQUEST, "Account is not deactivated.");
        String cleanReason = normalizeOptionalReason(reason);
        target.setStatus(AccountStatus.ACTIVE);
        audit(actor, target, "REACTIVATE", cleanReason);
        return view(target);
    }

    @Transactional
    public AccountView deactivateByAdmin(UUID actorId, UUID targetId) {
        var actor = requireActiveAdmin(actorId);
        var target = target(targetId);
        if (target.getRole() == AccountRole.ADMIN || target.getStatus() != AccountStatus.ACTIVE)
            throw new ApiException(ErrorCode.INVALID_REQUEST, "Only active Student or Teacher accounts can be deactivated.");
        target.setStatus(AccountStatus.DEACTIVATED);
        target.setSuspensionReason(null);
        target.setSuspensionEndsAt(null);
        sessions.revokeOtherSessions(targetId, null);
        audit(actor, target, "DEACTIVATE", null);
        return view(target);
    }

    @Transactional
    public void deactivate(UUID actorId, String currentPassword, boolean confirmed) {
        var target = target(actorId);
        if (!confirmed || target.getRole() == AccountRole.ADMIN || target.getStatus() != AccountStatus.ACTIVE
                || target.getPasswordHash() == null || !passwords.matches(currentPassword, target.getPasswordHash()))
            throw new ApiException(ErrorCode.VALIDATION_FAILED, "Password and confirmation are required.");
        target.setStatus(AccountStatus.DEACTIVATED);
        sessions.revokeOtherSessions(actorId, null);
        audit(target, target, "DEACTIVATE", null);
    }

    @Transactional
    public void releaseExpiredSuspension(UUID id) {
        var account = accounts.findForUpdateById(id).orElse(null);
        if (account != null) releaseIfExpired(account, clock.instant());
    }

    @Scheduled(fixedDelayString = "${app.auth.suspension-cleanup-ms:60000}")
    @Transactional
    public void releaseExpiredSuspensions() {
        Instant now = clock.instant();
        var expired = accounts.findByStatusAndSuspensionEndsAtLessThanEqual(AccountStatus.SUSPENDED, now);
        if (expired.isEmpty()) return;
        for (var account : expired)
            releaseIfExpired(account, now);
        accounts.flush();
    }

    private void releaseIfExpired(AccountEntity account, Instant now) {
        if (account.getStatus() == AccountStatus.SUSPENDED && account.getSuspensionEndsAt() != null
                && !account.getSuspensionEndsAt().isAfter(now)) {
            account.setStatus(AccountStatus.ACTIVE);
            account.setSuspensionReason(null);
            account.setSuspensionEndsAt(null);
            audit(null, account, "AUTO_UNSUSPEND", "Suspension expired");
        }
    }

    private PageResponse<AccountView> listFilteredJdbc(String q, AccountRole role, String status,
            Pageable pageable) {
        Instant now = clock.instant();
        var params = new HashMap<String, Object>();
        params.put("now", Timestamp.from(now));
        var where = new StringBuilder(" WHERE 1=1");
        if (q != null) {
            where.append(" AND (strpos(lower(a.username), lower(:q)) > 0")
                    .append(" OR strpos(lower(a.email), lower(:q)) > 0")
                    .append(" OR strpos(lower(COALESCE(a.full_name, '')), lower(:q)) > 0)");
            params.put("q", q);
        }
        if (role != null) {
            where.append(" AND a.role = :role");
            params.put("role", role.name());
        }
        if (status != null) {
            switch (status) {
                case "ACTIVE" -> where.append(" AND a.status = 'ACTIVE' AND (a.login_locked_until IS NULL OR a.login_locked_until <= :now)");
                case "TEMPORARILY_LOCKED" -> where.append(" AND a.status = 'ACTIVE' AND a.login_locked_until IS NOT NULL AND a.login_locked_until > :now");
                default -> {
                    where.append(" AND a.status = :status");
                    params.put("status", status);
                }
            }
        }
        long total = Objects.requireNonNullElse(
                jdbc.queryForObject("SELECT COUNT(*) FROM tbl_account a" + where, params, Long.class), 0L);
        int size = Math.min(Math.max(pageable.getPageSize(), 1), 100);
        int pageNumber = Math.max(pageable.getPageNumber(), 0);
        params.put("limit", size);
        params.put("offset", (long) pageNumber * size);
        String orderBy = buildOrderBy(pageable.getSort());
        List<AccountView> rows = jdbc.query(
                """
                SELECT a.id, a.username, a.full_name, a.email, a.role, a.status,
                       a.suspension_reason, a.suspension_ends_at, a.login_locked_until, a.created_at,
                       COALESCE(v.active_count, 0) AS active_violation_count
                FROM tbl_account a
                LEFT JOIN LATERAL (
                    SELECT COUNT(*) AS active_count
                    FROM tbl_account_violation av
                    WHERE av.target_account_id = a.id AND av.revoked_at IS NULL
                ) v ON true
                """ + where + " ORDER BY " + orderBy + " LIMIT :limit OFFSET :offset",
                params,
                (rs, rowNum) -> {
                    Timestamp suspensionEnds = rs.getTimestamp("suspension_ends_at");
                    Timestamp loginLocked = rs.getTimestamp("login_locked_until");
                    Instant loginLockedUntil = loginLocked == null ? null : loginLocked.toInstant();
                    String dbStatus = rs.getString("status");
                    String effectiveStatus = computeEffectiveStatus(dbStatus, loginLockedUntil, now);
                    return new AccountView(
                            rs.getObject("id", UUID.class),
                            rs.getString("username"),
                            rs.getString("full_name"),
                            rs.getString("email"),
                            AccountRole.valueOf(rs.getString("role")),
                            effectiveStatus,
                            rs.getString("suspension_reason"),
                            suspensionEnds == null ? null : suspensionEnds.toInstant(),
                            loginLockedUntil,
                            rs.getLong("active_violation_count"),
                            rs.getTimestamp("created_at").toInstant());
                });
        return PageResponse.fromPage(new PageImpl<>(rows, PageRequest.of(pageNumber, size, pageable.getSort()), total));
    }

    private PageResponse<AccountView> listFilteredInMemory(String q, AccountRole role, String status,
            Pageable pageable) {
        String lowerQ = q == null ? null : q.toLowerCase(Locale.ROOT);
        List<AccountView> filtered = accounts.findAll(pageable.getSort()).stream()
                .map(account -> view(account, 0L))
                .filter(v -> role == null || v.role() == role)
                .filter(v -> status == null || v.status().equals(status))
                .filter(v -> lowerQ == null
                        || (v.username() != null && v.username().toLowerCase(Locale.ROOT).contains(lowerQ))
                        || (v.email() != null && v.email().toLowerCase(Locale.ROOT).contains(lowerQ))
                        || (v.fullName() != null && v.fullName().toLowerCase(Locale.ROOT).contains(lowerQ)))
                .toList();
        int size = Math.min(Math.max(pageable.getPageSize(), 1), 100);
        int pageNumber = Math.max(pageable.getPageNumber(), 0);
        int start = Math.min(pageNumber * size, filtered.size());
        int end = Math.min(start + size, filtered.size());
        return PageResponse.fromPage(new PageImpl<>(
                filtered.subList(start, end), PageRequest.of(pageNumber, size, pageable.getSort()), filtered.size()));
    }

    private Map<UUID, Long> activeViolationCounts(Collection<UUID> ids) {
        if (jdbc == null || ids == null || ids.isEmpty()) return Map.of();
        var counts = new HashMap<UUID, Long>();
        jdbc.query(
                "SELECT target_account_id, COUNT(*) AS cnt FROM tbl_account_violation "
                        + "WHERE revoked_at IS NULL AND target_account_id IN (:ids) GROUP BY target_account_id",
                Map.of("ids", ids),
                rs -> {
                    counts.put(rs.getObject("target_account_id", UUID.class), rs.getLong("cnt"));
                });
        return counts;
    }

    private static String buildOrderBy(Sort sort) {
        if (sort == null || sort.isUnsorted()) return "a.created_at DESC, a.id";
        var clauses = new ArrayList<String>();
        for (Sort.Order order : sort) {
            String column = SORT_COLUMNS.get(order.getProperty());
            if (column != null) {
                clauses.add(column + (order.isAscending() ? " ASC" : " DESC"));
            }
        }
        if (clauses.isEmpty()) return "a.created_at DESC, a.id";
        clauses.add("a.id");
        return String.join(", ", clauses);
    }

    private static String normalizeQuery(String q) {
        if (q == null || q.isBlank()) return null;
        String trimmed = q.trim();
        if (trimmed.length() > 255) throw new ApiException(ErrorCode.VALIDATION_FAILED, "Search query is too long.");
        return trimmed;
    }

    private static String normalizeStatusFilter(String status) {
        if (status == null || status.isBlank()) return null;
        String normalized = status.trim().toUpperCase(Locale.ROOT);
        if (!VALID_STATUS_FILTERS.contains(normalized)) {
            throw new ApiException(ErrorCode.VALIDATION_FAILED, "Unsupported account status filter.");
        }
        return normalized;
    }

    private static String validateRequiredAuditReason(String reason) {
        if (reason == null || reason.isBlank()) {
            throw new ApiException(ErrorCode.VALIDATION_FAILED, "Reason must be at least 6 characters.");
        }
        return validateAuditReasonText(reason.trim());
    }

    private static String normalizeOptionalReason(String reason) {
        if (reason == null || reason.isBlank()) return null;
        return validateAuditReasonText(reason.trim());
    }

    private static String validateAuditReasonText(String clean) {
        if (clean.length() < 6 || clean.length() > 500 || distinctAlphanumericCount(clean) < 2) {
            throw new ApiException(ErrorCode.VALIDATION_FAILED,
                    "Reason must be between 6 and 500 characters and contain meaningful detail.");
        }
        return clean;
    }

    private static long distinctAlphanumericCount(String text) {
        return text.codePoints()
                .filter(Character::isLetterOrDigit)
                .map(Character::toLowerCase)
                .distinct()
                .count();
    }

    private static String normalizeFullName(String fullName) {
        if (fullName == null) return null;
        String trimmed = fullName.trim();
        if (trimmed.isBlank()) return null;
        if (trimmed.length() > 150 || trimmed.codePoints().anyMatch(Character::isISOControl)) {
            throw new InvalidAccountFieldException("fullName", "Use at most 150 characters and no control characters.");
        }
        return trimmed;
    }

    private static String normalizeEmail(String email) {
        if (email == null || email.isBlank()) {
            throw new InvalidAccountFieldException("email", "Email is required.");
        }
        String normalized = email.toLowerCase(Locale.ROOT);
        if (normalized.length() > 254 || normalized.codePoints().anyMatch(Character::isISOControl)) {
            throw new InvalidAccountFieldException("email", "Use at most 254 characters and no control characters.");
        }
        return normalized;
    }

    private static void validatePassword(String password) {
        if (password == null || password.length() < 8 || !password.matches("(?s)(?=.*[A-Za-z])(?=.*[0-9]).*")) {
            throw new InvalidAccountFieldException("password", "Use at least 8 characters, including a letter and a number.");
        }
        if (password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new InvalidAccountFieldException("password", "Password is too long. Use at most 72 UTF-8 bytes.");
        }
    }

    private static String computeEffectiveStatus(String dbStatus, Instant loginLockedUntil, Instant now) {
        return loginLockedUntil != null && loginLockedUntil.isAfter(now) && "ACTIVE".equals(dbStatus)
                ? "TEMPORARILY_LOCKED" : dbStatus;
    }

    private AccountEntity requireActiveAdmin(UUID actorId) {
        var actor = accounts.findById(actorId)
                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN_OPERATION));
        if (actor.getStatus() != AccountStatus.ACTIVE || actor.getRole() != AccountRole.ADMIN)
            throw new ApiException(ErrorCode.FORBIDDEN_OPERATION);
        return actor;
    }

    private AccountEntity target(UUID targetId) {
        return accounts.findForUpdateById(targetId)
                .orElseThrow(() -> new ApiException(ErrorCode.RESOURCE_NOT_FOUND));
    }

    private void audit(AccountEntity actor, AccountEntity target, String action, String reason) {
        var event = new AccountAuditEntity();
        event.setActor(actor);
        event.setTarget(target);
        event.setAction(action);
        event.setReason(reason);
        var saved = audits.save(event);
        if (unifiedAudit != null) unifiedAudit.record(actor == null ? null : actor.getId(),
                actor == null ? "SYSTEM" : actor.getRole().name(), "ACCOUNT", target.getId().toString(),
                "ACCOUNT_" + action, null, target.getStatus().name(), reason, "account-audit:" + saved.getId());
    }

    private AccountView view(AccountEntity account) {
        long activeViolations = activeViolationCounts(List.of(account.getId()))
                .getOrDefault(account.getId(), 0L);
        return view(account, activeViolations);
    }

    private AccountView view(AccountEntity account, long activeViolationCount) {
        String status = computeEffectiveStatus(account.getStatus().name(), account.getLoginLockedUntil(), clock.instant());
        return new AccountView(account.getId(), account.getUsername(), account.getFullName(), account.getEmail(),
                account.getRole(), status, account.getSuspensionReason(), account.getSuspensionEndsAt(),
                account.getLoginLockedUntil(), activeViolationCount, account.getCreatedAt());
    }

    static final class InvalidAccountFieldException extends ApiException {
        private final String field;

        InvalidAccountFieldException(String field, String message) {
            super(ErrorCode.VALIDATION_FAILED, message);
            this.field = field;
        }

        String field() {
            return field;
        }
    }
}
