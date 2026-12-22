#!/usr/bin/env sh
# Idempotent Garage init: single-node layout, bucket, access key. Non-interactive.
# Prints the S3 settings as KEY=value lines (copy into apps/envited-x-api/.env;
# CI greps S3_ACCESS_KEY / S3_SECRET_KEY from the output).
#
# Other compose project (prod-like stack, --profile local-s3):
#   GARAGE_COMPOSE="docker compose -f docker/compose.prod.yml --env-file docker/.env.prod --profile local-s3" \
#     ./docker/garage/bootstrap.sh
set -eu

DIR=$(dirname "$0")
COMPOSE=${GARAGE_COMPOSE:-"docker compose -f $DIR/../dev-compose.yml"}
BUCKET=${S3_BUCKET:-assets}
KEY_NAME=envited-dev
G="$COMPOSE exec -T -e RUST_LOG=warn garage /garage"

# wait for garage rpc to come up
i=0
until $G status >/dev/null 2>&1; do
  i=$((i + 1))
  [ $i -le 30 ] || { echo "garage not ready after 30s" >&2; exit 1; }
  sleep 1
done

NODE_ID=$($G node id -q | cut -d@ -f1)
$G layout assign -z dc1 -c 10G "$NODE_ID" >/dev/null 2>&1 || true
$G layout apply --version 1 >/dev/null 2>&1 || true

$G bucket create "$BUCKET" >/dev/null 2>&1 || true
# key create is NOT idempotent (allows duplicate names) — check first
if ! $G key info "$KEY_NAME" >/dev/null 2>&1; then
  $G key create "$KEY_NAME" >/dev/null
  echo "created key $KEY_NAME"
fi
$G bucket allow --read --write --owner "$BUCKET" --key "$KEY_NAME" >/dev/null

INFO=$($G key info "$KEY_NAME" --show-secret)
KEY_ID=$(printf '%s\n' "$INFO" | sed -n 's/^Key ID:[[:space:]]*//p')
SECRET=$(printf '%s\n' "$INFO" | sed -n 's/^Secret key:[[:space:]]*//p')
[ -n "$KEY_ID" ] && [ -n "$SECRET" ] || { echo "could not read key $KEY_NAME" >&2; exit 1; }

echo "--- garage ready: bucket '$BUCKET', key '$KEY_NAME'. S3 settings (dev: apps/envited-x-api/.env):"
echo "S3_ENDPOINT=http://localhost:3900"
echo "S3_REGION=garage"
echo "S3_BUCKET=$BUCKET"
echo "S3_ACCESS_KEY=$KEY_ID"
echo "S3_SECRET_KEY=$SECRET"
