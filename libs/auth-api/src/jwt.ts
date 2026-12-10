import { type JWK, SignJWT, importJWK, jwtVerify } from 'jose'
import { z } from 'zod'

import { SERVICE_ROLE_VALUES, type SessionServiceRole } from './claims'

const ALG = 'ES256'

export interface SessionClaims {
  sub: string
  orgId: string
  serviceRole: SessionServiceRole
  email: string
  name: string | null
  /** epoch seconds of the IdP authentication = credential presentation verified (freshness checks) */
  authTime: number
  /** epoch seconds of the wallet's last passkey assertion; null when the IdP sent none */
  passkeyTime: number | null
  iss?: string
  aud?: string | string[]
  exp?: number
  iat?: number
  jti?: string
}

const sessionClaimsSchema = z.object({
  sub: z.string().min(1),
  orgId: z.string().min(1),
  serviceRole: z.enum(SERVICE_ROLE_VALUES),
  email: z.string(),
  name: z.string().nullable(),
  authTime: z.number(),
  passkeyTime: z.number().nullable(),
  iss: z.string().optional(),
  aud: z.union([z.string(), z.array(z.string())]).optional(),
  exp: z.number().optional(),
  iat: z.number().optional(),
  jti: z.string().optional(),
})

/**
 * `expirationTime`: number = absolute epoch seconds (e.g. authTime + max age),
 * string = relative jose duration ('6h').
 */
export const signSessionJwt = async (
  payload: SessionClaims,
  privateKeyJwk: JWK,
  options: { issuer?: string; expirationTime: number | string },
): Promise<string> => {
  const key = await importJWK(privateKeyJwk, ALG)
  const builder = new SignJWT({ ...payload })
    .setProtectedHeader({ alg: ALG, typ: 'JWT' })
    .setIssuedAt()
    .setSubject(payload.sub)
    .setExpirationTime(options.expirationTime)
  if (options.issuer) builder.setIssuer(options.issuer)
  return builder.sign(key)
}

/** Throws on bad signature, expiry, or a payload not matching the current session shape. */
export const verifySessionJwt = async (token: string, publicKeyJwk: JWK): Promise<SessionClaims> => {
  const key = await importJWK(publicKeyJwk, ALG)
  const { payload } = await jwtVerify(token, key, { algorithms: [ALG] })
  return sessionClaimsSchema.parse(payload)
}
