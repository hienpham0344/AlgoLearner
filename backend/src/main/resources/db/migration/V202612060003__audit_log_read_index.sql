-- Support newest-first, stable Admin audit pagination without changing retention.
CREATE INDEX idx_audit_log_recent ON tbl_audit_log(created_at DESC, id DESC);
