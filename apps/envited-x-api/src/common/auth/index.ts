import {
  type IdTokenClaims,
  type SessionClaims,
  createOidcClient,
  parseIdTokenClaims,
  signSessionJwt,
  verifySessionJwt,
} from '@envited-x-data-space/auth-api'
import { type JWK, exportJWK, generateKeyPair } from 'jose'

import { config } from '../config'

let privateJwk: JWK | null = null
let publicJwk: JWK | null = null

const loadSigningKey = async (): Promise<{ privateKey: JWK; publicKey: JWK }> => {
  // config refuses a missing or malformed key in production
  const configured = config.oidc.signingKey
  if (configured) {
    const { d: _d, ...pub } = configured
    return { privateKey: configured as JWK, publicKey: pub as JWK }
  }
  const { publicKey: pub, privateKey: priv } = await generateKeyPair('ES256', { extractable: true })
  const pubJwk = await exportJWK(pub)
  const privJwk = await exportJWK(priv)
  // eslint-disable-next-line no-console
  console.warn('[auth] JWT_SIGNING_KEY not set — generated ephemeral key (development only)')
  return { privateKey: privJwk, publicKey: pubJwk }
}

export const getJwks = async () => {
  if (!privateJwk || !publicJwk) {
    const { privateKey, publicKey } = await loadSigningKey()
    privateJwk = privateKey
    publicJwk = publicKey
  }
  return { privateJwk, publicJwk }
}

export const oidc = createOidcClient({
  issuerUrl: config.oidc.issuerUrl,
  clientId: config.oidc.clientId,
  clientSecret: config.oidc.clientSecret,
  redirectUri: config.oidc.redirectUri,
  // the identity provider puts all claims into the id_token regardless of scope
  scopes: 'openid',
  // every login re-authenticates: logout doesn't end the Hydra session, and
  // re-auth for publish/unpublish must yield a new auth_time (fresh credential presentation)
  prompt: 'login',
})

/** Session hard-expires at authTime + SESSION_MAX_SECONDS (epoch seconds). */
export const sessionExpiresAt = (authTime: number) => authTime + config.oidc.sessionMaxSeconds

export const mintSessionToken = async (claims: SessionClaims) => {
  const { privateJwk: priv } = await getJwks()
  return signSessionJwt(claims, priv, {
    issuer: 'envited-x-api',
    expirationTime: sessionExpiresAt(claims.authTime),
  })
}

export const verifySessionToken = async (token: string) => {
  const { publicJwk: pub } = await getJwks()
  return verifySessionJwt(token, pub)
}

export { parseIdTokenClaims, type IdTokenClaims, type SessionClaims }
