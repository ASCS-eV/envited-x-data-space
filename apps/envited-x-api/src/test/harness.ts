/* eslint-disable no-console */

/**
 * Integration harness: fake OIDC issuer + the real app (imported only after the env is final),
 * login round trip, DB reset, upload/validation helpers, Fuseki graph lookup.
 * Needs Postgres (test DB), S3 (dev Garage) and optionally Fuseki — see test-env.ts.
 */
import { listing } from '@envited-x-data-space/db'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

import type { toMyListing } from '../modules/listings'
import { type FakeIdTokenClaims, startFakeIssuer } from './fake-issuer'
import { SESSION_COOKIE, TEST_CLIENT } from './test-env'

export type MyListing = ReturnType<typeof toMyListing>

export const EXAMPLE_ASSET = readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../modules/asset-validation/fixtures/example_asset.zip'),
)

export const ORG = { id: 'did:web:acme.example', name: 'ACME Simulation GmbH' }
export const OTHER_ORG = { id: 'did:web:other.example', name: 'Other Org' }

export const adminClaims = (overrides: Partial<FakeIdTokenClaims> = {}): FakeIdTokenClaims => ({
  sub: 'urn:uuid:11111111-1111-4111-8111-111111111111',
  email: 'admin@acme.example',
  name: 'Ada Admin',
  org: ORG,
  org_role: 'admin',
  service_role: 'admin',
  ...overrides,
})

export const memberClaims = (overrides: Partial<FakeIdTokenClaims> = {}): FakeIdTokenClaims => ({
  sub: 'urn:uuid:22222222-2222-4222-8222-222222222222',
  email: 'member@acme.example',
  name: 'Max Member',
  org: ORG,
  org_role: 'member',
  service_role: 'member',
  ...overrides,
})

/** `name=value` of a Set-Cookie (null when absent or cleared). */
export const cookiePair = (res: Response, name: string): string | null => {
  const pair = res.headers
    .getSetCookie()
    .find(c => c.startsWith(`${name}=`))
    ?.split(';')[0]
  return pair && pair !== `${name}=` ? pair : null
}

const fusekiReachable = async (url: string | undefined) => {
  if (!url) return false
  try {
    return (await fetch(`${url.replace(/\/$/, '')}/$/ping`, { signal: AbortSignal.timeout(2000) })).ok
  } catch {
    return false
  }
}

