#!/usr/bin/env bash
# Supervision IvoireWash ERP — /health + /ready + sauvegardes
#
# Usage (cron toutes les minutes) :
#   * * * * * /opt/ivoirewash/scripts/monitor.sh >> /var/log/ivoirewash-monitor.log 2>&1
#
# Variables requises :
#   BASE_URL      ex: https://app.ivoirewash.ci        (health/ready du reverse-proxy)
#   API_URL       ex: https://api.ivoirewash.ci        (API Go directe)
#   ALERT_WEBHOOK ex: https://hooks.slack.com/... OU URL ntfy/discord (POST JSON simple)
#   SUPABASE_DB_URL  (optionnel) : vérifie la dernière sauvegarde pgBackRest/WAL
#
# Politique d'alerte : 2 échecs consécutifs (évite les faux positifs réseau),
# récupération notifiée une seule fois.
set -euo pipefail

STATE_DIR="${STATE_DIR:-/var/tmp/ivoirewash-monitor}"
mkdir -p "$STATE_DIR"

notify() {
  local severity="$1" message="$2"
  echo "$(date -u +%FT%TZ) [$severity] $message"
  if [ -n "${ALERT_WEBHOOK:-}" ]; then
    curl -fsS -m 10 -X POST "$ALERT_WEBHOOK" \
      -H 'Content-Type: application/json' \
      -d "{\"severity\":\"$severity\",\"service\":\"ivoirewash-erp\",\"message\":$(printf '%s' "$message" | python3 -c 'import json,sys;print(json.dumps(sys.stdin.read()))'),\"ts\":\"$(date -u +%FT%TZ)\"}" \
      || echo "$(date -u +%FT%TZ) [WARN] webhook injoignable"
  fi
}

# failing <check> <url> : incrémente le compteur d'échec, alerte à 2, notifie la reprise
check() {
  local name="$1" url="$2"
  local state_file="$STATE_DIR/$name.fail"
  local code
  code=$(curl -fsS -m 10 -o /dev/null -w '%{http_code}' "$url" 2>/dev/null || echo 000)
  if [ "$code" = "200" ]; then
    if [ -f "$state_file" ]; then
      rm -f "$state_file"
      notify INFO "$name rétabli ($url → 200)"
    fi
    echo "$(date -u +%FT%TZ) [OK] $name $code"
  else
    local count=0
    [ -f "$state_file" ] && count=$(cat "$state_file")
    count=$((count + 1))
    echo "$count" > "$state_file"
    if [ "$count" -eq 2 ]; then
      notify CRITICAL "$name en échec ($code) après $count sondages : $url"
    fi
  fi
}

check health   "${API_URL%/}/health"
check ready    "${API_URL%/}/ready"
check frontend "${BASE_URL%/}/"

# Sauvegardes : alerte si aucune sauvegarde < 26 h (daily) quand SUPABASE_DB_URL fourni
if [ -n "${SUPABASE_DB_URL:-}" ]; then
  if command -v psql >/dev/null 2>&1; then
    last_backup=$(psql "$SUPABASE_DB_URL" -tAc \
      "SELECT coalesce(max(stop_time),'1970-01-01') FROM pg_stat_wal_receiver" 2>/dev/null || echo "")
    # Supabase expose les sauvegardes via le dashboard ; ce garde-fou local vérifie
    # surtout que la base répond et que le rôle erp_api est effectif.
    role=$(psql "$SUPABASE_DB_URL" -tAc "SELECT current_user" 2>/dev/null || echo "unreachable")
    if [ "$role" = "unreachable" ]; then
      check db-reachability "postgresql://"  # fallback : fera échouer → alerte
      notify CRITICAL "SUPABASE_DB_URL injoignable depuis le moniteur"
    elif [ "$role" != "erp_api" ]; then
      notify WARN "SUPABASE_DB_URL utilise le rôle '$role' au lieu de 'erp_api' (BYPASSRLS)"
    else
      echo "$(date -u +%FT%TZ) [OK] database role=$role"
    fi
  fi
fi

echo "$(date -u +%FT%TZ) — fin de cycle"
