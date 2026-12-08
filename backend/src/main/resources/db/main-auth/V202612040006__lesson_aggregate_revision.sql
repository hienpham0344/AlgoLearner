-- Existing authoring endpoints and the aggregate endpoint share a public revision.
ALTER TABLE tbl_lesson ADD COLUMN mutation_revision BIGINT NOT NULL DEFAULT 0;
ALTER TABLE tbl_lesson ADD CONSTRAINT ck_lesson_mutation_revision CHECK (mutation_revision >= 0);
