import { Hono } from 'hono'

import { isForeignRequest, ownOriginOnly } from './origin'

const OWN = 'https://envited-x.net'

describe('isForeignRequest', () => {
  it('lets safe methods through from anywhere', () => {
    expect(isForeignRequest('GET', { origin: 'https://evil.example' }, OWN)).toBe(false)
    expect(isForeignRequest('HEAD', { secFetchSite: 'cross-site' }, OWN)).toBe(false)
  })

  it('decides by Origin when present', () => {
    expect(isForeignRequest('POST', { origin: OWN }, OWN)).toBe(false)
    expect(isForeignRequest('POST', { origin: 'https://evil.envited-x.net' }, OWN)).toBe(true)
    expect(isForeignRequest('PATCH', { origin: 'null' }, OWN)).toBe(true)
  })

  it('falls back to Sec-Fetch-Site', () => {
    expect(isForeignRequest('POST', { secFetchSite: 'same-origin' }, OWN)).toBe(false)
    expect(isForeignRequest('POST', { secFetchSite: 'none' }, OWN)).toBe(false)
    expect(isForeignRequest('POST', { secFetchSite: 'same-site' }, OWN)).toBe(true)
    expect(isForeignRequest('POST', { secFetchSite: 'cross-site' }, OWN)).toBe(true)
  })

  it('lets a non-browser request (no Origin, no Sec-Fetch-Site) through', () => {
    expect(isForeignRequest('POST', {}, OWN)).toBe(false)
  })
})

describe('ownOriginOnly', () => {
  const app = new Hono()
  app.use('*', ownOriginOnly(`${OWN}/`))
  app.post('/x', c => c.json({ ok: true }))

  it('normalises FRONTEND_URL to its origin', async () => {
    const res = await app.request('/x', { method: 'POST', headers: { origin: OWN } })
    expect(res.status).toBe(200)
  })

  it('answers 403 to a foreign origin', async () => {
    const res = await app.request('/x', { method: 'POST', headers: { origin: 'https://evil.example' } })
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: 'foreign_origin' })
  })
})
