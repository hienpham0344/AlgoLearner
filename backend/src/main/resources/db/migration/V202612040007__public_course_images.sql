CREATE TABLE tbl_public_course_image (
 id UUID PRIMARY KEY,
 course_id UUID NOT NULL REFERENCES tbl_public_course(id) ON DELETE CASCADE,
 uploader_id UUID NOT NULL REFERENCES tbl_account(id),
 object_key VARCHAR(80) NOT NULL UNIQUE,
 file_name VARCHAR(255) NOT NULL,
 media_type VARCHAR(30) NOT NULL CHECK(media_type IN ('image/png','image/jpeg')),
 byte_size BIGINT NOT NULL CHECK(byte_size > 0 AND byte_size <= 20971520),
 sha256 VARCHAR(64) NOT NULL,
 state VARCHAR(20) NOT NULL CHECK(state IN ('PENDING','READY','REJECTED')),
 created_at TIMESTAMPTZ NOT NULL,
 updated_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_course_image_course ON tbl_public_course_image(course_id);
CREATE INDEX idx_course_image_uploader ON tbl_public_course_image(uploader_id);
CREATE INDEX idx_course_image_pending ON tbl_public_course_image(created_at) WHERE state='PENDING';
ALTER TABLE tbl_public_course_image ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tbl_public_course_image FROM PUBLIC;
DO $$ DECLARE r TEXT; BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=r) THEN EXECUTE format('REVOKE ALL ON tbl_public_course_image FROM %I',r); END IF;
 END LOOP;
END $$;
