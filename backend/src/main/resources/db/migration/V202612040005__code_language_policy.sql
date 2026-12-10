CREATE TABLE tbl_code_language_policy (
 id UUID PRIMARY KEY,
 language VARCHAR(10) NOT NULL UNIQUE CHECK (language IN ('JAVA','PYTHON')),
 enabled BOOLEAN NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO tbl_code_language_policy(id,language,enabled)
 VALUES (gen_random_uuid(),'JAVA',TRUE),(gen_random_uuid(),'PYTHON',TRUE);
ALTER TABLE tbl_code_language_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tbl_code_language_policy FROM PUBLIC;
DO $$ DECLARE r TEXT; BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=r) THEN
   EXECUTE format('REVOKE ALL ON tbl_code_language_policy FROM %I',r);
  END IF;
 END LOOP;
END $$;
