# ENVITED-X Data Space

Matchmaking platform for simulation assets. Organizations upload asset packages (zip with
manifest + JSON-LD domain metadata), which are quality-checked (SHACL); org admins publish
them to a public catalog, and interested parties contact the provider directly. Sign-in is
OIDC with a SimpulseID (SSI wallet + passkeys); organization and role come from the token.
No payments, no blockchain.

| Path                 | What                                                             |
| -------------------- | ---------------------------------------------------------------- |
| `apps/envited-x-api` | Hono API: OIDC relying party, listings, public `/v1` catalog API |
| `apps/envited-x-web` | React SPA (Vite; Caddy in production, proxies `/api` to the API) |
| `libs/*`             | `auth-api`, `auth-web`, `db` (drizzle schema), `design-system`   |
| `docker/`            | dev data plane (Garage S3 + Fuseki), prod-like compose           |

## Prerequisites

- Node.js 22 (`.mise.toml`), Docker
- Postgres reachable from `DATABASE_URL` (host-local, not part of the compose files), e.g.

  ```bash
  docker run --name envited -p 5432:5432 -e POSTGRES_DB=envited_x \
    -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -d postgres:17
  ```

- The SimpulseID identity dev stack, started separately (not part of this repo): OIDC
  provider on `localhost:15444` (public) / `localhost:15445` (admin), wallet on `localhost:15202`

## Dev quickstart

```bash
npm ci                                                        # .npmrc sets legacy-peer-deps
cp apps/envited-x-api/.env.example apps/envited-x-api/.env    # then fill in the blanks
cp apps/envited-x-web/.env.example apps/envited-x-web/.env    # optional
npx nx run dev-infra:up                 # Garage + Fuseki; prints S3_ACCESS_KEY/S3_SECRET_KEY for .env
npx nx run envited-x-api:db:migrate
npx nx run dev:identity-client          # register the OIDC client; re-run after every identity-stack restart
npx nx serve dev                        # data plane + preflight + api (:8788) + web (:4202); Ctrl-C stops all
```

Web: <http://localhost:4202> (Vite proxies `/api/*` to the API, prefix stripped).

```bash
npx nx run dev:down                     # stop the data plane if left running
npx nx run dev:reset                    # destroy data-plane volumes
npx nx run envited-x-api:fuseki:resync  # rebuild Fuseki graphs from Postgres
npx nx run envited-x-api:db:generate    # new migration after editing libs/db/src/schema.ts
```

## Env files

| File                      | Used by                                                    |
| ------------------------- | ---------------------------------------------------------- |
| `apps/envited-x-api/.env` | API (`serve`, `db:migrate`, `dev:identity-client`), tests  |
| `apps/envited-x-web/.env` | Vite dev server / build (`VITE_SIMPULSEID_URL`, overrides) |
| `docker/.env.prod`        | `docker/compose.prod.yml`                                  |

Each has a committed `.env.example` documenting every variable.

## Tests

```bash
npx nx run-many -t lint test build          # unit tests, no infra needed
npx nx run envited-x-api:test:integration   # integration (not part of `test`)
```

Integration tests run the real app against Postgres, Garage and Fuseki, with an in-process fake
OIDC issuer (login round trip, onboarding redirect, admin/member authz, reauth freshness,
upload → validate → publish → public API → unpublish, CORS, OpenAPI). Needs:

- Postgres: database `envited_x_test` is created and migrated on the server from `DATABASE_URL`
  (or set `TEST_DATABASE_URL`, must end in `_test`); tables are truncated between tests
- `npx nx run dev-infra:up` and the S3 credentials in `apps/envited-x-api/.env` (or env vars)
- Fuseki is optional: graph assertions are skipped when `FUSEKI_URL` is unreachable

CI (`.github/workflows/test.yml`): lint + unit tests, integration tests (Postgres service + dev
compose), `nx run-many -t build` and both Docker image builds.

## Production

Two images, built from the repo root:

```bash
docker build -f apps/envited-x-api/Dockerfile -t envited-x-api .
docker build -f apps/envited-x-web/Dockerfile -t envited-x-web \
  --build-arg VITE_SIMPULSEID_URL=https://simpulseid.example.org .
```

- **api**: self-contained ESM bundle on `node:22-slim` (non-root), listens on `:8788`, env as
  in `apps/envited-x-api/.env.example`. Migrations are a one-shot run of the same image:
  `docker run --rm --env-file api.env envited-x-api node dist/migrate.mjs`.
  `NODE_ENV=production` requires an https OIDC issuer and sets `Secure` cookies.
- **web**: Caddy on `:80` serving the SPA and proxying `/api/*` to `API_UPSTREAM`
  (default `api:8788`) — one origin, so the OIDC redirect URI is `${FRONTEND_URL}/api/auth/callback`.

Prod-like stack (web, api, one-shot migrate, Postgres 17, Fuseki; object storage external via
`S3_*`, e.g. STACKIT):

```bash
cp docker/.env.prod.example docker/.env.prod                                   # fill in
docker compose -f docker/compose.prod.yml --env-file docker/.env.prod up -d --build
docker compose -f docker/compose.prod.yml --env-file docker/.env.prod down
```

Self-contained demo without external S3: add `--profile local-s3` (Garage), then run
`GARAGE_COMPOSE="docker compose -f docker/compose.prod.yml --env-file docker/.env.prod --profile local-s3" ./docker/garage/bootstrap.sh`,
copy the printed keys into `docker/.env.prod` (`S3_ENDPOINT=http://garage:3900`, `S3_REGION=garage`)
and `up -d api` again.

Without Docker: `npx nx build envited-x-api` → `node apps/envited-x-api/dist/main.mjs`
(`dist/` holds `main.mjs`, `migrate.mjs`, SHACL shapes and migrations; no `node_modules` needed).

### Whole stack behind a front proxy

`docker/compose.stack.yml` runs the whole stack (web, api, migrate, Postgres, Fuseki, Garage)
as compose project `envited-x-$ENV` from images `$REGISTRY/envited-x-{web,api}:$IMAGE_TAG`.
It reads `docker/.env` (see `docker/.env.stack.example`). Nothing publishes a port: `web` joins
the external `edge` network as `envited-x-$ENV`, and the front proxy on that network routes
`PUBLIC_HOST` to `envited-x-$ENV:80`. The OIDC client is registered at the issuer with
`https://<PUBLIC_HOST>/api/auth/callback`.

## Public API

Read-only, open CORS (GET), no auth. Through the web origin under `/api`:

- `GET /api/v1/listings?limit=50&cursor=&since=<iso>&seller=<orgId>` → `{ items, nextCursor }`
  (published only, newest first, keyset cursor, `since` = updated since)
- `GET /api/v1/listings/{id}` → listing + JSON-LD `metadata` + public `artifacts`
- `GET /api/v1/listings/{id}/artifacts/{path}` → manifest-public file (previews, docs)
- `GET /api/openapi.json` → OpenAPI 3 document (also lists the session-authenticated routes)

On the API itself (no proxy) the same paths live without the `/api` prefix.
