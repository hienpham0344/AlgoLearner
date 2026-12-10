package com.algolearner.platform.storage;

import com.algolearner.platform.audit.AuditService;
import com.algolearner.platform.common.security.AccountAccess;
import com.algolearner.platform.storage.UploadPolicyDtos.UpdateUploadPolicy;
import com.algolearner.platform.storage.UploadPolicyDtos.UploadPolicyResponse;
import com.fasterxml.jackson.annotation.JsonIgnore;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!mock")
@Transactional(readOnly = true)
@RequiredArgsConstructor
public class FilePolicyService {
    private static final UUID POLICY_ID = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static final long MAX_BYTES = 20_971_520L;
    private static final Set<String> VAGUE_REASONS = Set.of("update", "change", "na", "none", "default");
    private final JdbcTemplate jdbc;
    private final AccountAccess accounts;
    private final AuditService audit;
    private final Clock clock;

    public record Policy(long maxBytes, Set<FileKind> allowedKinds, @JsonIgnore List<String> allowedMimeTypes) {
        public Policy {
            if (allowedMimeTypes == null)
                allowedMimeTypes = allowedKinds == null || allowedKinds.stream().anyMatch(Objects::isNull)
                        ? List.of() : canonicalMimeTypes(allowedKinds);
        }

        public Policy(long maxBytes, Set<FileKind> allowedKinds) {
            this(maxBytes, allowedKinds, null);
        }

        public boolean allows(FileKind kind, String mimeType) {
            return allowedKinds.contains(kind) && allowedMimeTypes.contains(mimeType);
        }
    }

    public record PolicyView(long maxBytes, Set<FileKind> allowedKinds, Instant updatedAt) { }

    public Policy read(UUID actor) {
        requireAdmin(actor);
        return current();
    }

    public PolicyView readView(UUID actor) {
        requireAdmin(actor);
        return legacyView(currentView(false));
    }

    public UploadPolicyResponse readUploadPolicy(UUID actor) {
        requireAdmin(actor);
        return currentView(false);
    }

    public Policy current() {
        return rules(currentView(false));
    }

    @Transactional
    public Policy update(UUID actor, Policy policy, String reason) {
        return rules(updateLegacy(actor, policy, reason));
    }

    @Transactional
    public PolicyView updateView(UUID actor, Policy policy, String reason) {
        return legacyView(updateLegacy(actor, policy, reason));
    }

    @Transactional
    public UploadPolicyResponse updateUploadPolicy(UUID actor, UpdateUploadPolicy request) {
        requireAdmin(actor);
        if (request == null) throw invalidPolicy();
        Long maxBytes = request.maxUploadBytes() == null ? request.maxBytes() : request.maxUploadBytes();
        Set<FileKind> kinds = request.allowedKinds();
        validateRules(maxBytes, kinds);
        String reason = validateReason(request.reason());
        String normalizedReason = reason.toLowerCase(Locale.ROOT);
        if (reason.length() < 6 || VAGUE_REASONS.contains(normalizedReason.replaceAll("[^\\p{L}\\p{N}]+", ""))
                || normalizedReason.codePoints().filter(Character::isLetterOrDigit).distinct().limit(4).count() < 4)
            throw invalidPolicy();
        List<String> canonical = canonicalMimeTypes(kinds);
        List<String> requested = request.allowedMimeTypes();
        if (requested != null && requested.stream().anyMatch(mime -> mime == null
                || !canonical.contains(normalizeMime(mime)))) throw invalidPolicy();
        List<String> mimes = requested == null || requested.isEmpty() ? canonical
                : requested.stream().map(FilePolicyService::normalizeMime).distinct().sorted().toList();

        var before = currentView(true);
        var after = persist(actor, maxBytes, kinds, mimes, reason);
        audit.record(actor, "ADMIN", "UPLOAD_POLICY", "GLOBAL", "UPLOAD_POLICY_UPDATED", "SUCCESS",
                before.toString(), after.toString(), reason, null, AuditService.RequestContext.EMPTY);
        return after;
    }

    private UploadPolicyResponse updateLegacy(UUID actor, Policy policy, String rawReason) {
        requireAdmin(actor);
        if (policy == null) throw invalidPolicy();
        validateRules(policy.maxBytes(), policy.allowedKinds());
        String reason = validateReason(rawReason);
        var before = currentView(true);
        List<String> mimes = policy.allowedKinds().stream().sorted()
                .flatMap(kind -> kind.formats().stream()
                        .map(FileKind.Format::mimeType)
                        .filter(mime -> !before.allowedKinds().contains(kind) || before.allowedMimeTypes().contains(mime)))
                .sorted().toList();
        var after = persist(actor, policy.maxBytes(), policy.allowedKinds(), mimes, reason);
        if (!rules(before).equals(rules(after))) {
            audit.record(actor, "ADMIN", "FILE_POLICY", "GLOBAL", "FILE_POLICY_UPDATED",
                    rules(before).toString(), rules(after).toString(), reason, null);
        }
        return after;
    }

