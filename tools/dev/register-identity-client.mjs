#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * Upsert the envited-x OIDC client in the dev identity stack's Hydra (admin API).
 * Hydra is in-memory → re-run after every identity-stack restart.
 * Plain Node 22 (global fetch), no deps. Env comes from apps/envited-x-api/.env
 * (see `nx run dev:identity-client`). Never prints the client secret.
 */

const env = (name, fallback) => {
  const value = process.env[name]
  if (value) return value
  if (fallback !== undefined) return fallback
  console.error(`[identity-client] missing env ${name}`)
  process.exit(1)
}

const hydraAdmin = env('HYDRA_ADMIN_URL', 'http://localhost:15445').replace(/\/$/, '')
const tenantId = env('OIDC_TENANT_ID')
const walletUrl = env('SIMPULSEID_URL', 'http://localhost:15202').replace(/\/$/, '')
const clientId = env('OIDC_CLIENT_ID')
const clientSecret = env('OIDC_CLIENT_SECRET')
const redirectUri = env('OIDC_REDIRECT_URI')

const client = {
  client_id: clientId,
  client_secret: clientSecret,
  client_name: 'ENVITED-X (dev)',
  redirect_uris: [redirectUri],
  grant_types: ['authorization_code'],
  response_types: ['code'],
  scope: 'openid',
  token_endpoint_auth_method: 'client_secret_basic',
  owner: tenantId,
  metadata: {
    tenant_id: tenantId,
    // ENVITED-X is a service with its own roles: an organisation sets them on its Services
    // page in SimpulseID, and the id_token carries the chosen one as the `service_role` claim.
    service_key: 'envited-x',
    service_name: 'ENVITED-X',
    roles: [
      { key: 'member', label: 'Member' },
      { key: 'admin', label: 'Admin' },
    ],
    org_required: true,
    // First-party service: the consent screen shows no third-party warning. Every presentation still takes one tap.
    first_party: true,
    wallet: { name: 'SimpulseID', authorization_endpoint: `${walletUrl}/present` },
  },
}

const url = `${hydraAdmin}/admin/clients/${encodeURIComponent(clientId)}`

const main = async () => {
  let existing
  try {
    existing = await fetch(url)
  } catch (error) {
    console.error(`[identity-client] Hydra admin not reachable at ${hydraAdmin} — start the identity dev stack first`)
    console.error(`  ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }

  let res
  if (existing.status === 200) {
    res = await fetch(url, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(client),
    })
  } else if (existing.status === 404) {
    res = await fetch(`${hydraAdmin}/admin/clients`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(client),
    })
  } else {
    console.error(`[identity-client] unexpected ${existing.status} from GET ${url}: ${await existing.text()}`)
    process.exit(1)
  }

  if (!res.ok) {
    console.error(`[identity-client] ${res.status} registering client: ${await res.text()}`)
    process.exit(1)
  }
  const body = await res.json()
  console.log(`[identity-client] ${existing.status === 200 ? 'updated' : 'created'} client`)
  console.log(`  client_id:     ${body.client_id}`)
  console.log(`  redirect_uris: ${(body.redirect_uris ?? []).join(', ')}`)
  console.log(`  owner/tenant:  ${body.owner ?? tenantId}`)
}

main().catch(error => {
  console.error(`[identity-client] ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
