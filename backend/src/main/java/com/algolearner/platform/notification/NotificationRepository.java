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

public interface NotificationRepository extends JpaRepository<NotificationEntity, UUID> {
    interface ClassroomContext {
        UUID getNotificationId();
        UUID getClassroomId();
        String getClassroomName();
    }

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
