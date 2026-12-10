import { getCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'

import { verifySessionToken } from '../auth'
import type { SessionClaims } from '../auth'
import { config } from '../config'

export type SessionEnv = {
  Variables: {
    session: SessionClaims
  }
}

export const REAUTH_REQUIRED = {
  code: 'reauth_required',
  message: 'Please sign in again to confirm this action',
} as const

export const nowSeconds = () => Math.floor(Date.now() / 1000)

/** Pure rule: an epoch-seconds timestamp is at most `maxSeconds` old. */
export const isFreshAuth = (time: number, now: number, maxSeconds: number) => now - time <= maxSeconds

export type StaleReason = 'stale_presentation' | 'missing_passkey_time' | 'stale_passkey'

/**
 * Why a session is not fresh enough for a sensitive action, or null when it is.
 *
 * Two independent clocks:
 * - `auth_time` (OpenID Connect Core): when the identity provider verified the credential
 *   presentation (revocation re-checked).
 * - `passkey_time`: the wallet session's last passkey assertion. A first-party presentation may
 *   reuse an assertion up to the wallet's step-up age, so this can be earlier than `auth_time`.
 *   Absent = the IdP could not vouch for a tap = not recent.
 */
export const staleReason = (
  session: Pick<SessionClaims, 'authTime' | 'passkeyTime'>,
  now: number,
  limits: { presentation: number; passkey: number },
): StaleReason | null => {
  if (!isFreshAuth(session.authTime, now, limits.presentation)) return 'stale_presentation'
  if (session.passkeyTime == null) return 'missing_passkey_time'
  if (!isFreshAuth(session.passkeyTime, now, limits.passkey)) return 'stale_passkey'
  return null
}

export const requireSession = createMiddleware<SessionEnv>(async (c, next) => {
  const token = getCookie(c, config.oidc.sessionCookieName)
  if (!token) return c.json({ message: 'Unauthorized' }, 401)
  try {
    c.set('session', await verifySessionToken(token))
  } catch {
    return c.json({ message: 'Unauthorized' }, 401)
  }
  return next()
})

export const requireAdmin = createMiddleware<SessionEnv>(async (c, next) => {
  if (c.get('session')?.serviceRole !== 'admin') {
    return c.json({ message: 'Forbidden: ENVITED-X admin required', code: 'admin_required' }, 403)
  }
  return next()
})

/**
 * For sensitive actions (publish/unpublish): recent credential presentation AND recent passkey
 * tap. The SPA re-auths via /auth/login?returnTo=… on 401; the wallet asks for a tap when its
 * last one is older than its step-up age, so one round trip satisfies both clocks.
 */
export const requireFreshAuth = createMiddleware<SessionEnv>(async (c, next) => {
  const session = c.get('session')
  const reason = session
    ? staleReason(session, nowSeconds(), {
        presentation: config.oidc.freshAuthMaxSeconds,
        passkey: config.oidc.freshPasskeyMaxSeconds,
      })
    : 'stale_presentation'
  if (reason) return c.json({ ...REAUTH_REQUIRED, reason }, 401)
  return next()
})
