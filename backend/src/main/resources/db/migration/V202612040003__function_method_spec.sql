ALTER TABLE tbl_judge_problem ADD COLUMN function_spec TEXT;
ALTER TABLE tbl_classroom_practice ADD COLUMN function_spec TEXT;
ALTER TABLE tbl_submission_evaluation ADD COLUMN function_spec TEXT;
ALTER TABLE tbl_submission_evaluation ADD COLUMN problem_format VARCHAR(30);
ALTER TABLE tbl_submission_evaluation ADD COLUMN time_limit_ms INTEGER;
ALTER TABLE tbl_submission_evaluation ADD COLUMN memory_limit_mb INTEGER;
-- Existing format declarations use the legacy starter signature; testcase data is deliberately not rewritten.
UPDATE tbl_judge_problem SET function_spec='{"name":"solve","parameterTypes":["INT_ARRAY"],"returnType":"INT"}' WHERE format='FUNCTION_METHOD';
UPDATE tbl_classroom_practice SET function_spec='{"name":"solve","parameterTypes":["INT_ARRAY"],"returnType":"INT"}' WHERE problem_type='FUNCTION_METHOD';
-- Limits were already stored on submissions. Preserve those values; do not guess lost historical formats/signatures.
UPDATE tbl_submission_evaluation e SET time_limit_ms=s.time_limit_ms,memory_limit_mb=s.memory_limit_mb
FROM tbl_judge_submission s WHERE e.submission_id=s.id;
