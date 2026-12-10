Standalone trusted Linux worker. The API only writes PostgreSQL jobs; `JudgeWorkerMain` is never registered as a Spring bean.

Build backend with Java 21. Resolve its existing runtime dependencies and set `JUDGE_CLASSPATH` to `target/classes` and those jars. Run `bash backend/judge-worker/run.sh` as a separate trusted service with Docker access. API service users must not have Docker/socket access.

Required worker environment: `JUDGE_DB_URL`, `JUDGE_DB_USERNAME`, `JUDGE_DB_PASSWORD`, `JUDGE_WORK_DIR` (absolute, private local directory), `JUDGE_JAVA_IMAGE`, `JUDGE_PYTHON_IMAGE`. Images must be preloaded references containing `@sha256:` plus 64 lowercase hex digits. Use Java 21 JDK and Python 3.11+ images providing `javac`, `java`, or `python3`; tags and runtime pulls are rejected. Supply credentials through service configuration, never learner mounts or CLI arguments.

Provision the dedicated least-privilege worker database role `algolearner_judge_worker` after Flyway migrations have created `public.tbl_judge_job` by running the idempotent bootstrap script `docker/init-judge-role.sql`:

```bash
# Local Docker PostgreSQL (after backend Flyway migrations have run):
docker exec -i algolearner-postgres psql -U algolearner -d algolearner \
  -v ON_ERROR_STOP=1 \
  -v judge_worker_password="$JUDGE_DB_PASSWORD" \
  < docker/init-judge-role.sql

# Staging / remote PostgreSQL:
psql "$ADMIN_DATABASE_URL" \
  -v ON_ERROR_STOP=1 \
  -v judge_worker_password="$JUDGE_DB_PASSWORD" \
  -f docker/init-judge-role.sql
```

Then configure the worker with `JUDGE_DB_USERNAME=algolearner_judge_worker` and `JUDGE_DB_PASSWORD`. The script grants `SELECT`, column-restricted `UPDATE (status, attempts, lease_token, lease_until, available_at, result, last_error, updated_at)`, and `DELETE` on `public.tbl_judge_job`, backed by RLS policies (`judge_worker_select_jobs`, `judge_worker_update_jobs`, `judge_worker_delete_run_jobs`) that restrict updates to active (`QUEUED`/`RUNNING`) jobs and scope deletions strictly to non-running `mode = 'RUN'` jobs while revoking access to all other schema tables (`tbl_submission`, account/session/audit tables, Storage credentials, and SMTP credentials remain owned by the API/operator context).

The compiler runs inside an isolated container with `javac -proc:none`; artifacts use a bounded 32 MiB Docker tmpfs volume held mounted by a hardened trusted sleeper container for the job lifetime; cleanup removes the holder and volume independently. Every testcase uses a fresh runtime container, read-only artifacts, network disabled, configured memory (default 256 MiB, allowed 16–512 MiB), one CPU, PID limit 32, dropped capabilities, read-only root, unprivileged UID and no-new-privileges. Only source is bind mounted. Expected outputs remain in worker memory/database. Stdout/stderr drain concurrently with 64 KiB maximum retained each. Compiler deadline <=10 seconds, case deadline <=5 seconds (default caller limit 2 seconds). Container cleanup failure is an infrastructure error. Jobs retry at most three leases; stale tokens/generations cannot overwrite results.

Contract: trusted modules authorize resources before calling `JudgeGateway`; there is intentionally no public endpoint accepting testcase snapshots. RUN filters sample cases, has an atomic rolling five-per-minute quota, and creates no official submission. SUBMIT atomically stores immutable source/testcase snapshots and its job. Comparator is `TOKEN_WHITESPACE_V1` (case-sensitive) for Standard I/O. Optional `functionSpec` uses the shared typed JSON adapter (`{"args":[...]}` input and typed JSON return); see `backend/docs/judge-completion.md`. Hidden input/output is returned only for `FULL_DETAILS` with explicit `allowDetails`; PASS_FAIL returns no testcase records.

Real Docker execution must be verified on a Docker-equipped Linux worker before release. Unit/SQL tests do not establish container isolation at runtime. The worker removes non-running temporary RUN jobs older than 24 hours. Official submissions and their jobs remain immutable/auditable.

Runtime stdin stays open with `--interactive` (without TTY), so testcase input reaches the learner process. Containers remain until their exit state is inspected; exit 137 is MLE only when Docker reports `State.OOMKilled=true`, otherwise it is a runtime error. Each path explicitly removes the container; volume cleanup and local source cleanup are independent. An inspection or cleanup failure remains an infrastructure failure and does not publish a learner verdict.
