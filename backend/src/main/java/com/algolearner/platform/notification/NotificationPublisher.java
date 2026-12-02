package com.algolearner.platform.notification;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Producer-facing API of module 4.13. Rows are written inside the caller's transaction, so a rolled-back business
 * action never leaves a Notification behind (FR-NOT-004 AC-10, FR-NOT-005 AC-05). Inactive recipients are skipped
 * and the (recipient, dedup key) unique index makes delivery idempotent (BR-NOT-001).
 */
@Component
@Profile("!mock")
public class NotificationPublisher {
    private static final String INSERT = """
            INSERT INTO tbl_notification(id, recipient_id, type, title, message, link_url, classroom_id, target_type, target_id,
                classroom_invitation_id, announcement_id, assignment_id, dedup_key, created_at, updated_at)
            SELECT gen_random_uuid(), a.id, :type, :title, :message, :link, :classroom, :targetType, :targetId,
                :invitation, :announcement, :assignment, :dedup, :now, :now
            FROM tbl_account a
            WHERE a.id IN (:recipients) AND a.status = 'ACTIVE'
            ON CONFLICT (recipient_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING
            """;

    private final NamedParameterJdbcTemplate jdbc;
    private final Clock clock;
    @PersistenceContext
    private EntityManager entityManager;

    public NotificationPublisher(NamedParameterJdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** @return number of Notifications actually created. */
    @Transactional
    public int publish(NotificationCommand command, UUID recipient) {
        return recipient == null ? 0 : publish(command, java.util.List.of(recipient));
    }

    /** @return number of Notifications actually created. */
    @Transactional
    public int publish(NotificationCommand command, Collection<UUID> recipients) {
        if (recipients == null || recipients.isEmpty()) return 0;
        var distinct = new LinkedHashSet<UUID>();
        recipients.forEach(id -> { if (id != null) distinct.add(id); });
        if (distinct.isEmpty()) return 0;
        flushPendingEntities();
        var now = Timestamp.from(clock.instant());
        var target = command.targetType();
        var params = new MapSqlParameterSource()
                .addValue("type", command.type().name())
                .addValue("title", command.title())
                .addValue("message", command.message())
                .addValue("link", command.linkUrl())
                .addValue("classroom", command.classroomId())
                .addValue("targetType", target.name())
                .addValue("targetId", command.targetId())
                .addValue("invitation", target == NotificationTargetType.CLASS_INVITATION ? command.targetId() : null)
                .addValue("announcement", target == NotificationTargetType.ANNOUNCEMENT ? command.targetId() : null)
                .addValue("assignment", target == NotificationTargetType.ASSIGNMENT ? command.targetId() : null)
                .addValue("dedup", command.dedupKey())
                .addValue("now", now)
                .addValue("recipients", distinct);
        return jdbc.update(INSERT, params);
    }

    /** Rows referenced by FK (invitation, announcement...) may still be pending in the JPA persistence context. */
    private void flushPendingEntities() {
        if (entityManager != null && TransactionSynchronizationManager.isActualTransactionActive()
                && entityManager.isJoinedToTransaction()) entityManager.flush();
    }
}
