/**
 * In-process fake OIDC provider for integration tests (authorization code + PKCE,
 * ES256 id_token). Mimics the identity provider's claim set; claims are configurable per login.
 */
import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { type JWK, SignJWT, exportJWK, generateKeyPair } from 'jose'
import { createHash, randomBytes } from 'node:crypto'
import type { AddressInfo } from 'node:net'

export interface FakeIdTokenClaims {
  sub: string
  email: string
  name?: string
  org?: { id: string; name: string }
  /** the person's role inside the organisation; ENVITED-X must ignore it */
  org_role?: 'admin' | 'member'
  /** the organisation's chosen ENVITED-X role (service metadata at the identity provider) */
  service_role?: 'admin' | 'member' | 'none'
  /** epoch seconds; default: now at /authorize */
  auth_time?: number
  /** epoch seconds; default: auth_time. null = omit the claim (an IdP that does not send it) */
  passkey_time?: number | null
  [claim: string]: unknown
}

export interface FakeIssuer {
  url: string
  clientId: string
  /** Claims for the next /authorize (snapshotted into the issued code). */
  setClaims: (claims: FakeIdTokenClaims) => void
  close: () => Promise<void>
}

interface PendingCode {
  claims: FakeIdTokenClaims
  nonce: string | undefined
  codeChallenge: string
  redirectUri: string
}

const b64url = (buf: Buffer) => buf.toString('base64url')

// client_secret_basic: base64(formUrlEncode(id):formUrlEncode(secret)) — RFC 6749 §2.3.1
const formUrlDecode = (value: string) => decodeURIComponent(value.replace(/\+/g, ' '))
const basicCredentials = (header: string | undefined) => {
  if (!header?.startsWith('Basic ')) return null
  const [id, secret] = Buffer.from(header.slice(6), 'base64').toString().split(':')
  return id === undefined || secret === undefined ? null : { id: formUrlDecode(id), secret: formUrlDecode(secret) }
}

export const startFakeIssuer = async ({
  clientId,
  clientSecret,
}: {
  clientId: string
  clientSecret: string
}): Promise<FakeIssuer> => {
  const { privateKey, publicKey } = await generateKeyPair('ES256', { extractable: true })
  const kid = b64url(randomBytes(8))
  const publicJwk: JWK = { ...(await exportJWK(publicKey)), kid, alg: 'ES256', use: 'sig' }
  const codes = new Map<string, PendingCode>()
  const isClient = (authorization: string | undefined) => {
    const credentials = basicCredentials(authorization)
    return credentials?.id === clientId && credentials.secret === clientSecret
  }
  let nextClaims: FakeIdTokenClaims | null = null
  let issuer = ''

  const app = new Hono()

  app.get('/.well-known/openid-configuration', c =>
    c.json({
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
      jwks_uri: `${issuer}/jwks`,
      response_types_supported: ['code'],
      subject_types_supported: ['public'],
      grant_types_supported: ['authorization_code'],
      id_token_signing_alg_values_supported: ['ES256'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['client_secret_basic'],
      scopes_supported: ['openid'],
    }),
  )

  app.get('/jwks', c => c.json({ keys: [publicJwk] }))

  app.get('/authorize', c => {
    const q = c.req.query()
    if (q.client_id !== clientId) return c.text('unknown client_id', 400)
    if (q.response_type !== 'code' || !q.redirect_uri || !q.state) return c.text('invalid request', 400)
    if (q.code_challenge_method !== 'S256' || !q.code_challenge) return c.text('PKCE S256 required', 400)
    if (!nextClaims) return c.text('test did not set claims', 500)
    const code = b64url(randomBytes(16))
    codes.set(code, {
      claims: nextClaims,
      nonce: q.nonce,
      codeChallenge: q.code_challenge,
      redirectUri: q.redirect_uri,
    })
    const target = new URL(q.redirect_uri)
    target.searchParams.set('code', code)
    target.searchParams.set('state', q.state)
    return c.redirect(target.toString(), 302)
  })

  app.post('/token', async c => {
    if (!isClient(c.req.header('authorization'))) return c.json({ error: 'invalid_client' }, 401)

    const form = await c.req.parseBody()
    const pending = codes.get(String(form.code))
    codes.delete(String(form.code)) // single use
    if (form.grant_type !== 'authorization_code' || !pending) return c.json({ error: 'invalid_grant' }, 400)
    if (form.redirect_uri !== pending.redirectUri) return c.json({ error: 'invalid_grant' }, 400)
    const challenge = b64url(createHash('sha256').update(String(form.code_verifier)).digest())
    if (challenge !== pending.codeChallenge) return c.json({ error: 'invalid_grant', error_description: 'PKCE' }, 400)

    const now = Math.floor(Date.now() / 1000)
    const authTime = pending.claims.auth_time ?? now
    const { passkey_time, ...rest } = pending.claims
    const idToken = await new SignJWT({
      ...rest,
      auth_time: authTime,
      ...(passkey_time === null ? {} : { passkey_time: passkey_time ?? authTime }),
      ...(pending.nonce ? { nonce: pending.nonce } : {}),
    })
      .setProtectedHeader({ alg: 'ES256', kid, typ: 'JWT' })
      .setIssuer(issuer)
      .setAudience(clientId)
      .setSubject(pending.claims.sub)
      .setIssuedAt(now)
      .setExpirationTime(now + 300)
      .sign(privateKey)

    return c.json({ access_token: b64url(randomBytes(16)), token_type: 'Bearer', expires_in: 300, id_token: idToken })
  })

  const server = await new Promise<ReturnType<typeof serve>>(resolve => {
    const s = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' }, () => resolve(s))
  })
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  return {
    url: issuer,
    clientId,
    setClaims: claims => {
      nextClaims = claims
    },
    close: () =>
      new Promise<void>(resolve => {
        if ('closeAllConnections' in server) server.closeAllConnections()
        server.close(() => resolve())
      }),
  }
}
