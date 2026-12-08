-- Append-only completed evaluations. Legacy history before this migration cannot be reconstructed.
ALTER TABLE tbl_practice_submission ADD COLUMN evaluation_sequence INTEGER NOT NULL DEFAULT 1;
ALTER TABLE tbl_practice_submission ADD COLUMN rejudge_token UUID;
ALTER TABLE tbl_practice_submission ADD COLUMN rejudge_lease_until TIMESTAMPTZ;
ALTER TABLE tbl_practice_submission ADD COLUMN rejudge_context TEXT;
ALTER TABLE tbl_practice_submission ADD CONSTRAINT ck_practice_rejudge_reservation CHECK (
 (rejudge_token IS NULL AND rejudge_lease_until IS NULL AND rejudge_context IS NULL) OR
 (rejudge_token IS NOT NULL AND rejudge_lease_until IS NOT NULL AND rejudge_context IS NOT NULL));
CREATE TABLE tbl_practice_evaluation (
    id UUID PRIMARY KEY,
    submission_id UUID NOT NULL REFERENCES tbl_practice_submission(id),
    sequence_no INTEGER NOT NULL CHECK(sequence_no > 0),
    testcase_version INTEGER NOT NULL,
    testcase_snapshot TEXT,
    execution_config TEXT,
    trigger_type VARCHAR(30) NOT NULL CHECK(trigger_type IN ('INITIAL','REJUDGE','LEGACY_BASELINE')),
    requested_by UUID REFERENCES tbl_account(id),
    status VARCHAR(20) NOT NULL CHECK(status IN ('SUCCEEDED','FAILED')),
    verdict VARCHAR(30), tests_passed INTEGER, total_tests INTEGER, runtime_ms INTEGER, memory_kb INTEGER,
    judge_details TEXT,
    requested_at TIMESTAMPTZ,
    evaluated_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(submission_id,sequence_no)
);
CREATE INDEX idx_practice_evaluation_requested_by ON tbl_practice_evaluation(requested_by);
CREATE INDEX idx_practice_evaluation_submission ON tbl_practice_evaluation(submission_id);
INSERT INTO tbl_practice_evaluation(id,submission_id,sequence_no,testcase_version,trigger_type,status,verdict,
    tests_passed,total_tests,runtime_ms,memory_kb,judge_details,evaluated_at)
SELECT gen_random_uuid(),id,1,testcase_version,'LEGACY_BASELINE',CASE WHEN verdict='INTERNAL_ERROR' THEN 'FAILED' ELSE 'SUCCEEDED' END,verdict,
    tests_passed,total_tests,runtime_ms,memory_kb,judge_details,COALESCE(updated_at,submitted_at)
FROM tbl_practice_submission;
CREATE FUNCTION prevent_practice_evaluation_rewrite() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Completed practice evaluations are immutable'; END $$;
CREATE TRIGGER practice_evaluation_immutable BEFORE UPDATE OR DELETE ON tbl_practice_evaluation
    FOR EACH ROW EXECUTE FUNCTION prevent_practice_evaluation_rewrite();
ALTER TABLE tbl_practice_evaluation ENABLE ROW LEVEL SECURITY;
DO $$ DECLARE role_name TEXT; BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN
      EXECUTE format('REVOKE ALL ON TABLE tbl_practice_evaluation FROM %I',role_name);
    END IF;
  END LOOP;
END $$;
