#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
test -f .env.production || { echo 'Create .env.production before deployment.'; exit 1; }
if [ -n "${1:-}" ]; then
  [[ "$1" =~ ^ghcr.io/[a-z0-9._/-]+:[a-f0-9]{40}$ ]] || { echo 'Use an immutable GHCR commit SHA tag.' >&2; exit 1; }
  export APP_IMAGE="$1"
  export MIGRATION_IMAGE="$1-migrate"
fi
docker compose --env-file .env.production -f compose.production.yml pull
docker compose --env-file .env.production -f compose.production.yml up -d db
docker compose --env-file .env.production -f compose.production.yml run --rm migrate
docker compose --env-file .env.production -f compose.production.yml exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < scripts/database-runtime-role.sql
docker compose --env-file .env.production -f compose.production.yml exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < scripts/database-reporting-role.sql
docker compose --env-file .env.production -f compose.production.yml up -d app
for attempt in $(seq 1 30); do
  if docker compose --env-file .env.production -f compose.production.yml exec -T app node -e "fetch('http://127.0.0.1:3000/api/health/ready',{signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then
    echo 'Application and database readiness passed.'
    break
  fi
  if [ "$attempt" = 30 ]; then
    echo 'Deployment readiness failed. Keep the previous image SHA for rollback; inspect private server logs.' >&2
    exit 1
  fi
  sleep 2
done
docker compose --env-file .env.production -f compose.production.yml ps
