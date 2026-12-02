-- SRS 4.13 Notification Center: generic target, de-duplication, retention, deadline reminder config.

-- Runs after V202612010001 (main): reuses its dedupe column under the 4.13 name and keeps every event type.

-- 1. Generic target + dedup + soft delete --------------------------------------------------
DROP INDEX IF EXISTS uq_notification_recipient_dedupe;
DROP INDEX IF EXISTS idx_notification_recipient_unread;
ALTER TABLE tbl_notification RENAME COLUMN dedupe_key TO dedup_key;
ALTER TABLE tbl_notification ALTER COLUMN dedup_key TYPE VARCHAR(200);
ALTER TABLE tbl_notification ADD COLUMN classroom_id UUID REFERENCES tbl_classroom(id) ON DELETE SET NULL;
ALTER TABLE tbl_notification ADD COLUMN target_type VARCHAR(40);
ALTER TABLE tbl_notification ADD COLUMN target_id UUID;
ALTER TABLE tbl_notification ADD COLUMN deleted_at TIMESTAMPTZ;

UPDATE tbl_notification n SET
    classroom_id = COALESCE(
        (SELECT i.classroom_id FROM tbl_classroom_invitation i WHERE i.id = n.classroom_invitation_id),
        (SELECT a.classroom_id FROM tbl_announcement a WHERE a.id = n.announcement_id),
        (SELECT s.classroom_id FROM tbl_assignment s WHERE s.id = n.assignment_id),
        n.gradebook_classroom_id),
    target_type = CASE
        WHEN n.classroom_invitation_id IS NOT NULL THEN 'CLASS_INVITATION'
        WHEN n.announcement_id IS NOT NULL THEN 'ANNOUNCEMENT'
        WHEN n.assignment_id IS NOT NULL THEN 'ASSIGNMENT'
        WHEN n.gradebook_classroom_id IS NOT NULL THEN 'CLASSROOM'
        WHEN n.type = 'PUBLIC_COURSE_REVIEW' THEN 'PUBLIC_COURSE'
        WHEN n.type = 'PUBLIC_PROBLEM_REVIEW' THEN 'PUBLIC_PROBLEM'
        ELSE 'SYSTEM' END,
    target_id = COALESCE(n.classroom_invitation_id, n.announcement_id, n.assignment_id, n.gradebook_classroom_id,
        CASE WHEN n.type = 'PUBLIC_COURSE_REVIEW' AND n.link_url ~ '^/teacher/courses/[0-9a-fA-F-]{36}$'
             THEN substring(n.link_url FROM 18)::uuid
             WHEN n.type = 'PUBLIC_PROBLEM_REVIEW' AND n.link_url ~ '^/teacher/problems/[0-9a-fA-F-]{36}$'
             THEN substring(n.link_url FROM 19)::uuid END),
    dedup_key = COALESCE(n.dedup_key, CASE WHEN n.classroom_invitation_id IS NOT NULL
        THEN 'CLASS_INVITATION:' || n.classroom_invitation_id END);

UPDATE tbl_notification SET target_type = 'SYSTEM' WHERE target_type IN ('PUBLIC_COURSE','PUBLIC_PROBLEM') AND target_id IS NULL;

ALTER TABLE tbl_notification ALTER COLUMN target_type SET DEFAULT 'SYSTEM';
ALTER TABLE tbl_notification ALTER COLUMN target_type SET NOT NULL;
ALTER TABLE tbl_notification ADD CONSTRAINT tbl_notification_target_type_check
    CHECK (target_type IN ('CLASS_INVITATION','CLASSROOM','ANNOUNCEMENT','ASSIGNMENT','QUIZ',
                           'PUBLIC_COURSE','PUBLIC_PROBLEM','SYSTEM'));
ALTER TABLE tbl_notification ADD CONSTRAINT tbl_notification_target_id_check
    CHECK ((target_type = 'SYSTEM') = (target_id IS NULL));

ALTER TABLE tbl_notification DROP CONSTRAINT IF EXISTS tbl_notification_type_check;
ALTER TABLE tbl_notification ADD CONSTRAINT tbl_notification_type_check
    CHECK (type IN ('CLASS_INVITATION','CLASS_JOIN_APPROVED','ANNOUNCEMENT',
                    'ASSIGNMENT_PUBLISHED','ASSIGNMENT_DEADLINE','ASSIGNMENT_LOCKED','ASSIGNMENT_REOPENED',
                    'ASSIGNMENT_REJUDGE','QUIZ_DEADLINE','STREAK_REMINDER',
                    'GRADE_PUBLISHED','GRADE_CHANGED','GRADEBOOK_FINAL_CHANGED',
                    'PUBLIC_COURSE_REVIEW','PUBLIC_PROBLEM_REVIEW','SYSTEM'));

-- BR-NOT-001: one Notification per recipient and business event.
CREATE UNIQUE INDEX uq_notification_recipient_dedup ON tbl_notification(recipient_id, dedup_key)
    WHERE dedup_key IS NOT NULL;

DROP INDEX IF EXISTS idx_notification_created_at;
CREATE INDEX idx_notification_inbox ON tbl_notification(recipient_id, created_at DESC, id)
    WHERE deleted_at IS NULL;
CREATE INDEX idx_notification_unread ON tbl_notification(recipient_id)
    WHERE read_at IS NULL AND deleted_at IS NULL;
CREATE INDEX idx_notification_retention ON tbl_notification(created_at) WHERE deleted_at IS NULL;
CREATE INDEX idx_notification_classroom_id ON tbl_notification(classroom_id);

-- 2. FR-NOT-006: per-assignment deadline reminder offset (NULL = default 24h) --------------
ALTER TABLE tbl_assignment ADD COLUMN reminder_offset_minutes INTEGER
    CHECK (reminder_offset_minutes BETWEEN 5 AND 10080);
CREATE INDEX idx_assignment_deadline_published ON tbl_assignment(deadline)
    WHERE status = 'PUBLISHED' AND deadline IS NOT NULL;
