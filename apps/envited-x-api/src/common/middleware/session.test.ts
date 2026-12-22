import { Hono } from 'hono'

import type { SessionClaims } from '../auth'
import { config } from '../config'
import { REAUTH_REQUIRED, type SessionEnv, isFreshAuth, requireAdmin, requireFreshAuth, staleReason } from './session'

const session = (overrides: Partial<SessionClaims> = {}): SessionClaims => ({
  sub: 'urn:uuid:00000000-0000-4000-8000-000000000001',
  orgId: 'did:web:acme.example',
  serviceRole: 'admin',
  email: 'alice@acme.example',
  name: 'Alice',
  authTime: Math.floor(Date.now() / 1000),
  passkeyTime: Math.floor(Date.now() / 1000) - 30,
  ...overrides,
})

const appWith = (claims: SessionClaims) => {
  const app = new Hono<SessionEnv>()
  app.use('*', async (c, next) => {
    c.set('session', claims)
    await next()
  })
  app.post('/fresh', requireFreshAuth, c => c.json({ ok: true }))
  app.post('/admin', requireAdmin, c => c.json({ ok: true }))
  return app
}

describe('isFreshAuth', () => {
  it('accepts up to and including the limit', () => {
    expect(isFreshAuth(1000, 1300, 300)).toBe(true)
    expect(isFreshAuth(1000, 1301, 300)).toBe(false)
  })
})

describe('requireFreshAuth', () => {
  it('passes a recent authentication', async () => {
    const res = await appWith(session()).request('/fresh', { method: 'POST' })
    expect(res.status).toBe(200)
  })

  it('rejects a stale authentication with reauth_required', async () => {
    const stale = Math.floor(Date.now() / 1000) - config.oidc.freshAuthMaxSeconds - 5
    const res = await appWith(session({ authTime: stale })).request('/fresh', { method: 'POST' })
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ ...REAUTH_REQUIRED, reason: 'stale_presentation' })
  })

  it('rejects a fresh presentation whose passkey tap is stale', async () => {
    const stale = Math.floor(Date.now() / 1000) - config.oidc.freshPasskeyMaxSeconds - 5
    const res = await appWith(session({ passkeyTime: stale })).request('/fresh', { method: 'POST' })
    expect(res.status).toBe(401)
    expect(await res.json()).toMatchObject({ code: 'reauth_required', reason: 'stale_passkey' })
  })

  it('treats a missing passkey_time as not recent', async () => {
    const res = await appWith(session({ passkeyTime: null })).request('/fresh', { method: 'POST' })
    expect(res.status).toBe(401)
    expect(await res.json()).toMatchObject({ code: 'reauth_required', reason: 'missing_passkey_time' })
  })
})

describe('staleReason', () => {
  const limits = { presentation: 300, passkey: 360 }
  it('accepts a tap older than the presentation but within the passkey window', () => {
    expect(staleReason({ authTime: 1000, passkeyTime: 700 }, 1050, limits)).toBeNull()
  })
  it('orders the checks: presentation, then presence, then passkey age', () => {
    expect(staleReason({ authTime: 100, passkeyTime: 1000 }, 1050, limits)).toBe('stale_presentation')
    expect(staleReason({ authTime: 1000, passkeyTime: null }, 1050, limits)).toBe('missing_passkey_time')
    expect(staleReason({ authTime: 1000, passkeyTime: 600 }, 1050, limits)).toBe('stale_passkey')
  })
})

describe('requireAdmin', () => {
  it('forbids members', async () => {
    const res = await appWith(session({ serviceRole: 'member' })).request('/admin', { method: 'POST' })
    expect(res.status).toBe(403)
  })

  it('allows admins', async () => {
    const res = await appWith(session()).request('/admin', { method: 'POST' })
    expect(res.status).toBe(200)
  })
})
