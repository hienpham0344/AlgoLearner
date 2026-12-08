ALTER TABLE tbl_auth_session ADD COLUMN mfa_verified_at TIMESTAMPTZ;

CREATE TABLE tbl_admin_mfa_factor (
    account_id UUID PRIMARY KEY REFERENCES tbl_account(id),
    encrypted_seed TEXT,
    last_step BIGINT NOT NULL DEFAULT -1,
    generation BIGINT NOT NULL DEFAULT 0,
    failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
    locked_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE tbl_admin_mfa_challenge (
    id UUID PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES tbl_account(id),
    token_hash CHAR(64) NOT NULL UNIQUE,
    purpose VARCHAR(12) NOT NULL CHECK (purpose IN ('LOGIN','ENROLL','CHANGE')),
    factor_generation BIGINT NOT NULL,
    pending_seed TEXT,
    remember_me BOOLEAN NOT NULL,
    user_agent VARCHAR(255),
    expires_at TIMESTAMPTZ NOT NULL,
    failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 5),
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_admin_mfa_challenge_account ON tbl_admin_mfa_challenge(account_id);
CREATE INDEX idx_admin_mfa_challenge_expiry ON tbl_admin_mfa_challenge(expires_at);
CREATE TABLE tbl_admin_mfa_recovery (
    id UUID PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES tbl_account(id),
    code_hash CHAR(64) NOT NULL UNIQUE,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_admin_mfa_recovery_account ON tbl_admin_mfa_recovery(account_id);
ALTER TABLE tbl_admin_mfa_factor ENABLE ROW LEVEL SECURITY;
ALTER TABLE tbl_admin_mfa_challenge ENABLE ROW LEVEL SECURITY;
ALTER TABLE tbl_admin_mfa_recovery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE tbl_admin_mfa_factor,tbl_admin_mfa_challenge,tbl_admin_mfa_recovery FROM PUBLIC;
DO $$
DECLARE browser_role TEXT;
BEGIN
    FOREACH browser_role IN ARRAY ARRAY['anon','authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=browser_role) THEN
            EXECUTE format('REVOKE ALL ON TABLE tbl_admin_mfa_factor,tbl_admin_mfa_challenge,tbl_admin_mfa_recovery FROM %I',browser_role);
        END IF;
    END LOOP;
END $$;
