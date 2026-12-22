# ENVITED-X: design and API contract

The contract that the API, the web app and the tests code against. Update it when a detail changes.

## Design

- **Product**: matchmaking platform. Public catalog; org admins publish; "Contact provider" = mailto
  `contact_email`; download = seller-org members only. No payments, no blockchain, no IPFS, no signed
  evidence, no local user management.
- **Identity**: OpenID Connect against the SimpulseID identity provider (web SSI wallet + passkeys).
  ENVITED-X is a plain relying party. OIDC client: `org_required: true`, `service_key: envited-x`
  (roles member/admin), scope `openid`, wallet = SimpulseID. All claims arrive in the id_token regardless of scope.
- **Authz**: `service_role === 'admin'` (the organisation's chosen ENVITED-X role, never `org_role`) ⇒ may upload/recheck/publish/unpublish + edit org profile.
  `member` ⇒ read-only dashboard of own org's listings + download.
- **Session**: stateless JWT cookie, hard expiry `auth_time + SESSION_MAX_SECONDS` (21600). Publish and
  unpublish require a fresh sign-in → else `401 {code:'reauth_required'}` and the SPA round-trips through
  `/auth/login?returnTo=…`. Logout = clear cookie (no logout at the identity provider).
  Freshness has two clocks: `auth_time` (OpenID Connect Core) = credential presentation verified
  (revocation re-checked) must be younger than `FRESH_AUTH_MAX_SECONDS` (300); `passkey_time` (custom claim) = the wallet
  session's last passkey assertion must be present and younger than `FRESH_PASSKEY_MAX_SECONDS` (360, must
  exceed the wallet's step-up age of 300 by the round-trip time). A missing `passkey_time` counts as not
  recent (fail closed). The 401 carries `reason: stale_presentation | missing_passkey_time | stale_passkey`.
- **Data**: Postgres authoritative; listing id = uuid; org id = org `did:web` string from token; user id =
  `urn:uuid:…` from token. Fuseki written by the API on publish
  (graph `urn:uuid:<listingId>`), deleted on unpublish, skipped when `FUSEKI_URL` unset; Fuseki failure
  logs a warning, publish still succeeds. Graph writes are a projection of the listing row: after every
  publish/unpublish the API re-reads the row and PUTs or DELETEs to match, serialised per listing with a Postgres transaction-scoped advisory lock shared by API instances
  and the repair command. Each writer reads current state after acquiring the lock; repair enumerates
  IDs only. Failed writes still require a later reconciliation or manual repair. Garage in dev, STACKIT Object Storage in prod (same S3 code).
- **Public API**: `/v1/...` on the API, exposed as `/api/v1/...` through the single-origin proxy. JSON-LD
  metadata, keyset pagination, `since` filter, GET-only open CORS, OpenAPI at `/openapi.json`. Zips gated.
  The catalog page fetches the whole catalog (all pages) before filtering, so search/filter/sort are global;
  **Known limitation:** the SPA stops after 25 pages of 200 listings (5,000 total). Search, filters
  and sorting cover only those loaded listings, and the current UI does not disclose that cutoff.
  Server-side search is deferred until catalog growth requires it. A failed page stops automatic
  pagination and offers a manual retry while preserving the loaded results.
- **Shape**: single origin. Web container = Caddy serving SPA + `handle_path /api/* → api:8788`. Dev = Vite
  proxy `/api` → api (strips prefix). OIDC redirect URI = `${FRONTEND_URL}/api/auth/callback`.
- **Dev identity stack**: started separately, not part of this repo. This repo only talks to running
  APIs: Hydra admin `http://localhost:15445`, Hydra public `http://localhost:15444`, SimpulseID wallet
  `http://localhost:15202`. Hydra is in-memory → re-register the client after each restart.

## Not covered

Programme-membership gating, a partner verifier for signed publish records, "grant download to org X",
licence presets, public SPARQL, per-listing delete.

## Data model (`libs/db/src/schema.ts`, `apps/envited-x-api/drizzle/0000_init.sql`)

```
organization  id text PK (org did:web) · name text NOT NULL · contact_email text · website text
              created_at · updated_at
user          id text PK (urn:uuid) · organization_id text FK→organization(id) ON DELETE CASCADE
              service_role text NOT NULL ('admin'|'member') · email text NOT NULL · name text
              last_seen_at timestamptz NOT NULL default now() · created_at
listing       id uuid PK default gen_random_uuid() · seller_org_id text FK→organization(id)
              title text · description text · license text
              asset_object_key text NOT NULL · asset_sha256 text NOT NULL · asset_size_bytes bigint
              status text NOT NULL default 'uploaded'   -- uploaded|checking|validated|rejected|published|unpublished
              validation_run_id uuid · validation_result jsonb · extracted_metadata jsonb · metadata_json jsonb
              published_by text FK→user(id) ON DELETE SET NULL · published_at timestamptz · unpublished_at timestamptz
              created_at · updated_at
indexes       listing(status, published_at desc) · listing(seller_org_id)
```

`LISTING_STATUSES = ['uploaded','checking','validated','rejected','published','unpublished']`.
Transitions: upload→uploaded→checking→validated|rejected; recheck from uploaded|rejected|checking;
publish from validated|unpublished; unpublish from published. Re-publish after unpublish reuses the row.
Each validation atomically claims an eligible row with a new `validation_run_id` before loading the zip.
Only that run may finish a row still in `checking`; completion clears the identifier. Restarting a check
supersedes older workers, whose success and failure updates are ignored.

## Session claims (`libs/auth-api`)

id_token (zod-validated, unknown extra claims ignored):

```
sub: string            // urn:uuid:<user id>
email: string · email_verified?: boolean
name?: string · given_name?: string · family_name?: string
org?: { id: string; name: string }
service_role?: 'admin' | 'member' | 'none'  // org_role is also sent and ignored
auth_time?: number     // fallback: iat
passkey_time?: number  // wallet's last passkey assertion; absent ⇒ not recent
```

Missing `org` → redirect `${FRONTEND_URL}/onboarding?error=no-organization`.
Missing or `none` `service_role` → `?error=no-service-access`.
Any other failure (no id_token, invalid claims) → `?error=login-failed`.

Session JWT (ES256, `JWT_SIGNING_KEY`): `{ sub, orgId, serviceRole, email, name, authTime, passkeyTime, iat, exp }`,
`exp = authTime + SESSION_MAX_SECONDS`. Cookie `envited_x_session`, httpOnly, SameSite=Lax, path `/`.

Middleware: `requireSession`, `requireAdmin` (serviceRole admin), `requireFreshAuth`
(`staleReason(session)` null else `401 { code: 'reauth_required', reason, message }`).

## API (paths on the API itself; `/api` prefix only at the proxy)

Errors: `{ message: string, code?: string }`. Auth errors 401, authz 403, not found 404, state 409.

### Auth

- `GET /auth/login?returnTo=/dashboard/assets` — `returnTo` must be a relative path starting with `/`
  (else ignored). Stores state+PKCE+nonce+returnTo in a short-lived cookie, redirects to Hydra. No `login_hint`.
- `GET /auth/callback` — code exchange (openid-client verifies signature/nonce), parse claims, upsert
  organization `{id, name}` (never touches contact_email/website), upsert user `{id, organizationId, serviceRole,
email, name, lastSeenAt}`, mint session, redirect `${FRONTEND_URL}${returnTo ?? '/dashboard/assets'}`.
- `POST /auth/logout` — clear cookie → `{ ok: true }`.

### Profile (session)

- `GET /profile` → `{ user: { id, email, name, serviceRole }, organization: { id, name, contactEmail, website } }`
- `PATCH /profile/organization` (admin) body `{ contactEmail?: string|null, website?: string|null }` → organization

### Listings, public

- `GET /v1/listings?limit=50&cursor=&since=<iso>&seller=<orgId>` → `{ items: PublicListing[], nextCursor: string|null }`
  Published only, order `published_at desc, id desc`, keyset cursor (opaque base64 of `publishedAt|id`),
  `since` = `updated_at >= since`, limit 1..200.
- `GET /v1/listings/:id` → `PublicListingDetail`
- `GET /v1/listings/:id/artifacts/*` → manifest-`isPublic` artifact of a published listing (security
  headers: images inline w/ real mime, else octet-stream attachment, nosniff, CSP sandbox).

```
PublicListing = {
  id, title, description, license, assetSha256, assetSizeBytes,
  assetType, format, formatVersion,              // derived from JSON-LD (deriveAssetFacts)
  seller: { id, name, contactEmail, website },
  status: 'published', publishedAt, updatedAt
}
PublicListingDetail = PublicListing & {
  metadata: JsonLd,                              // full metadata_json (title/description/license/assetSha256/asset{manifest,domainMetadata,readme})
  artifacts: { path, mimeType, url }[]           // url = `/v1/listings/:id/artifacts/<path>` (relative, SPA prefixes API base)
}
```

Open CORS (`origin: *`, GET/HEAD/OPTIONS, no credentials) on `/v1/listings*` and `/openapi.json` only.
Everything else keeps same-origin (no CORS headers needed; keep `FRONTEND_URL` CORS for LAN dev override).

### Listings, own org (session)

- `GET /v1/listings/mine` → `MyListing[]` (all statuses, own org, newest first)
- `POST /v1/listings` (admin, multipart `file`) → 201 `{ id, status }`, starts the validation pipeline
- `POST /v1/listings/:id/recheck` (admin) → 202
- `POST /v1/listings/:id/publish` (admin, fresh) body `{ title, description?, license }` → `MyListing`.
  Builds `metadata_json` via `buildListingMetadata`, sets status published,
  published_by/at, clears unpublished_at, PUTs Fuseki graph.
- `POST /v1/listings/:id/unpublish` (admin, fresh) → `MyListing`; DELETEs Fuseki graph.
- `GET /v1/listings/:id/download` (session, own org) → zip stream

```
MyListing = { id, title, description, license, status, assetSha256, assetSizeBytes,
              validationResult: {error, errors[]}|null, publishedAt, unpublishedAt, createdAt, updatedAt }
```

### Misc

- `GET /openapi.json` — OpenAPI 3 doc (public routes fully described; authed routes at least listed).
- `GET /health` → `{ ok: true }`.

## Env (`apps/envited-x-api/.env.example`)

```
NODE_ENV=development · PORT=8788 · DATABASE_URL
FRONTEND_URL=http://localhost:4202
OIDC_ISSUER_URL=http://localhost:15444 · OIDC_CLIENT_ID=envited-x-dev · OIDC_CLIENT_SECRET=envited-x-dev-secret
OIDC_REDIRECT_URI=http://localhost:4202/api/auth/callback
SESSION_COOKIE_NAME=envited_x_session · SESSION_MAX_SECONDS=21600 · FRESH_AUTH_MAX_SECONDS=300 · FRESH_PASSKEY_MAX_SECONDS=360
JWT_SIGNING_KEY=
S3_ENDPOINT=http://localhost:3900 · S3_REGION=garage · S3_BUCKET=assets · S3_ACCESS_KEY · S3_SECRET_KEY · MAX_UPLOAD_BYTES
FUSEKI_URL=http://localhost:3030 · FUSEKI_DATASET=envited · FUSEKI_USER=admin · FUSEKI_PASSWORD=admin
```

Web: `VITE_SIMPULSEID_URL=http://localhost:15202` (link "get a SimpulseID"), optional `VITE_API_URL` (LAN override).

Dev identity client (`nx run dev:identity-client`, `tools/dev/register-identity-client.mjs`, HTTP only):
upsert Hydra client via `${HYDRA_ADMIN_URL:-http://localhost:15445}/admin/clients` with
`client_id=$OIDC_CLIENT_ID`, `client_secret=$OIDC_CLIENT_SECRET`, `redirect_uris=[$OIDC_REDIRECT_URI]`,
`grant_types=[authorization_code]`, `response_types=[code]`, `scope=openid`,
`token_endpoint_auth_method=client_secret_basic`, `owner=$OIDC_TENANT_ID` (required, no default),
`metadata={ tenant_id, org_required: true, wallet: { name: 'SimpulseID', authorization_endpoint: '${SIMPULSEID_URL}/present' } }`.

## Design notes

1. Graph writers coordinate with a per-listing Postgres advisory lock, including the repair CLI.
   Process-local queues cannot coordinate multiple API processes or repair.
   The graph remains optional and best-effort; there is no durable retry queue.
2. Validation results are fenced with a run identifier. Recheck stays allowed during `checking`,
   because an interrupted worker must remain recoverable through recheck.
3. The catalog cap is 5,000 listings (see the limitation above).
   Server-side search and a cutoff-specific UI are deferred.
