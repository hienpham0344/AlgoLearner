#!/usr/bin/env bash
set -euo pipefail

# Turnkey One-Command Live Test Stack Launcher for AlgoLearner (4-Role Live Stack).
# Boots Docker infra (PostgreSQL 16, Mailpit SMTP/Web, Redis 7), pins Docker Judge
# sandbox images (@sha256: Java 21 & Python 3.11), provisions the least-privilege
# judge worker DB role, starts Spring Boot API (127.0.0.1:8080) and Vite SPA
# (127.0.0.1:5173), verifies HTTP readiness, and prints a VN/EN test guide.
#
# All runtime PIDs/logs live in /tmp/algolearner-live-stack/ (outside git tracking).

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
COMPOSE_FILE="$REPO_ROOT/docker/docker-compose.yml"
PREPARE_JUDGE_SCRIPT="$REPO_ROOT/scripts/prepare-judge-images.sh"
INIT_JUDGE_ROLE_SQL="$REPO_ROOT/docker/init-judge-role.sql"

STATE_DIR="${ALGOLEARNER_STACK_STATE_DIR:-/tmp/algolearner-live-stack}"
BACKEND_PID_FILE="$STATE_DIR/backend.pid"
FRONTEND_PID_FILE="$STATE_DIR/frontend.pid"
BACKEND_LOG_FILE="$STATE_DIR/backend.log"
FRONTEND_LOG_FILE="$STATE_DIR/frontend.log"
JUDGE_WORK_DIR_DEFAULT="$STATE_DIR/judge-work"
AVATAR_DIR_DEFAULT="$STATE_DIR/avatars"

BACKEND_HOST="127.0.0.1"
BACKEND_PORT="${BACKEND_PORT:-8080}"
FRONTEND_HOST="127.0.0.1"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"
POSTGRES_HOST="127.0.0.1"
POSTGRES_PORT="${POSTGRES_PORT:-5432}"
MAILPIT_SMTP_HOST="127.0.0.1"
MAILPIT_SMTP_PORT="${MAILPIT_SMTP_PORT:-1025}"
MAILPIT_UI_PORT="${MAILPIT_UI_PORT:-8025}"

export NO_PROXY="${NO_PROXY:+${NO_PROXY},}127.0.0.1,localhost"
export no_proxy="$NO_PROXY"

usage() {
  cat <<'EOF'
Usage: ./scripts/start-full-test-stack.sh [start|status|stop|--help]

Commands:
  start    Start Docker infra (postgres, mailpit, redis), pin judge sandbox images,
           boot Spring Boot API (127.0.0.1:8080) + Vite SPA (127.0.0.1:5173),
           wait for HTTP readiness, and print the VN/EN live test guide (default).
  status   Show health/status of Docker services, Backend (:8080), Frontend (:5173),
           and log paths in /tmp/algolearner-live-stack/.
  stop     Gracefully stop Frontend (:5173), Backend (:8080), and Docker infra
           containers (preserving PostgreSQL volume data).
  --help   Show this help message.
EOF
}

log_info() {
  printf '[algolearner-stack] %s\n' "$*"
}

log_error() {
  printf '[algolearner-stack] ERROR: %s\n' "$*" >&2
}

