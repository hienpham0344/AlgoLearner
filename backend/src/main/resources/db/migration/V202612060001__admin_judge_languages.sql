CREATE TABLE tbl_judge_language_config (
    language VARCHAR(20) PRIMARY KEY CHECK (language IN ('JAVA', 'PYTHON')),
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO tbl_judge_language_config(language, enabled) VALUES ('JAVA', TRUE), ('PYTHON', TRUE);
ALTER TABLE tbl_judge_language_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tbl_judge_language_config FROM PUBLIC;
