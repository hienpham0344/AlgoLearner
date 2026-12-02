package com.algolearner.platform.notification;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * Every read is scoped to the recipient and to the current retention window: soft-deleted rows and rows older than
 * {@code since} are never served as current Notifications (BR-NOT-005, FR-NOT-007 AC-15).
 */
public interface NotificationRepository extends JpaRepository<NotificationEntity, UUID> {
    interface ClassroomName {
        UUID getId();
        String getName();
    }

    @EntityGraph(attributePaths = {"invitation", "invitation.classroom"})
    @Query("""
            SELECT n FROM NotificationEntity n
            WHERE n.recipient.id = :recipient AND n.deletedAt IS NULL AND n.createdAt >= :since
              AND (:unreadOnly = false OR n.readAt IS NULL)
              AND (:type IS NULL OR n.type = :type)
            """)
    Page<NotificationEntity> findInbox(@Param("recipient") UUID recipient, @Param("since") Instant since,
                                       @Param("unreadOnly") boolean unreadOnly, @Param("type") String type,
                                       Pageable pageable);

    @Query("""
            SELECT count(n) FROM NotificationEntity n
            WHERE n.recipient.id = :recipient AND n.readAt IS NULL AND n.deletedAt IS NULL AND n.createdAt >= :since
            """)
    long countUnread(@Param("recipient") UUID recipient, @Param("since") Instant since);

    @Query("""
            SELECT n FROM NotificationEntity n
            WHERE n.id = :id AND n.recipient.id = :recipient AND n.deletedAt IS NULL AND n.createdAt >= :since
            """)
    Optional<NotificationEntity> findCurrent(@Param("id") UUID id, @Param("recipient") UUID recipient,
                                             @Param("since") Instant since);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
            UPDATE NotificationEntity n SET n.readAt = :now, n.updatedAt = :now
            WHERE n.recipient.id = :recipient AND n.readAt IS NULL AND n.deletedAt IS NULL AND n.createdAt >= :since
            """)
    int markAllRead(@Param("recipient") UUID recipient, @Param("since") Instant since, @Param("now") Instant now);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
            UPDATE NotificationEntity n SET n.readAt = :now, n.updatedAt = :now
            WHERE n.invitation.id = :invitation AND n.readAt IS NULL
            """)
    int markInvitationRead(@Param("invitation") UUID invitation, @Param("now") Instant now);

    @Modifying
    @Query("UPDATE NotificationEntity n SET n.deletedAt = :now, n.updatedAt = :now WHERE n.deletedAt IS NULL AND n.createdAt < :cutoff")
    int softDeleteOlderThan(@Param("cutoff") Instant cutoff, @Param("now") Instant now);

    @Modifying
    @Query("DELETE FROM NotificationEntity n WHERE n.deletedAt IS NOT NULL AND n.deletedAt < :cutoff")
    int hardDeleteSoftDeletedBefore(@Param("cutoff") Instant cutoff);

    @Query(value = "SELECT c.id AS id, c.name AS name FROM tbl_classroom c WHERE c.id IN (:ids)", nativeQuery = true)
    List<ClassroomName> findClassroomNames(@Param("ids") Collection<UUID> ids);

    Optional<NotificationEntity> findByInvitationId(UUID invitationId);
    @Query(value = """
            SELECT n.id AS notificationId, c.id AS classroomId, c.name AS classroomName
            FROM tbl_notification n
            LEFT JOIN tbl_classroom_invitation i ON i.id=n.classroom_invitation_id
            LEFT JOIN tbl_announcement a ON a.id=n.announcement_id
            LEFT JOIN tbl_assignment s ON s.id=n.assignment_id
            LEFT JOIN tbl_classroom c ON c.id=COALESCE(i.classroom_id,a.classroom_id,s.classroom_id,n.gradebook_classroom_id)
            WHERE n.id IN (:ids)
            """, nativeQuery = true)
    List<ClassroomContext> findClassroomContexts(@Param("ids") Collection<UUID> ids);

    @Modifying
    @Query(value = """
            INSERT INTO tbl_notification(id,recipient_id,type,title,message,link_url,gradebook_classroom_id,gradebook_result_id)
            VALUES (:id,:student,'GRADEBOOK_FINAL_CHANGED','Overall grade updated',
                    'Your overall grade was updated.',:link,:classroom,:result)
            ON CONFLICT (recipient_id,gradebook_result_id) WHERE gradebook_result_id IS NOT NULL DO NOTHING
            """, nativeQuery = true)
    void insertGradebookFinalChange(UUID id, UUID student, UUID classroom, UUID result, String link);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = """
            UPDATE tbl_notification
            SET read_at = :now, updated_at = :now
            WHERE recipient_id = :accountId AND read_at IS NULL
            """, nativeQuery = true)
    int markAllReadByRecipientId(@Param("accountId") UUID accountId, @Param("now") Instant now);

    @Modifying
    @Query(value = """
            INSERT INTO tbl_notification(
                id, recipient_id, type, title, message, link_url, assignment_id, dedupe_key, created_at, updated_at
            )
            VALUES (
                :id, :recipientId, :type, :title, :message, :linkUrl, CAST(:assignmentId AS uuid), :dedupeKey, :now, :now
            )
            ON CONFLICT (recipient_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
            """, nativeQuery = true)
    int insertReminderIfAbsent(
            @Param("id") UUID id,
            @Param("recipientId") UUID recipientId,
            @Param("type") String type,
            @Param("title") String title,
            @Param("message") String message,
            @Param("linkUrl") String linkUrl,
            @Param("assignmentId") String assignmentId,
            @Param("dedupeKey") String dedupeKey,
            @Param("now") Instant now);

    long countByRecipientIdAndReadAtIsNull(UUID recipientId);

    Optional<NotificationEntity> findByInvitationId(UUID invitationId);

    @EntityGraph(attributePaths = {"invitation", "invitation.classroom"})
    Page<NotificationEntity> findByRecipientId(UUID recipientId, Pageable pageable);
}
