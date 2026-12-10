import { organization, user } from '@envited-x-data-space/db'
import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { z } from 'zod'

import { mintSessionToken, oidc, parseIdTokenClaims, sessionExpiresAt } from '../auth'
import { config } from '../config'
import { db } from '../database'
import { nowSeconds } from '../middleware/session'

const OIDC_STATE_COOKIE = 'envited_x_oidc_state'
const DEFAULT_RETURN_TO = '/dashboard/assets'
const RETURN_TO_MAX_LENGTH = 512

const secure = process.env.NODE_ENV === 'production'

/** Relative in-app path only: leading '/', no '//' or backslash (open-redirect guard). */
export const sanitizeReturnTo = (value: string | undefined): string | null => {
  if (!value || value.length > RETURN_TO_MAX_LENGTH) return null
  if (!value.startsWith('/') || value.startsWith('//')) return null
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f]/.test(value)) return null
  return value
}

const stateCookieSchema = z.object({
  state: z.string(),
  codeVerifier: z.string(),
  nonce: z.string(),
  returnTo: z.string().nullable(),
})

const onboarding = (error: 'no-organization' | 'no-service-access' | 'login-failed') =>
  `${config.frontendUrl}/onboarding?error=${error}`

const warn = (message: string, error?: unknown) =>
  // eslint-disable-next-line no-console
  console.warn(`[auth] ${message}${error ? `: ${error instanceof Error ? error.message : String(error)}` : ''}`)

export const authRoutes = new Hono()

authRoutes.get('/login', async c => {
  const returnTo = sanitizeReturnTo(c.req.query('returnTo'))
  let authorization: Awaited<ReturnType<typeof oidc.authorizationUrl>>
  try {
    authorization = await oidc.authorizationUrl()
  } catch (error) {
    warn('OIDC discovery failed', error)
    return c.redirect(onboarding('login-failed'))
  }
  setCookie(c, OIDC_STATE_COOKIE, JSON.stringify({ ...authorization.session, returnTo }), {
    httpOnly: true,
    sameSite: 'Lax',
    secure,
    path: '/',
    maxAge: 600,
  })
  return c.redirect(authorization.url)
})

authRoutes.get('/callback', async c => {
  const rawState = getCookie(c, OIDC_STATE_COOKIE)
  deleteCookie(c, OIDC_STATE_COOKIE, { path: '/' })

  if (c.req.query('error')) {
    warn(`IdP returned error '${c.req.query('error')}'`)
    return c.redirect(onboarding('login-failed'))
  }

  let stored: z.infer<typeof stateCookieSchema>
  try {
    stored = stateCookieSchema.parse(JSON.parse(rawState ?? ''))
  } catch {
    warn('missing or malformed OIDC state cookie')
    return c.redirect(onboarding('login-failed'))
  }

  let rawClaims: Record<string, unknown> | undefined
  try {
    const tokens = await oidc.exchange(new URL(c.req.url).searchParams, stored)
    rawClaims = tokens.idTokenClaims
  } catch (error) {
    warn('code exchange failed', error)
    return c.redirect(onboarding('login-failed'))
  }

  const claims = parseIdTokenClaims(rawClaims)
  if (!claims) {
    warn('id_token missing or claims invalid')
    return c.redirect(onboarding('login-failed'))
  }
  if (!claims.org) return c.redirect(onboarding('no-organization'))
  if (!claims.serviceRole) return c.redirect(onboarding('no-service-access'))

  const now = new Date()
  // name only: contact_email/website are admin-edited, sign-in never touches them
  await db
    .insert(organization)
    .values({ id: claims.org.id, name: claims.org.name })
    .onConflictDoUpdate({ target: organization.id, set: { name: claims.org.name, updatedAt: now } })

  const userFields = {
    organizationId: claims.org.id,
    serviceRole: claims.serviceRole,
    email: claims.email,
    name: claims.name,
    lastSeenAt: now,
  }
  await db
    .insert(user)
    .values({ id: claims.sub, ...userFields })
    .onConflictDoUpdate({ target: user.id, set: userFields })

  const maxAge = sessionExpiresAt(claims.authTime) - nowSeconds()
  if (maxAge <= 0) {
    warn(`auth_time too old for a session (${claims.authTime})`)
    return c.redirect(onboarding('login-failed'))
  }

  const token = await mintSessionToken({
    sub: claims.sub,
    orgId: claims.org.id,
    serviceRole: claims.serviceRole,
    email: claims.email,
    name: claims.name,
    authTime: claims.authTime,
    passkeyTime: claims.passkeyTime,
  })
  setCookie(c, config.oidc.sessionCookieName, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure,
    path: '/',
    maxAge,
  })
  return c.redirect(`${config.frontendUrl}${stored.returnTo ?? DEFAULT_RETURN_TO}`)
})

authRoutes.post('/logout', c => {
  deleteCookie(c, config.oidc.sessionCookieName, { path: '/' })
  return c.json({ ok: true })
})
