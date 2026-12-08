-- Preserve account moderation events in the system-wide Admin audit feed.
CREATE UNIQUE INDEX IF NOT EXISTS idx_audit_account_correlation ON tbl_audit_log(correlation_id)
    WHERE correlation_id LIKE 'account-audit:%';

INSERT INTO tbl_audit_log(actor_id, actor_role, target_type, target_id, action, outcome, reason,
                          correlation_id, created_at, updated_at)
SELECT a.actor_id, COALESCE(actor.role, 'SYSTEM'), 'ACCOUNT', a.target_id::text,
       'ACCOUNT_' || a.action, 'SUCCESS', a.reason, 'account-audit:' || a.id::text, a.created_at, a.updated_at
FROM tbl_account_audit_log a
LEFT JOIN tbl_account actor ON actor.id = a.actor_id
WHERE NOT EXISTS (
    SELECT 1 FROM tbl_audit_log existing
    WHERE existing.correlation_id = 'account-audit:' || a.id::text
)
ON CONFLICT (correlation_id) WHERE correlation_id LIKE 'account-audit:%' DO NOTHING;
