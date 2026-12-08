CREATE TABLE IF NOT EXISTS tbl_judge_language_config (
    language VARCHAR(20) PRIMARY KEY CHECK (language IN ('JAVA', 'PYTHON')),
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Preserve current settings when initializing the branch's compatibility table.
-- Both Admin APIs use tbl_code_language_policy as their source of truth.
INSERT INTO tbl_judge_language_config(language, enabled, created_at, updated_at)
SELECT language, enabled, created_at, updated_at
FROM tbl_code_language_policy
ON CONFLICT (language) DO NOTHING;

ALTER TABLE tbl_judge_language_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE tbl_judge_language_config FROM PUBLIC;
DO $$
DECLARE browser_role TEXT;
BEGIN
    FOREACH browser_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = browser_role) THEN
            EXECUTE format('REVOKE ALL ON TABLE tbl_judge_language_config FROM %I', browser_role);
        END IF;
    END LOOP;
END $$;