    private UploadPolicyResponse persist(UUID actor, long maxBytes, Set<FileKind> kinds, List<String> mimes,
                                         String reason) {
        String username = jdbc.queryForObject("SELECT username FROM tbl_account WHERE id=?", String.class, actor);
        Instant now = clock.instant();
        Timestamp updatedAt = Timestamp.from(now);
        List<FileKind> sortedKinds = kinds.stream().sorted().toList();
        String encodedKinds = sortedKinds.stream().map(Enum::name).collect(Collectors.joining(","));
        jdbc.update("""
                UPDATE tbl_system_upload_policy
                SET max_upload_bytes=?, allowed_kinds=?, allowed_mime_types=?, updated_at=?, updated_by=?, reason=?
                WHERE id=?
                """, maxBytes, encodedKinds, String.join(",", mimes), updatedAt, username, reason, POLICY_ID);
        jdbc.update("""
                INSERT INTO tbl_file_policy(id,max_bytes,allowed_kinds,updated_at) VALUES (?,?,?,?)
                ON CONFLICT (id) DO UPDATE SET max_bytes=EXCLUDED.max_bytes,
                    allowed_kinds=EXCLUDED.allowed_kinds, updated_at=EXCLUDED.updated_at
                """, POLICY_ID, maxBytes, encodedKinds, updatedAt);
        return new UploadPolicyResponse(maxBytes, maxBytes, sortedKinds, mimes, now, username, reason);
    }

    private UploadPolicyResponse currentView(boolean lock) {
        return jdbc.queryForObject("""
                SELECT max_upload_bytes, allowed_kinds, allowed_mime_types, updated_at, updated_by, reason
                FROM tbl_system_upload_policy WHERE id=?
                """ + (lock ? " FOR UPDATE" : ""), (row, index) -> {
            long maxBytes = row.getLong("max_upload_bytes");
            List<FileKind> kinds = Arrays.stream(row.getString("allowed_kinds").split(","))
                    .map(String::strip).filter(kind -> !kind.isEmpty()).map(FileKind::valueOf).sorted().toList();
            List<String> mimes = Arrays.stream(row.getString("allowed_mime_types").split(","))
                    .map(String::strip).filter(mime -> !mime.isEmpty()).sorted().toList();
            return new UploadPolicyResponse(maxBytes, maxBytes, kinds, mimes,
                    row.getTimestamp("updated_at").toInstant(), row.getString("updated_by"), row.getString("reason"));
        }, POLICY_ID);
    }

    private static Policy rules(UploadPolicyResponse view) {
        return new Policy(view.maxBytes(), Set.copyOf(view.allowedKinds()), view.allowedMimeTypes());
    }

    private static PolicyView legacyView(UploadPolicyResponse view) {
        return new PolicyView(view.maxBytes(), Set.copyOf(view.allowedKinds()), view.updatedAt());
    }

    private static List<String> canonicalMimeTypes(Set<FileKind> kinds) {
        return kinds.stream().flatMap(kind -> kind.formats().stream()).map(FileKind.Format::mimeType).sorted().toList();
    }

    private static String normalizeMime(String value) {
        return value.strip().toLowerCase(Locale.ROOT);
    }

    private static void validateRules(Long maxBytes, Set<FileKind> kinds) {
        if (maxBytes == null || maxBytes < 1 || maxBytes > MAX_BYTES || kinds == null || kinds.isEmpty()
                || kinds.stream().anyMatch(Objects::isNull)) throw invalidPolicy();
    }

    private static String validateReason(String rawReason) {
        String reason = rawReason == null ? "" : rawReason.strip();
        if (reason.isEmpty() || reason.length() > 500) throw invalidPolicy();
        return reason;
    }

    private void requireAdmin(UUID actor) {
        if (!"ADMIN".equals(accounts.activeRole(actor)))
            throw new StorageException("FORBIDDEN_OPERATION", HttpStatus.FORBIDDEN, "Admin access required");
    }

    private static StorageException invalidPolicy() {
        return new StorageException("INVALID_FILE_POLICY", HttpStatus.UNPROCESSABLE_ENTITY,
                "Upload policy requires a valid limit, allowed kinds and MIME types, and a meaningful reason");
    }
}