# Safely load KEY=VALUE lines from an env file without overriding already-set env vars.
load_env_file_if_present() {
  local env_file="$1"
  [[ -f "$env_file" ]] || return 0

  local raw_line line key value
  while IFS= read -r raw_line || [[ -n "$raw_line" ]]; do
    raw_line="${raw_line%$'\r'}"
    line="${raw_line#"${raw_line%%[![:space:]]*}"}"
    [[ -z "$line" || "${line:0:1}" == "#" ]] && continue
    [[ "$line" == export[[:space:]]* ]] && line="${line#export}" && line="${line#"${line%%[![:space:]]*}"}"
    [[ "$line" == *=* ]] || continue

    key="${line%%=*}"
    value="${line#*=}"
    key="${key%"${key##*[![:space:]]}"}"
    value="${value#"${value%%[![:space:]]*}"}"
    value="${value%"${value##*[![:space:]]}"}"

    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue

    if [[ "${#value}" -ge 2 ]]; then
      if [[ "${value:0:1}" == '"' && "${value: -1}" == '"' ]]; then
        value="${value:1:${#value}-2}"
      elif [[ "${value:0:1}" == "'" && "${value: -1}" == "'" ]]; then
        value="${value:1:${#value}-2}"
      fi
    fi

    if [[ -z "${!key+x}" || -z "${!key}" ]]; then
      printf -v "$key" '%s' "$value"
      export "$key"
    fi
  done < "$env_file"
}

load_optional_env_files() {
  load_env_file_if_present "$REPO_ROOT/.env"
  load_env_file_if_present "$REPO_ROOT/docker/.env"
  load_env_file_if_present "$REPO_ROOT/backend/.env"
}

is_local_db_url() {
  TARGET_DB_URL="${DB_URL:-}" python3 - <<'PY'
import os, sys, urllib.parse

u = os.environ.get("TARGET_DB_URL", "").strip()
if not u:
    sys.exit(0)
if u.startswith("jdbc:"):
    u = u[5:]
host = (urllib.parse.urlsplit(u).hostname or "").lower()
sys.exit(0 if host in ("", "127.0.0.1", "localhost", "::1", "postgres") else 1)
PY
}

# Deterministic 32-byte Base64 / 64-byte hex derivation for local-dev-only secrets
# when not provided in .env (satisfies 32-byte key checks without hardcoding key blobs).
derive_dev_base64_32() {
  local label="$1"
  python3 - "$label" <<'PY'
import base64, hashlib, sys
digest = hashlib.sha256(f"algolearner-local-dev-only:{sys.argv[1]}:v1".encode("utf-8")).digest()
print(base64.b64encode(digest).decode("ascii"))
PY
}

derive_dev_hex_64() {
  local label="$1"
  python3 - "$label" <<'PY'
import hashlib, sys
print(hashlib.sha256(f"algolearner-local-dev-only:{sys.argv[1]}:v1".encode("utf-8")).hexdigest())
PY
}

is_pid_alive() {
  local pid="$1"
  [[ -n "$pid" && "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null
}

read_pid_file() {
  local pid_file="$1"
  if [[ -f "$pid_file" ]]; then
    tr -d '[:space:]' < "$pid_file" || true
  fi
}

http_ok() {
  local url="$1"
  curl --noproxy '*' -fsS --max-time 3 -o /dev/null "$url" 2>/dev/null
}

tcp_port_open() {
  local host="$1"
  local port="$2"
  python3 - "$host" "$port" <<'PY' >/dev/null 2>&1
import socket, sys
with socket.create_connection((sys.argv[1], int(sys.argv[2])), timeout=1.5):
    pass
PY
}

java_major_version() {
  local java_bin="$1"
  [[ -x "$java_bin" ]] || return 1
  "$java_bin" -version 2>&1 | python3 -c '
import re, sys
text = sys.stdin.read()
m = re.search(r"version \"(\d+)(?:\.(\d+))?", text)
if not m:
    sys.exit(1)
major = int(m.group(1))
if major == 1 and m.group(2):
    major = int(m.group(2))
print(major)
' 2>/dev/null
}

detect_java21_and_maven() {
  local candidate major=""
  if [[ -n "${JAVA_HOME:-}" && -x "$JAVA_HOME/bin/java" ]]; then
    major="$(java_major_version "$JAVA_HOME/bin/java" || true)"
  fi

  if [[ "$major" != "21" ]]; then
    for candidate in \
      "$HOME"/.local/opt/jdk-21* \
      "$HOME"/.local/opt/jdk-* \
      "$HOME"/.jdks/jdk-21* \
      "$HOME"/.jdks/jdk-* \
      /usr/lib/jvm/java-21* \
      /usr/lib/jvm/temurin-21*; do
      [[ -d "$candidate" && -x "$candidate/bin/java" ]] || continue
      major="$(java_major_version "$candidate/bin/java" || true)"
      if [[ -n "$major" && "$major" -ge 21 ]]; then
        export JAVA_HOME="$candidate"
        break
      fi
    done
  fi

  if [[ -n "${JAVA_HOME:-}" && -x "$JAVA_HOME/bin/java" ]]; then
    export PATH="$JAVA_HOME/bin:$PATH"
  fi

  if ! command -v java >/dev/null 2>&1; then
    log_error "JDK 21 not found. Install JDK 21 under \$HOME/.local/opt/jdk-* or \$HOME/.jdks/jdk-* or set JAVA_HOME."
    exit 2
  fi

  major="$(java_major_version "$(command -v java)" || true)"
  if [[ -z "$major" || "$major" -lt 21 ]]; then
    log_error "Java 21+ is required (detected major='${major:-unknown}'). Set JAVA_HOME to JDK 21."
    exit 2
  fi

  MVN_BIN="${MVN_BIN:-mvn}"
  if ! command -v "$MVN_BIN" >/dev/null 2>&1; then
    for candidate in "$HOME"/.m2/wrapper/dists/apache-maven-*/*/bin/mvn; do
      if [[ -x "$candidate" ]]; then
        MVN_BIN="$candidate"
        break
      fi
    done
  fi
  if ! command -v "$MVN_BIN" >/dev/null 2>&1; then
    log_error "Maven 3.9+ not found in PATH or \$HOME/.m2/wrapper/dists/apache-maven-*/*/bin/mvn."
    exit 2
  fi

  if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
    for candidate in "$HOME"/.nvm/versions/node/*/bin; do
      if [[ -x "$candidate/node" && -x "$candidate/npm" ]]; then
        export PATH="$candidate:$PATH"
        break
      fi
    done
  fi
  if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
    log_error "Node.js and npm are required to start the Vite frontend."
    exit 2
  fi
}

resolve_pinned_image_digest() {
  local tag="$1"
  local digest=""
  if docker image inspect "$tag" >/dev/null 2>&1; then
    digest="$(docker image inspect --format '{{if .RepoDigests}}{{index .RepoDigests 0}}{{end}}' "$tag" 2>/dev/null || true)"
  fi
  if [[ "$digest" =~ ^.+@sha256:[a-f0-9]{64}$ ]]; then
    printf '%s' "$digest"
    return 0
  fi
  return 1
}

ensure_judge_images() {
  local java_tag="${JUDGE_JAVA_TAG:-eclipse-temurin:21-alpine}"
  local python_tag="${JUDGE_PYTHON_TAG:-python:3.11-alpine}"
  local java_pinned="${JUDGE_JAVA_IMAGE:-${JUDGE_DOCKER_IMAGE_JAVA:-}}"
  local python_pinned="${JUDGE_PYTHON_IMAGE:-${JUDGE_DOCKER_IMAGE_PYTHON:-}}"

  if [[ ! "$java_pinned" =~ ^.+@sha256:[a-f0-9]{64}$ ]] || ! docker image inspect "$java_pinned" >/dev/null 2>&1; then
    java_pinned="$(resolve_pinned_image_digest "$java_tag" || true)"
  fi
  if [[ ! "$python_pinned" =~ ^.+@sha256:[a-f0-9]{64}$ ]] || ! docker image inspect "$python_pinned" >/dev/null 2>&1; then
    python_pinned="$(resolve_pinned_image_digest "$python_tag" || true)"
  fi

  if [[ -z "$java_pinned" || -z "$python_pinned" ]]; then
    log_info "Pulling and pinning Judge sandbox Docker images via scripts/prepare-judge-images.sh ..."
    local judge_env_file="$STATE_DIR/judge-images.env"
    "$PREPARE_JUDGE_SCRIPT" --write-env "$judge_env_file" >/dev/null
    chmod 600 "$judge_env_file"
    load_env_file_if_present "$judge_env_file"
    java_pinned="${JUDGE_JAVA_IMAGE:-}"
    python_pinned="${JUDGE_PYTHON_IMAGE:-}"
  fi

  if [[ ! "$java_pinned" =~ ^.+@sha256:[a-f0-9]{64}$ || ! "$python_pinned" =~ ^.+@sha256:[a-f0-9]{64}$ ]]; then
    log_error "Failed to resolve immutable @sha256 digests for judge sandbox images."
    exit 1
  fi

  export JUDGE_PROVIDER="docker"
  export JUDGE_JAVA_IMAGE="$java_pinned"
  export JUDGE_PYTHON_IMAGE="$python_pinned"
  export JUDGE_DOCKER_IMAGE_JAVA="$java_pinned"
  export JUDGE_DOCKER_IMAGE_PYTHON="$python_pinned"
  export JUDGE_DOCKER_PULL_NEVER="true"
  export JUDGE_WORK_DIR="${JUDGE_WORK_DIR:-$JUDGE_WORK_DIR_DEFAULT}"
  export APP_JUDGE_DOCKER_WORK_DIR="$JUDGE_WORK_DIR"
}

start_and_wait_infra() {
  if ! command -v docker >/dev/null 2>&1; then
    log_error "docker CLI is not installed or not in PATH."
    exit 2
  fi

  export POSTGRES_DB="${POSTGRES_DB:-algolearner}"
  export POSTGRES_USER="${POSTGRES_USER:-algolearner}"
  export DB_URL="${DB_URL:-jdbc:postgresql://${POSTGRES_HOST}:${POSTGRES_PORT}/${POSTGRES_DB}}"

  if is_local_db_url; then
    export POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-${DB_PASSWORD:-algolearner_local_dev}}"
    export DB_USERNAME="${DB_USERNAME:-$POSTGRES_USER}"
    export DB_PASSWORD="${DB_PASSWORD:-$POSTGRES_PASSWORD}"
  else
    export POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-algolearner_local_dev}"
    if [[ -z "${DB_USERNAME:-}" || -z "${DB_PASSWORD:-}" ]]; then
      log_error "Remote DB_URL requires DB_USERNAME and DB_PASSWORD to be configured (e.g. in backend/.env)."
      exit 1
    fi
  fi

  log_info "Starting Docker infrastructure (postgres, mailpit, redis) ..."
  POSTGRES_PASSWORD="$POSTGRES_PASSWORD" docker compose -f "$COMPOSE_FILE" up -d postgres mailpit redis

  log_info "Waiting for PostgreSQL (:${POSTGRES_PORT}) and Mailpit (:${MAILPIT_SMTP_PORT} / :${MAILPIT_UI_PORT}) ..."
  local attempt=0
  local max_attempts=60
  while (( attempt < max_attempts )); do
    if docker exec algolearner-postgres pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB" >/dev/null 2>&1 \
       && tcp_port_open "$POSTGRES_HOST" "$POSTGRES_PORT" \
       && tcp_port_open "$MAILPIT_SMTP_HOST" "$MAILPIT_SMTP_PORT" \
       && http_ok "http://127.0.0.1:${MAILPIT_UI_PORT}/"; then
      break
    fi
    attempt=$((attempt + 1))
    sleep 1
  done

  if (( attempt >= max_attempts )); then
    log_error "Timed out waiting for PostgreSQL or Mailpit readiness."
    exit 1
  fi

  if is_local_db_url; then
    # Verify TCP password authentication against PostgreSQL; if an older local volume
    # was initialized with a different password and caller used default dev password, sync cleanly.
    if ! docker exec -e PGPASSWORD="$DB_PASSWORD" algolearner-postgres \
         psql -h 127.0.0.1 -U "$DB_USERNAME" -d "$POSTGRES_DB" -tAc "SELECT 1" >/dev/null 2>&1; then
      log_info "Aligning local PostgreSQL role password for '$DB_USERNAME' inside algolearner-postgres ..."
      docker exec -i algolearner-postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 \
        -v target_user="$DB_USERNAME" -v target_password="$DB_PASSWORD" <<'SQL' >/dev/null
SELECT set_config('algolearner.sync_user', :'target_user', false);
SELECT set_config('algolearner.sync_pwd', :'target_password', false);
DO $$
BEGIN
    EXECUTE format(
        'ALTER ROLE %I WITH PASSWORD %L',
        current_setting('algolearner.sync_user'),
        current_setting('algolearner.sync_pwd')
    );
END $$;
SELECT set_config('algolearner.sync_pwd', '', false);
SQL
    fi
  else
    log_info "Remote DB_URL configured (TLS); skipping local PostgreSQL role password sync."
  fi
}

query_target_db_admin_state() {
  local sql="SELECT CASE WHEN to_regclass('public.tbl_account') IS NULL THEN '0||' ELSE (SELECT count(*)::text || '|' || COALESCE((SELECT email || '|' || username FROM public.tbl_account WHERE role = 'ADMIN' AND status = 'ACTIVE' ORDER BY created_at ASC LIMIT 1), (SELECT email || '|' || username FROM public.tbl_account WHERE role = 'ADMIN' ORDER BY created_at ASC LIMIT 1), '|') FROM public.tbl_account WHERE role = 'ADMIN') END;"

  if is_local_db_url; then
    docker exec -e PGPASSWORD="$DB_PASSWORD" algolearner-postgres \
      psql -h 127.0.0.1 -U "$DB_USERNAME" -d "$POSTGRES_DB" -tAF '|' \
      -c "$sql" 2>/dev/null | tr -d '\r' | head -n 1 || true
  else
    TARGET_DB_URL="$DB_URL" TARGET_DB_USER="$DB_USERNAME" TARGET_DB_PASSWORD="$DB_PASSWORD" TARGET_SQL="$sql" \
    python3 - <<'PY' 2>/dev/null || true
import os, subprocess, urllib.parse

u = os.environ["TARGET_DB_URL"].strip()
if u.startswith("jdbc:"):
    u = u[5:]
parsed = urllib.parse.urlsplit(u)
query = dict(urllib.parse.parse_qsl(parsed.query))
host = parsed.hostname or ""
port = str(parsed.port or 5432)
dbname = (parsed.path or "/postgres").lstrip("/") or "postgres"
sslmode = query.get("sslmode", "require")

cmd = [
    "docker", "exec",
    "-e", f"PGHOST={host}",
    "-e", f"PGPORT={port}",
    "-e", f"PGDATABASE={dbname}",
    "-e", f"PGUSER={os.environ['TARGET_DB_USER']}",
    "-e", f"PGPASSWORD={os.environ['TARGET_DB_PASSWORD']}",
    "-e", f"PGSSLMODE={sslmode}",
    "algolearner-postgres",
    "psql", "-tAF", "|", "-c", os.environ["TARGET_SQL"],
]
res = subprocess.run(cmd, capture_output=True, text=True, timeout=20)
if res.returncode == 0 and res.stdout:
    line = res.stdout.replace("\r", "").splitlines()[0].strip()
    if line:
        print(line)
PY
  fi
}

align_existing_admin_bootstrap() {
  ADMIN_ALREADY_PERSISTED="false"
  local explicit_admin_email="${ADMIN_BOOTSTRAP_EMAIL:-}"
  local explicit_admin_username="${ADMIN_BOOTSTRAP_USERNAME:-}"
  local explicit_admin_password="${ADMIN_BOOTSTRAP_PASSWORD:-}"

  local admin_state=""
  admin_state="$(query_target_db_admin_state)"

  local admin_count="0"
  local existing_email=""
  local existing_username=""
  if [[ -n "$admin_state" && "$admin_state" == *"|"* ]]; then
    IFS='|' read -r admin_count existing_email existing_username <<< "$admin_state"
    [[ "$admin_count" =~ ^[0-9]+$ ]] || admin_count="0"
  fi

  if (( admin_count > 0 )); then
    ADMIN_ALREADY_PERSISTED="true"
    if [[ -z "$explicit_admin_email" && -z "$explicit_admin_username" && -z "$explicit_admin_password" ]]; then
      log_info "Detected existing ADMIN account in target DB (${existing_username:-admin}); leaving ADMIN_BOOTSTRAP_* blank so AdminBootstrap skips cleanly."
      export ADMIN_BOOTSTRAP_EMAIL=""
      export ADMIN_BOOTSTRAP_USERNAME=""
      export ADMIN_BOOTSTRAP_PASSWORD=""
      ADMIN_GUIDE_EMAIL="${existing_email:-<existing Admin email in target DB>}"
      ADMIN_GUIDE_USERNAME="${existing_username:-<existing Admin username in target DB>}"
      if is_local_db_url; then
        ADMIN_GUIDE_PASSWORD="<existing Admin password in local DB (Admin@Algo2026! if unchanged)>"
      else
        ADMIN_GUIDE_PASSWORD="<existing Admin password in Supabase>"
      fi
      return 0
    fi

    if [[ -z "$explicit_admin_password" ]]; then
      log_info "Detected existing ADMIN account in target DB (${existing_username:-admin}) without explicit ADMIN_BOOTSTRAP_PASSWORD; leaving ADMIN_BOOTSTRAP_* blank to skip safely."
      export ADMIN_BOOTSTRAP_EMAIL=""
      export ADMIN_BOOTSTRAP_USERNAME=""
      export ADMIN_BOOTSTRAP_PASSWORD=""
      ADMIN_GUIDE_EMAIL="${existing_email:-$explicit_admin_email}"
      ADMIN_GUIDE_USERNAME="${existing_username:-$explicit_admin_username}"
      if is_local_db_url; then
        ADMIN_GUIDE_PASSWORD="<existing Admin password in local DB (Admin@Algo2026! if unchanged)>"
      else
        ADMIN_GUIDE_PASSWORD="<existing Admin password in Supabase>"
      fi
      return 0
    fi

    export ADMIN_BOOTSTRAP_EMAIL="${explicit_admin_email:-$existing_email}"
    export ADMIN_BOOTSTRAP_USERNAME="${explicit_admin_username:-$existing_username}"
    export ADMIN_BOOTSTRAP_PASSWORD="$explicit_admin_password"
    ADMIN_GUIDE_EMAIL="$ADMIN_BOOTSTRAP_EMAIL"
    ADMIN_GUIDE_USERNAME="$ADMIN_BOOTSTRAP_USERNAME"
    ADMIN_GUIDE_PASSWORD="<configured via ADMIN_BOOTSTRAP_PASSWORD>"
    return 0
  fi

  export ADMIN_BOOTSTRAP_EMAIL="${explicit_admin_email:-admin@algolearner.local}"
  export ADMIN_BOOTSTRAP_USERNAME="${explicit_admin_username:-admin}"
  export ADMIN_BOOTSTRAP_PASSWORD="${explicit_admin_password:-Admin@Algo2026!}"
  ADMIN_GUIDE_EMAIL="$ADMIN_BOOTSTRAP_EMAIL"
  ADMIN_GUIDE_USERNAME="$ADMIN_BOOTSTRAP_USERNAME"
  if [[ -n "$explicit_admin_password" ]]; then
    ADMIN_GUIDE_PASSWORD="<configured via ADMIN_BOOTSTRAP_PASSWORD>"
  else
    ADMIN_GUIDE_PASSWORD="$ADMIN_BOOTSTRAP_PASSWORD"
  fi
}

provision_judge_worker_role() {
  if ! is_local_db_url; then
    log_info "Remote DB_URL configured; skipping local PostgreSQL 'algolearner_judge_worker' role provisioning (docker/init-judge-role.sql)."
    return 0
  fi
  if [[ ! -f "$INIT_JUDGE_ROLE_SQL" ]]; then
    return 0
  fi
  log_info "Provisioning least-privilege PostgreSQL role 'algolearner_judge_worker' (docker/init-judge-role.sql) ..."
  local worker_pwd="${JUDGE_DB_PASSWORD:-}"
  if [[ -z "$worker_pwd" ]]; then
    worker_pwd="$(derive_dev_hex_64 "judge-worker-db-role")"
  fi
  docker exec -i algolearner-postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
    -v ON_ERROR_STOP=1 \
    -v judge_worker_password="$worker_pwd" \
    < "$INIT_JUDGE_ROLE_SQL" >/dev/null
}

stop_managed_process() {
  local label="$1"
  local pid_file="$2"
  local pid
  pid="$(read_pid_file "$pid_file")"
  if [[ -z "$pid" ]]; then
    rm -f "$pid_file"
    return 0
  fi

  if is_pid_alive "$pid"; then
    log_info "Stopping $label (PID $pid) ..."
    kill -TERM "$pid" 2>/dev/null || true
    local waited=0
    while is_pid_alive "$pid" && (( waited < 20 )); do
      sleep 0.5
      waited=$((waited + 1))
    done
    if is_pid_alive "$pid"; then
      kill -KILL "$pid" 2>/dev/null || true
    fi
  fi
  rm -f "$pid_file"
}

start_backend() {
  local existing_pid
  existing_pid="$(read_pid_file "$BACKEND_PID_FILE")"
  if is_pid_alive "$existing_pid" && http_ok "http://${BACKEND_HOST}:${BACKEND_PORT}/api/v1/status"; then
    log_info "Backend already running and healthy on http://${BACKEND_HOST}:${BACKEND_PORT} (PID $existing_pid)."
    return 0
  fi
  rm -f "$BACKEND_PID_FILE"

  if tcp_port_open "$BACKEND_HOST" "$BACKEND_PORT"; then
    log_error "Port ${BACKEND_PORT} is already in use by an unmanaged process. Stop it first or run './scripts/start-full-test-stack.sh stop'."
    exit 1
  fi

  export JWT_SECRET="${JWT_SECRET:-$(derive_dev_hex_64 "jwt-secret")}"
  export OTP_HMAC_SECRET="${OTP_HMAC_SECRET:-$(derive_dev_base64_32 "otp-hmac-secret")}"
  export MFA_ENCRYPTION_KEY="${MFA_ENCRYPTION_KEY:-$(derive_dev_base64_32 "mfa-encryption-key")}"

  log_info "Packaging Spring Boot backend JAR (JDK: $JAVA_HOME) ..."
  "$MVN_BIN" -B --no-transfer-progress -f "$REPO_ROOT/backend/pom.xml" -DskipTests package >>"$BACKEND_LOG_FILE" 2>&1

  local backend_jar=""
  backend_jar="$(find "$REPO_ROOT/backend/target" -maxdepth 1 -type f -name '*.jar' ! -name '*-plain.jar' ! -name '*.original' | head -n 1)"
  if [[ -z "$backend_jar" || ! -f "$backend_jar" ]]; then
    log_error "Failed to locate packaged Spring Boot JAR under backend/target. Check $BACKEND_LOG_FILE."
    exit 1
  fi

  log_info "Starting Spring Boot backend on http://${BACKEND_HOST}:${BACKEND_PORT} (logs: $BACKEND_LOG_FILE) ..."
  (
    export SERVER_ADDRESS="$BACKEND_HOST"
    export SERVER_PORT="$BACKEND_PORT"
    export SPRING_PROFILES_ACTIVE="${SPRING_PROFILES_ACTIVE:-internal-auth}"
    export SPRING_DATASOURCE_URL="$DB_URL"
    export SPRING_DATASOURCE_USERNAME="$DB_USERNAME"
    export SPRING_DATASOURCE_PASSWORD="$DB_PASSWORD"
    if [[ "${USE_EXTERNAL_SMTP:-false}" == "true" ]]; then
      export MAIL_HOST="${MAIL_HOST:-smtp.gmail.com}"
      export MAIL_PORT="${MAIL_PORT:-587}"
      export MAIL_USERNAME="${MAIL_USERNAME:-}"
      export MAIL_PASSWORD="${MAIL_PASSWORD:-}"
      export MAIL_FROM="${MAIL_FROM:-${MAIL_USERNAME:-noreply@algolearner.local}}"
    else
      export MAIL_HOST="$MAILPIT_SMTP_HOST"
      export MAIL_PORT="$MAILPIT_SMTP_PORT"
      export MAIL_USERNAME=""
      export MAIL_PASSWORD=""
      export MAIL_FROM="${MAIL_LOCAL_FROM:-noreply@algolearner.local}"
      export SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH="false"
      export SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE="false"
      export SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_REQUIRED="false"
    fi
    export AVATAR_DIRECTORY="${AVATAR_DIRECTORY:-$AVATAR_DIR_DEFAULT}"
    nohup "$JAVA_HOME/bin/java" -XX:MaxRAMPercentage=75.0 -Duser.timezone=UTC -jar "$backend_jar" \
      >>"$BACKEND_LOG_FILE" 2>&1 </dev/null &
    echo $! > "$BACKEND_PID_FILE"
  )
  chmod 600 "$BACKEND_PID_FILE"
}

start_frontend() {
  local existing_pid
  existing_pid="$(read_pid_file "$FRONTEND_PID_FILE")"
  if is_pid_alive "$existing_pid" && http_ok "http://${FRONTEND_HOST}:${FRONTEND_PORT}/"; then
    log_info "Frontend already running and healthy on http://${FRONTEND_HOST}:${FRONTEND_PORT} (PID $existing_pid)."
    return 0
  fi
  rm -f "$FRONTEND_PID_FILE"

  if tcp_port_open "$FRONTEND_HOST" "$FRONTEND_PORT"; then
    log_error "Port ${FRONTEND_PORT} is already in use by an unmanaged process. Stop it first or run './scripts/start-full-test-stack.sh stop'."
    exit 1
  fi

  if [[ ! -d "$REPO_ROOT/frontend/node_modules" ]]; then
    log_info "Installing frontend dependencies (npm ci) ..."
    (cd "$REPO_ROOT/frontend" && npm ci >>"$FRONTEND_LOG_FILE" 2>&1)
  fi

  log_info "Starting Vite frontend on http://${FRONTEND_HOST}:${FRONTEND_PORT} -> http://${BACKEND_HOST}:${BACKEND_PORT} (logs: $FRONTEND_LOG_FILE) ..."
  (
    cd "$REPO_ROOT/frontend"
    export ALGOLEARN_API_TARGET="http://${BACKEND_HOST}:${BACKEND_PORT}"
    if [[ -x "$REPO_ROOT/frontend/node_modules/.bin/vite" ]]; then
      nohup "$REPO_ROOT/frontend/node_modules/.bin/vite" --host "$FRONTEND_HOST" --port "$FRONTEND_PORT" --strictPort \
        >>"$FRONTEND_LOG_FILE" 2>&1 </dev/null &
    else
      nohup npm run dev -- --host "$FRONTEND_HOST" --port "$FRONTEND_PORT" --strictPort \
        >>"$FRONTEND_LOG_FILE" 2>&1 </dev/null &
    fi
    echo $! > "$FRONTEND_PID_FILE"
  )
  chmod 600 "$FRONTEND_PID_FILE"
}

wait_for_http_services() {
  local backend_pid frontend_pid
  backend_pid="$(read_pid_file "$BACKEND_PID_FILE")"
  frontend_pid="$(read_pid_file "$FRONTEND_PID_FILE")"

  log_info "Waiting for Backend HTTP readiness on http://${BACKEND_HOST}:${BACKEND_PORT}/api/v1/status ..."
  local attempt=0
  local max_backend_attempts="${BACKEND_READY_TIMEOUT_SECONDS:-150}"
  while (( attempt < max_backend_attempts )); do
    if http_ok "http://${BACKEND_HOST}:${BACKEND_PORT}/api/v1/status"; then
      break
    fi
    if ! is_pid_alive "$backend_pid"; then
      log_error "Backend process (PID $backend_pid) exited unexpectedly. Last 40 log lines from $BACKEND_LOG_FILE:"
      tail -n 40 "$BACKEND_LOG_FILE" >&2 || true
      exit 1
    fi
    attempt=$((attempt + 1))
    sleep 1
  done
  if (( attempt >= max_backend_attempts )); then
    log_error "Timed out waiting for Backend HTTP readiness. Check $BACKEND_LOG_FILE."
    tail -n 40 "$BACKEND_LOG_FILE" >&2 || true
    exit 1
  fi

  provision_judge_worker_role

  log_info "Waiting for Frontend HTTP readiness on http://${FRONTEND_HOST}:${FRONTEND_PORT}/ ..."
  attempt=0
  local max_frontend_attempts=60
  while (( attempt < max_frontend_attempts )); do
    if http_ok "http://${FRONTEND_HOST}:${FRONTEND_PORT}/"; then
      break
    fi
    if ! is_pid_alive "$frontend_pid"; then
      log_error "Frontend process (PID $frontend_pid) exited unexpectedly. Last 40 log lines from $FRONTEND_LOG_FILE:"
      tail -n 40 "$FRONTEND_LOG_FILE" >&2 || true
      exit 1
    fi
    attempt=$((attempt + 1))
    sleep 1
  done
  if (( attempt >= max_frontend_attempts )); then
    log_error "Timed out waiting for Frontend HTTP readiness. Check $FRONTEND_LOG_FILE."
    tail -n 40 "$FRONTEND_LOG_FILE" >&2 || true
    exit 1
  fi
}

print_live_test_guide() {
  local admin_note=""
  if [[ "${ADMIN_ALREADY_PERSISTED:-false}" == "true" ]]; then
    if is_local_db_url; then
      admin_note=" (existing persisted Admin detected in local DB)"
    else
      admin_note=" (existing persisted Admin detected in Supabase)"
    fi
  fi
  local guide_email="${ADMIN_GUIDE_EMAIL:-${ADMIN_BOOTSTRAP_EMAIL:-admin@algolearner.local}}"
  local guide_username="${ADMIN_GUIDE_USERNAME:-${ADMIN_BOOTSTRAP_USERNAME:-admin}}"
  local guide_password="${ADMIN_GUIDE_PASSWORD:-${ADMIN_BOOTSTRAP_PASSWORD:-<existing Admin password>}}"

  cat <<EOF

================================================================================
  ALGOLEARNER 100% LIVE 4-ROLE TEST STACK IS READY!
  HE THONG KIEM THU TRUC TIEP ALGOLEARNER (4 VAI TRO) DA SAN SANG!
================================================================================

[Service URLs / Duong dan truy cap]
  - Web Application (SPA)     : http://localhost:${FRONTEND_PORT}
  - Backend REST API Status   : http://localhost:${BACKEND_PORT}/api/v1/status
  - OpenAPI / Swagger UI      : http://localhost:${BACKEND_PORT}/swagger-ui/index.html
  - Mailpit OTP Email Inbox   : http://localhost:${MAILPIT_UI_PORT}  (SMTP 127.0.0.1:${MAILPIT_SMTP_PORT})

[Bootstrap Admin Credentials / Tai khoan Quan tri vien (Admin)]${admin_note}
  - Email                     : ${guide_email}
  - Username                  : ${guide_username}
  - Password                  : ${guide_password}

[Live Judge Sandbox (Docker) / Moi truong cham code co lap]
  - Provider                  : JUDGE_PROVIDER=${JUDGE_PROVIDER}
  - Java 21 Image             : ${JUDGE_DOCKER_IMAGE_JAVA}
  - Python 3.11 Image         : ${JUDGE_DOCKER_IMAGE_PYTHON}

[Quick Test Guide (VN / EN) — Dang ky & Xac thuc OTP qua Mailpit]
  1. Guest / Khach:
     - Truy cap http://localhost:${FRONTEND_PORT} de xem khoa hoc & bai tap cong khai.
     - Open http://localhost:${FRONTEND_PORT} to browse public courses & coding problems.
  2. Student & Teacher (Dang ky + OTP Mailpit):
     - VN: Bam "Sign up / Dang ky" tren http://localhost:${FRONTEND_PORT}, chon vai tro
           Student hoac Teacher. Sau khi gui form, mo hộp thu Mailpit tai
           http://localhost:${MAILPIT_UI_PORT} de lay ma OTP 6 chu so (hieu luc 10 phut)
           va kich hoat tai khoan ngay lap tuc.
     - EN: Register a Student or Teacher account at http://localhost:${FRONTEND_PORT},
           then open Mailpit at http://localhost:${MAILPIT_UI_PORT} to copy the 6-digit
           OTP code (valid for 10 minutes) and complete email verification.
  3. Code Judge (RUN vs SUBMIT):
     - VN/EN: Nhan Ctrl+Enter (RUN tren Sample Testcases) hoac SUBMIT (cham toan bo
              Hidden Testcases) voi Java 21 / Python 3.11 trong Docker sandbox co lap.
  4. Admin:
     - VN/EN: Dang nhap tai http://localhost:${FRONTEND_PORT}/login bang tai khoan
              Admin o tren de duyet noi dung, quan ly tai khoan va xem Audit Logs.

[Runtime Logs & Management / Quan ly tien trinh]
  - Check status : ./scripts/start-full-test-stack.sh status
  - Stop stack   : ./scripts/start-full-test-stack.sh stop
  - Backend log  : ${BACKEND_LOG_FILE}
  - Frontend log : ${FRONTEND_LOG_FILE}
================================================================================
EOF
}

cmd_start() {
  mkdir -p "$STATE_DIR" "$JUDGE_WORK_DIR_DEFAULT" "$AVATAR_DIR_DEFAULT"
  chmod 700 "$STATE_DIR" "$JUDGE_WORK_DIR_DEFAULT" "$AVATAR_DIR_DEFAULT"
  touch "$BACKEND_LOG_FILE" "$FRONTEND_LOG_FILE"
  chmod 600 "$BACKEND_LOG_FILE" "$FRONTEND_LOG_FILE"

  load_optional_env_files
  detect_java21_and_maven
  start_and_wait_infra
  ensure_judge_images
  align_existing_admin_bootstrap
  start_backend
  start_frontend
  wait_for_http_services
  print_live_test_guide
}

cmd_status() {
  load_optional_env_files
  local backend_pid frontend_pid
  backend_pid="$(read_pid_file "$BACKEND_PID_FILE")"
  frontend_pid="$(read_pid_file "$FRONTEND_PID_FILE")"

  printf '=== AlgoLearner Live Test Stack Status ===\n'
  printf 'State directory : %s\n' "$STATE_DIR"

  if is_pid_alive "$backend_pid" && http_ok "http://${BACKEND_HOST}:${BACKEND_PORT}/api/v1/status"; then
    printf 'Backend (:8080) : RUNNING & HEALTHY (PID %s, log: %s)\n' "$backend_pid" "$BACKEND_LOG_FILE"
  elif is_pid_alive "$backend_pid"; then
    printf 'Backend (:8080) : STARTING / UNHEALTHY (PID %s, log: %s)\n' "$backend_pid" "$BACKEND_LOG_FILE"
  elif http_ok "http://${BACKEND_HOST}:${BACKEND_PORT}/api/v1/status"; then
    printf 'Backend (:8080) : HEALTHY (unmanaged process on port %s)\n' "$BACKEND_PORT"
  else
    printf 'Backend (:8080) : STOPPED\n'
  fi

  if is_pid_alive "$frontend_pid" && http_ok "http://${FRONTEND_HOST}:${FRONTEND_PORT}/"; then
    printf 'Frontend (:5173): RUNNING & HEALTHY (PID %s, log: %s)\n' "$frontend_pid" "$FRONTEND_LOG_FILE"
  elif is_pid_alive "$frontend_pid"; then
    printf 'Frontend (:5173): STARTING / UNHEALTHY (PID %s, log: %s)\n' "$frontend_pid" "$FRONTEND_LOG_FILE"
  elif http_ok "http://${FRONTEND_HOST}:${FRONTEND_PORT}/"; then
    printf 'Frontend (:5173): HEALTHY (unmanaged process on port %s)\n' "$FRONTEND_PORT"
  else
    printf 'Frontend (:5173): STOPPED\n'
  fi

  if command -v docker >/dev/null 2>&1; then
    printf '\nDocker infrastructure containers:\n'
    POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-}" docker compose -f "$COMPOSE_FILE" ps postgres mailpit redis || true
  fi
}

cmd_stop() {
  load_optional_env_files
  stop_managed_process "Frontend (Vite)" "$FRONTEND_PID_FILE"
  stop_managed_process "Backend (Spring Boot)" "$BACKEND_PID_FILE"

  if command -v docker >/dev/null 2>&1; then
    log_info "Stopping Docker infrastructure containers (postgres, mailpit, redis) ..."
    POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-}" docker compose -f "$COMPOSE_FILE" stop postgres mailpit redis || true
  fi
  log_info "Live test stack stopped. (PostgreSQL volume preserved; run 'docker compose -f docker/docker-compose.yml down -v' for a full DB reset.)"
}

SUBCOMMAND="${1:-start}"
case "$SUBCOMMAND" in
  start)
    cmd_start
    ;;
  status)
    cmd_status
    ;;
  stop)
    cmd_stop
    ;;
  -h|--help|help)
    usage
    ;;
  *)
    log_error "Unknown subcommand: '$SUBCOMMAND'"
    usage >&2
    exit 2
    ;;
esac
