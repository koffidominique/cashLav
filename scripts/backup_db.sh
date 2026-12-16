#!/usr/bin/env bash
# Sauvegarde logique quotidienne de secours (complément PITR Supabase).
#
# Supabase fournit PITR (7 jours Free/Pro) et sauvegardes quotidiennes, mais une
# copie logique indépendante, hors du projet, protège contre :
#   - la suppression accidentelle du projet entier,
#   - une corruption logique propagée par réplication,
#   - une perte d'accès au compte Supabase.
#
# Cron : 15 3 * * * /opt/ivoirewash/scripts/backup_db.sh >> /var/log/ivoirewash-backup.log 2>&1
#
# Variables : SUPABASE_DB_URL (rôle erp_api), BACKUP_DIR (défaut /var/backups/ivoirewash)
# Rétention locale : 30 jours. Chiffrer le volume de destination (LUKS/S3 SSE).
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/ivoirewash}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "$BACKUP_DIR"

if [ -z "${SUPABASE_DB_URL:-}" ]; then
  echo "$(date -u +%FT%TZ) [ERROR] SUPABASE_DB_URL manquant" >&2
  exit 1
fi

outfile="$BACKUP_DIR/ivoirewash-$STAMP.dump"
if pg_dump "$SUPABASE_DB_URL" --format=custom --compress=6 \
     --exclude-data='audit_logs*' \
     -f "$outfile"; then
  sha256sum "$outfile" > "$outfile.sha256"
  size=$(du -h "$outfile" | cut -f1)
  echo "$(date -u +%FT%TZ) [OK] sauvegarde $outfile ($size)"
else
  echo "$(date -u +%FT%TZ) [ERROR] pg_dump a échoué" >&2
  rm -f "$outfile"
  exit 2
fi

find "$BACKUP_DIR" -name 'ivoirewash-*.dump' -mtime "+$RETENTION_DAYS" -delete
echo "$(date -u +%FT%TZ) — rétention appliquée (> $RETENTION_DAYS j)"
