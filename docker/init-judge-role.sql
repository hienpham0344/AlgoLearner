-- Idempotent least-privilege PostgreSQL role bootstrap for JudgeWorkerMain (SRS 4.9).
-- Run after Flyway migrations have created public.tbl_judge_job:
--   psql -v ON_ERROR_STOP=1 -v judge_worker_password='...' -f docker/init-judge-role.sql
--
-- Scope guarantees:
--   1. Dedicated LOGIN role `algolearner_judge_worker` with NOSUPERUSER / NOBYPASSRLS.
--   2. Zero access to account, session, submission, classroom, or audit tables.
--   3. Read access on `public.tbl_judge_job`, column-level UPDATE restricted strictly
--      to mutable job status/result/lease/retry metadata columns, and DELETE restricted
--      via Row-Level Security strictly to non-running temporary `mode = 'RUN'` jobs.

\if :{?judge_worker_password}
SELECT set_config('algolearner.judge_worker_password', :'judge_worker_password', false);
\else
SELECT set_config('algolearner.judge_worker_password', '', false);
\endif

DO $$
DECLARE
    v_password TEXT := NULLIF(current_setting('algolearner.judge_worker_password', true), '');
    v_db_name  TEXT := current_database();
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'algolearner_judge_worker') THEN
        IF v_password IS NULL THEN
            RAISE EXCEPTION 'Role algolearner_judge_worker does not exist yet; pass -v judge_worker_password=... to psql.';
        END IF;
        EXECUTE format(
            'CREATE ROLE algolearner_judge_worker LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L',
            v_password
        );
    ELSE
        EXECUTE 'ALTER ROLE algolearner_judge_worker LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS';
        IF v_password IS NOT NULL THEN
            EXECUTE format('ALTER ROLE algolearner_judge_worker PASSWORD %L', v_password);
        END IF;
    END IF;

    EXECUTE format('GRANT CONNECT ON DATABASE %I TO algolearner_judge_worker', v_db_name);
    EXECUTE 'GRANT USAGE ON SCHEMA public TO algolearner_judge_worker';

    -- Reset privileges in public schema so reruns never accumulate unintended table/function access.
    EXECUTE 'REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM algolearner_judge_worker';
    EXECUTE 'REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM algolearner_judge_worker';
    EXECUTE 'REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public FROM algolearner_judge_worker';

    IF to_regclass('public.tbl_judge_job') IS NULL THEN
        RAISE EXCEPTION 'Table public.tbl_judge_job does not exist. Run Flyway migrations before docker/init-judge-role.sql.';
    END IF;

    -- Read access for job claiming (FOR UPDATE SKIP LOCKED) and expired RUN cleanup.
    EXECUTE 'GRANT SELECT ON TABLE public.tbl_judge_job TO algolearner_judge_worker';

    -- Column-restricted UPDATE: immutable identity/snapshot columns (id, owner_id, submission_id,
    -- request_key, generation, mode, payload, created_at) remain non-writable by the worker.
    EXECUTE 'GRANT UPDATE (status, attempts, lease_token, lease_until, available_at, result, last_error, updated_at) ON TABLE public.tbl_judge_job TO algolearner_judge_worker';

    -- Table-level DELETE privilege paired with strict RLS policy below scoping deletions to mode = ''RUN''.
    EXECUTE 'GRANT DELETE ON TABLE public.tbl_judge_job TO algolearner_judge_worker';
END
$$;

-- Ensure Row-Level Security remains enabled on public.tbl_judge_job.
ALTER TABLE public.tbl_judge_job ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS judge_worker_select_jobs ON public.tbl_judge_job;
CREATE POLICY judge_worker_select_jobs
    ON public.tbl_judge_job
    FOR SELECT
    TO algolearner_judge_worker
    USING (true);

DROP POLICY IF EXISTS judge_worker_update_jobs ON public.tbl_judge_job;
CREATE POLICY judge_worker_update_jobs
    ON public.tbl_judge_job
    FOR UPDATE
    TO algolearner_judge_worker
    USING (status IN ('QUEUED', 'RUNNING'))
    WITH CHECK (true);

DROP POLICY IF EXISTS judge_worker_delete_run_jobs ON public.tbl_judge_job;
CREATE POLICY judge_worker_delete_run_jobs
    ON public.tbl_judge_job
    FOR DELETE
    TO algolearner_judge_worker
    USING (mode = 'RUN' AND status <> 'RUNNING');

-- Clear session parameter before disconnecting.
SELECT set_config('algolearner.judge_worker_password', '', false);