export const startHarness = async () => {
  const issuer = await startFakeIssuer(TEST_CLIENT)
  process.env.OIDC_ISSUER_URL = issuer.url

  const fusekiUp = await fusekiReachable(process.env.FUSEKI_URL)
  if (!fusekiUp) {
    console.warn(
      `[integration] Fuseki unreachable at ${process.env.FUSEKI_URL || '(unset)'} — sync off, graph assertions skipped`,
    )
    process.env.FUSEKI_URL = ''
  }

  // config is read at module load → import only now
  const { default: app } = await import('../app')
  const { db, pool } = await import('../common/database')
  const { deleteObject } = await import('../common/storage')
  const { listingPublicArtifacts, publicArtifactKey } = await import('../modules/listings')
  const { deleteListingGraph } = await import('../modules/fuseki')

  /** Empty tables and everything they point to (S3 objects, Fuseki graphs). */
  const resetDb = async () => {
    const rows = await db.select().from(listing)
    const keys = rows.flatMap(r => [
      r.assetObjectKey,
      ...listingPublicArtifacts(r).map(a => publicArtifactKey(r.id, a.path)),
    ])
    await Promise.all([
      ...keys.map(key => deleteObject(key).catch(() => undefined)),
      ...rows.map(r => deleteListingGraph(r.id).catch(() => undefined)),
    ])
    await pool.query('TRUNCATE listing, "user", organization CASCADE')
  }

  /** Full round trip: /auth/login → fake /authorize → /auth/callback. */
  const login = async (claims: FakeIdTokenClaims, returnTo = '/dashboard/assets') => {
    issuer.setClaims(claims)
    const start = await app.request(`/auth/login?returnTo=${encodeURIComponent(returnTo)}`)
    if (start.status !== 302) throw new Error(`/auth/login → ${start.status}`)
    const stateCookie = cookiePair(start, 'envited_x_oidc_state')
    const authorize = await fetch(start.headers.get('location') ?? '', { redirect: 'manual' })
    if (authorize.status !== 302) throw new Error(`/authorize → ${authorize.status} ${await authorize.text()}`)
    const back = new URL(authorize.headers.get('location') ?? '')
    const callback = await app.request(`/auth/callback${back.search}`, {
      headers: stateCookie ? { cookie: stateCookie } : {},
    })
    return {
      authorizeUrl: new URL(start.headers.get('location') ?? ''),
      callback,
      location: callback.headers.get('location'),
      cookie: cookiePair(callback, SESSION_COOKIE),
    }
  }

  /** Session cookie (`name=value`) for the given claims. */
  const session = async (claims: FakeIdTokenClaims) => {
    const { cookie, location } = await login(claims)
    if (!cookie) throw new Error(`login did not set a session (→ ${location})`)
    return cookie
  }

  const uploadAsset = (cookie: string, zip: Buffer = EXAMPLE_ASSET) => {
    const form = new FormData()
    form.set('file', new File([zip], 'example_asset.zip', { type: 'application/zip' }))
    return app.request('/v1/listings', { method: 'POST', body: form, headers: { cookie } })
  }

  const myListings = async (cookie: string) =>
    (await (await app.request('/v1/listings/mine', { headers: { cookie } })).json()) as MyListing[]

  /** Polls /v1/listings/mine until the async quality check has finished. */
  const waitForValidation = async (cookie: string, id: string, timeoutMs = 60_000) => {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const row = (await myListings(cookie)).find(r => r.id === id)
      if (row && row.status !== 'uploaded' && row.status !== 'checking') return row
      await sleep(250)
    }
    throw new Error(`listing ${id} not validated within ${timeoutMs}ms`)
  }

  /** Upload the example asset and wait until it is validated. */
  const validatedListing = async (cookie: string) => {
    const res = await uploadAsset(cookie)
    if (res.status !== 201) throw new Error(`upload → ${res.status} ${await res.text()}`)
    const { id } = (await res.json()) as { id: string }
    const row = await waitForValidation(cookie, id)
    if (row.status !== 'validated')
      throw new Error(`listing ${id} ${row.status}: ${JSON.stringify(row.validationResult)}`)
    return row
  }

  const publish = (cookie: string, id: string, body: Record<string, unknown>) =>
    app.request(`/v1/listings/${id}/publish`, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { cookie, 'content-type': 'application/json' },
    })

  const unpublish = (cookie: string, id: string) =>
    app.request(`/v1/listings/${id}/unpublish`, { method: 'POST', headers: { cookie } })

  /** Graph Store Protocol GET of the listing's named graph. */
  const fusekiGraph = async (listingId: string) => {
    const base = (process.env.FUSEKI_URL ?? '').replace(/\/$/, '')
    const graph = encodeURIComponent(`urn:uuid:${listingId}`)
    const { FUSEKI_USER: user = 'admin', FUSEKI_PASSWORD: password } = process.env
    const res = await fetch(`${base}/${process.env.FUSEKI_DATASET || 'envited'}/data?graph=${graph}`, {
      headers: {
        accept: 'text/turtle',
        ...(password ? { authorization: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}` } : {}),
      },
    })
    return { status: res.status, body: await res.text() }
  }

  const close = async () => {
    await resetDb().catch(error => console.warn(`[integration] cleanup failed: ${error}`))
    await pool.end()
    await issuer.close()
  }

  return {
    app,
    issuer,
    fusekiUp,
    login,
    session,
    resetDb,
    uploadAsset,
    myListings,
    waitForValidation,
    validatedListing,
    publish,
    unpublish,
    fusekiGraph,
    close,
  }
}

export type Harness = Awaited<ReturnType<typeof startHarness>>
