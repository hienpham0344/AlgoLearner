ALTER TABLE tbl_notification DROP CONSTRAINT IF EXISTS tbl_notification_type_check;
ALTER TABLE tbl_notification ADD CONSTRAINT tbl_notification_type_check CHECK (
    type IN (
        'CLASS_INVITATION',
        'ANNOUNCEMENT',
        'ASSIGNMENT_PUBLISHED',
        'ASSIGNMENT_REJUDGE',
        'ASSIGNMENT_DEADLINE',
        'QUIZ_DEADLINE',
        'STREAK_REMINDER',
        'SYSTEM',
        'PUBLIC_COURSE_REVIEW',
        'GRADEBOOK_FINAL_CHANGED',
        'PUBLIC_PROBLEM_REVIEW'
    )
);

ALTER TABLE tbl_notification ADD COLUMN IF NOT EXISTS dedupe_key VARCHAR(128);

CREATE UNIQUE INDEX IF NOT EXISTS uq_notification_recipient_dedupe
    ON tbl_notification (recipient_id, dedupe_key)
    WHERE dedupe_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notification_recipient_unread
    ON tbl_notification (recipient_id)
    WHERE read_at IS NULL;
