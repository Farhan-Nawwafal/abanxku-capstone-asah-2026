#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
umask 077
mkdir -p backups
backup="backups/yonk-jaya-$(date -u +%Y%m%dT%H%M%SZ).dump"
test ! -e "$backup" || { echo 'A backup already exists for this timestamp.' >&2; exit 1; }
partial="$(mktemp backups/.backup-in-progress-XXXXXX)"
trap 'rm -f -- "$partial"' EXIT
docker compose --env-file .env.production -f compose.production.yml exec -T db pg_dump -U yonk_jaya -d yonk_jaya -Fc > "$partial"
test -s "$partial"
docker compose --env-file .env.production -f compose.production.yml exec -T db pg_restore --list < "$partial" >/dev/null
mv -- "$partial" "$backup"
echo "Backup created: $backup"
