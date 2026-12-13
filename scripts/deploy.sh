#!/usr/bin/env bash
# Usage: sudo bash scripts/deploy.sh [--force]
# Caddy maintenance stays active unless the new or recovered release is healthy.
set -Eeuo pipefail
umask 077
APP_DIR="${AXLY_APP_DIR:-/opt/axly/app}"
APP_USER="${AXLY_APP_USER:-axly}"
SERVICE="${AXLY_SERVICE:-axly}"
WORKER_SERVICE="${AXLY_WORKER_SERVICE:-axly-mail-worker}"
PG_CONTAINER="${AXLY_PG_CONTAINER:-axly-postgres-postgres-1}"
BACKUP_DIR="${AXLY_BACKUP_DIR:-/var/backups/axly}"
BACKUP_KEEP="${AXLY_BACKUP_KEEP:-14}"
LOG_DIR="${AXLY_LOG_DIR:-/var/log/axly}"
LOG_KEEP="${AXLY_LOG_KEEP:-30}"
HEALTH_URL="${AXLY_HEALTH_URL:-http://127.0.0.1:3100/login}"
BRANCH="${AXLY_BRANCH:-main}"
FORCE=0
case "${1:-}" in --force) FORCE=1;; '') ;; *) echo 'Usage: deploy.sh [--force]' >&2; exit 1;; esac
[[ $# -le 1 ]] || exit 1
log() { printf '==> %s\n' "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die 'Run with sudo.'
# Git may replace this file mid-execution. Execute a private, immutable copy.
if [[ "${AXLY_DEPLOY_PRIVATE_COPY:-0}" != 1 ]]; then
  RUN_DIR="$(mktemp -d /var/tmp/axly-deploy-XXXXXX)"
  cp -- "$0" "$RUN_DIR/deploy.sh"
  cp -- "$APP_DIR/scripts/deploy-log.cjs" "$RUN_DIR/deploy-log.cjs"
  trap 'rm -rf -- "$RUN_DIR"' EXIT
  AXLY_DEPLOY_LOG_HELPER="$RUN_DIR/deploy-log.cjs" AXLY_DEPLOY_PRIVATE_COPY=1 bash "$RUN_DIR/deploy.sh" "$@"
  exit $?
fi
# Start durable tracing before preflight, including skipped/failed deployments.
LOG_SOURCE="${AXLY_DEPLOY_LOG_HELPER:-$APP_DIR/scripts/deploy-log.cjs}"
# The run directory carries the current commit, then the target commit once fetched.
START_COMMIT="$(sudo -u "$APP_USER" git -C "$APP_DIR" rev-parse HEAD 2>/dev/null || true)"
LOG_RUN="$(node "$LOG_SOURCE" init "$LOG_DIR" "$APP_DIR" "$BRANCH" "$START_COMMIT")"
cp -- "$LOG_SOURCE" "$LOG_RUN/deploy-log.cjs"
cp -- "$0" "$LOG_RUN/deploy.sh"
LOG_HELPER="$LOG_RUN/deploy-log.cjs"
logtool() { node "$LOG_HELPER" "$@"; }
CURRENT_STAGE=preflight
STEP_NUMBER=0
DEPLOY_RESULT=running
exec 3>&1 4>&2
exec > >(logtool stream "$LOG_RUN/deployment.log" "$APP_DIR/.env") 2>&1
LOG_PID=$!
finish_logging() {
  local code="$1"
  trap - EXIT
  if [[ "$DEPLOY_RESULT" == running ]]; then DEPLOY_RESULT=failed; fi
  log "DEPLOYMENT END status=$DEPLOY_RESULT exit=$code stage=$CURRENT_STAGE"
  logtool finish "$LOG_RUN" "$APP_DIR/.env" "$code" "$DEPLOY_RESULT" "$CURRENT_STAGE" || code=74
  # Retention never changes the deployment result.
  logtool prune "$LOG_DIR" "$LOG_KEEP" "$LOG_RUN" "$BACKUP_DIR" || printf 'Log retention skipped.\n'
  exec 1>&3 2>&4
  if ! wait "$LOG_PID"; then printf 'Deployment log writer failed: %s\n' "$LOG_RUN" >&2; code=74; fi
  exit "$code"
}
trap 'finish_logging $?' EXIT
step() {
  local name="$1" started="$SECONDS" code=0 file
  local -a statuses
  shift
  CURRENT_STAGE="$name"
  STEP_NUMBER=$((STEP_NUMBER + 1))
  printf -v file '%s/steps/%02d-%s.log' "$LOG_RUN" "$STEP_NUMBER" "$name"
  log "STEP START $name"
  logtool event "$LOG_RUN" "$APP_DIR/.env" step-start "$name" running 0 0 || return 74
  if "$@" 2>&1 | logtool stream "$file" "$APP_DIR/.env" plain; then
    statuses=("${PIPESTATUS[@]}")
  else
    statuses=("${PIPESTATUS[@]}")
  fi
  code="${statuses[0]}"
  if [[ "${statuses[1]}" -ne 0 ]]; then code=74; fi
  local status=success
  if [[ "$code" -ne 0 ]]; then status=failed; fi
  log "STEP END $name status=$status exit=$code duration=$((SECONDS - started))s"
  logtool event "$LOG_RUN" "$APP_DIR/.env" step-end "$name" "$status" "$code" "$((SECONDS - started))" || return 74
  return "$code"
}
log "DEPLOYMENT START branch=$BRANCH force=$FORCE logs=$LOG_RUN"
logtool event "$LOG_RUN" "$APP_DIR/.env" deployment-start preflight running 0 0
logtool metadata "$LOG_RUN" "$APP_DIR/.env" forced "$FORCE" operator "${SUDO_USER:-root}" deploymentPid "$$"
[[ "$BACKUP_KEEP" =~ ^[1-9][0-9]*$ ]] || die 'Invalid backup retention.'
[[ "$LOG_KEEP" =~ ^[1-9][0-9]*$ ]] || die 'Invalid log retention.'
[[ -d "$APP_DIR/.git" && -f "$APP_DIR/.env" && ! -L "$APP_DIR/.env" ]] || die 'Repository or regular .env missing.'
for command in sudo git docker node npm flock curl systemctl mktemp ss; do command -v "$command" >/dev/null || die "Missing command: $command"; done
exec 9>/var/lock/axly-deploy.lock
flock -n 9 || die 'Another deployment is running.'
cd "$APP_DIR"
APP_DIR="$PWD"
as_app() { sudo -u "$APP_USER" -H env NEXT_TELEMETRY_DISABLED=1 NODE_ENV=production "$@"; }
[[ "$(as_app git branch --show-current)" == "$BRANCH" ]] || die 'Unexpected branch.'
[[ -z "$(as_app git status --porcelain)" ]] || die 'Dirty working tree: preserve changes before deployment.'
as_app git check-ignore -q .env || die '.env must be ignored by Git.'
as_app test -w .env || die '.env is not writable by application user.'
APP_GROUP="$(id -gn "$APP_USER")"
systemctl cat "$SERVICE" >/dev/null || die 'Application service missing.'
WORKER_EXPECTED=0
if systemctl is-active --quiet "$WORKER_SERVICE" || systemctl is-enabled --quiet "$WORKER_SERVICE"; then
  WORKER_EXPECTED=1
  systemctl cat "$WORKER_SERVICE" >/dev/null || die 'Worker service missing.'
fi
PREVIOUS="$(as_app git rev-parse HEAD)"
step git-fetch as_app git fetch --quiet origin "$BRANCH"
TARGET="$(as_app git rev-parse "refs/remotes/origin/$BRANCH")"
# A failed rename keeps the original name and never aborts the deployment.
if RENAMED_RUN="$(logtool retarget "$LOG_RUN" "$TARGET")" && [[ -d "$RENAMED_RUN" ]]; then
  LOG_RUN="$RENAMED_RUN"; LOG_HELPER="$LOG_RUN/deploy-log.cjs"
fi
log "Logs: $LOG_RUN"
logtool metadata "$LOG_RUN" "$APP_DIR/.env" previousCommit "$PREVIOUS" targetCommit "$TARGET" applicationService "$SERVICE" workerService "$WORKER_SERVICE"
step git-history as_app git merge-base --is-ancestor "$PREVIOUS" "$TARGET" || die 'Divergent history.'
if [[ "$PREVIOUS" == "$TARGET" && $FORCE -eq 0 ]]; then DEPLOY_RESULT=skipped; log 'Already current (--force to rebuild).'; exit 0; fi
[[ ! -L "$BACKUP_DIR" ]] || die 'Backup directory cannot be a symlink.'
mkdir -p "$BACKUP_DIR"
chown root:root "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
RELEASE_DIR="$(mktemp -d "$BACKUP_DIR/release-$(date +%Y%m%d-%H%M%S)-XXXXXX")"
BACKUP="$RELEASE_DIR/database.dump"
printf '%s\n' "$LOG_RUN" > "$RELEASE_DIR/logs.path"
logtool metadata "$LOG_RUN" "$APP_DIR/.env" recoveryDirectory "$RELEASE_DIR"
STATE="$RELEASE_DIR/migrations.json"
GATE_STATE="$RELEASE_DIR/maintenance.json"
PAUSE_FILE="$APP_DIR/.data/deploy-maintenance"
cp -p .env "$RELEASE_DIR/app.env"
chmod 600 "$RELEASE_DIR/app.env"
printf '%s\n' "$PREVIOUS" > "$RELEASE_DIR/previous-commit"
for helper in deploy-check deploy-db deploy-fingerprint deploy-gate; do cp "scripts/$helper.cjs" "$RELEASE_DIR/$helper.cjs"; done
# Root opens protected recovery files. Node resolves only this application's dependencies.
helper() { NODE_PATH="$APP_DIR/node_modules" NODE_ENV=production node "$RELEASE_DIR/$1.cjs" "${@:2}"; }
check_app() { helper deploy-check "$@"; }
gate() { helper deploy-gate "$1" "$GATE_STATE" "$HEALTH_URL"; }
pg_admin() { docker exec -i "$PG_CONTAINER" sh -c 'exec psql -XAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$1"' sh "${1:-postgres}"; }
assert_quiet() {
  local connections
  connections="$(printf "SELECT (SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND backend_type='client backend' AND pid<>pg_backend_pid()) + (SELECT count(*) FROM pg_prepared_xacts WHERE database=current_database());\n" | pg_admin "$DB_NAME")" || return 1
  [[ "$connections" == 0 ]] || { log 'Other database connections remain; refusing database recovery.'; return 1; }
}
dump_db() { docker exec "$PG_CONTAINER" sh -c 'db="$1"; shift; exec pg_dump -U "$POSTGRES_USER" -d "$db" "$@"' sh "$DB_NAME" "$@"; }
fingerprint_db() { dump_db "$@" | helper deploy-fingerprint; }
backup_database() {
  dump_db --create -Fc > "$BACKUP" || return 1
  log "Database archive created: $BACKUP ($(wc -c < "$BACKUP") bytes)"
}
snapshot_fingerprints() {
  fingerprint_db --schema-only --create > "$RELEASE_DIR/schema.sha256" || return 1
  fingerprint_db --data-only > "$RELEASE_DIR/data.sha256" || return 1
  log 'Schema, data and sequence fingerprints saved.'
}
verify_database() {
  local actual_schema actual_data
  gate assert || return 1
  assert_quiet || return 1
  helper deploy-db verify "$STATE" || return 1
  actual_schema="$(fingerprint_db --schema-only --create)" || return 1
  actual_data="$(fingerprint_db --data-only)" || return 1
  [[ "$actual_schema" == "$(cat "$RELEASE_DIR/schema.sha256")" ]] || return 1
  [[ "$actual_data" == "$(cat "$RELEASE_DIR/data.sha256")" ]] || return 1
}
health_check() {
  local attempt
  for attempt in {1..30}; do
    if systemctl is-active --quiet "$SERVICE" &&
       [[ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$HEALTH_URL" || true)" == 200 ]] &&
       check_app health "${1:-0}" "${WORKER_STARTED:-0}"; then
      if [[ "${1:-0}" -eq 0 ]] || systemctl is-active --quiet "$WORKER_SERVICE"; then return 0; fi
    fi
    sleep 2
  done
  return 1
}
stop_services() {
  if [[ $WORKER_EXPECTED -eq 1 ]]; then systemctl stop "$WORKER_SERVICE" || return 1; fi
  systemctl stop "$SERVICE" || return 1
}
# The worker runs paused during candidate checks: heartbeat, no delivery.
start_app() { systemctl restart "$SERVICE"; }
open_release() {
  step check-maintenance gate assert || return 1
  step application-health health_check 0 || return 1
  if [[ $WORKER_EXPECTED -eq 1 ]]; then
    if [[ "${1:-candidate}" == candidate ]]; then
      grep -Fq 'const DEPLOY_PAUSE_PROTOCOL = 1;' scripts/mail-worker.cjs || { log 'Candidate worker does not support safe deployment pause.'; return 1; }
    fi
    # Recovered historical workers may not support pause. Recovery never
    # restores the database again after this point, avoiding duplicate mail.
    WORKER_STARTED="$(date +%s%3N)"
    step start-worker systemctl restart "$WORKER_SERVICE" || return 1
    step worker-health health_check 1 || return 1
  fi
  step disable-maintenance gate off || return 1
  # From this point database rollback is forbidden: public writes may resume.
  RECOVERY_REQUIRED=0
  rm -f -- "$PAUSE_FILE" || return 1
}
restore_archive() {
  gate assert || return 1
  assert_quiet || return 1
  # --create/--clean drops and recreates the DATABASE, including objects absent
  # from the backup. --clean alone would leave newly added tables behind.
  [[ "$DB_NAME" != postgres && "$DB_NAME" != template0 && "$DB_NAME" != template1 ]] || return 1
  docker exec -i "$PG_CONTAINER" sh -c 'exec pg_restore -U "$POSTGRES_USER" --clean --if-exists --create --exit-on-error -d postgres' < "$BACKUP" || return 1
  verify_database
}
RECOVERY_REQUIRED=0
DATABASE_TOUCHED=0
BACKUP_READY=0
recover() {
  local code="$1" restored=0
  DEPLOY_RESULT=failed
  log "ERROR stage=$CURRENT_STAGE exit=$code line=${2:-unknown}"
  trap - ERR INT TERM
  set +e
  if [[ $RECOVERY_REQUIRED -eq 1 ]]; then
    log "Failure: recovering ${PREVIOUS:0:7}. Logs: $LOG_RUN; recovery files: $RELEASE_DIR"
    if ! step recovery-maintenance gate assert || ! step recovery-stop-services stop_services; then DEPLOY_RESULT=recovery_failed; die 'Cannot guarantee maintenance and stopped services; manual recovery required.'; fi
    if [[ $DATABASE_TOUCHED -eq 1 ]]; then
      if [[ $BACKUP_READY -ne 1 ]]; then die 'No verified archive: maintenance retained.'; fi
      if step recovery-database-quiescence assert_quiet && step inverse-migrations helper deploy-db down "$STATE" "$RELEASE_DIR/migrations" && step verify-inverse-database verify_database; then
        log 'Database restored using inverse migrations.'
        logtool metadata "$LOG_RUN" "$APP_DIR/.env" recoveryMethod inverse-migrations
        restored=1
      else
        log 'Inverse unavailable, failed or baseline mismatch: restoring full database archive.'
        if step restore-database-archive restore_archive; then restored=1; logtool metadata "$LOG_RUN" "$APP_DIR/.env" recoveryMethod database-archive; fi
      fi
      if [[ $restored -ne 1 ]]; then DEPLOY_RESULT=recovery_failed; die 'Database recovery failed. Services stopped, maintenance retained; manual intervention required.'; fi
    fi
    if cp "$RELEASE_DIR/app.env" .env && chown "$APP_USER:$APP_GROUP" .env && chmod 600 .env &&
       step restore-code as_app git reset --hard "$PREVIOUS" &&
       step recovery-dependencies as_app npm ci --include=dev --no-audit --no-fund &&
       step recovery-build as_app npm run build &&
       as_app git restore -- next-env.d.ts && step recovery-start-application start_app && open_release recovered; then
      DEPLOY_RESULT=rolled_back
      log 'Previous code, environment and database restored; application reopened.'
    else
      DEPLOY_RESULT=recovery_failed
      if [[ $RECOVERY_REQUIRED -eq 1 ]]; then step recovery-final-stop stop_services; fi
      log 'Recovery incomplete; inspect the deployment step logs. Maintenance is retained unless the release was already reopened.'
    fi
  fi
  exit "$code"
}
trap 'recover $? "$LINENO"' ERR
trap 'recover 130 "$LINENO"' INT
trap 'recover 143 "$LINENO"' TERM
log 'Verifying database identity and loopback-only application listener'
DB_NAME="$(check_app database-name)"
[[ "$DB_NAME" != postgres && "$DB_NAME" != template0 && "$DB_NAME" != template1 ]] || die 'A dedicated application database is required.'
APP_IDENTITY="$(check_app database-identity)"
CONTAINER_IDENTITY="$(printf "SELECT current_database() || chr(124) || oid::text || chr(124) || extract(epoch from pg_postmaster_start_time())::text FROM pg_database WHERE datname=current_database();\n" | pg_admin "$DB_NAME")"
[[ "$APP_IDENTITY" == "$CONTAINER_IDENTITY" ]] || die 'Application and backup database identities differ.'
APP_PORT="$(check_app health-port "$HEALTH_URL")"
LISTENERS="$(ss -H -lnt "sport = :$APP_PORT")"
[[ -n "$LISTENERS" ]] || die 'Application listener missing.'
while read -r _ _ _ address _; do
  [[ "$address" == "127.0.0.1:$APP_PORT" || "$address" == "[::1]:$APP_PORT" ]] || die 'Application must listen on loopback only; otherwise Caddy maintenance can be bypassed.'
done <<< "$LISTENERS"
logtool metadata "$LOG_RUN" "$APP_DIR/.env" database "$DB_NAME" backupArchive "$BACKUP"
log 'Enabling host-scoped Caddy maintenance'
log "Recovery files: $RELEASE_DIR"
step enable-maintenance gate on
RECOVERY_REQUIRED=1
if [[ ! -d "$APP_DIR/.data" ]]; then install -d -m 700 -o "$APP_USER" -g "$APP_GROUP" "$APP_DIR/.data"; fi
printf '%s\n' "$RELEASE_DIR" > "$PAUSE_FILE"
chmod 644 "$PAUSE_FILE"
log 'Stopping services and draining database clients'
step stop-services stop_services
step database-quiescence assert_quiet
log 'Backing up the quiescent database, registry, schema and data'
step backup-database backup_database
step verify-backup-catalog docker exec -i "$PG_CONTAINER" pg_restore --list < "$BACKUP"
step verify-backup-payload docker exec -i "$PG_CONTAINER" pg_restore --file=/dev/null < "$BACKUP"
step snapshot-migration-registry helper deploy-db snapshot "$STATE"
step snapshot-database-fingerprints snapshot_fingerprints
BACKUP_READY=1
log "Verified recovery archive: $BACKUP"
step update-code as_app git merge --ff-only --quiet "$TARGET"
# Preserve the NEW inverse files before resetting Git in any recovery path.
cp -a db/migrations "$RELEASE_DIR/migrations"
log 'Installing dependencies and preparing mail settings'
step install-dependencies as_app npm ci --include=dev --no-audit --no-fund
step prepare-mail as_app npm run -s mail:setup
chown "$APP_USER:$APP_GROUP" .env
chmod 600 .env
gate assert
assert_quiet
log 'Applying migrations'
DATABASE_TOUCHED=1
step apply-migrations as_app npm run -s db:migrate
log 'Synchronizing reserved system nicknames'
step seed-reserved-nicknames as_app npm run -s nicknames:seed -- --database "$DB_NAME"
log 'Building'
step build as_app npm run build
as_app git restore -- next-env.d.ts
gate assert
log 'Checking candidate privately before reopening public traffic'
step start-application start_app
open_release
DEPLOY_RESULT=success
trap - ERR INT TERM
logtool metadata "$LOG_RUN" "$APP_DIR/.env" deployedCommit "$TARGET"
mapfile -d '' RELEASES < <(find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name 'release-*' -print0 | sort -zr)
for ((i=BACKUP_KEEP; i<${#RELEASES[@]}; i++)); do
  [[ "${RELEASES[i]}" == "$RELEASE_DIR" ]] || rm -rf -- "${RELEASES[i]}"
done
log "Deployed ${TARGET:0:7}. Backups: $RELEASE_DIR; logs: $LOG_RUN"
