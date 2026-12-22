import { createHash } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

import { EXAMPLE_ASSET, type Harness, OTHER_ORG, adminClaims, memberClaims, startHarness } from './harness'

const LICENSE = 'CC-BY-4.0'
const nowSeconds = () => Math.floor(Date.now() / 1000)

interface PublicListing {
  id: string
  title: string
  status: string
  assetSha256: string
  seller: { id: string; name: string; contactEmail: string | null }
  publishedAt: string
  updatedAt: string
}
interface Page {
  items: PublicListing[]
  nextCursor: string | null
}

describe('listings (integration)', () => {
  let h: Harness

  beforeAll(async () => {
    h = await startHarness()
  })
  afterAll(() => h?.close())
  beforeEach(() => h.resetDb())

  const publicPage = async (query = '') => {
    const res = await h.app.request(`/v1/listings${query}`)
    expect(res.status).toBe(200)
    return (await res.json()) as Page
  }

  it('org members are read-only: no upload/publish, but may download; other orgs may not', async () => {
    const admin = await h.session(adminClaims())
    const listing = await h.validatedListing(admin)
    const member = await h.session(memberClaims())

    expect((await h.uploadAsset(member)).status).toBe(403)
    const publish = await h.publish(member, listing.id, { title: 'Nope', license: LICENSE })
    expect(publish.status).toBe(403)
    expect(await publish.json()).toMatchObject({ code: 'admin_required' })
    expect((await h.unpublish(member, listing.id)).status).toBe(403)

    // member dashboard: own org's listings, all statuses
    expect((await h.myListings(member)).map(l => l.id)).toEqual([listing.id])

    const download = await h.app.request(`/v1/listings/${listing.id}/download`, { headers: { cookie: member } })
    expect(download.status).toBe(200)
    expect(download.headers.get('content-type')).toBe('application/zip')
    const bytes = Buffer.from(await download.arrayBuffer())
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(listing.assetSha256)

    const outsider = await h.session(
      memberClaims({ sub: 'urn:uuid:33333333-3333-4333-8333-333333333333', org: OTHER_ORG }),
    )
    expect((await h.app.request(`/v1/listings/${listing.id}/download`, { headers: { cookie: outsider } })).status).toBe(
      403,
    )
    expect(await h.myListings(outsider)).toEqual([])
  })

  it('publish requires a fresh sign-in (reauth_required), a fresh login unblocks it', async () => {
    const stale = await h.session(adminClaims({ auth_time: nowSeconds() - 600 }))
    const listing = await h.validatedListing(stale)

    const blocked = await h.publish(stale, listing.id, { title: 'Stale', license: LICENSE })
    expect(blocked.status).toBe(401)
    expect(await blocked.json()).toMatchObject({ code: 'reauth_required' })

    const fresh = await h.session(adminClaims())
    const ok = await h.publish(fresh, listing.id, { title: 'Fresh', license: LICENSE })
    expect(ok.status).toBe(200)
    expect(await ok.json()).toMatchObject({ id: listing.id, status: 'published', title: 'Fresh' })

    // unpublish is gated the same way
    expect((await h.unpublish(stale, listing.id)).status).toBe(401)
  })

  it('publish needs a recent passkey tap, not only a recent presentation', async () => {
    const admin = await h.session(adminClaims())
    const listing = await h.validatedListing(admin)

    // fresh presentation, but the wallet reused an old assertion beyond our passkey window
    const oldTap = await h.session(adminClaims({ passkey_time: nowSeconds() - 400 }))
    const blocked = await h.publish(oldTap, listing.id, { title: 'Old tap', license: LICENSE })
    expect(blocked.status).toBe(401)
    expect(await blocked.json()).toMatchObject({ code: 'reauth_required', reason: 'stale_passkey' })

    // an IdP that does not send passkey_time cannot vouch for a tap at all
    const noTap = await h.session(adminClaims({ passkey_time: null }))
    const blocked2 = await h.publish(noTap, listing.id, { title: 'No tap', license: LICENSE })
    expect(blocked2.status).toBe(401)
    expect(await blocked2.json()).toMatchObject({ code: 'reauth_required', reason: 'missing_passkey_time' })

    // a tap reused within the wallet's step-up age (< 300s) still passes our 360s window
    const reused = await h.session(adminClaims({ passkey_time: nowSeconds() - 240 }))
    expect((await h.publish(reused, listing.id, { title: 'Reused tap', license: LICENSE })).status).toBe(200)
  })

  it('full flow: upload → validate → publish → public API → unpublish → re-publish', async () => {
    const admin = await h.session(adminClaims())

    const upload = await h.uploadAsset(admin)
    expect(upload.status).toBe(201)
    const { id: firstId, status } = (await upload.json()) as { id: string; status: string }
    expect(status).toBe('uploaded')
    const first = await h.waitForValidation(admin, firstId)
    expect(first).toMatchObject({ status: 'validated', validationResult: null })
    expect(first.assetSha256).toBe(createHash('sha256').update(EXAMPLE_ASSET).digest('hex'))
    expect(first.assetSizeBytes).toBe(EXAMPLE_ASSET.byteLength)

    // not public before publishing
    expect((await publicPage()).items).toEqual([])
    expect((await h.app.request(`/v1/listings/${firstId}`)).status).toBe(404)

    const invalid = await h.publish(admin, firstId, { title: '' })
    expect(invalid.status).toBe(400)

    const published = await h.publish(admin, firstId, {
      title: 'ALKS cut-in scenario',
      description: 'OpenSCENARIO cut-in, Testfeld Niedersachsen',
      license: LICENSE,
    })
    expect(published.status).toBe(200)
    expect(await published.json()).toMatchObject({ status: 'published', unpublishedAt: null })
    expect((await h.publish(admin, firstId, { title: 'again', license: LICENSE })).status).toBe(409)

    // second listing, published strictly later
    const second = await h.validatedListing(admin)
    await sleep(20)
    const since = new Date().toISOString()
    await sleep(20)
    expect((await h.publish(admin, second.id, { title: 'Second asset', license: LICENSE })).status).toBe(200)

    // public list: newest first, seller embedded
    const all = await publicPage()
    expect(all.items.map(i => i.id)).toEqual([second.id, firstId])
    expect(all.nextCursor).toBeNull()
    expect(all.items[1]).toMatchObject({
      title: 'ALKS cut-in scenario',
      status: 'published',
      seller: { id: adminClaims().org?.id, name: adminClaims().org?.name },
    })

    // since + seller filters
    expect((await publicPage(`?since=${encodeURIComponent(since)}`)).items.map(i => i.id)).toEqual([second.id])
    expect((await publicPage(`?seller=${encodeURIComponent(OTHER_ORG.id)}`)).items).toEqual([])

    // keyset paging
    const page1 = await publicPage('?limit=1')
    expect(page1.items.map(i => i.id)).toEqual([second.id])
    expect(page1.nextCursor).toEqual(expect.any(String))
    const page2 = await publicPage(`?limit=1&cursor=${encodeURIComponent(page1.nextCursor ?? '')}`)
    expect(page2.items.map(i => i.id)).toEqual([firstId])
    expect(page2.nextCursor).toBeNull()
    expect((await h.app.request('/v1/listings?cursor=garbage')).status).toBe(400)

    // detail: JSON-LD metadata + public artifacts
    const detailRes = await h.app.request(`/v1/listings/${firstId}`)
    expect(detailRes.status).toBe(200)
    const detail = (await detailRes.json()) as PublicListing & {
      metadata: Record<string, unknown> & { asset?: { manifest?: unknown; domainMetadata?: unknown } }
      artifacts: { path: string; mimeType: string; url: string }[]
    }
    expect(detail.metadata).toMatchObject({ '@context': expect.anything() })
    expect(detail.metadata.asset?.manifest).toBeDefined()
    expect(detail.metadata.asset?.domainMetadata).toBeDefined()
    expect(JSON.stringify(detail.metadata)).toContain('ALKS cut-in scenario')
    const image = detail.artifacts.find(a => a.mimeType === 'image/png')
    const readme = detail.artifacts.find(a => a.path === 'README.md')
    expect(image?.url).toMatch(new RegExp(`^/v1/listings/${firstId}/artifacts/`))
    expect(readme).toBeDefined()

    // artifacts: images inline with real mime, everything else as sandboxed attachment
    const imageRes = await h.app.request(image?.url ?? '')
    expect(imageRes.status).toBe(200)
    expect(imageRes.headers.get('content-type')).toBe('image/png')
    expect(imageRes.headers.get('content-disposition')).toMatch(/^inline/)
    expect(imageRes.headers.get('x-content-type-options')).toBe('nosniff')
    expect((await imageRes.arrayBuffer()).byteLength).toBeGreaterThan(0)
    const readmeRes = await h.app.request(readme?.url ?? '')
    expect(readmeRes.status).toBe(200)
    expect(readmeRes.headers.get('content-type')).toBe('application/octet-stream')
    expect(readmeRes.headers.get('content-disposition')).toMatch(/^attachment/)
    expect(await readmeRes.text()).toContain('#')
    // only manifest-declared public files
    expect((await h.app.request(`/v1/listings/${firstId}/artifacts/not-declared.txt`)).status).toBe(404)

    if (h.fusekiUp) {
      const graph = await h.fusekiGraph(firstId)
      expect(graph.status).toBe(200)
      expect(graph.body).toContain('ALKS cut-in scenario')
    }

    // unpublish → gone from the public API
    const unpublished = await h.unpublish(admin, firstId)
    expect(unpublished.status).toBe(200)
    expect(await unpublished.json()).toMatchObject({ status: 'unpublished', unpublishedAt: expect.any(String) })
    expect((await publicPage()).items.map(i => i.id)).toEqual([second.id])
    expect((await h.app.request(`/v1/listings/${firstId}`)).status).toBe(404)
    expect((await h.app.request(image?.url ?? '')).status).toBe(404)
    expect((await h.unpublish(admin, firstId)).status).toBe(409)
    if (h.fusekiUp) expect((await h.fusekiGraph(firstId)).status).toBe(404)

    // still on the owner's dashboard
    expect((await h.myListings(admin)).find(l => l.id === firstId)?.status).toBe('unpublished')

    // re-publish reuses the row
    const again = await h.publish(admin, firstId, { title: 'ALKS cut-in scenario v2', license: LICENSE })
    expect(again.status).toBe(200)
    expect(await again.json()).toMatchObject({ id: firstId, status: 'published', unpublishedAt: null })
    expect((await publicPage()).items.map(i => i.id)).toEqual([firstId, second.id])
    if (h.fusekiUp) expect((await h.fusekiGraph(firstId)).body).toContain('ALKS cut-in scenario v2')
  })

  it('rejects an invalid asset zip', async () => {
    const admin = await h.session(adminClaims())
    const res = await h.uploadAsset(admin, Buffer.from('not a zip'))
    expect(res.status).toBe(201)
    const { id } = (await res.json()) as { id: string }
    const row = await h.waitForValidation(admin, id)
    expect(row.status).toBe('rejected')
    expect(row.validationResult?.error).toEqual(expect.any(String))
    expect((await h.publish(admin, id, { title: 'Broken', license: LICENSE })).status).toBe(409)
  })
})
