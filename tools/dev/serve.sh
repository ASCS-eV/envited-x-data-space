#!/usr/bin/env bash
# One-command dev stack: data plane up + preflight + all serves.
# Ctrl-C stops the serves AND the docker data plane (state survives, see dev-infra:reset).
set -e

npx nx run dev-infra:up
./docker/check-host-deps.sh

# Identity preflight (best-effort, never fatal): the identity stack runs separately;
# Hydra is in-memory, so the OIDC client must be re-registered after each restart.
identity_preflight() {
  local env_file=apps/envited-x-api/.env
  local issuer client admin
  issuer=$(grep -E '^OIDC_ISSUER_URL=' "$env_file" 2>/dev/null | head -1 | cut -d= -f2-)
  client=$(grep -E '^OIDC_CLIENT_ID=' "$env_file" 2>/dev/null | head -1 | cut -d= -f2-)
  admin=${HYDRA_ADMIN_URL:-http://localhost:15445}
  : "${issuer:=http://localhost:15444}"
  if ! curl -sf -m 2 -o /dev/null "$issuer/.well-known/openid-configuration"; then
    printf '\033[33m[dev] WARN: OIDC issuer not reachable at %s — start the identity dev stack separately\033[0m\n' "$issuer"
    return 0
  fi
  local code
  code=$(curl -s -m 2 -o /dev/null -w '%{http_code}' "$admin/admin/clients/$client" || true)
  if [ "$code" = "404" ]; then
    printf '\033[33m[dev] WARN: OIDC client %s not registered — run: npx nx run dev:identity-client\033[0m\n' "$client"
  elif [ "$code" = "200" ]; then
    printf '\033[32m[dev] ok: OIDC client %s registered at %s\033[0m\n' "$client" "$issuer"
  fi
  return 0
}
identity_preflight || true

# nx tree-kills us with SIGTERM on Ctrl-C and closes our stdout pipe before the
# trap finishes — ignore PIPE and write cleanup output to the tty directly.
trap '' PIPE
DOWN_DONE=0
down() {
  [ "$DOWN_DONE" = 1 ] && return
  DOWN_DONE=1
  if { exec 9>/dev/tty; } 2>/dev/null; then
    echo "[dev] stopping data plane containers" >&9
    docker compose -f docker/dev-compose.yml down >&9 2>&9 || true
    exec 9>&-
  else
    docker compose -f docker/dev-compose.yml down >/dev/null 2>&1 || true
  fi
}
trap down INT TERM EXIT

# `|| true`: serves exit non-zero on Ctrl-C; still run down via EXIT trap
npx nx run-many -t serve -p envited-x-api,envited-x-web || true
down
