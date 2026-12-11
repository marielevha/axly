#!/usr/bin/env bash
# Deploy the latest version of Axly from GitHub on the VPS.
#
# Usage (on the VPS):   sudo bash /opt/axly/app/scripts/deploy.sh [--force]
#   --force   rebuild and restart even if there is no new commit
#
# Steps: lock → PostgreSQL backup → git pull → npm ci → mail:setup →
#        db:migrate → build → restart → health check.
# If the build or the health check fails, the previous commit is rebuilt and
# restarted automatically. Database migrations are NOT rolled back: restore
# the backup printed at the start if needed.
set -Eeuo pipefail

APP_DIR="${AXLY_APP_DIR:-/opt/axly/app}"
APP_USER="${AXLY_APP_USER:-axly}"
SERVICE="${AXLY_SERVICE:-axly}"
WORKER_SERVICE="${AXLY_WORKER_SERVICE:-axly-mail-worker}"
PG_CONTAINER="${AXLY_PG_CONTAINER:-axly-postgres-postgres-1}"
BACKUP_DIR="${AXLY_BACKUP_DIR:-/var/backups/axly}"
BACKUP_KEEP="${AXLY_BACKUP_KEEP:-14}"
HEALTH_URL="${AXLY_HEALTH_URL:-http://127.0.0.1:3100/login}"
BRANCH="${AXLY_BRANCH:-main}"

FORCE=0
[[ "${1:-}" == "--force" ]] && FORCE=1

log()  { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!!\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31mERREUR\033[0m %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "Lancer avec sudo : sudo bash $0"
[[ -d "$APP_DIR/.git" ]] || die "Dépôt introuvable : $APP_DIR"
[[ -f "$APP_DIR/.env" ]] || die ".env introuvable dans $APP_DIR"

exec 9>/var/lock/axly-deploy.lock
flock -n 9 || die "Un autre déploiement est déjà en cours."

as_app() { sudo -u "$APP_USER" -H bash -c "cd '$APP_DIR' && export NEXT_TELEMETRY_DISABLED=1 && $1"; }
service_exists() { systemctl list-unit-files "$1.service" --no-legend 2>/dev/null | grep -q .; }

health_check() {
  for _ in $(seq 1 30); do
    if curl -fsS -o /dev/null --max-time 5 "$HEALTH_URL"; then return 0; fi
    sleep 2
  done
  return 1
}

restart_services() {
  systemctl restart "$SERVICE"
  if service_exists "$WORKER_SERVICE" && systemctl is-enabled --quiet "$WORKER_SERVICE"; then
    systemctl restart "$WORKER_SERVICE"
  fi
}

cd "$APP_DIR"
PREVIOUS="$(as_app 'git rev-parse HEAD')"

log "Recherche des nouveautés sur origin/$BRANCH"
as_app "git fetch --quiet origin '$BRANCH'"
TARGET="$(as_app "git rev-parse origin/$BRANCH")"
if [[ "$PREVIOUS" == "$TARGET" && $FORCE -eq 0 ]]; then
  log "Déjà à jour ($(as_app 'git log --oneline -1')). Rien à faire (--force pour reconstruire)."
  exit 0
fi
as_app "git log --oneline $PREVIOUS..$TARGET" | sed 's/^/    /' || true

log "Sauvegarde PostgreSQL"
mkdir -p "$BACKUP_DIR" && chmod 700 "$BACKUP_DIR"
BACKUP="$BACKUP_DIR/axly-$(date +%Y%m%d-%H%M%S).dump"
docker exec "$PG_CONTAINER" sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$BACKUP" \
  || { rm -f "$BACKUP"; die "Sauvegarde impossible, déploiement annulé."; }
chmod 600 "$BACKUP"
log "Sauvegarde : $BACKUP ($(du -h "$BACKUP" | cut -f1))"
ls -1t "$BACKUP_DIR"/axly-*.dump 2>/dev/null | tail -n +"$((BACKUP_KEEP + 1))" | xargs -r rm -f

rollback() {
  warn "Échec : retour à ${PREVIOUS:0:7}."
  as_app "git reset --quiet --hard '$PREVIOUS' && npm ci --no-audit --no-fund --loglevel=error >/dev/null && npm run build >/dev/null" \
    || die "Le retour arrière a aussi échoué. Intervention manuelle requise."
  restart_services
  health_check && warn "Version précédente restaurée et en ligne." || warn "Version précédente restaurée mais le contrôle de santé échoue."
  warn "Les migrations éventuellement appliquées ne sont pas annulées. Sauvegarde : $BACKUP"
  exit 1
}

log "Mise à jour du code"
as_app "git merge --ff-only --quiet '$TARGET'" || die "Historique divergent sur le VPS : rien n'a été modifié."

log "Installation des dépendances"
as_app "npm ci --no-audit --no-fund --loglevel=error >/dev/null" || rollback

log "Réglages e-mail (.env, valeurs existantes conservées)"
as_app "npm run -s mail:setup" || rollback
chown "$APP_USER:$APP_USER" .env && chmod 600 .env

log "Migrations de la base"
as_app "NODE_ENV=production npm run -s db:migrate" || rollback

log "Compilation"
as_app "npm run build" > /tmp/axly-build.log 2>&1 || { tail -30 /tmp/axly-build.log >&2; rollback; }

log "Redémarrage"
restart_services

log "Contrôle de santé ($HEALTH_URL)"
if ! health_check; then
  journalctl -u "$SERVICE" -n 30 --no-pager >&2 || true
  rollback
fi

log "Déployé : $(as_app 'git log --oneline -1')"
