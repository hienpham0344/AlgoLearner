CREATE TABLE IF NOT EXISTS tbl_system_upload_policy (
    id UUID PRIMARY KEY,
    max_upload_bytes BIGINT NOT NULL CHECK (max_upload_bytes BETWEEN 1 AND 20971520),
    allowed_kinds VARCHAR(255) NOT NULL,
    allowed_mime_types TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_by VARCHAR(150),
    reason VARCHAR(500)
);

DO $$
DECLARE
    policy_id UUID := '00000000-0000-0000-0000-000000000001';
    legacy_max BIGINT;
    legacy_kinds TEXT;
    legacy_updated TIMESTAMPTZ;
    mime_types TEXT;
BEGIN
    IF to_regclass('tbl_file_policy') IS NOT NULL THEN
        SELECT max_bytes, allowed_kinds, updated_at INTO legacy_max, legacy_kinds, legacy_updated
        FROM tbl_file_policy WHERE id = policy_id;
    END IF;
    legacy_kinds := coalesce(legacy_kinds, 'PDF,DOCX,PPTX,ZIP,IMAGE');
    SELECT string_agg(m.mime, ',' ORDER BY m.ordinal) INTO mime_types
    FROM (VALUES
        (1, 'PDF', 'application/pdf'),
        (2, 'DOCX', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
        (3, 'PPTX', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'),
        (4, 'ZIP', 'application/zip'),
        (5, 'IMAGE', 'image/jpeg'),
        (6, 'IMAGE', 'image/png')
    ) AS m(ordinal, kind, mime)
    WHERE m.kind = ANY(regexp_split_to_array(btrim(legacy_kinds), '\s*,\s*'));

    INSERT INTO tbl_system_upload_policy(id, max_upload_bytes, allowed_kinds, allowed_mime_types,
                                         updated_at, updated_by, reason)
    VALUES (policy_id, coalesce(legacy_max, 10485760), legacy_kinds, coalesce(mime_types, ''),
            coalesce(legacy_updated, CURRENT_TIMESTAMP), 'system', 'Initial upload policy configuration')
    ON CONFLICT (id) DO NOTHING;
END $$;

CREATE TABLE IF NOT EXISTS tbl_system_diagnostic_log (
    id UUID PRIMARY KEY,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    level VARCHAR(16) NOT NULL,
    service VARCHAR(32) NOT NULL,
    event VARCHAR(120) NOT NULL,
    message VARCHAR(1000) NOT NULL,
    correlation_id VARCHAR(120) NOT NULL,
    http_method VARCHAR(16),
    path VARCHAR(512),
    status_code INTEGER,
    duration_ms BIGINT,
    actor_username VARCHAR(150)
);
CREATE INDEX IF NOT EXISTS idx_system_diagnostic_log_time
    ON tbl_system_diagnostic_log(occurred_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_system_diagnostic_log_level_time
    ON tbl_system_diagnostic_log(level, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_system_diagnostic_log_service_time
    ON tbl_system_diagnostic_log(service, occurred_at DESC);

ALTER TABLE tbl_system_upload_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE tbl_system_diagnostic_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE tbl_system_upload_policy, tbl_system_diagnostic_log FROM PUBLIC;
DO $$
DECLARE browser_role TEXT;
BEGIN
    FOREACH browser_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = browser_role) THEN
            EXECUTE format(
                'REVOKE ALL ON TABLE tbl_system_upload_policy, tbl_system_diagnostic_log FROM %I',
                browser_role);
        END IF;
    END LOOP;
END $$;

-- The current audit schema has no outcome check. Replace it only on installations that still
-- use the original named check. FAILED stays readable for historical rows.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint
               WHERE conrelid = to_regclass('tbl_audit_log') AND contype = 'c'
                 AND conname = 'tbl_audit_log_outcome_check'
                 AND strpos(pg_get_constraintdef(oid), '''FAILURE''') = 0) THEN
        ALTER TABLE tbl_audit_log DROP CONSTRAINT tbl_audit_log_outcome_check;
        ALTER TABLE tbl_audit_log ADD CONSTRAINT tbl_audit_log_outcome_check
            CHECK (outcome IN ('SUCCESS', 'REJECTED', 'FAILED', 'FAILURE'));
    END IF;
END $$;
