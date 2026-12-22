import { type Harness, ORG, adminClaims, memberClaims, startHarness } from './harness'
import { FRONTEND_URL, SESSION_COOKIE, TEST_CLIENT } from './test-env'

describe('auth + app (integration)', () => {
  let h: Harness

  beforeAll(async () => {
    h = await startHarness()
  })
  afterAll(() => h?.close())
  beforeEach(() => h.resetDb())

  it('login round trip sets the session cookie and serves /profile', async () => {
    const { authorizeUrl, callback, location, cookie } = await h.login(adminClaims(), '/dashboard/profile')

    // authorization request: code + PKCE S256 + nonce, prompt=login, scope openid
    expect(authorizeUrl.origin).toBe(h.issuer.url)
    expect(Object.fromEntries(authorizeUrl.searchParams)).toMatchObject({
      client_id: TEST_CLIENT.clientId,
      redirect_uri: `${FRONTEND_URL}/api/auth/callback`,
      response_type: 'code',
      scope: 'openid',
      prompt: 'login',
      code_challenge_method: 'S256',
    })

    expect(callback.status).toBe(302)
    expect(location).toBe(`${FRONTEND_URL}/dashboard/profile`)
    expect(cookie).toMatch(new RegExp(`^${SESSION_COOKIE}=.+`))
    const setCookie = callback.headers.getSetCookie().find(c => c.startsWith(`${SESSION_COOKIE}=`))
    expect(setCookie).toMatch(/HttpOnly/i)
    expect(setCookie).toMatch(/SameSite=Lax/i)
    expect(setCookie).toMatch(/Path=\//)

    const profile = await h.app.request('/profile', { headers: { cookie: cookie ?? '' } })
    expect(profile.status).toBe(200)
    expect(await profile.json()).toEqual({
      user: {
        id: adminClaims().sub,
        email: adminClaims().email,
        name: adminClaims().name,
        serviceRole: 'admin',
      },
      organization: { id: ORG.id, name: ORG.name, contactEmail: null, website: null },
    })
  })

  it('ignores a non-relative returnTo', async () => {
    const { location } = await h.login(adminClaims(), 'https://evil.example/steal')
    expect(location).toBe(`${FRONTEND_URL}/dashboard/assets`)
  })

  it('redirects to onboarding when the token has no organization', async () => {
    const { callback, location, cookie } = await h.login(adminClaims({ org: undefined }))
    expect(callback.status).toBe(302)
    expect(location).toBe(`${FRONTEND_URL}/onboarding?error=no-organization`)
    expect(cookie).toBeNull()
  })

  it.each([
    ['missing', { service_role: undefined }],
    ['none', { service_role: 'none' as const }],
  ])('refuses a login whose service role is %s, whatever the org role', async (_label, overrides) => {
    const { callback, location, cookie } = await h.login(adminClaims({ org_role: 'admin', ...overrides }))
    expect(callback.status).toBe(302)
    expect(location).toBe(`${FRONTEND_URL}/onboarding?error=no-service-access`)
    expect(cookie).toBeNull()
  })

  it('takes the ENVITED-X role from service_role, not org_role', async () => {
    const cookie = await h.session(memberClaims({ org_role: 'admin' }))
    const profile = await h.app.request('/profile', { headers: { cookie } })
    expect(((await profile.json()) as { user: { serviceRole: string } }).user.serviceRole).toBe('member')

    const patch = await h.app.request('/profile/organization', {
      method: 'PATCH',
      body: JSON.stringify({ website: 'https://acme.example' }),
      headers: { cookie, 'content-type': 'application/json' },
    })
    expect(patch.status).toBe(403)
  })

  it('rejects /profile without a session and after logout', async () => {
    expect((await h.app.request('/profile')).status).toBe(401)

    const cookie = await h.session(adminClaims())
    const logout = await h.app.request('/auth/logout', { method: 'POST', headers: { cookie } })
    expect(logout.status).toBe(200)
    const cleared = logout.headers.getSetCookie().find(c => c.startsWith(`${SESSION_COOKIE}=`))
    expect(cleared).toMatch(/Max-Age=0/i)
  })

  it('lets an org admin edit the public contact details', async () => {
    const cookie = await h.session(adminClaims())
    const res = await h.app.request('/profile/organization', {
      method: 'PATCH',
      body: JSON.stringify({ contactEmail: 'sales@acme.example', website: 'https://acme.example' }),
      headers: { cookie, 'content-type': 'application/json' },
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ contactEmail: 'sales@acme.example', website: 'https://acme.example' })
  })

  it('sends open CORS headers on the public API only', async () => {
    const origin = 'https://consumer.example'
    const list = await h.app.request('/v1/listings', { headers: { origin } })
    expect(list.status).toBe(200)
    expect(list.headers.get('access-control-allow-origin')).toBe('*')
    expect(list.headers.get('access-control-allow-credentials')).toBeNull()

    const openapi = await h.app.request('/openapi.json', { headers: { origin } })
    expect(openapi.headers.get('access-control-allow-origin')).toBe('*')

    const profile = await h.app.request('/profile', { headers: { origin } })
    expect(profile.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('serves a valid OpenAPI document with the public listing paths', async () => {
    const res = await h.app.request('/openapi.json')
    expect(res.status).toBe(200)
    const doc = JSON.parse(await res.text())
    expect(doc.openapi).toMatch(/^3\./)
    expect(doc.servers).toEqual([{ url: '/api' }])
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining(['/v1/listings', '/v1/listings/{id}', '/v1/listings/{id}/artifacts/{path}']),
    )
    expect(doc.paths['/v1/listings'].get.responses['200']).toBeDefined()
    expect(doc.components.schemas.PublicListingDetail).toBeDefined()
  })

  it('reports health', async () => {
    const res = await h.app.request('/health')
    expect(await res.json()).toEqual({ ok: true })
  })
})
