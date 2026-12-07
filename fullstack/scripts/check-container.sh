#!/usr/bin/env bash
# Exercise only disposable CI containers; never connects to an existing database.
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
image="${1:?Pass the immutable application image tag}"
[[ "$image" =~ ^(ghcr.io/[a-z0-9._/-]+|yonk-ci):[a-f0-9]{40}$ ]] || exit 1
suffix="$(openssl rand -hex 8)"
network="yonk-smoke-$suffix"
database="yonk-db-$suffix"
application="yonk-app-$suffix"
cleanup() {
  docker rm -fv "$application" "$database" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
}
trap cleanup EXIT
admin_password="$(openssl rand -hex 24)"
runtime_password="$(openssl rand -hex 24)"
export SMOKE_PASSWORD="$(openssl rand -hex 24)"
if [[ "${GITHUB_ACTIONS:-}" == true ]]; then
  printf '::add-mask::%s\n' "$admin_password" "$runtime_password" "$SMOKE_PASSWORD"
fi
docker network create "$network" >/dev/null
docker run -d --name "$database" --network "$network" \
  -e POSTGRES_PASSWORD="$admin_password" -e POSTGRES_DB=yonk_smoke \
  postgres:17-alpine >/dev/null
for attempt in $(seq 1 60); do
  if docker exec "$database" pg_isready -h 127.0.0.1 -U postgres -d yonk_smoke >/dev/null 2>&1; then break; fi
  if [ "$attempt" = 60 ]; then echo 'Smoke database did not become ready.' >&2; exit 1; fi
  sleep 1
done
admin_url="postgresql://postgres:$admin_password@$database:5432/yonk_smoke"
runtime_url="postgresql://yonk_runtime:$runtime_password@$database:5432/yonk_smoke"
docker run --rm --network "$network" -e DATABASE_URL="$admin_url" "$image-migrate"
docker exec -i "$database" psql -v ON_ERROR_STOP=1 -U postgres -d yonk_smoke < scripts/database-runtime-role.sql
# Password is generated as hex above, never user-supplied SQL.
printf "ALTER ROLE yonk_runtime PASSWORD '%s';\n" "$runtime_password" |
  docker exec -i "$database" psql -v ON_ERROR_STOP=1 -U postgres -d yonk_smoke >/dev/null
docker run --rm --network "$network" -e DATABASE_URL="$admin_url" \
  -e SEED_ADMIN_EMAIL=container@example.test -e SEED_ADMIN_PASSWORD="$SMOKE_PASSWORD" \
  -e SEED_ADMIN_NAME='Container QA' -e DEMO_DATA=true \
  "$image-migrate" node node_modules/tsx/dist/cli.mjs prisma/seed.ts
docker run -d --name "$application" --network "$network" \
  -p 127.0.0.1::3000 -e DATABASE_URL="$runtime_url" \
  -e APP_URL=http://localhost:3000 "$image" >/dev/null
test "$(docker exec "$application" id -u)" != 0
export SMOKE_URL="http://$(docker port "$application" 3000/tcp)"
node scripts/check-container-http.mjs
docker exec "$database" createdb -U postgres yonk_smoke_restore
docker exec "$database" pg_dump -U postgres -d yonk_smoke -Fc |
  docker exec -i "$database" pg_restore --exit-on-error -U postgres -d yonk_smoke_restore
for table in Product User Sale; do
  original="$(docker exec "$database" psql -U postgres -d yonk_smoke -Atc "SELECT COUNT(*) FROM \"$table\"")"
  restored="$(docker exec "$database" psql -U postgres -d yonk_smoke_restore -Atc "SELECT COUNT(*) FROM \"$table\"")"
  test "$original" = "$restored"
done
node --input-type=module -e "import fs from 'node:fs'; const p='.work/qa/container-smoke.json'; const report=JSON.parse(fs.readFileSync(p,'utf8')); report.groups.push('PostgreSQL custom dump restores products, users and sales into a separate database'); fs.writeFileSync(p,JSON.stringify(report,null,2)+'\n');"
echo 'PostgreSQL backup and isolated restore passed.'
echo 'Container migration, runtime role, authentication, assets and readiness passed.'
