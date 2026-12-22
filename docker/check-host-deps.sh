#!/usr/bin/env bash
# Warn-only preflight for `nx serve dev`: host-local Postgres, app .env files.
# Never fails the launch — prints warnings and exits 0.

DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
warn() { printf '\033[33m[dev] WARN: %s\033[0m\n' "$1"; }
ok() { printf '\033[32m[dev] ok: %s\033[0m\n' "$1"; }

for app in envited-x-api envited-x-web; do
  if [ -f "$DIR/apps/$app/.env" ]; then
    ok "apps/$app/.env present"
  else
    warn "apps/$app/.env missing — copy .env.example and fill in values (see README)"
  fi
done

env_val() { grep -E "^$2=" "$DIR/apps/$1/.env" 2>/dev/null | head -1 | cut -d= -f2-; }

# Postgres runs host-local (not part of dev-compose) — check the port from DATABASE_URL
DB_URL=$(env_val envited-x-api DATABASE_URL)
PG_HOSTPORT=$(echo "$DB_URL" | sed -E 's|.*@([^/]+)/.*|\1|')
PG_HOST=${PG_HOSTPORT%%:*}
PG_PORT=${PG_HOSTPORT##*:}
[ "$PG_PORT" = "$PG_HOST" ] && PG_PORT=5432
: "${PG_HOST:=localhost}"
if (exec 3<>"/dev/tcp/$PG_HOST/$PG_PORT") 2>/dev/null; then
  exec 3>&- 3<&-
  ok "postgres reachable at $PG_HOST:$PG_PORT"
else
  warn "postgres not reachable at $PG_HOST:$PG_PORT — start your host-local container (docker start envited)"
fi

exit 0
